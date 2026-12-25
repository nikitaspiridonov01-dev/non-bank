import { describe, expect, it } from "vitest";
import { atHand } from "../src/lib/friends.ts";

const ids = (letters: string) => letters.split("");

describe("the friends the first page lists", () => {
  it("are all of them while they fit in five rows, those with a debt first", () => {
    expect(atHand(ids("ab"), ids("cde"))).toEqual({ open: ids("ab"), settled: ids("cde"), rest: [] });
    expect(atHand([], [])).toEqual({ open: [], settled: [], rest: [] });
  });

  it("are only those with a debt once there are more: nobody with nothing owed takes a row", () => {
    expect(atHand(ids("ab"), ids("cdef"))).toEqual({ open: ids("ab"), settled: [], rest: ids("cdef") });
    // Nobody owes anything: the page of everyone is all there is to show.
    expect(atHand([], ids("abcdef"))).toEqual({ open: [], settled: [], rest: ids("abcdef") });
  });

  it("are the five largest debts when there are more debts than rows", () => {
    expect(atHand(ids("abcdefg"), ids("xy"))).toEqual({ open: ids("abcde"), settled: [], rest: ids("fgxy") });
  });

  it("keep a row for someone added a moment ago, debt or not", () => {
    expect(atHand(ids("ab"), ids("cdefz"), ["z"])).toEqual({ open: ids("ab"), settled: ["z"], rest: ids("cdef") });
    // While everyone fits there is nothing to keep apart.
    expect(atHand(ids("ab"), ids("cz"), ["z"])).toEqual({ open: ids("ab"), settled: ids("cz"), rest: [] });
  });
});
