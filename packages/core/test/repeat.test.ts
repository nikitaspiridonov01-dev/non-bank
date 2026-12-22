import { describe, expect, it } from "vitest";
import { type RepeatRule, elapsed, isRepeatRule, nextOccurrence, upcoming } from "../src/index.ts";

const at = (y: number, m: number, d: number, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm);
const text = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ` +
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const next = (rule: RepeatRule, after: Date) => text(nextOccurrence(rule, after));

describe("nextOccurrence", () => {
  // 15 June 2024 is a Saturday.
  const now = at(2024, 6, 15, 10, 0);

  it("runs daily: today if the time is still ahead, else tomorrow", () => {
    expect(next({ every: "day", time: "09:30" }, now)).toBe("2024-06-16 09:30");
    expect(next({ every: "day", time: "14:00" }, now)).toBe("2024-06-15 14:00");
    expect(next({ every: "day", time: "10:00" }, now)).toBe("2024-06-16 10:00");
  });

  it("runs on chosen weekdays", () => {
    expect(next({ every: "week", days: [1, 3], time: "08:00" }, now)).toBe("2024-06-17 08:00");
    expect(next({ every: "week", days: [6], time: "09:00" }, now)).toBe("2024-06-22 09:00");
    expect(next({ every: "week", days: [6], time: "11:00" }, now)).toBe("2024-06-15 11:00");
    expect(next({ every: "week", days: [7], time: "00:00" }, now)).toBe("2024-06-16 00:00");
  });

  it("runs on chosen days of the month", () => {
    expect(next({ every: "month", days: [15, 1], time: "10:00" }, at(2024, 6, 15, 11))).toBe("2024-07-01 10:00");
    expect(next({ every: "month", days: [1, 15], time: "10:00" }, at(2024, 6, 2))).toBe("2024-06-15 10:00");
  });

  it("uses the last day of a month that is too short", () => {
    const rule: RepeatRule = { every: "month", days: [31], time: "09:00" };
    expect(upcoming(rule, at(2024, 1, 1), 5).map(text)).toEqual([
      "2024-01-31 09:00", "2024-02-29 09:00", "2024-03-31 09:00", "2024-04-30 09:00", "2024-05-31 09:00",
    ]);
  });

  it("doesn't fire twice when several days fall on the last one", () => {
    const rule: RepeatRule = { every: "month", days: [29, 30, 31], time: "09:00" };
    expect(upcoming(rule, at(2025, 2, 1), 3).map(text)).toEqual([
      "2025-02-28 09:00", "2025-03-29 09:00", "2025-03-30 09:00",
    ]);
  });

  it("runs yearly, leap day included", () => {
    expect(next({ every: "year", month: 12, day: 25, time: "12:00" }, now)).toBe("2024-12-25 12:00");
    expect(next({ every: "year", month: 1, day: 1, time: "12:00" }, now)).toBe("2025-01-01 12:00");
    expect(next({ every: "year", month: 2, day: 29, time: "12:00" }, now)).toBe("2025-02-28 12:00");
  });

  it("keeps the local time across daylight saving", () => {
    // Clocks go forward on 31 March 2024 and back on 27 October 2024.
    const rule: RepeatRule = { every: "day", time: "09:00" };
    const [before, after] = upcoming(rule, at(2024, 3, 29, 12), 2) as [Date, Date];
    expect([text(before), text(after)]).toEqual(["2024-03-30 09:00", "2024-03-31 09:00"]);
    expect((after.getTime() - before.getTime()) / 3_600_000).toBe(23);
  });
});

describe("elapsed", () => {
  const rule: RepeatRule = { every: "week", days: [1], time: "09:00" };

  it("lists what came due since the last visit", () => {
    expect(elapsed(rule, at(2024, 6, 1), at(2024, 6, 17, 9, 0)).map(text)).toEqual([
      "2024-06-03 09:00", "2024-06-10 09:00", "2024-06-17 09:00",
    ]);
    expect(elapsed(rule, at(2024, 6, 17, 9), at(2024, 6, 24, 8, 59))).toEqual([]);
  });

  it("keeps the latest when far too many came due", () => {
    const all = elapsed({ every: "day", time: "09:00" }, at(2020, 1, 1), at(2024, 1, 1), 10);
    expect(all).toHaveLength(10);
    expect(text(all[9]!)).toBe("2023-12-31 09:00");
  });
});

describe("isRepeatRule", () => {
  it("accepts complete rules only", () => {
    expect(isRepeatRule({ every: "day", time: "23:59" })).toBe(true);
    expect(isRepeatRule({ every: "week", days: [1, 7], time: "00:00" })).toBe(true);
    expect(isRepeatRule({ every: "month", days: [31], time: "08:05" })).toBe(true);
    expect(isRepeatRule({ every: "year", month: 2, day: 29, time: "08:05" })).toBe(true);
    for (const bad of [
      null, "day", {}, { every: "day" }, { every: "day", time: "24:00" }, { every: "day", time: "9:00" },
      { every: "week", days: [], time: "09:00" }, { every: "week", days: [8], time: "09:00" },
      { every: "month", days: [0], time: "09:00" }, { every: "year", month: 13, day: 1, time: "09:00" },
      { every: "hour", time: "09:00" },
    ]) expect(isRepeatRule(bad)).toBe(false);
  });
});
