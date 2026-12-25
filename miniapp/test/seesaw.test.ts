import { describe, expect, it } from "vitest";
import { type Rider, seated, sides, tag } from "../src/lib/seesaw.ts";

const rider = (id: string, amount: number, about = false): Rider => ({ id, name: id, amount, about });
const names = (seats: ReturnType<typeof seated>) => seats.map(({ rider, rest }) => (rider ? rider.id : rest.map(({ id }) => id)));

describe("who sits where on the seesaw", () => {
  it("seats the heaviest at the end, whichever way the debt goes", () => {
    expect(names(seated([rider("a", 500), rider("b", 9000), rider("c", 2000)]))).toEqual(["b", "c", "a"]);
    expect(names(seated([rider("a", -500), rider("b", -9000)]))).toEqual(["b", "a"]);
    expect(names(seated([]))).toEqual([]);
  });

  it("keeps those of the same weight in the order they came in", () => {
    expect(names(seated([rider("a", 100), rider("b", 100), rider("c", 100)]))).toEqual(["a", "b", "c"]);
  });

  it("gives the last seat to everyone there is no seat for, so nobody is left out", () => {
    const four = [rider("a", 400), rider("b", 300), rider("c", 200), rider("d", 100)];
    expect(names(seated(four))).toEqual(["a", "b", ["c", "d"]]);
    expect(names(seated([...four, rider("e", 250)]))).toEqual(["a", "b", ["e", "c", "d"]]);
    // As many as there are seats sit one by one.
    expect(names(seated(four.slice(0, 3)))).toEqual(["a", "b", "c"]);
    expect(names(seated(four, 2))).toEqual(["a", ["b", "c", "d"]]);
  });
});

describe("what the sides of the seesaw come to", () => {
  it("says it only when there are both: one side alone is the total of the page", () => {
    expect(sides([rider("a", 500), rider("b", 300)])).toBeNull();
    expect(sides([rider("a", -500)])).toBeNull();
    expect(sides([])).toBeNull();
  });

  it("adds up each side apart, and they differ by the total", () => {
    const riders = [rider("a", 7577), rider("b", 3331), rider("c", -2634), rider("d", -1500)];
    const both = sides(riders)!;
    expect([both.owed.amount, both.owe.amount]).toEqual([10908, 4134]);
    expect(both.owed.amount - both.owe.amount).toBe(riders.reduce((sum, { amount }) => sum + amount, 0));
  });

  it("is about that much only on the side where something was turned into the main currency", () => {
    const both = sides([rider("a", 7577), rider("b", -2634, true), rider("c", -1500)])!;
    expect([both.owed.about, both.owe.about]).toEqual([false, true]);
  });
});

describe("the tag over a cat", () => {
  it("is the name while it is short, and the first word of a longer one", () => {
    expect(tag("Mila")).toBe("Mila");
    expect(tag("M Ml")).toBe("M Ml");
    expect(tag("Ann Lee")).toBe("Ann Lee");
    expect(tag("Alexander Hamilton")).toBe("Alexander");
    expect(tag("Maximiliana")).toBe("Maximiliana");
    expect(tag("  Anna   Maria  ")).toBe("Anna");
  });
});
