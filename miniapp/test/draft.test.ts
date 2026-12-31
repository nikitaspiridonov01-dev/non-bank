import type { SplitLine } from "@nonbank/core";
import { checkSplit } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { type Draft, draftLeft, draftPaid, draftProblem, draftShares, draftTotal, fromSplit, inCurrency, payersOf, toSplit, waits, withLines } from "../src/lib/draft.ts";
import { press, retyped, typedAmount, typedParts, typing } from "../src/lib/typed.ts";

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
    // By the items of a receipt, before there is one: nobody would owe anything.
    expect(draftProblem(draft({ mode: "items", lines: [] }))).toBe("no_receipt");
    expect(draftProblem(draft({ mode: "items", lines: [line("a", 1000, [])] }))).toBe("unassigned");
  });
});

describe("saving and editing", () => {
  const drafts: Record<string, Draft> = {
    equal: draft(),
    "a payer who has no share": draft({ people: ["ana", "bo"] }),
    amounts: draft({ mode: "amounts", owed: { me: "2.5", ana: "7.5" }, people: ["me", "ana"] }),
    "several payers": draft({ paid: { me: "4", bo: "6" } }),
    "several payers who paid the same": draft({ total: "10.01", paid: { me: "", bo: "" } }),
    items: draft({ mode: "items", lines: [line("a", 700, ["me", "bo"]), line("b", 350, ["ana"]), line("d", -50, [], { kind: "discount" })] }),
    "a discount larger than an item": draft({ mode: "items", lines: [line("a", 100, ["me"]), line("b", 900, ["ana"]), line("d", -950, [], { kind: "discount" })] }),
    "equally, from a receipt": draft({ total: "", lines: [line("a", 700, []), line("b", 350, []), line("s", 50, [], { kind: "fee" })] }),
    "by amounts, from a receipt": draft({ mode: "amounts", total: "", people: ["me", "ana"], owed: { me: "5", ana: "6" }, lines: [line("a", 700, []), line("b", 400, [])] }),
  };
  for (const [name, d] of Object.entries(drafts)) {
    it(`adds up and comes back the same: ${name}`, () => {
      const { data, lines } = toSplit(d, 1000);
      expect(checkSplit("expense", data.total, data.members)).toBeNull();
      const again = fromSplit(data, lines);
      expect(toSplit(again, 2000).data).toEqual(data);
      expect(draftProblem(again)).toBeNull();
    });
  }
});

describe("what several people paid, saved and opened again", () => {
  it("is the same for each when it was the total in equal parts, and follows the total from then on", () => {
    const again = fromSplit(toSplit(draft({ total: "10.01", paid: { me: "", bo: "" } }), 1000).data, []);
    expect(again.paid).toEqual({ me: "", bo: "" });
    expect([...draftPaid({ ...again, total: "30" })]).toEqual([["me", 1500], ["bo", 1500]]);
  });

  it("is what was typed when it was anything else", () => {
    expect(fromSplit(toSplit(draft({ paid: { me: "4", bo: "6" } }), 1000).data, []).paid).toEqual({ me: "4", bo: "6" });
    // The odd cent with the second of them: nobody splits a bill that way without typing it.
    expect(fromSplit(toSplit(draft({ total: "10.01", paid: { me: "5", bo: "5.01" } }), 1000).data, []).paid).toEqual({ me: "5", bo: "5.01" });
  });

  it("is told by who put something in; before there is an amount, by who was named", () => {
    expect(payersOf(draft({ total: "", paid: "ana" }))).toEqual(["ana"]);
    expect(payersOf(draft({ total: "", paid: { me: "", bo: "" } }))).toEqual(["me", "bo"]);
    expect(payersOf(draft({ paid: { me: "", bo: "" } }))).toEqual(["me", "bo"]);
    expect(payersOf(draft({ paid: { me: "10", bo: "0" } }))).toEqual(["me"]);
  });
});

describe("a receipt", () => {
  const lines = [line("a", 700, ["me", "bo"]), line("b", 350, ["ana"], { quantity: 2 }), line("s", 50, [], { kind: "fee" })];

  it("stays with a split however it is shared, and names its amount", () => {
    for (const d of [draft({ total: "99", lines }), draft({ mode: "amounts", total: "", owed: { me: "1", ana: "10" }, people: ["me", "ana"], lines })]) {
      const saved = toSplit(d, 1000);
      expect(saved.data.total).toBe(1100);
      // What was bought, in the order of the receipt. Whose each line is says nothing here.
      expect(saved.lines).toEqual(lines.map((each) => ({ ...each, assignees: [] })));
      // Changed later, it is still from a receipt: the lines come back and go out again.
      const again = fromSplit(saved.data, saved.lines);
      expect(again).toMatchObject({ mode: d.mode, lines: saved.lines });
      expect(toSplit(again, 2000)).toEqual(saved);
    }
  });

  it("says whose each line is when it is shared by items", () => {
    expect(toSplit(draft({ mode: "items", total: "", lines }), 1000).lines).toEqual(lines);
  });

  it("keeps when it was bought for as long as it is there itself", () => {
    const read = draft({ total: "", lines, bought: "2026-12-24T19:42" });
    const saved = toSplit(read, 1000);
    expect(saved.data).toMatchObject({ date: 1000, bought: "2026-12-24T19:42" });
    expect(fromSplit(saved.data, saved.lines).bought).toBe("2026-12-24T19:42");
    // A receipt that doesn't say when: nothing is made up for it, and what an earlier one said is not kept.
    expect(toSplit(draft({ total: "", lines }), 1000).data.bought).toBeNull();
    // One line fewer is the same receipt; with no line left there is no receipt to say anything.
    expect(withLines(read, lines.slice(1)).bought).toBe("2026-12-24T19:42");
    const typed = withLines(read, []);
    expect([typed.bought, "bought" in toSplit({ ...typed, total: "10" }, 1000).data]).toEqual([undefined, false]);
  });

  it("shares a line unevenly, and a tip between the people it was given to", () => {
    const milk = line("m", 300, ["me", "ana"], { quantity: 3, weights: { unit: "parts", of: { me: 2, ana: 1 } } });
    const cake = line("c", 1000, ["ana", "bo"], { weights: { unit: "percent", of: { ana: 3000, bo: 7000 } } });
    // By the items it would be 20, 40 and 70: in halves, because the two were named for it.
    const tip = line("t", 130, ["me", "bo"], { kind: "tip" });
    const d = draft({ mode: "items", total: "", lines: [milk, cake, tip] });
    expect(shares(d)).toEqual({ me: 200 + 65, ana: 100 + 300, bo: 700 + 65 });
    expect(draftProblem(d)).toBeNull();
    const saved = toSplit(d, 1000);
    expect(saved.lines).toEqual([milk, cake, tip]);
    expect(checkSplit(saved.data.kind, saved.data.total, saved.data.members)).toBeNull();
    expect(toSplit(fromSplit(saved.data, saved.lines), 2000).lines).toEqual(saved.lines);
    // Weights that say nothing are not kept: the same for everyone is sharing equally.
    const flat = line("f", 500, ["me", "ana"], { weights: { unit: "parts", of: { me: 2, ana: 2 } } });
    expect(toSplit(draft({ mode: "items", total: "", lines: [flat] }), 1000).lines).toEqual([line("f", 500, ["me", "ana"])]);
    // Shared another way, a line is nobody's, and nobody has a part of it.
    expect(toSplit(draft({ lines: [milk, cake, tip] }), 1000).lines).toEqual([milk, cake, tip].map(({ weights: _, ...plain }) => ({ ...plain, assignees: [] })));
  });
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

  it("stands in another currency as far as that one has places for it", () => {
    // The same text where it fits.
    expect([retyped("12.5", "CHF"), retyped("12.", "CHF"), retyped("12", "JPY"), retyped("", "JPY"), retyped("1.25", "KWD")]).toEqual(["12.5", "12.", "12", "", "1.25"]);
    // Yen have no hundredths, euros no thousandths: the amount it comes to there.
    expect([retyped("5.25", "JPY"), retyped("5.75", "JPY"), retyped("5.", "JPY"), retyped("0.4", "JPY"), retyped("1.234", "EUR")]).toEqual(["5", "6", "5", "", "1.23"]);
    for (const [text, currency] of [["5.25", "JPY"], ["5.75", "JPY"], ["1.234", "EUR"]] as const) {
      expect(typedAmount(retyped(text, currency), currency)).toBe(typedAmount(text, currency));
    }
  });

  it("shows no more places than the currency has, whatever was typed for another one", () => {
    expect(typedParts("5.25", "JPY", "en")).toEqual({ before: "¥", typed: "5", ghost: "", after: "" });
    expect(typedParts("5.", "JPY", "en")).toEqual({ before: "¥", typed: "5", ghost: "", after: "" });
    expect(typedParts("1.2345", "EUR", "en")).toEqual({ before: "€", typed: "1.23", ghost: "", after: "" });
  });

  it("takes a coin to as many places as the coin is kept with, and writes its code where a currency's code stands", () => {
    // Bitcoin to its eighth place, tether to its second.
    expect([type("0.123456789", "BTC"), type("12.345", "USDT")]).toEqual(["0.12345678", "12.34"]);
    // More digits before the point than money gets, where a coin is worth next to nothing, and fewer where its places need the room.
    expect([type("1234567890123456", "PEPE"), type("1234567890123", "BTC")]).toEqual(["123456789012", "1234567"]);
    expect([typedAmount("0.0021", "BTC"), typing(210000, "BTC"), typing(1250, "USDT")]).toEqual([210000, "0.0021", "12.5"]);
    // Before the number here, as the letters of a currency without a sign are: the way to another currency is in one place, whatever is typed.
    expect(typedParts("0.0021", "BTC", "en")).toEqual({ before: "BTC\u00a0", typed: "0.0021", ghost: "", after: "" });
    expect(typedParts("", "BTC", "en")).toEqual({ before: "BTC\u00a0", typed: "0", ghost: "", after: "" });
    // The zeros to come are two at most: the other places of a coin are mostly noughts, and nobody is asked for them.
    expect(typedParts("0.", "BTC", "en")).toEqual({ before: "BTC\u00a0", typed: "0.", ghost: "00", after: "" });
    expect(typedParts("12.5", "USDT", "en")).toEqual({ before: "USDT\u00a0", typed: "12.5", ghost: "0", after: "" });
    // After it where the language puts a code there.
    expect(typedParts("1234.5", "USDT", "de")).toEqual({ before: "", typed: "1.234,5", ghost: "0", after: "\u00a0USDT" });
    // From one to another: the same text where it fits, and what it comes to where it doesn't.
    expect([retyped("12.5", "BTC"), retyped("0.00215378", "ETH"), retyped("0.005", "USDT"), retyped("0.0021", "EUR")]).toEqual(["12.5", "0.002154", "0.01", ""]);
  });

  it("moves a draft to another currency with all that was typed in it", () => {
    const typed = draft({ total: "10.55", mode: "amounts", owed: { me: "5.25", ana: "5.3" }, paid: { me: "10.55" } });
    expect(inCurrency(typed, "CHF")).toEqual({ ...typed, currency: "CHF" });
    const yen = inCurrency(typed, "JPY");
    expect([yen.currency, yen.total, yen.owed, yen.paid]).toEqual(["JPY", "11", { me: "5", ana: "5" }, { me: "11" }]);
    // Who paid, when it is one person, is a name and not a sum.
    expect(inCurrency(draft({ total: "9.99" }), "JPY")).toMatchObject({ total: "10", paid: "me" });
  });

  it("works a tip or a markup given as a percent out again whenever the receipt changes", () => {
    const soup = line("soup", 6000, ["me"]);
    const wine = line("wine", 2415, ["ana"]);
    const tip = line("", 0, [], { kind: "tip", percent: 1000 });
    const card = line("Card fee", 0, [], { kind: "markup", percent: 200 });
    const amounts = (d: Draft) => d.lines.map(({ amount }) => amount);
    const receipt = withLines(draft({ mode: "items", people: ["me", "ana"] }), [soup, wine, tip, card]);
    expect(amounts(receipt)).toEqual([6000, 2415, 842, 185]);
    expect(draftTotal(receipt)).toBe(9442);
    // Shared like any other charge: in proportion to what each had.
    expect(shares(receipt)).toEqual({ me: 6732, ana: 2710 });
    // The wine goes: ten percent of the soup, and two percent of the soup with its tip.
    const less = withLines(receipt, receipt.lines.filter(({ id }) => id !== "wine"));
    expect(amounts(less)).toEqual([6000, 600, 132]);
    // Saved and opened again, it is the same receipt with the same percents.
    const saved = toSplit(less, 1000);
    expect(saved.lines.map(({ percent }) => percent)).toEqual([undefined, 1000, 200]);
    expect(fromSplit(saved.data, saved.lines).lines).toEqual(saved.lines);
    // Opened with an amount that is not what its percent comes to, the amount is kept and the percent is not: nothing a split
    // comes to changes by opening it.
    const odd = saved.lines.map((each) => (each.kind === "tip" ? { ...each, amount: 500 } : each));
    const opened = fromSplit({ ...saved.data, total: 6632 }, odd);
    expect(opened.lines.map(({ amount, percent }) => [amount, percent])).toEqual([[6000, undefined], [500, undefined], [132, undefined]]);
    expect(draftTotal(opened)).toBe(6632);
    // In yen, which have no hundredths: the prices as they are, and the percents of them.
    expect(amounts(inCurrency(receipt, "JPY"))).toEqual([60, 24, 8, 2]);
  });

  it("keeps the prices of a receipt in a currency with other places", () => {
    const receipt = draft({ mode: "items", lines: [line("soup", 1250, ["me"]), line("tea", 349, ["ana"]), line("discount", -150, [], { kind: "discount" })] });
    const prices = (d: Draft) => d.lines.map(({ amount }) => amount);
    // The same places: the same numbers, and the very same lines.
    expect(inCurrency(receipt, "CHF").lines).toBe(receipt.lines);
    // 12.50, 3.49 and −1.50 in yen, which have no hundredths, and in dinars of Kuwait, which have thousandths.
    expect(prices(inCurrency(receipt, "JPY"))).toEqual([13, 3, -1]);
    expect(prices(inCurrency(receipt, "KWD"))).toEqual([12500, 3490, -1500]);
    // And back from yen: whole numbers stay whole.
    expect(prices(inCurrency(inCurrency(receipt, "JPY"), "EUR"))).toEqual([1300, 300, -100]);
    expect(inCurrency(receipt, "JPY").lines[0]).toMatchObject({ id: "soup", name: "soup", assignees: ["me"] });
  });
});


describe("a receipt that waits for everyone to tick their own items", () => {
  const lines = [line("a", 700, ["me"]), line("b", 350, []), line("s", 50, [], { kind: "fee" })];
  const given = [line("a", 700, ["me"]), line("b", 350, ["ana", "bo"]), line("s", 50, [], { kind: "fee" })];
  const asked = draft({ mode: "items", total: "", lines, waiting: { todo: ["ana", "bo"] } });

  it("waits while someone in it is still to tick, or something is still nobody's", () => {
    expect(waits(asked)).toBe(true);
    // Only a receipt with items, shared by them, can.
    expect(waits({ ...asked, mode: "equal" })).toBe(false);
    expect(waits({ ...asked, lines: [lines[2]!] })).toBe(false);
    expect(waits({ ...asked, waiting: undefined })).toBe(false);
    // Everyone has ticked, and the cola is nobody's: it waits for a hand.
    expect(waits({ ...asked, waiting: { todo: [] } })).toBe(true);
    // Nobody left to wait for and nothing left over: it is shared out. Whoever has left the split is not waited for.
    expect(waits({ ...asked, lines: given, waiting: { todo: [] } })).toBe(false);
    expect(waits({ ...asked, lines: given, waiting: { todo: ["gone"] } })).toBe(false);
    expect(waits({ ...asked, lines: given, waiting: { todo: ["bo"] } })).toBe(true);
  });

  it("is saved with items that are nobody's yet, and nobody owes anybody by it", () => {
    expect(draftProblem(asked)).toBeNull();
    expect(draftProblem({ ...asked, waiting: undefined })).toBe("unassigned");
    const saved = toSplit(asked, 1000);
    expect(saved.data).toMatchObject({ mode: "items", total: 1100, waiting: { todo: ["ana", "bo"] } });
    // Whatever the ticks so far would come to: everyone owes what they paid.
    expect(saved.data.members).toEqual([{ id: "me", paid: 1100, owed: 1100 }, { id: "ana", paid: 0, owed: 0 }, { id: "bo", paid: 0, owed: 0 }]);
    expect(saved.lines).toEqual(lines);
    expect(checkSplit(saved.data.kind, saved.data.total, saved.data.members)).toBeNull();
    // Opened again it waits as it did, for the same people.
    const again = fromSplit(saved.data, saved.lines);
    expect(again).toMatchObject({ mode: "items", people: ["me", "ana", "bo"], waiting: { todo: ["ana", "bo"] } });
    expect(toSplit(again, 1000)).toEqual(saved);
    // Someone who was taken out of it meanwhile is not waited for either.
    expect(toSplit({ ...asked, people: ["me", "ana"] }, 1000).data.waiting).toEqual({ todo: ["ana"] });
  });

  it("is a split like any other once a hand has shared it out", () => {
    const { data } = toSplit({ ...asked, lines: given, waiting: undefined }, 1000);
    expect("waiting" in data).toBe(false);
    expect(data.members.map((member) => [member.id, member.owed])).toEqual([["me", 734], ["ana", 183], ["bo", 183]]);
    // And when the last one asked is ticked by that hand: nothing is left to wait for, whatever the draft still says.
    expect("waiting" in toSplit({ ...asked, lines: given, waiting: { todo: [] } }, 1000).data).toBe(false);
  });
});
