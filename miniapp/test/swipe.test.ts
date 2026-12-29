import { describe, expect, it } from "vitest";
import { along, dim, dismissed, DOWN_FAR, downwards, gives, held, intent, leaves, pale, pulledDown, pulls, remember, sideways, speed, thrownMs, turns } from "../src/lib/swipe.ts";

describe("what a finger means", () => {
  it("waits until the finger has gone somewhere", () => {
    expect(intent(3, 2, false)).toBe("wait");
    expect(intent(7, 6, false)).toBe("wait");
    expect(intent(3, 1, true)).toBe("wait");
  });

  it("goes back when the finger goes clearly to the right", () => {
    expect(intent(14, 2, false)).toBe("back");
    expect(intent(20, 10, false)).toBe("back");
  });

  it("leaves a list to scroll: up, down and slanted is not back", () => {
    expect(intent(2, 14, false)).toBe("other");
    expect(intent(10, 10, false)).toBe("other");
    expect(intent(12, 9, false)).toBe("other");
  });

  it("never goes back to the left", () => {
    expect(intent(-14, 0, false)).toBe("other");
    expect(intent(-6, 1, true)).toBe("other");
  });

  it("from the edge takes less: a short and slanted pull is enough", () => {
    expect(intent(5, 2, true)).toBe("back");
    expect(intent(10, 9, true)).toBe("back");
    expect(intent(5, 9, true)).toBe("other");
  });
});

describe("letting a screen go", () => {
  it("leaves when pulled a third of the way", () => {
    expect(leaves(150, 0, 390)).toBe(true);
    expect(leaves(130, 0, 390)).toBe(false);
    // A narrow phone needs less.
    expect(leaves(120, 0, 320)).toBe(true);
  });

  it("leaves when flicked, even a short way", () => {
    expect(leaves(40, 700, 390)).toBe(true);
    expect(leaves(40, 300, 390)).toBe(false);
  });

  it("stays after a touch that hardly moved, however fast", () => {
    expect(leaves(12, 900, 390)).toBe(false);
  });

  it("stays when the finger went back before it let go", () => {
    expect(leaves(200, -400, 390)).toBe(false);
    expect(leaves(200, -100, 390)).toBe(true);
  });
});

describe("a sheet under a finger", () => {
  it("is pulled by a finger that goes down, and before the phone would scroll what is under it", () => {
    expect(pulls(0, 3)).toBe("wait");
    expect(pulls(1, 5)).toBe("pull");
    expect(pulls(4, 6)).toBe("pull");
  });

  it("is left alone by one that goes up or sideways", () => {
    expect(pulls(0, -5)).toBe("other");
    expect(pulls(6, 4)).toBe("other");
    expect(pulls(-6, 6)).toBe("other");
  });

  it("goes when it was pulled a third of it down, and a low one sooner", () => {
    expect(dismissed(130, 0, 600)).toBe(true);
    expect(dismissed(110, 0, 600)).toBe(false);
    expect(dismissed(90, 0, 240)).toBe(true);
  });

  it("goes with a quick finger that hardly pulled it, and not with a slow one", () => {
    expect(dismissed(40, 900, 600)).toBe(true);
    expect(dismissed(60, 350, 600)).toBe(true);
    expect(dismissed(40, 200, 600)).toBe(false);
  });

  it("stays after a touch that slipped, however fast, and with a finger on its way up again", () => {
    expect(dismissed(9, 2000, 600)).toBe(false);
    expect(dismissed(300, -400, 600)).toBe(false);
  });
});

describe("what a finger has let go of", () => {
  it("goes on as fast as the finger went", () => {
    // The curve sets off two and a quarter times as fast as it goes on the whole.
    const ms = thrownMs(200, 1800);
    expect((2.25 * 200) / (ms / 1000)).toBeCloseTo(1800, -1);
  });

  it("is there in a moment, whether it was thrown hard or only let go", () => {
    expect(thrownMs(400, 9000)).toBe(200);
    expect(thrownMs(400, 0)).toBe(340);
    // To the left and up as well as to the right and down.
    expect(thrownMs(-200, -1800)).toBe(thrownMs(200, 1800));
  });
});

describe("how fast the finger goes", () => {
  it("is measured over the last moment", () => {
    const trail: { x: number; t: number }[] = [];
    for (let i = 0; i <= 20; i++) remember(trail, i * 8, i * 16);
    // 8 pixels every 16 ms.
    expect(speed(trail, 320)).toBeCloseTo(500, 0);
    expect(trail.length).toBeLessThan(9);
  });

  it("is nothing for a finger that stopped before it left", () => {
    const trail: { x: number; t: number }[] = [];
    for (let i = 0; i <= 10; i++) remember(trail, i * 10, i * 16);
    expect(speed(trail, 160 + 300)).toBe(0);
  });

  it("is nothing without two places to compare", () => {
    expect(speed([], 0)).toBe(0);
    expect(speed([{ x: 5, t: 1 }], 2)).toBe(0);
  });

  it("is below zero for a finger going back", () => {
    const trail: { x: number; t: number }[] = [];
    for (let i = 0; i <= 5; i++) remember(trail, 200 - i * 10, i * 16);
    expect(speed(trail, 80)).toBeLessThan(-400);
  });
});

describe("what lies under a screen", () => {
  it("is darker the further aside it is", () => {
    expect(dim(-22)).toBeCloseTo(0.12);
    expect(dim(-11)).toBeCloseTo(0.06);
    expect(dim(-60)).toBeCloseTo(0.12);
    expect(dim(0)).toBe(0);
    expect(dim(100)).toBe(0);
  });

  it("gets pale where it is a step under the next one, but not where it waits beside it", () => {
    expect(pale(-26, -26)).toBeCloseTo(0.6);
    expect(pale(-13, -26)).toBeCloseTo(0.3);
    expect(pale(0, -26)).toBe(0);
    expect(pale(100, -26)).toBe(0);
    expect([pale(-100, -100), pale(-26, -100)]).toEqual([0, 0]);
  });
});

describe("a row of slides under a finger", () => {
  it("is turned by a finger that goes sideways, not by one that scrolls the page", () => {
    expect(sideways(10, 3)).toBe(true);
    expect(sideways(-10, 3)).toBe(true);
    expect(sideways(6, 8)).toBe(false);
    expect(sideways(10, 9)).toBe(false);
  });

  it("moves on by one slide when let go a quarter of the way", () => {
    expect(turns(-100, 0, 344)).toBe(1);
    expect(turns(100, 0, 344)).toBe(-1);
    expect(turns(-60, 0, 344)).toBe(0);
    expect(turns(0, 900, 344)).toBe(0);
  });

  it("moves on after a flick, even a short one", () => {
    expect(turns(-30, -600, 344)).toBe(1);
    expect(turns(30, 600, 344)).toBe(-1);
    expect(turns(-8, -900, 344)).toBe(0);
  });

  it("never moves by more than one, however far the finger went", () => {
    expect(turns(-900, -2000, 344)).toBe(1);
  });

  it("stays when the finger went back before it let go", () => {
    expect(turns(-200, 400, 344)).toBe(0);
    expect(turns(200, -400, 344)).toBe(0);
    expect(turns(-200, 100, 344)).toBe(1);
  });

  it("gives only a little past its first and its last slide", () => {
    // Five slides 344 apart: the last one stands at -1376.
    expect(held(-300, -1376)).toBe(-300);
    expect(held(100, -1376)).toBe(30);
    expect(held(-1476, -1376)).toBe(-1406);
    expect(held(0, -1376)).toBe(0);
  });
});

describe("a finger held on the dots of a row of slides", () => {
  it("is at the next slide halfway to it, and one further for every step", () => {
    expect(along(1, 0, 6)).toEqual({ at: 1, over: 0 });
    expect(along(1, 11, 6).at).toBe(1);
    expect(along(1, 13, 6).at).toBe(2);
    expect(along(1, 24 * 3, 6)).toEqual({ at: 4, over: 0 });
    expect(along(4, -24 * 4, 6)).toEqual({ at: 0, over: 0 });
  });

  it("stops at either end, and says how far past it the finger went", () => {
    expect(along(4, 24 * 3, 6)).toEqual({ at: 5, over: 48 });
    expect(along(1, -24 * 4, 6)).toEqual({ at: 0, over: -72 });
  });

  it("so the way back answers at once, wherever the finger turns around", () => {
    // The finger came down at 100 on the second slide of six, and has gone far past the last one.
    let x = 100;
    const at = (finger: number) => {
      const { at, over } = along(1, finger - x, 6);
      x += over;
      return at;
    };
    expect(at(400)).toBe(5);
    expect(at(385)).toBe(4);
    expect(at(360)).toBe(3);
  });
});

describe("a finger going down the screen", () => {
  it("goes down when that is clearly where it goes", () => {
    expect(downwards(3, 20)).toBe(true);
    expect(downwards(-10, 20)).toBe(true);
    expect(downwards(14, 20)).toBe(false);
    expect(downwards(0, -20)).toBe(false);
  });

  it("has pulled far enough a good way down, or with a flick, unless it went up again", () => {
    expect(pulledDown(DOWN_FAR + 1, 0)).toBe(true);
    expect(pulledDown(DOWN_FAR - 6, 0)).toBe(false);
    expect(pulledDown(30, 700)).toBe(true);
    expect(pulledDown(10, 900)).toBe(false);
    expect(pulledDown(120, -400)).toBe(false);
  });

  it("takes along what it pulls less and less, and never further than it gives", () => {
    const steps = [0, 20, 40, 80, 400].map((by) => gives(by, 10));
    expect(steps[0]).toBe(0);
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    expect(steps[2]! - steps[1]!).toBeLessThan(steps[1]! - steps[0]!);
    expect(steps.at(-1)!).toBeLessThanOrEqual(10);
    expect(gives(-30, 10)).toBe(0);
  });
});
