import { transfers } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { upshot } from "../src/lib/upshot.ts";

// A dinner Alex paid: the others owe him their shares.
const dinner = transfers([
  { id: "alex", paid: 8415, owed: 2682 }, { id: "mila", paid: 0, owed: 2297 }, { id: "boris", paid: 0, owed: 2185 }, { id: "dan", paid: 0, owed: 1251 },
]);

describe("what a split comes to for one of its people", () => {
  it("says what comes back to the one who paid", () => {
    expect(upshot(dinner, "alex", "alex")).toEqual({ gives: [], back: 5733, tone: "plus" });
  });

  it("says whom the others owe, in the color of the user's own money", () => {
    // Alex looks at Dan's part: that money comes to him.
    expect(upshot(dinner, "dan", "alex")).toEqual({ gives: [{ to: "alex", amount: 1251 }], back: 0, tone: "plus" });
    // Dan looks at his own part: it goes from him.
    expect(upshot(dinner, "dan", "dan")).toEqual({ gives: [{ to: "alex", amount: 1251 }], back: 0, tone: "minus" });
    // Mila looks at Dan's part: none of it is hers.
    expect(upshot(dinner, "dan", "mila")).toEqual({ gives: [{ to: "alex", amount: 1251 }], back: 0, tone: "" });
    // And at Alex's: some of what comes back to him is from her.
    expect(upshot(dinner, "alex", "mila")).toEqual({ gives: [], back: 5733, tone: "minus" });
    expect(upshot(dinner, "alex", "nobody in it")).toEqual({ gives: [], back: 5733, tone: "" });
  });

  it("lists every payment of someone who owes two people", () => {
    // Two paid a bill of 90 that three share evenly: the third owes each of them.
    const two = transfers([{ id: "a", paid: 5000, owed: 3000 }, { id: "b", paid: 4000, owed: 3000 }, { id: "c", paid: 0, owed: 3000 }]);
    const { gives, back, tone } = upshot(two, "c", "b");
    expect(gives.map(({ to, amount }) => [to, amount]).sort()).toEqual([["a", 2000], ["b", 1000]]);
    expect([back, tone]).toEqual([0, "plus"]);
    expect(upshot(two, "a", "c")).toEqual({ gives: [], back: 2000, tone: "minus" });
  });

  it("has nothing to say about someone who paid exactly their share", () => {
    const even = transfers([{ id: "a", paid: 3000, owed: 3000 }, { id: "b", paid: 6000, owed: 3000 }, { id: "c", paid: 0, owed: 3000 }]);
    expect(upshot(even, "a", "a")).toEqual({ gives: [], back: 0, tone: "" });
    expect(upshot(even, "somebody else", "a")).toEqual({ gives: [], back: 0, tone: "" });
  });
});
