import { describe, expect, it } from "vitest";
import { type Room, type View, WIDE, arc, cloudAt, cloudWay, drop, glide, goal, leaves, spot } from "../src/lib/walk.ts";

const view = (top: number, taken = 100): View => ({ top, tall: 800, taken });

describe("whether the cat has to leave its ledge", () => {
  it("stays while the ledge is well in sight", () => {
    for (const at of [160, 300, 500, 710]) expect(leaves(1000 + at, view(1000))).toBe(null);
  });
  it("goes down before its head is under what Telegram draws at the top", () => {
    expect(leaves(1000 + 150, view(1000))).toBe("down");
    expect(leaves(1000 + 60, view(1000, 0))).toBe(null);
    expect(leaves(1000 + 50, view(1000, 0))).toBe("down");
  });
  it("goes up before the ledge is gone at the bottom", () => {
    expect(leaves(1000 + 730, view(1000))).toBe("up");
  });
});

describe("which ledge it goes for", () => {
  it("down: the next one that gives it some time to sit", () => {
    // The first is about to leave as well.
    expect(goal([1160, 1270, 1450], view(1000), "down")).toBe(1);
    expect(goal([1160], view(1000), "down")).toBe(0);
  });
  it("up: the one right above", () => {
    expect(goal([1160, 1300, 1600, 1900], view(1000), "up")).toBe(2);
    expect(goal([1680, 1700], view(1000), "up")).toBe(0);
  });
  it("none when nothing with an edge is in sight, as in the middle of a long day", () => {
    expect(goal([200, 900, 1900], view(1000), "down")).toBe(-1);
    expect(goal([], view(0), "up")).toBe(-1);
  });
  it("wherever it goes, it doesn't have to leave at once", () => {
    for (let gap = 60; gap <= 400; gap += 20) {
      const all = Array.from({ length: 30 }, (_, i) => i * gap);
      for (let top = 0; top < 3000; top += 37) {
        for (const way of ["down", "up"] as const) {
          const to = goal(all, view(top), way);
          if (to >= 0) expect(leaves(all[to]!, view(top))).toBe(null);
        }
      }
    }
  });
  it("one after another, whichever way the page goes", () => {
    // Days of two expenses each.
    const all = Array.from({ length: 40 }, (_, i) => 200 + i * 168);
    for (const by of [6, -6]) {
      let [on, hops, top] = [by > 0 ? 1 : 30, 0, by > 0 ? 0 : 200 + 30 * 168 - 500];
      for (let i = 0; i < 600; i++, top += by) {
        const way = leaves(all[on]!, view(top));
        if (!way) continue;
        const to = goal(all, view(top), way);
        expect(Math.abs(to - on)).toBe(1);
        expect(Math.sign(to - on)).toBe(Math.sign(by));
        [on, hops] = [to, hops + 1];
      }
      expect(hops).toBeGreaterThan(18);
    }
  });
});

describe("the way there", () => {
  it("is a hop over the higher of the two", () => {
    expect(arc(1000, 1150).peak).toBe(974);
    expect(arc(1150, 1000).peak).toBe(974);
  });
  it("takes longer for a longer way, and stays quick", () => {
    const times = [0, 60, 150, 300, 500].map((far) => arc(1000, 1000 + far).ms);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(200);
    expect(times.at(-1)).toBeLessThan(700);
  });
  it("down is mostly falling, up is mostly rising", () => {
    expect(arc(1000, 1200).rise).toBeLessThan(0.4);
    expect(arc(1200, 1000).rise).toBeGreaterThan(0.6);
  });
  it("from the air it only falls", () => {
    expect(drop(1000, 1300)).toMatchObject({ peak: 1000, rise: 0 });
    expect(drop(1000, 1000).ms).toBeGreaterThan(0);
  });
});

it("a page let go of glides for half a second at the speed it had, all in all", () => {
  expect(glide(1)).toBeCloseTo(499.5, 0);
  expect(glide(-2)).toBeCloseTo(-999, 0);
});

describe("where on the ledge", () => {
  const room: Room = { from: 150, to: 370 };
  it("always in the room over it", () => {
    for (let was = 0; was < 400; was += 13) {
      for (let dice = 0; dice <= 1; dice += 0.1) {
        const at = spot(room, was, dice);
        expect(at).toBeGreaterThanOrEqual(room.from);
        expect(at + WIDE).toBeLessThanOrEqual(room.to);
      }
    }
  });
  it("to the side of where it was", () => {
    for (let was = 150; was <= 320; was += 10) {
      for (let dice = 0; dice <= 1; dice += 0.1) expect(Math.abs(spot(room, was, dice) - was)).toBeGreaterThanOrEqual(WIDE - 1);
    }
  });
  it("where a title and a link leave too little room, by the link", () => {
    expect(spot({ from: 200, to: 230 }, 0, 0.5)).toBe(180);
  });
});

describe("a cloud behind the page", () => {
  it("is where it was put while nothing is scrolled", () => {
    expect(cloudAt(0.25, 0.3, 0, 800)).toBeCloseTo(200);
  });
  it("goes up with the page, only slower, and comes again from below", () => {
    expect(cloudAt(0.25, 0.3, 100, 800)).toBeCloseTo(170);
    // Over the upper edge by its own height: now it is well under the lower one.
    expect(cloudAt(0.25, 0.3, 880, 800)).toBeGreaterThan(800);
  });
  it("is never lost, however far the page goes, or is pulled at its top", () => {
    for (let top = -300; top < 200_000; top += 777) {
      const at = cloudAt(0.6, 0.18, top, 800);
      expect(at).toBeGreaterThanOrEqual(-60);
      expect(at).toBeLessThan(1540);
    }
  });
  it("has the same way when a browser is told all of it at once", () => {
    for (const most of [300, 3000, 48_000]) {
      const way = cloudWay(0.6, 0.3, 800, most);
      expect(way.every(({ offset }, i) => offset >= (way[i - 1]?.offset ?? 0) && offset <= 1)).toBe(true);
      for (let top = 1; top < most; top += most / 97) {
        const next = way.findIndex(({ offset }) => offset > top / most);
        const [a, b] = [way[next - 1]!, way[next]!];
        expect(a.y + ((b.y - a.y) * (top / most - a.offset)) / (b.offset - a.offset)).toBeCloseTo(cloudAt(0.6, 0.3, top, 800), 3);
      }
    }
  });
});
