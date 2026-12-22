import type { SplitLine } from "@nonbank/core";
import { checkSplit } from "@nonbank/core";
import type { Split } from "@nonbank/server";
import { describe, expect, it } from "vitest";
import { type Draft, draftLeft, draftPaid, draftProblem, draftShares, fromSplit, toSplit } from "../src/lib/draft.ts";
import { guess } from "../src/lib/guess.ts";
import { press, typedAmount, typedParts, typing } from "../src/lib/typed.ts";

const draft = (changes: Partial<Draft> = {}): Draft => ({
  title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", date: 1000, mode: "equal", total: "10",
  people: ["me", "ana", "bo"], owed: {}, paid: "me", lines: [], ...changes,
});
const shares = (d: Draft) => Object.fromEntries(draftShares(d));
const line = (id: string, amount: number, assignees: string[], more: Partial<SplitLine> = {}): SplitLine =>
  ({ id, name: id, amount, kind: "item", assignees, ...more });

describe("shares of a draft", () => {
  it("are equal to the cent", () => {
    expect(shares(draft())).toEqual({ me: 334, ana: 333, bo: 333 });
    expect(draftProblem(draft())).toBeNull();
  });

  it("leave the rest to those without a typed amount", () => {
    const d = draft({ mode: "amounts", owed: { ana: "5" } });
    expect(shares(d)).toEqual({ me: 250, ana: 500, bo: 250 });
    expect(draftProblem(d)).toBeNull();
    // Only the untouched ones: with everyone typed the difference has to be shown.
    const all = draft({ mode: "amounts", owed: { me: "1", ana: "5", bo: "3" } });
    expect([draftLeft(all, "owed"), draftProblem(all)]).toEqual([100, "owed_left"]);
    const over = draft({ mode: "amounts", owed: { ana: "11" } });
    expect([shares(over), draftLeft(over, "owed"), draftProblem(over)]).toEqual([{ me: 0, ana: 1100, bo: 0 }, -100, "owed_over"]);
  });

  it("come from the lines by items, and wait for every line to have an owner", () => {
    const lines = [line("a", 600, ["me"]), line("b", 300, ["ana", "bo"]), line("s", 90, [], { kind: "fee" })];
    const d = draft({ mode: "items", total: "", lines });
    expect(shares(d)).toEqual({ me: 660, ana: 165, bo: 165 });
    expect(draftProblem(d)).toBeNull();
    expect(draftProblem({ ...d, lines: [...lines, line("c", 100, [])] })).toBe("unassigned");
    // Someone who left the split no longer holds a line.
    expect(draftProblem({ ...d, people: ["ana", "bo"] })).toBe("unassigned");
  });

  it("know who paid, one or several", () => {
    expect(draftPaid(draft())).toEqual(new Map([["me", 1000]]));
    expect(draftPaid(draft({ paid: { me: "7", ana: "" } }))).toEqual(new Map([["me", 700], ["ana", 300]]));
    expect(draftProblem(draft({ paid: { me: "7" } }))).toBe("paid_left");
    expect(draftProblem(draft({ paid: { me: "7", ana: "4" } }))).toBe("paid_over");
  });

  it("say what is missing", () => {
    expect(draftProblem(draft({ total: "" }))).toBe("amount");
    expect(draftProblem(draft({ people: [] }))).toBe("people");
  });
});

describe("saving and editing", () => {
  const drafts: Record<string, Draft> = {
    equal: draft(),
    "a payer who has no share": draft({ people: ["ana", "bo"] }),
    amounts: draft({ mode: "amounts", owed: { me: "2.5", ana: "7.5" }, people: ["me", "ana"] }),
    "several payers": draft({ paid: { me: "4", bo: "6" } }),
    items: draft({ mode: "items", lines: [line("a", 700, ["me", "bo"]), line("b", 350, ["ana"]), line("d", -50, [], { kind: "discount" })] }),
    "a discount larger than an item": draft({ mode: "items", lines: [line("a", 100, ["me"]), line("b", 900, ["ana"]), line("d", -950, [], { kind: "discount" })] }),
  };
  for (const [name, d] of Object.entries(drafts)) {
    it(`adds up and comes back the same: ${name}`, () => {
      const { data, lines } = toSplit(d, 1000);
      expect(checkSplit("expense", data.total, data.members)).toBeNull();
      const again = fromSplit({ ...data, id: "x", version: 1, createdBy: "me", createdAt: 0, changedAt: 0, hasLines: lines.length > 0 } satisfies Split, lines);
      expect(toSplit(again, 2000).data).toEqual(data);
      expect(draftProblem(again)).toBeNull();
    });
  }
});

describe("typing an amount", () => {
  const type = (keys: string, currency = "EUR") => [...keys].reduce((text, key) => press(text, key === "<" ? "back" : (key as "1"), currency), "");

  it("accepts only what can be an amount", () => {
    expect(type("0012.345")).toBe("12.34");
    expect(type(".5")).toBe("0.5");
    expect(type("1..2")).toBe("1.2");
    expect(type("12.<<3")).toBe("13");
    expect(type("1234567890")).toBe("12345678");
    expect(type("12.5", "JPY")).toBe("125");
    expect(type("1.2345", "KWD")).toBe("1.234");
  });

  it("turns into money and back", () => {
    expect([typedAmount("12.5", "EUR"), typedAmount("12.", "EUR"), typedAmount("", "EUR"), typedAmount("1.234", "KWD")]).toEqual([1250, 1200, 0, 1234]);
    expect([typing(1250, "EUR"), typing(1200, "EUR"), typing(0, "EUR"), typing(125, "JPY")]).toEqual(["12.5", "12", "", "125"]);
  });

  it("shows what is typed and the zeros to come, wherever the language puts the symbol", () => {
    expect(typedParts("1234.5", "EUR", "en")).toEqual({ before: "€", typed: "1,234.5", ghost: "0", after: "" });
    expect(typedParts("", "EUR", "en")).toEqual({ before: "€", typed: "0", ghost: "", after: "" });
    expect(typedParts("1234.", "EUR", "de")).toEqual({ before: "", typed: "1.234,", ghost: "00", after: "\u00a0€" });
  });
});

it("guesses a picture by whole words", () => {
  expect(guess("Pizza with Mila")).toEqual({ emoji: "🍕", category: "food" });
  expect(guess("Bar Luce")?.emoji).toBe("🍸");
  expect(guess("Trip to Zanzibar")).toBeNull();
  expect(guess("")).toBeNull();
});
