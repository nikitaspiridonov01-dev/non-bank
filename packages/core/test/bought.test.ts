import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dateOfReceipt, isBought, localDay } from "../src/bought.ts";

describe("when something was bought, as its receipt says", () => {
  it("is a day there is, with or without the time", () => {
    for (const good of ["2026-12-24", "2026-12-24T19:42", "2024-02-29", "2026-01-01T00:00", "2026-01-01T23:59"]) expect(isBought(good), good).toBe(true);
    for (const bad of [
      "", "2026-12-24 19:42", "2026-12-24T24:00", "2026-12-24T19:60", "2026-12-24T9:42", "2026-12-24T19:42Z", "2026-12-24T19:42:11", "2026-02-29", "2026-13-01",
      "2026-00-10", "2026-04-31", "26-12-24", "2026-12-24\n", "24.12.2026", null, undefined, 20261224, {}, ["2026-12-24"],
    ]) expect(isBought(bad), String(bad)).toBe(false);
  });
});

describe("the date of an expense that takes it from its receipt", () => {
  const before = process.env.TZ;
  beforeAll(() => void (process.env.TZ = "Europe/Belgrade"));
  afterAll(() => void (process.env.TZ = before));
  const at = (text: string) => Date.parse(text) / 1000;
  const now = at("2026-12-28T10:15:42+01:00");

  it("knows what day it is here, whatever day it is by the clock of the world", () => {
    expect(localDay(at("2026-12-28T00:10:00+01:00"))).toBe("2026-12-28");
    expect(localDay(at("2027-01-05T23:59:59+01:00"))).toBe("2027-01-05");
    expect(isBought(localDay(now))).toBe(true);
  });

  it("is that day and that time, by the clock of this device", () => {
    expect(dateOfReceipt("2026-12-24T19:42", now)).toBe(at("2026-12-24T19:42:00+01:00"));
    // In summer the clock there was another one.
    expect(dateOfReceipt("2026-07-04T19:42", now)).toBe(at("2026-07-04T19:42:00+02:00"));
  });

  it("keeps the hour it is where no time is printed", () => {
    expect(dateOfReceipt("2026-12-24", now)).toBe(at("2026-12-24T10:15:42+01:00"));
    expect(dateOfReceipt("2026-12-28", now)).toBe(now);
  });

  it("is never ahead: the expense would wait for its time to come", () => {
    expect(dateOfReceipt("2026-12-28T10:16", now)).toBe(now);
    expect(dateOfReceipt("2026-12-28T23:59", now)).toBe(now);
    expect(dateOfReceipt("2026-12-29", now)).toBe(now);
    expect(dateOfReceipt("2026-12-28T10:15", now)).toBe(at("2026-12-28T10:15:00+01:00"));
  });

  it("takes the end of a short month for what it is", () => {
    // Set a part at a time, the 31st of today would have made the 28th of February one of March.
    expect(dateOfReceipt("2026-02-28T12:00", at("2026-03-31T10:00:00+02:00"))).toBe(at("2026-02-28T12:00:00+01:00"));
  });
});
