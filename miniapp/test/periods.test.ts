import { describe, expect, it } from "vitest";
import { ALL_TIME, daysFrom, monthOf, periodsOf, within, yearOf } from "../src/lib/periods.ts";

/** That moment by the clock of this machine, in unix seconds: months and days are told by it, as on a phone. */
const at = (year: number, month: number, day: number, hour = 12, minute = 0, second = 0) => Math.floor(new Date(year, month - 1, day, hour, minute, second).getTime() / 1000);

describe("a stretch of time", () => {
  it("is a month from its first second to the first one of the next, whatever the year does there", () => {
    const december = monthOf(at(2026, 12, 31, 23, 59, 59));
    expect(december).toEqual({ id: "2026-12", kind: "month", from: at(2026, 12, 1, 0), to: at(2027, 1, 1, 0) });
    expect(within(december, at(2026, 12, 1, 0))).toBe(true);
    expect(within(december, at(2026, 12, 31, 23, 59, 59))).toBe(true);
    expect(within(december, at(2027, 1, 1, 0))).toBe(false);
    expect(within(december, at(2026, 11, 30, 23, 59, 59))).toBe(false);
    // A short one, in a year with one day more.
    expect(monthOf(at(2028, 2, 29))).toEqual({ id: "2028-02", kind: "month", from: at(2028, 2, 1, 0), to: at(2028, 3, 1, 0) });
  });

  it("is a year from its first second to the first one of the next", () => {
    const year = yearOf(at(2026, 7, 3));
    expect(year).toEqual({ id: "2026", kind: "year", from: at(2026, 1, 1, 0), to: at(2027, 1, 1, 0) });
    expect(within(year, at(2026, 12, 31, 23, 59, 59))).toBe(true);
    expect(within(year, at(2027, 1, 1, 0))).toBe(false);
  });

  it("is the days from one to another with both of them in it, whichever of the two is said first, and one day when it is said twice", () => {
    const days = daysFrom(at(2026, 12, 20, 18), at(2026, 12, 2, 9));
    expect(days).toEqual({ id: "2026-12-02..2026-12-20", kind: "days", from: at(2026, 12, 2, 0), to: at(2026, 12, 21, 0) });
    expect(daysFrom(at(2026, 12, 2, 9), at(2026, 12, 20, 18))).toEqual(days);
    expect(within(days, at(2026, 12, 2, 0))).toBe(true);
    expect(within(days, at(2026, 12, 20, 23, 59, 59))).toBe(true);
    expect(within(days, at(2026, 12, 21, 0))).toBe(false);
    expect(within(days, at(2026, 12, 1, 23, 59, 59))).toBe(false);
    const one = daysFrom(at(2026, 12, 31, 8), at(2026, 12, 31, 22));
    expect(one).toEqual({ id: "2026-12-31..2026-12-31", kind: "days", from: at(2026, 12, 31, 0), to: at(2027, 1, 1, 0) });
    // Over the end of a month and of a year.
    expect(daysFrom(at(2026, 12, 30), at(2027, 1, 2)).to).toBe(at(2027, 1, 3, 0));
  });

  it("is all of it without an end on either side", () => {
    expect(within(ALL_TIME, 0)).toBe(true);
    expect(within(ALL_TIME, at(2099, 1, 1))).toBe(true);
  });
});

describe("the stretches that are offered for what happened", () => {
  const now = at(2026, 12, 31);
  const ids = (dates: readonly number[], today = now) => periodsOf(dates, today).map(({ id }) => id);

  it("are none where there is nothing, or all of it was in one month: they would tell nothing apart", () => {
    expect(ids([])).toEqual([]);
    expect(ids([at(2026, 12, 3), at(2026, 12, 30), at(2026, 12, 1, 0)])).toEqual([]);
  });

  it("are the two latest months that have something, the newest first, and no year where there is only one", () => {
    expect(ids([at(2026, 12, 3), at(2026, 11, 30)])).toEqual(["2026-12", "2026-11"]);
    // A month in which nothing happened has no place: the ones offered are the ones with something in them.
    expect(ids([at(2026, 3, 1), at(2026, 12, 3), at(2026, 9, 9), at(2026, 9, 10)])).toEqual(["2026-12", "2026-09"]);
  });

  it("are every year that has something as well, once there are several of them", () => {
    expect(ids([at(2023, 5, 5), at(2025, 1, 1, 0), at(2026, 12, 3), at(2026, 11, 30)])).toEqual(["2026-12", "2026-11", "2026", "2025", "2023"]);
    // The two months may be of two years.
    expect(ids([at(2026, 12, 3), at(2027, 1, 2)], at(2027, 1, 15))).toEqual(["2027-01", "2026-12", "2027", "2026"]);
  });

  it("don't count what is still ahead", () => {
    expect(ids([at(2026, 12, 3), at(2027, 2, 1)])).toEqual([]);
    expect(ids([at(2026, 12, 3), at(2026, 10, 1), at(2027, 2, 1)])).toEqual(["2026-12", "2026-10"]);
  });

  it("are the same in whatever order things come, and each of them holds what made it", () => {
    const dates = [at(2026, 11, 30), at(2023, 5, 5), at(2026, 12, 3), at(2025, 1, 1, 0), at(2026, 12, 4)];
    const offered = periodsOf(dates, now);
    expect(offered.map(({ id }) => id)).toEqual(ids([...dates].sort((a, b) => a - b)));
    expect(offered.map((period) => dates.filter((date) => within(period, date)).length)).toEqual([2, 1, 3, 1, 1]);
    expect(offered.map(({ kind }) => kind)).toEqual(["month", "month", "year", "year", "year"]);
  });
});
