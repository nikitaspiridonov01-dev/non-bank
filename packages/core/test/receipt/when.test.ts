import { describe, expect, it } from "vitest";
import { boughtOf } from "../../src/receipt/index.ts";

const TODAY = "2026-12-28";
const read = (text: string | null, today = TODAY) => boughtOf(text, today);

describe("the date read off a receipt", () => {
  it("is taken as it was asked for, with the time or without", () => {
    expect(read("2026-12-24 19:42")).toBe("2026-12-24T19:42");
    expect(read("2026-12-24")).toBe("2026-12-24");
    expect(read("2026-12-28 09:05")).toBe("2026-12-28T09:05");
  });

  it("is taken in the other ways a model may write it", () => {
    for (const same of ["2026-12-24T19:42", "2026-12-24T19:42:11", "2026-12-24, 19:42", "2026/12/24 19:42", "24.12.2026. 19:42:11", "24/12/2026 19:42", "24. 12. 2026. 19:42", "24.12.26 19:42", "0026-12-24 19:42", "2026-12-24 7:42 PM", "2026-12-24 07:42pm"]) {
      expect(read(same), same).toBe("2026-12-24T19:42");
    }
    expect(read("2026-12-24 12:10 AM")).toBe("2026-12-24T00:10");
    expect(read("2026-12-24 12:10 PM")).toBe("2026-12-24T12:10");
    expect(read("2026-2-4 7:05", "2026-02-05")).toBe("2026-02-04T07:05");
  });

  it("is nothing where nothing was read", () => {
    for (const none of [null, "", "null", "N/A", "unknown", "19:42", "24.12", "2026-12", "YYYY-MM-DD", "2026-00-00", "2026-02-30"]) expect(read(none), String(none)).toBeNull();
  });

  it("has no time where the time makes no sense, and none where a model wrote midnight for want of one", () => {
    for (const odd of ["2026-12-24 25:10", "2026-12-24 19:75", "2026-12-24T00:00:00", "2026-12-24 00:00", "2026-12-24 at noon"]) expect(read(odd), odd).toBe("2026-12-24");
  });

  it("can't be a day that hasn't come, with one more for a shop where it is tomorrow already", () => {
    expect(read("2026-12-29 00:20")).toBe("2026-12-29T00:20");
    expect(read("2026-12-30")).toBeNull();
    expect(read("2028-01-15")).toBeNull();
  });

  it("can't be older than what people keep", () => {
    expect(read("2019-03-02")).toBe("2019-03-02");
    expect(read("2016-03-02")).toBeNull();
    expect(read("1998-12-24")).toBeNull();
  });
});

describe("the day and the month, or the year, in each other's place", () => {
  it("are put right where the day read hasn't come yet or doesn't exist", () => {
    // The fifth of December, read as the twelfth of May of the year to come: too far ahead to be a shop's clock.
    expect(read("2027-05-12", "2027-01-10")).toBeNull();
    expect(read("2026-12-05 08:30", "2026-05-14")).toBe("2026-05-12T08:30");
    expect(read("2026-24-12")).toBe("2026-12-24");
    // The twenty-sixth of December of 2024, or the twenty-fourth of 2026: "24.12.26" on the paper.
    expect(read("2027-12-26", "2026-12-28")).toBe("2026-12-27");
  });

  it("are put right where it was long ago, and another order makes a day of this week", () => {
    expect(read("2026-05-12 18:00", "2026-12-05")).toBe("2026-12-05T18:00");
    expect(read("2024-12-26 19:42")).toBe("2026-12-24T19:42");
  });

  it("are left alone where the day read may well be right", () => {
    // A day of last week that would make one of today the other way round.
    expect(read("2026-12-11", "2026-12-20")).toBe("2026-12-11");
    expect(read("2026-11-12", "2026-12-12")).toBe("2026-11-12");
    // Half a year ago, and no other order comes near today.
    expect(read("2026-06-03")).toBe("2026-06-03");
    expect(read("2026-03-06", "2026-06-20")).toBe("2026-03-06");
  });
});
