import { describe, expect, it } from "vitest";
import { isAhead, madeByPlan, moreMoments, onDay, planFor, planNext } from "../src/lib/plan.ts";

// Tuesday, 22 December 2026, a quarter past three in the afternoon.
const at = (month: number, day: number, hour = 12, minute = 0, year = 2026) => Math.floor(new Date(year, month - 1, day, hour, minute).getTime() / 1000);
const NOW = at(12, 22, 15, 15);
const monthly = (day: number) => ({ every: "month", days: [day], time: "10:00" }) as const;
const weekly = (day: number) => ({ every: "week", days: [day], time: "10:00" }) as const;
const daily = { every: "day", time: "10:00" } as const;

describe("what saving a split comes to", () => {
  it("is the split itself, at once, when its day has come and it does not repeat", () => {
    expect(planFor(null, null, NOW)).toEqual({ first: true, at: [] });
    expect(planFor(at(12, 22, 9), null, NOW)).toEqual({ first: true, at: [] });
    expect(planFor(at(12, 22, 23, 59), null, NOW)).toEqual({ first: true, at: [] });
    expect(planFor(at(11, 3), null, NOW)).toEqual({ first: true, at: [] });
  });

  it("is nothing now and one split on its day, when the day is ahead", () => {
    // At ten in the morning of that day, whatever the time of day it was planned at.
    expect(planFor(at(12, 23, 0, 0), null, NOW)).toEqual({ first: false, at: [at(12, 23, 10)] });
    expect(planFor(at(12, 25, 23, 30), null, NOW)).toEqual({ first: false, at: [at(12, 25, 10)] });
    expect(planFor(at(3, 1, 12, 0, 2027), null, NOW)).toEqual({ first: false, at: [at(3, 1, 10, 0, 2027)] });
  });

  it("is this one now and the next ones by themselves, when it repeats from today", () => {
    const month = planFor(null, monthly(22), NOW);
    expect([month.first, month.at.length, month.at[0], month.at[1]]).toEqual([true, 18, at(1, 22, 10, 0, 2027), at(2, 22, 10, 0, 2027)]);
    // Not again today, also when ten o'clock is still to come.
    const early = at(12, 22, 8);
    expect(planFor(null, daily, early).at[0]).toBe(at(12, 23, 10));
    expect(planFor(early, weekly(2), early).at[0]).toBe(at(12, 29, 10));
  });

  it("never makes up for moments gone by: a rule on an old expense starts with its next day", () => {
    // The rent of the first of November, written down now: December's is not added, January's is.
    const rent = planFor(at(11, 1), monthly(1), NOW);
    expect([rent.first, rent.at[0]]).toEqual([true, at(1, 1, 10, 0, 2027)]);
    // Yesterday's, daily: today's ten o'clock is gone, so tomorrow; before ten it would still be today.
    expect(planFor(at(12, 21), daily, NOW).at[0]).toBe(at(12, 23, 10));
    expect(planFor(at(12, 21), daily, at(12, 22, 8)).at[0]).toBe(at(12, 22, 10));
  });

  it("is nothing now and the first on its day, when it repeats from a day ahead", () => {
    const rent = planFor(at(1, 1, 18, 0, 2027), monthly(1), NOW);
    expect([rent.first, rent.at.length, rent.at[0], rent.at[1]]).toEqual([false, 18, at(1, 1, 10, 0, 2027), at(2, 1, 10, 0, 2027)]);
    // Tomorrow, every day: tomorrow is the first.
    expect(planFor(at(12, 23, 1), daily, NOW).at[0]).toBe(at(12, 23, 10));
    // The 31st in a month that has none is its last day.
    expect(planFor(at(1, 31, 12, 0, 2027), monthly(31), NOW).at.slice(0, 3)).toEqual([at(1, 31, 10, 0, 2027), at(2, 28, 10, 0, 2027), at(3, 31, 10, 0, 2027)]);
  });

  it("comes at ten in the morning of its day, whatever the hour it was planned at", () => {
    expect([onDay(at(12, 25, 23, 30)), onDay(at(12, 25, 0, 0)), onDay(at(12, 25, 10))]).toEqual([at(12, 25, 10), at(12, 25, 10), at(12, 25, 10)]);
  });

  it("tells a day ahead from today by the day, not by the hour", () => {
    expect([isAhead(null, NOW), isAhead(at(12, 22, 23, 59), NOW), isAhead(at(12, 23, 0, 0), NOW), isAhead(at(12, 21), NOW)]).toEqual([false, false, true, false]);
  });
});

describe("a split that a plan has made", () => {
  it("is known by its id, and nothing else is taken for one", () => {
    expect([madeByPlan("rentplan1234-t5k2w"), madeByPlan("Ab12Cd34Ef56-0a1b2c3d")]).toEqual([true, true]);
    // A split saved by hand, one that came from the iPhone app, and ids that only look alike.
    expect([madeByPlan("dinner0000000001"), madeByPlan("0A1B2C3D-0000-4000-8000-00000000FFFF"), madeByPlan("short-t5k2w"), madeByPlan("rentplan1234-T5K2W")])
      .toEqual([false, false, false, false]);
  });
});

describe("a plan that repeats", () => {
  it("gets more moments when half of them are used up, and not before", () => {
    const fresh = planFor(null, monthly(22), NOW).at;
    const plan = { rule: monthly(22), last: fresh[fresh.length - 1]! };
    expect(moreMoments(plan, NOW)).toBeNull();
    expect(moreMoments(plan, at(8, 1, 12, 0, 2027))).toBeNull();
    const later = moreMoments(plan, at(11, 1, 12, 0, 2027));
    expect([later?.length, later?.[0]]).toEqual([18, at(11, 22, 10, 0, 2027)]);
    // One whose moments have run out gets them at the first visit; one that is for a single day never does.
    expect(moreMoments({ rule: daily, last: 0 }, NOW)?.[0]).toBe(at(12, 23, 10));
    expect(moreMoments({ rule: null, last: at(12, 25, 10) }, NOW)).toBeNull();
  });

  it("comes next when the server says, or on the next day of its rule when the moments have run out", () => {
    expect(planNext({ rule: monthly(1), next: at(1, 1, 10, 0, 2027) }, NOW)).toBe(at(1, 1, 10, 0, 2027));
    expect(planNext({ rule: monthly(1), next: 0 }, NOW)).toBe(at(1, 1, 10, 0, 2027));
    expect(planNext({ rule: null, next: 0 }, NOW)).toBe(NOW);
  });
});
