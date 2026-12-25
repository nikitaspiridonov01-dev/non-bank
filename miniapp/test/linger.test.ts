import { describe, expect, it } from "vitest";
import { drawn, held, moved, nextEnd, settled } from "../src/lib/linger.ts";

const states = (of: ReturnType<typeof held>) => drawn(of).map(({ id, state }) => `${id}:${state}`).join(" ");

describe("a list whose changes are seen", () => {
  it("is simply there when it is first drawn, and stays the same thing while nothing changes", () => {
    const first = held(["a", "b"]);
    expect(states(first)).toBe("a:there b:there");
    expect(moved(first, ["a", "b"], 100, 500, 150)).toBe(first);
    expect(nextEnd(first)).toBeNull();
    expect(settled(first, 1e6)).toBe(first);
  });

  it("marks what has come as new for a while", () => {
    const next = moved(held(["a"]), ["a", "b"], 100, 500, 150);
    expect(states(next)).toBe("a:there b:new");
    expect(nextEnd(next)).toBe(600);
    expect(settled(next, 599)).toBe(next);
    expect(states(settled(next, 600))).toBe("a:there b:there");
  });

  it("keeps what has left where it stood, for a shorter while", () => {
    const next = moved(held(["a", "b", "c"]), ["a", "c"], 100, 500, 150);
    expect(states(next)).toBe("a:there b:leaving c:there");
    expect(nextEnd(next)).toBe(250);
    expect(states(settled(next, 250))).toBe("a:there c:there");
  });

  it("keeps the order when several leave one after another", () => {
    let list = held(["0", "1", "2", "3"]);
    list = moved(list, ["0", "1", "2"], 0, 500, 150);
    list = moved(list, ["0", "1"], 50, 500, 150);
    list = moved(list, ["0"], 100, 500, 150);
    expect(states(list)).toBe("0:there 1:leaving 2:leaving 3:leaving");
    // Each has its own moment: the first to leave is the first to be dropped.
    expect(states(settled(list, 150))).toBe("0:there 1:leaving 2:leaving");
    expect(states(settled(list, 250))).toBe("0:there");
  });

  it("has someone back who returns while still seen going: once, and as new", () => {
    let list = moved(held(["a", "b"]), ["a"], 0, 500, 150);
    list = moved(list, ["a", "b"], 60, 500, 150);
    expect(states(list)).toBe("a:there b:new");
    expect(states(settled(list, 1000))).toBe("a:there b:there");
  });

  it("drops the mark of new from what leaves again", () => {
    let list = moved(held([]), ["a"], 0, 500, 150);
    list = moved(list, [], 100, 500, 150);
    expect(states(list)).toBe("a:leaving");
    expect(states(settled(list, 250))).toBe("");
  });

  it("puts one that comes in the place of another next to it while that one leaves", () => {
    const list = moved(held(["a", "+free"]), ["a", "b"], 0, 500, 150);
    expect(states(list)).toBe("a:there +free:leaving b:new");
  });
});
