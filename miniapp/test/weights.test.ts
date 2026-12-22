import { checkSplit } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { type Draft, draftLeft, draftProblem, draftShares, toSplit, withPeople } from "../src/lib/draft.ts";
import { typedPercent } from "../src/lib/typed.ts";
import {
  type Weights, onePart, partsOf, percentOf, pressPercent, typingPercent, weighted, weightsLeft, weightsUnset,
} from "../src/lib/weights.ts";

const people = ["me", "ana", "bo"];
const percent = (of: Record<string, string>): Weights => ({ unit: "percent", of });
const parts = (of: Record<string, string>): Weights => ({ unit: "parts", of });
const amounts = (weights: Weights, total: number, who = people) => Object.fromEntries(weighted(weights, who, total));
const draft = (changes: Partial<Draft> = {}): Draft => ({
  title: "Rent", emoji: "🏠", category: "home", note: "", currency: "EUR", date: 1000, mode: "amounts", total: "120",
  people, owed: {}, paid: "me", lines: [], ...changes,
});

describe("shares as percent", () => {
  it("are read in hundredths, so that a third and a half of a percent stay exact", () => {
    expect([percentOf("40"), percentOf("12.5"), percentOf("33.33"), percentOf("0.01"), percentOf(""), percentOf(undefined), percentOf("7.")]).toEqual([4000, 1250, 3333, 1, 0, 0, 700]);
    // The way back gives the text that types it.
    expect([typingPercent(4000), typingPercent(1250), typingPercent(3333), typingPercent(1), typingPercent(0), typingPercent(10_000)]).toEqual(["40", "12.5", "33.33", "0.01", "", "100"]);
    // No sum of typed percents drifts away from a hundred by the arithmetic of fractions.
    expect(weightsLeft(percent({ me: "33.33", ana: "33.33", bo: "33.34" }), people)).toBe(0);
    expect(weightsLeft(percent({ me: "0.1", ana: "0.2", bo: "99.7" }), people)).toBe(0);
  });

  it("make amounts that add up to the total to the cent", () => {
    expect(amounts(percent({ me: "40", ana: "60" }), 12_000)).toEqual({ me: 4800, ana: 7200, bo: 0 });
    // €100 in thirds: the cent that is over goes where the percent is larger.
    expect(amounts(percent({ me: "33.33", ana: "33.33", bo: "33.34" }), 10_000)).toEqual({ me: 3333, ana: 3333, bo: 3334 });
    // An amount that doesn't divide: nothing is lost and nothing is made up.
    for (const total of [1, 7, 99, 101, 9999, 123_457]) {
      const each = weighted(percent({ me: "12.5", ana: "37.5", bo: "50" }), people, total);
      expect([...each.values()].reduce((a, b) => a + b, 0)).toBe(total);
    }
    // A currency without cents.
    expect(amounts(percent({ me: "50", ana: "25", bo: "25" }), 1001)).toEqual({ me: 501, ana: 250, bo: 250 });
  });

  it("say what is missing or too much, and show what each percent comes to meanwhile", () => {
    const short = percent({ me: "40", ana: "25" });
    expect(weightsLeft(short, people)).toBe(3500);
    expect(amounts(short, 12_000)).toEqual({ me: 4800, ana: 3000, bo: 0 });
    const much = percent({ me: "70", ana: "45" });
    expect(weightsLeft(much, people)).toBe(-1500);
    expect(amounts(much, 12_000)).toEqual({ me: 8400, ana: 5400, bo: 0 });
    expect([weightsUnset(percent({}), people), weightsUnset(percent({ me: "0", ana: "" }), people), weightsUnset(short, people)]).toEqual([true, true, false]);
  });

  it("are typed with two decimals at most and never above a hundred", () => {
    const type = (keys: string) => [...keys].reduce((text, key) => pressPercent(text, key === "<" ? "back" : (key as "1")), "");
    expect([type("40"), type("12.5"), type("33.333"), type("100"), type("101"), type("1000"), type("100.5"), type("99.99")]).toEqual(["40", "12.5", "33.33", "100", "10", "100", "100.", "99.99"]);
    expect([type("."), type("05"), type("0.0.5"), type("12<"), type("<"), type("1..2")]).toEqual(["0.", "5", "0.05", "1", "", "1.2"]);
  });

  it("are written the way the language writes a percent, also halfway through typing", () => {
    expect([typedPercent("40", "en"), typedPercent("12.5", "en"), typedPercent("12.", "en"), typedPercent("0", "en"), typedPercent("100", "en"), typedPercent("0.05", "en")])
      .toEqual(["40%", "12.5%", "12.%", "0%", "100%", "0.05%"]);
    // German puts a comma in the number and a space before the sign.
    expect(typedPercent("12.5", "de").replace(/\s/g, " ")).toBe("12,5 %");
  });
});

describe("shares as parts", () => {
  it("are whole numbers, and one for whoever was not given any", () => {
    expect([partsOf(undefined), partsOf("2"), partsOf("0"), partsOf(""), partsOf("2.9"), partsOf("-3"), partsOf("500")]).toEqual([1, 2, 0, 0, 2, 0, 99]);
  });

  it("divide the total by their number", () => {
    // A couple counts for two.
    expect(amounts(parts({ me: "2", ana: "1", bo: "1" }), 12_000)).toEqual({ me: 6000, ana: 3000, bo: 3000 });
    expect(onePart(parts({ me: "2", ana: "1", bo: "1" }), people, 12_000)).toEqual({ amount: 3000, exact: true });
    // Untouched, it is an even split.
    expect(amounts(parts({}), 10_000)).toEqual({ me: 3334, ana: 3333, bo: 3333 });
    expect(onePart(parts({}), people, 10_000)).toEqual({ amount: 3333, exact: false });
    // Someone with no part pays nothing.
    expect(amounts(parts({ me: "0", ana: "3", bo: "1" }), 10_000)).toEqual({ me: 0, ana: 7500, bo: 2500 });
    for (const total of [1, 7, 99, 101, 9999]) {
      const each = weighted(parts({ me: "5", ana: "2", bo: "4" }), people, total);
      expect([...each.values()].reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("are missing only when nobody has one", () => {
    const none = parts({ me: "0", ana: "0", bo: "0" });
    expect([weightsLeft(parts({}), people), weightsLeft(parts({ me: "0", ana: "0", bo: "7" }), people), weightsLeft(none, people) > 0]).toEqual([0, 0, true]);
    expect([weightsUnset(none, people), onePart(none, people, 12_000), amounts(none, 12_000)]).toEqual([true, null, { me: 0, ana: 0, bo: 0 }]);
  });
});

describe("an expense with shares as percent or parts", () => {
  it("is saved with the amounts they come to, as a split by amounts", () => {
    const d = draft({ weights: percent({ me: "50", ana: "30", bo: "20" }) });
    expect(Object.fromEntries(draftShares(d))).toEqual({ me: 6000, ana: 3600, bo: 2400 });
    expect(draftProblem(d)).toBeNull();
    const { data } = toSplit(d, 2000);
    expect(data).toMatchObject({ mode: "amounts", total: 12_000, members: [{ id: "me", paid: 12_000, owed: 6000 }, { id: "ana", paid: 0, owed: 3600 }, { id: "bo", paid: 0, owed: 2400 }] });
    expect(checkSplit(data.kind, data.total, data.members)).toBeNull();
    expect("weights" in data).toBe(false);
  });

  it("follows the total: the percents and the parts stay, the amounts change", () => {
    const d = draft({ weights: percent({ me: "50", ana: "30", bo: "20" }) });
    const dearer = { ...d, total: "150" };
    expect([draftProblem(dearer), Object.fromEntries(draftShares(dearer))]).toEqual([null, { me: 7500, ana: 4500, bo: 3000 }]);
    const byParts = draft({ total: "99.99", weights: parts({ me: "2" }) });
    // €99.99 in four parts is €24.9975 each: the cents that are over go to the largest remainders.
    expect([draftProblem(byParts), Object.fromEntries(draftShares(byParts))]).toEqual([null, { me: 4999, ana: 2500, bo: 2500 }]);
    const saved = toSplit(byParts, 2000).data;
    expect(checkSplit(saved.kind, saved.total, saved.members)).toBeNull();
    // What was typed as amounts before waits untouched and doesn't count.
    const both = draft({ owed: { me: "1" }, weights: parts({}) });
    expect([draftProblem(both), Object.fromEntries(draftShares(both))]).toEqual([null, { me: 4000, ana: 4000, bo: 4000 }]);
  });

  it("is not saved while the percents don't make a hundred, or while nobody has a part", () => {
    expect(draftProblem(draft({ weights: percent({}) }))).toBe("owed_unset");
    const short = draft({ weights: percent({ me: "50", ana: "30" }) });
    expect([draftProblem(short), draftLeft(short, "owed") > 0]).toEqual(["owed_left", true]);
    const much = draft({ weights: percent({ me: "50", ana: "30", bo: "30" }) });
    expect([draftProblem(much), draftLeft(much, "owed") < 0]).toEqual(["owed_over", true]);
    expect(draftProblem(draft({ weights: parts({ me: "0", ana: "0", bo: "0" }) }))).toBe("owed_unset");
    expect(draftLeft(draft({ weights: parts({}) }), "owed")).toBe(0);
  });

  it("loses the percent of someone who left, and gives a newcomer one part", () => {
    const d = draft({ weights: percent({ me: "50", ana: "30", bo: "20" }) });
    const two = withPeople(d, ["me", "ana"]);
    expect([two.weights, draftProblem(two)]).toEqual([{ unit: "percent", of: { me: "50", ana: "30" } }, "owed_left"]);
    const more = withPeople(draft({ weights: parts({ me: "2", ana: "1", bo: "1" }) }), ["me", "ana", "bo", "cy"]);
    expect([draftProblem(more), Object.fromEntries(draftShares(more))]).toEqual([null, { me: 4800, ana: 2400, bo: 2400, cy: 2400 }]);
    // Another way of sharing leaves them alone.
    expect(Object.fromEntries(draftShares({ ...d, mode: "equal" }))).toEqual({ me: 4000, ana: 4000, bo: 4000 });
    expect(withPeople(draft(), ["me"]).weights).toBeUndefined();
  });
});
