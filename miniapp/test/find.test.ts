import { describe, expect, it } from "vitest";
import { findable, finder, plain, sought } from "../src/lib/find.ts";

describe("looking something up by what is typed", () => {
  it("reads names without capitals and accents", () => {
    expect(plain("Đorđe Petrović")).toBe("dorde petrovic");
    expect(plain("Zoë  Müller")).toBe("zoe  muller");
    expect(plain("Łukasz Strauß")).toBe("lukasz strauss");
    expect(plain("Борис")).toBe("борис");
  });

  it("finds a name by any part of it, typed as it comes", () => {
    const found = finder(" petrovic ")!;
    expect([found("Đorđe Petrović"), found("Mila Petrov"), found("PETROVIĆ, ana")]).toEqual([true, false, true]);
    // Accents typed where the name has none find it as well.
    expect(finder("zoë")!("Zoe")).toBe(true);
  });

  it("wants every typed word, wherever it is", () => {
    const found = finder("ana pet")!;
    expect([found("Ana Petrović"), found("Petra Anastasova"), found("Ana Marić")]).toEqual([true, true, false]);
    // Several texts of one thing are looked through together: a title and its note.
    expect(finder("taxi airport")!("Taxi", "to the airport")).toBe(true);
    expect(finder("taxi train")!("Taxi", "to the airport")).toBe(false);
  });

  it("means everything when nothing is typed", () => {
    expect([finder(""), finder("   ")]).toEqual([null, null]);
  });

  it("finds the same in texts that were made ready beforehand", () => {
    const ready = findable("Taxi", "to the Áirport");
    expect(sought("airport taxi")!(ready)).toBe(true);
    expect(sought("train")!(ready)).toBe(false);
    expect(sought(" ")).toBe(null);
    // Two texts don't run into one word.
    expect(sought("taxito")!(ready)).toBe(false);
  });
});
