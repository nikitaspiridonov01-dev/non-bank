import type { SplitLine } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { type Draft, draftProblem, draftWay } from "../src/lib/draft.ts";
import { type Book, SLIDES, type Shared, type Slide, crowdOf, fresh, isSet, opened, settle, sharingOf, told, turn, wayOf, withSharing } from "../src/lib/ways.ts";

const draft = (changes: Partial<Draft> = {}): Draft => ({
  title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", date: 1000, mode: "equal", total: "10",
  people: ["me"], owed: {}, paid: "me", lines: [], ...changes,
});
const line = (id: string, amount: number, assignees: string[], more: Partial<SplitLine> = {}): SplitLine =>
  ({ id, name: id, amount, kind: "item", assignees, ...more });
const own = () => opened(draft(), "me");
const whose = (d: Draft) => d.lines.map((l) => l.assignees.join("+"));

describe("the ways side by side", () => {
  it("begin with money that came in, which is the user's own like an expense for oneself", () => {
    expect(SLIDES).toEqual(["in", "own", "equal", "items", "amounts", "for"]);
    expect(SLIDES.map(wayOf)).toEqual(["own", "own", "equal", "items", "amounts", "for"]);
  });

  it("wait to be told who is in them: nobody is guessed", () => {
    const start = own();
    for (const way of ["equal", "items", "amounts", "for"] as const) {
      const turned = turn(start, "own", way, "me");
      expect([way, turned.draft.people, turned.draft.paid, isSet(turned.draft)]).toEqual([way, [], "me", false]);
      // With an amount, what is missing is the people: that is where the save button leads.
      expect(draftProblem(turned.draft)).toBe("people");
      // Looked at, it left nothing behind: back at one's own expense everything is as it was.
      expect(turn(turned, way, "own", "me").draft).toEqual(start.draft);
    }
    expect(turn(start, "own", "amounts", "me").draft.mode).toBe("amounts");
    expect(turn(start, "own", "items", "me").draft.mode).toBe("items");
  });

  it("turning to the way that is there already changes nothing", () => {
    const start = own();
    expect(turn(start, "own", "own", "me")).toBe(start);
  });
});

describe("a way that was set up", () => {
  const even = draft({ people: ["me", "ana", "bo"] });

  it("is where the expense stands when it opens, with its company", () => {
    const start = opened(even, "me");
    expect([start.way, Object.keys(start.kept), start.crowd]).toEqual(["equal", ["equal"], { people: ["me", "ana", "bo"], paid: "me" }]);
    // One's own expense has no company and nothing to keep.
    expect([own().way, own().kept, own().crowd]).toEqual(["own", {}, null]);
  });

  it("lends its people to the ways that have none of their own", () => {
    const start = opened(even, "me");
    const uneven = turn(start, "equal", "amounts", "me").draft;
    expect([uneven.mode, uneven.people, uneven.paid, draftProblem(uneven)]).toEqual(["amounts", ["me", "ana", "bo"], "me", "owed_unset"]);
    const lines = [line("a", 600, []), line("b", 400, [])];
    const byItems = turn({ ...start, draft: { ...even, lines } }, "equal", "items", "me").draft;
    expect([byItems.mode, byItems.people, draftProblem(byItems)]).toEqual(["items", ["me", "ana", "bo"], "unassigned"]);
    // Three people don't say who pays for whom.
    expect(turn(start, "equal", "for", "me").draft.people).toEqual([]);
    // One's own is one's own.
    const mine = turn(start, "equal", "own", "me").draft;
    expect([mine.people, mine.paid, draftWay(mine, "me")]).toEqual([["me"], "me", "own"]);
  });

  it("of two people turns into one paying for the other, and back into both sharing", () => {
    const two = opened(draft({ people: ["me", "ana"], paid: "ana" }), "me");
    const lent = turn(two, "equal", "for", "me");
    expect([lent.draft.people, lent.draft.paid, draftWay(lent.draft, "me")]).toEqual([["me"], "ana", "for"]);
    // Set up as paying for someone, it shares evenly between both.
    const paying = opened(draft({ people: ["ana"], paid: "me" }), "me");
    expect([paying.way, paying.crowd]).toEqual(["for", { people: ["me", "ana"], paid: "me" }]);
    const shared = turn(paying, "for", "equal", "me").draft;
    expect([shared.people, shared.paid, draftWay(shared, "me"), draftProblem(shared)]).toEqual([["me", "ana"], "me", "equal", null]);
    // Several payers don't say who the one is.
    const both = opened(draft({ people: ["me", "ana"], paid: { me: "4", ana: "6" } }), "me");
    expect(turn(both, "equal", "for", "me").draft.people).toEqual([]);
    expect(turn(both, "equal", "amounts", "me").draft.paid).toEqual({ me: "4", ana: "6" });
  });

  it("keeps its own when another way is turned to and set up differently", () => {
    let now: Shared = opened(even, "me");
    // Unevenly, with shares typed for two of the three.
    now = turn(now, "equal", "amounts", "me");
    const typed = { ...now.draft, people: ["me", "ana"], owed: { me: "7", ana: "3" } };
    const done = settle(now, "amounts", typed, "me");
    expect([done.way, done.crowd?.people]).toEqual(["amounts", ["me", "ana"]]);
    // Evenly is as it was left: three people.
    const back = turn(done, "amounts", "equal", "me");
    expect([back.draft.mode, back.draft.people, back.draft.owed]).toEqual(["equal", ["me", "ana", "bo"], {}]);
    // And unevenly as it was left as well, the shares included.
    const again = turn(back, "equal", "amounts", "me");
    expect([again.draft.people, again.draft.owed, draftProblem(again.draft)]).toEqual([["me", "ana"], { me: "7", ana: "3" }, null]);
    // A way that was never set up follows the company as it is now.
    expect(turn(again, "amounts", "items", "me").draft.people).toEqual(["me", "ana"]);
  });

  it("has whoever was said to have paid last, wherever that was said", () => {
    // By the items of a receipt the user paid; then the same evening evenly, and it was Ana and Bo who paid.
    const lines = [line("l0", 600, ["me"]), line("l1", 400, ["ana", "bo"])];
    let now: Shared = opened(draft({ mode: "items", total: "", people: ["me", "ana", "bo"], lines }), "me");
    now = turn(now, "items", "equal", "me");
    expect(now.draft.paid).toBe("me");
    now = settle(now, "equal", { ...now.draft, paid: { ana: "", bo: "" } }, "me");
    // Back by the items: who had what is as it was left, and who paid is what was said since.
    now = turn(now, "equal", "items", "me");
    expect([now.draft.paid, whose(now.draft), draftProblem(now.draft)]).toEqual([{ ana: "", bo: "" }, ["me", "ana+bo"], null]);
    // And the other way round, also on the way over one's own, which is paid by the user whatever was said.
    now = settle(now, "items", { ...now.draft, paid: "bo" }, "me");
    expect(turn(now, "items", "equal", "me").draft.paid).toBe("bo");
    expect(turn(now, "items", "amounts", "me").draft.paid).toBe("bo");
    const own = turn(now, "items", "own", "me");
    expect([own.draft.paid, turn(own, "own", "items", "me").draft.paid]).toEqual(["me", "bo"]);
  });

  it("as one paying for another stays with those two, and says who paid to the others", () => {
    let now: Shared = opened(draft({ people: ["me", "ana", "bo"], paid: "bo" }), "me");
    now = turn(now, "equal", "for", "me");
    now = settle(now, "for", { ...now.draft, people: ["me"], paid: "ana" }, "me");
    expect(turn(now, "for", "equal", "me").draft).toMatchObject({ people: ["me", "ana", "bo"], paid: "ana" });
    // Said otherwise there: for whom Bo would have paid nobody knows, so it is still Ana for the user.
    now = turn(now, "for", "equal", "me");
    now = settle(now, "equal", { ...now.draft, paid: "bo" }, "me");
    expect(turn(now, "equal", "for", "me").draft).toMatchObject({ people: ["me"], paid: "ana" });
  });

  it("takes over what each of several put in as it stands now, also after the currency was changed", () => {
    const start = opened(draft({ people: ["me", "ana"], paid: { me: "4.25", ana: "5.75" } }), "me");
    const there = turn(start, "equal", "amounts", "me");
    const changed = { ...there, draft: { ...there.draft, currency: "JPY", paid: { me: "4", ana: "6" } } };
    expect(turn(changed, "amounts", "equal", "me").draft.paid).toEqual({ me: "4", ana: "6" });
  });

  it("keeps percent and parts, and several payers", () => {
    const parts = draft({ mode: "amounts", people: ["me", "ana"], weights: { unit: "parts", of: { me: "2", ana: "1" } }, paid: { me: "6", ana: "4" } });
    const start = opened(parts, "me");
    const away = turn(start, "amounts", "own", "me");
    expect([away.draft.weights, away.draft.paid]).toEqual([undefined, "me"]);
    expect(turn(away, "own", "amounts", "me").draft).toEqual(parts);
  });

  it("is refreshed as it leaves: what changed in it since it was set up stays", () => {
    const start = opened(even, "me");
    // The amount is common to every way, the people are not.
    const changed = { ...start, draft: { ...start.draft, total: "50", people: ["me", "ana"] } };
    const away = turn(changed, "equal", "own", "me");
    expect(away.draft.total).toBe("50");
    expect(turn(away, "own", "equal", "me").draft).toMatchObject({ total: "50", people: ["me", "ana"] });
  });
});

describe("the lines of a receipt", () => {
  const lines = [line("l0", 600, ["me"]), line("l1", 300, ["ana", "bo"]), line("l2", 90, [], { kind: "fee" })];
  const byItems = draft({ mode: "items", total: "", people: ["me", "ana", "bo"], lines });

  it("keep their owners while the expense is looked at another way", () => {
    const start = opened(byItems, "me");
    const even = turn(start, "items", "equal", "me");
    // Evenly nobody has a line, and the receipt is still there.
    expect([even.draft.mode, whose(even.draft), even.draft.lines.length]).toEqual(["equal", ["", "", ""], 3]);
    const back = turn(even, "equal", "items", "me");
    expect([whose(back.draft), draftProblem(back.draft)]).toEqual([["me", "ana+bo", ""], null]);
    // As one's own it has the receipt too, and no owners.
    const mine = turn(start, "items", "own", "me").draft;
    expect([draftWay(mine, "me"), whose(mine)]).toEqual(["own", ["", "", ""]]);
  });

  it("get their owners back only where a line is still what it was", () => {
    const start = opened(byItems, "me");
    const even = turn(start, "items", "equal", "me");
    // Meanwhile the receipt was corrected: one price, and a line came after the others.
    const corrected = { ...even, draft: { ...even.draft, lines: [line("l0", 650, []), line("l1", 300, []), line("l2", 90, [], { kind: "fee" }), line("l3", 200, [])] } };
    const back = turn(corrected, "equal", "items", "me").draft;
    expect([whose(back), draftProblem(back)]).toEqual([["", "ana+bo", "", ""], "unassigned"]);
    // A receipt read anew numbers its lines the same way: none of them is the old one.
    const anew = { ...even, draft: { ...even.draft, lines: [line("l0", 120, [], { name: "Tea" }), line("l1", 80, [], { name: "Bun" })] } };
    expect(whose(turn(anew, "equal", "items", "me").draft)).toEqual(["", ""]);
  });

  it("lose the owners who are no longer in it", () => {
    const sharing = { ...sharingOf(byItems), people: ["me", "ana"] };
    expect(whose(withSharing(byItems, sharing))).toEqual(["me", "ana", ""]);
  });

  it("keep how each was shared: the parts of a line, and who a tip was given to", () => {
    const uneven = [
      line("l0", 600, ["me", "ana"], { weights: { unit: "parts", of: { me: 2, ana: 1 } } }),
      line("l1", 100, ["ana", "bo"], { kind: "tip" }),
    ];
    const start = opened(draft({ mode: "items", total: "", people: ["me", "ana", "bo"], lines: uneven }), "me");
    const even = turn(start, "items", "equal", "me");
    expect(even.draft.lines).toEqual([line("l0", 600, []), line("l1", 100, [], { kind: "tip" })]);
    expect(turn(even, "equal", "items", "me").draft.lines).toEqual(uneven);
  });
});

describe("the steps of a way, done", () => {
  it("set the way up and make its people the company", () => {
    const asked = turn(own(), "own", "equal", "me");
    const done = settle(asked, "equal", { ...asked.draft, people: ["me", "ana"] }, "me");
    expect([done.way, Object.keys(done.kept), done.crowd]).toEqual(["equal", ["equal"], { people: ["me", "ana"], paid: "me" }]);
    expect(turn(done, "equal", "amounts", "me").draft.people).toEqual(["me", "ana"]);
  });

  it("say what the expense turned out to be: evenly with nobody else is one's own", () => {
    const start = opened(draft({ people: ["me", "ana", "bo"] }), "me");
    const alone = settle(start, "equal", { ...start.draft, people: ["me"] }, "me");
    expect([alone.way, alone.crowd, alone.kept.equal]).toEqual(["own", null, undefined]);
    // Evenly has nothing left of the three: turned to again, it waits to be told who is in it.
    expect(turn(alone, "own", "equal", "me").draft.people).toEqual([]);
    // Evenly between one person, paid by another, is paying for that person.
    const lent = settle(start, "equal", { ...start.draft, people: ["ana"] }, "me");
    expect([lent.way, Object.keys(lent.kept), lent.crowd?.people]).toEqual(["for", ["for"], ["me", "ana"]]);
  });

  it("leave the other ways as they were set up", () => {
    let now: Shared = opened(draft({ people: ["me", "ana", "bo"] }), "me");
    now = turn(now, "equal", "for", "me");
    const done = settle(now, "for", { ...now.draft, people: ["bo"], paid: "me" }, "me");
    expect([done.way, Object.keys(done.kept).sort()]).toEqual(["for", ["equal", "for"]]);
    expect(turn(done, "for", "equal", "me").draft.people).toEqual(["me", "ana", "bo"]);
  });
});

describe("the way an expense is", () => {
  const book = (first: Draft, is: Slide | null): Book => { const { way, ...shared } = opened(first, "me"); return { ...shared, slide: way, is }; };
  const to = (now: Book, slide: Slide): Book => ({ ...turn(now, wayOf(now.slide), wayOf(slide), "me"), slide });
  const at = (now: Book) => [now.slide, now.is];

  it("isn't moved by turning: only the steps of another way move it, and there is never more than one", () => {
    let now = book(draft({ people: ["me", "ana", "bo"] }), "equal");
    for (const slide of ["in", "own", "items", "amounts", "for"] as const) expect(at(to(now, slide))).toEqual([slide, "equal"]);
    now = to(now, "amounts");
    now = told(now, { ...now.draft, owed: { me: "4", ana: "3", bo: "3" } }, true, "me");
    expect(at(now)).toEqual(["amounts", "amounts"]);
    // Evenly was set up as well, and keeps its people; the expense is no longer that.
    const back = to(now, "equal");
    expect([...at(back), back.draft.people]).toEqual(["equal", "amounts", ["me", "ana", "bo"]]);
    expect(at(told(back, back.draft, true, "me"))).toEqual(["equal", "equal"]);
  });

  it("of a new one is none until its steps say who shares it, or that nobody does", () => {
    const now = to(book(draft(), null), "equal");
    expect(at(now)).toEqual(["equal", null]);
    expect(at(told(now, { ...now.draft, people: ["me", "ana"] }, true, "me"))).toEqual(["equal", "equal"]);
    expect(at(told(now, { ...now.draft, people: ["me"] }, true, "me"))).toEqual(["own", "own"]);
    // One who pays for another, whatever way the steps began at.
    expect(at(told(now, { ...now.draft, people: ["ana"] }, true, "me"))).toEqual(["for", "for"]);
  });

  it("isn't changed by a receipt, which says nothing about who shares it", () => {
    const lines = [line("a", 600, []), line("b", 400, [])];
    // Read for an expense of one's own, for money that came in, or at a way that nobody is in yet: it stays there.
    for (const slide of ["in", "own", "equal", "amounts", "for"] as const) {
      const now = to(book(draft(), null), slide);
      const read = told(now, { ...now.draft, lines }, false, "me");
      expect([...at(read), read.draft.lines.length, read.kept]).toEqual([slide, null, 2, {}]);
    }
    // Without its receipt there is nothing to share by items: evenly is what is left, and that is still to be confirmed.
    const byItems = book(draft({ mode: "items", people: ["me", "ana"], lines: [line("a", 600, ["me"]), line("b", 400, ["ana"])] }), "items");
    const gone = told(byItems, { ...byItems.draft, mode: "equal", total: "10", lines: [] }, false, "me");
    expect([...at(gone), gone.draft.people]).toEqual(["equal", "items", ["me", "ana"]]);
    const again = to(gone, "items");
    expect([...at(again), draftProblem(again.draft)]).toEqual(["items", "items", "no_receipt"]);
  });
});

describe("the company of an expense", () => {
  it("is everyone with a share, and nobody while it isn't set up or is the user's own", () => {
    expect(crowdOf(draft(), "me")).toBeNull();
    expect(crowdOf(draft({ people: [] }), "me")).toBeNull();
    expect(crowdOf(draft({ people: ["me"], paid: "ana" }), "me")).toEqual({ people: ["me", "ana"], paid: "ana" });
    // By items one person can have all of it and it is still a receipt: the payer has no share.
    expect(crowdOf(draft({ mode: "items", people: ["ana"], lines: [line("a", 500, ["ana"])] }), "me")).toEqual({ people: ["ana"], paid: "me" });
  });

  it("gives a way its first shape", () => {
    expect(fresh("own", "me", { people: ["me", "ana"], paid: "ana" })).toMatchObject({ mode: "equal", people: ["me"], paid: "me" });
    expect(fresh("amounts", "me", null)).toMatchObject({ mode: "amounts", people: [], paid: "me", owed: {} });
    expect(fresh("for", "me", { people: ["ana", "bo"], paid: "ana" })).toMatchObject({ mode: "equal", people: ["bo"], paid: "ana" });
  });
});
