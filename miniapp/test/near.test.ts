import { describe, expect, it } from "vitest";
import { BETWEEN, HEAD, ROW, byDay, near } from "../src/lib/near.ts";

/** How tall a list with these groups is. */
const height = (counts: readonly number[], named = true) => counts.reduce((sum, count) => sum + (named ? HEAD : 0) + count * ROW, 0) + Math.max(0, counts.length - 1) * BETWEEN;
/** What of it is drawn, as a height: with the room kept over and under it that is the whole list, always. */
const drawn = (counts: readonly number[], { parts, before, after }: ReturnType<typeof near>, named = true) => (parts.length === 0 ? before + after
  : before + after + height(parts.map(({ group }) => counts[group]!), named));

describe("what of a long list is near what is seen", () => {
  const counts = [2, 1, 30, 4, 1];

  it("is all of it where all of it is seen", () => {
    expect(near(counts, true, -100, 1e6)).toEqual({ parts: counts.map((count, group) => ({ group, from: 0, to: count })), before: 0, after: 0 });
    expect(near([], true, 0, 800)).toEqual({ parts: [], before: 0, after: 0 });
  });

  it("is only the rows in reach, and of a long day only a part", () => {
    const long = height([2, 1]) + BETWEEN + HEAD;
    const { parts } = near(counts, true, long + 10 * ROW, long + 14 * ROW);
    expect(parts).toEqual([{ group: 2, from: 10, to: 14 }]);
    // A row that is seen in part is there.
    expect(near(counts, true, long + 10 * ROW - 1, long + 14 * ROW + 1).parts).toEqual([{ group: 2, from: 9, to: 15 }]);
  });

  it("never changes how tall the list is, wherever one looks at it", () => {
    for (const named of [true, false]) {
      for (let from = -500; from < height(counts, named) + 500; from += 61) {
        expect(drawn(counts, near(counts, named, from, from + 700), named), `${from}`).toBe(height(counts, named));
      }
    }
  });

  it("keeps its room when all of it is out of sight, over the view or under it", () => {
    expect(near(counts, true, 1e5, 1e5 + 800)).toEqual({ parts: [], before: height(counts), after: 0 });
    expect(near(counts, true, -2000, -1200)).toEqual({ parts: [], before: height(counts), after: 0 });
  });
});

describe("things under the days they happened on", () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime() / 1000;
  it("keeps their order, and a day begins and ends at midnight where the phone is", () => {
    const items = [at(24, 23, 59), at(24, 0), at(23, 23, 59), at(20, 12), at(20, 11)].map((date) => ({ date }));
    expect(byDay(items, ({ date }) => date).map(({ items: those }) => those.length)).toEqual([2, 1, 2]);
    expect(byDay([], () => 0)).toEqual([]);
  });

  it("tells days apart that are a year apart, and names each only once", () => {
    const items = [new Date(2026, 11, 24, 10), new Date(2025, 11, 24, 10)].map((date) => ({ date: date.getTime() / 1000 }));
    const days = byDay(items, ({ date }) => date);
    expect(days).toHaveLength(2);
    expect(new Set(days.map(({ id }) => id)).size).toBe(2);
  });
});
