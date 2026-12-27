import type { SplitLine } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { type Draft, type Way, draftPaid, draftProblem, draftTotal, draftWay, involved, isOwn, paidEvenly, payingFor, withLines, withPeople } from "../src/lib/draft.ts";
import { type Start, afterPeople, endsEarly, firstSteps, isLow, payerSteps, standing, stepKey } from "../src/lib/flow.ts";

const draft = (changes: Partial<Draft> = {}): Draft => ({
  title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", date: 1000, mode: "equal", total: "10",
  people: ["me", "ana", "bo"], owed: {}, paid: "me", lines: [], ...changes,
});
const line = (id: string, amount: number, assignees: string[], more: Partial<SplitLine> = {}): SplitLine =>
  ({ id, name: id, amount, kind: "item", assignees, ...more });
const own = draft({ people: ["me"] });
/** The steps a run opens with. The way is the one the draft has, unless the expense stands at another one that isn't set up yet. */
const path = (d: Draft, start: Start, way = draftWay(d, "me")) => firstSteps(d, way, draftTotal(d), start).map(stepKey).join(" › ");

describe("the order people stand in", () => {
  // The list ranks friends by how often they are split with: it is not the order of a split that exists.
  const list = ["me", "zed", "ana", "bo", "cy", "di", "eve"];

  it("is the order of the list for a split made anew", () => {
    expect(standing(["me"], ["cy", "me", "ana"], list)).toEqual(["me", "ana", "cy"]);
    // Whatever order they were ticked in: the same people always share the odd cent the same way.
    expect(standing(["me"], ["ana", "cy", "me"], list)).toEqual(["me", "ana", "cy"]);
    // The user can leave, and come back to where they stood.
    expect(standing(["me"], ["cy", "ana"], list)).toEqual(["ana", "cy"]);
    expect(standing(["me"], [], list)).toEqual([]);
  });

  it("puts whoever is added to a split after the ones who were in it", () => {
    const before = ["me", "ana", "bo", "cy", "di"];
    // The sixth is ranked second in the list, and is still the sixth to be asked what they had.
    expect(standing(before, [...before, "zed"], list)).toEqual(["me", "ana", "bo", "cy", "di", "zed"]);
    expect(standing(before, ["zed", "eve", ...before], list)).toEqual(["me", "ana", "bo", "cy", "di", "zed", "eve"]);
    // Someone who left is gone, and the rest keep their places.
    expect(standing(before, ["me", "bo", "di", "zed"], list)).toEqual(["me", "bo", "di", "zed"]);
  });

  it("keeps an order the list would not have given", () => {
    expect(standing(["cy", "me", "ana"], ["me", "ana", "cy", "bo"], list)).toEqual(["cy", "me", "ana", "bo"]);
    // Nobody the list doesn't have, and nobody twice.
    expect(standing(["me", "gone"], ["me", "gone", "ana", "ana"], list)).toEqual(["me", "ana"]);
  });
});

describe("what an expense is", () => {
  it("is the user's own while nobody else is in it", () => {
    expect([isOwn(own, "me"), draftWay(own, "me")]).toEqual([true, "own"]);
    // Someone else paid for the user: that is owed, so it is a split.
    expect(draftWay(draft({ people: ["me"], paid: "ana" }), "me")).toBe("for");
    expect(draftWay(draft({ people: ["me"], paid: { me: "5", ana: "5" } }), "me")).toBe("equal");
    expect(draftWay(draft(), "me")).toBe("equal");
  });

  it("is paying for someone when one person owes all of it to another", () => {
    const lent = draft({ people: ["ana"] });
    expect([payingFor(lent), draftWay(lent, "me")]).toEqual([{ payer: "me", other: "ana" }, "for"]);
    expect(payingFor(draft({ people: ["ana"], paid: "ana" }))).toBeNull();
    // With a receipt it stays a split by items: the lines say what the other person had.
    expect(draftWay(draft({ people: ["ana"], mode: "items", lines: [line("a", 500, ["ana"])] }), "me")).toBe("items");
  });

  it("names everyone with a part in it, the user first", () => {
    expect(involved(draft({ people: ["ana", "me"], paid: "bo" }), "me")).toEqual(["me", "ana", "bo"]);
    expect(involved(draft({ people: ["ana"], paid: { bo: "4", ana: "6" } }), "me")).toEqual(["ana", "bo"]);
  });

  it("takes its total from a receipt, however it is split", () => {
    const lines = [line("a", 700, []), line("s", 70, [], { kind: "fee" })];
    expect(draftTotal(draft({ total: "3", lines }))).toBe(770);
    expect(draftTotal(draft({ people: ["me"], total: "", lines }))).toBe(770);
    // Without the receipt the amount it came to stays, as if it had been typed.
    const bare = withLines(draft({ total: "", lines }), []);
    expect([bare.total, bare.lines, draftTotal(bare)]).toEqual(["7.7", [], 770]);
    // Taking the lines away once more changes nothing, and new ones count again.
    expect(withLines(bare, []).total).toBe("7.7");
    expect(draftTotal(withLines(bare, [line("b", 300, [])]))).toBe(300);
  });

  it("forgets the shares and the lines of people who left", () => {
    const before = draft({ mode: "amounts", owed: { me: "4", ana: "3", bo: "3" }, lines: [line("a", 500, ["ana", "bo"])] });
    expect(withPeople(before, ["me", "bo"])).toMatchObject({ people: ["me", "bo"], owed: { me: "4", bo: "3" }, lines: [{ assignees: ["bo"] }] });
    // Whoever stays on a line that was shared unevenly keeps their parts. Percents are a hundred again; one person alone has all of it.
    const parts = line("p", 900, ["me", "ana", "bo"], { weights: { unit: "parts", of: { me: 2, ana: 1, bo: 3 } } });
    const percents = line("c", 900, ["me", "ana", "bo"], { weights: { unit: "percent", of: { me: 2500, ana: 5000, bo: 2500 } } });
    const left = withPeople(draft({ mode: "items", lines: [parts, percents] }), ["me", "bo"]).lines;
    expect(left).toEqual([
      { ...parts, assignees: ["me", "bo"], weights: { unit: "parts", of: { me: 2, bo: 3 } } },
      // A quarter each of what is left is a half each, which is sharing equally.
      line("c", 900, ["me", "bo"]),
    ]);
    expect(withPeople(draft({ mode: "items", lines: [parts] }), ["bo"]).lines).toEqual([line("p", 900, ["bo"])]);
  });
});

describe("what keeps an expense from being saved", () => {
  it("is shares nobody has typed; what several people paid is the same for each until someone types", () => {
    expect(draftProblem(draft({ mode: "amounts" }))).toBe("owed_unset");
    expect(draftProblem(draft({ mode: "amounts", owed: { me: "0", ana: "10", bo: "0" } }))).toBeNull();
    const evenly = draft({ paid: { me: "", ana: "" }, total: "12.01" });
    expect([draftProblem(evenly), paidEvenly(evenly), [...draftPaid(evenly)]]).toEqual([null, true, [["me", 601], ["ana", 600]]]);
    // It follows the total, which is the point of not typing it.
    expect([...draftPaid({ ...evenly, total: "30" })]).toEqual([["me", 1500], ["ana", 1500]]);
    // One of them typed: the other one paid the rest.
    const typed = draft({ paid: { me: "7", ana: "" } });
    expect([draftProblem(typed), paidEvenly(typed), paidEvenly(draft())]).toEqual([null, false, false]);
  });

  it("is shares that stopped adding up when the total changed", () => {
    const shared = draft({ mode: "amounts", owed: { me: "4", ana: "3", bo: "3" } });
    expect(draftProblem(shared)).toBeNull();
    expect(draftProblem({ ...shared, total: "12" })).toBe("owed_left");
    expect(draftProblem({ ...shared, total: "9" })).toBe("owed_over");
  });
});

describe("the steps", () => {
  const lines = [line("a", 600, []), line("b", 300, [])];

  it("begin with who is in it while nobody is, whatever the way", () => {
    const nobody = draft({ people: [] });
    expect(path(nobody, "focus", "equal")).toBe("people");
    expect(path({ ...nobody, mode: "amounts" }, "focus", "amounts")).toBe("people");
    expect(path({ ...nobody, mode: "items", lines }, "focus", "items")).toBe("people");
    // The save button leads there too.
    expect(path(nobody, "people", "equal")).toBe("people");
    // One who pays for another is asked for first: the draft alone wouldn't tell that this is the way.
    expect(path(nobody, "focus", "for")).toBe("forPayer");
    expect(path(nobody, "people", "for")).toBe("forPayer");
  });

  it("open at what the way is about, with the earlier questions behind", () => {
    expect(path(draft(), "focus")).toBe("people");
    expect(path(draft({ mode: "amounts", owed: { me: "10" } }), "focus")).toBe("people › shares");
    expect(path(draft({ people: ["ana"] }), "focus")).toBe("forPayer");
    // By items without a receipt there is nothing to hand out yet.
    expect(path(draft({ mode: "items" }), "focus")).toBe("scan");
    expect(path(draft({ mode: "items", people: [] }), "people", "items")).toBe("scan");
    expect(path(draft({ mode: "items", lines }), "focus")).toBe("people › items0");
    const given = [line("a", 600, ["me"]), line("b", 300, ["ana", "bo"])];
    expect(path(draft({ mode: "items", lines: given }), "focus")).toBe("people › items0 › items1 › items2 › review");
  });

  it("open at what is missing", () => {
    expect(path(draft({ mode: "amounts", owed: { me: "4" }, total: "12" }), "owed_left")).toBe("people › shares");
    // Payments that don't add up are not jumped to: the shares come first, as when the walk is made anew, and who paid how much after them.
    expect(path(draft({ paid: { me: "4", ana: "4" } }), "paid_left")).toBe("people");
    expect(path(draft({ mode: "amounts", owed: { me: "6", ana: "4" }, paid: { me: "9", ana: "4" } }), "paid_over")).toBe("people › shares");
    expect(path(draft({ mode: "items", lines: [line("a", 600, ["me"]), line("b", 300, ["ana", "bo"])], paid: { me: "1", ana: "1" } }), "paid_left"))
      .toBe("people › items0 › items1 › items2 › review");
    // One line without an owner: the last person can take it, nobody is asked again.
    const almost = [line("a", 600, ["me"]), line("b", 300, [])];
    expect(path(draft({ mode: "items", lines: almost }), "unassigned")).toBe("people › items0 › items1 › items2");
    expect(path(draft(), "people")).toBe("people");
  });

  it("end as soon as what the way asks is put right, unless who paid is what is wrong or everything is walked through", () => {
    const starts: Start[] = ["people", "unassigned", "owed_unset", "owed_left", "owed_over", "paid_left", "paid_over", "focus", "scan", "photo", "receipt"];
    expect(starts.filter(endsEarly)).toEqual(["people", "unassigned", "owed_unset", "owed_left", "owed_over"]);
  });

  it("deal with a receipt alone when that is all that was asked", () => {
    expect([path(own, "scan"), path(draft({ lines }), "receipt")]).toEqual(["scan", "receipt"]);
  });

  it("read a photo that came from the bot's chat, and go on to who had what", () => {
    expect(path(own, "photo", "items")).toBe("scan");
    // To be split: after the receipt it goes on to who had what, not back to the expense.
    expect(firstSteps(own, "items", 0, "photo")[0]).toEqual({ name: "scan", then: "split" });
  });

  it("ask under a receipt just read whether it is shared by its items, unless another way was chosen for it", () => {
    const after = (way: Way, start: Start) => firstSteps(own, way, 0, start)[0];
    expect((["own", "equal", "amounts", "for"] as const).map((way) => after(way, "scan"))).toEqual([
      { name: "scan", then: "ask" }, { name: "scan", then: "ask" }, { name: "scan", then: "done" }, { name: "scan", then: "done" },
    ]);
    // Opened to be corrected, it leads back to where it was opened.
    expect([after("own", "receipt"), after("equal", "receipt")]).toEqual([{ name: "receipt", then: "done" }, { name: "receipt", then: "done" }]);
  });

  it("leave the cats in sight where people are only tapped", () => {
    const low = (name: string) => isLow({ name } as Parameters<typeof isLow>[0]);
    expect(["people", "payer", "payers", "forPayer", "forOther"].map(low)).toEqual([true, true, true, true, true]);
    expect(["scan", "receipt", "shares", "items", "review", "paid"].map(low)).toEqual([false, false, false, false, false, false]);
  });

  it("go on from the people to what the way needs, and end with who paid", () => {
    const next = (d: Draft) => afterPeople(d, draftTotal(d)).map(stepKey);
    expect(next(draft())).toEqual(["payer"]);
    expect(next(draft({ mode: "amounts" }))).toEqual(["shares"]);
    expect(next(draft({ mode: "items", lines }))).toEqual(["items0"]);
    // How one line is shared is a step of its own, and each line has its own.
    expect([stepKey({ name: "line", id: "l1" }), stepKey({ name: "line", id: "l2" })]).toEqual(["linel1", "linel2"]);
    // Nothing to divide yet: the shares are asked for when there is an amount.
    expect(next(draft({ mode: "amounts", total: "" }))).toEqual(["payer"]);
    expect(payerSteps(draft({ paid: { me: "4", ana: "6" } }), 1000).map(stepKey)).toEqual(["payer", "paid"]);
    expect(payerSteps(draft({ paid: { me: "", ana: "" } }), 0).map(stepKey)).toEqual(["payer"]);
  });
});
