import type { SplitLine } from "@nonbank/core";
import { sharing } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { howShared, lineWay, partOf, partText, percentNote } from "../src/lib/lines.ts";

const line = (id: string, amount: number, assignees: string[], more: Partial<SplitLine> = {}): SplitLine =>
  ({ id, name: id, amount, kind: "item", assignees, ...more });
const people = ["me", "ana", "bo"];
const name = (id: string) => ({ me: "You", ana: "Ana", bo: "Bo" })[id] ?? id;

describe("a part of a line, in words", () => {
  const milk = line("milk", 300, ["me", "ana"], { weights: { unit: "parts", of: { me: 2, ana: 1 } } });
  const cake = line("cake", 1000, ["ana", "bo"], { weights: { unit: "percent", of: { ana: 1250, bo: 8750 } } });

  it("says with how many a line was shared equally: a number of people, not a count that reads as one of several lines", () => {
    expect(partOf(line("a", 900, ["me", "ana", "bo"]), "ana", people)).toBe("shared by 3");
    // All of a line needs no words, and neither does none of it.
    expect([partOf(line("a", 900, ["me"]), "me", people), partOf(line("a", 900, ["me", "ana"]), "bo", people)]).toEqual([null, null]);
    // Whoever left doesn't count.
    expect(partOf(line("a", 900, ["me", "ana", "gone"]), "me", people)).toBe("shared by 2");
    // Two of something, one each: still two who shared it.
    expect(partOf(line("a", 1200, ["me", "bo"], { quantity: 2 }), "bo", people)).toBe("shared by 2");
  });

  it("is so many of all the parts, or the percent as it was typed", () => {
    expect([partOf(milk, "me", people), partOf(milk, "ana", people)]).toEqual(["2 of 3 parts", "1 of 3 parts"]);
    expect([partOf(cake, "ana", people), partOf(cake, "bo", people)]).toEqual(["12.5%", "87.5%"]);
  });

  it("names the way a line was shared, and says each part under it only where the parts differ", () => {
    const said = (one: SplitLine) => {
      const shared = sharing(one, people);
      return [lineWay(shared), ...shared.parts.map((part) => partText(shared, part.weight))];
    };
    // Equal parts: the way says it all, and nothing stands next to a name but what it comes to.
    expect(said(line("a", 900, ["me", "ana", "bo"]))).toEqual(["equal", "", "", ""]);
    expect(said(milk)).toEqual(["parts", "2 parts", "1 part"]);
    expect(said(cake)).toEqual(["percent", "12.5%", "87.5%"]);
    // Parts that come to the same are an equal share, whatever they were counted in.
    expect(said(line("b", 900, ["me", "ana"], { weights: { unit: "parts", of: { me: 2, ana: 2 } } }))[0]).toBe("equal");
    // Nobody has it yet: nothing to say, and nothing that fails.
    expect(said(line("c", 900, []))).toEqual(["equal"]);
  });

  it("is a rounded percent of a fee that follows the items", () => {
    const fee = line("fee", 100, [], { kind: "fee" });
    const shared = sharing(fee, people, [line("a", 600, ["me"]), line("b", 300, ["ana"]), fee]);
    expect(shared.parts.map((part) => [part.id, partText(shared, part.weight), part.amount])).toEqual([["me", "67%", 67], ["ana", "33%", 33]]);
    expect(lineWay(shared)).toBe("items");
  });
});

describe("the percent a tip or a markup was given as", () => {
  it("stands after its name, unless it was an amount or the name says it", () => {
    expect(percentNote(line("Tip", 842, [], { kind: "tip", percent: 1000 }))).toBe("10%");
    expect(percentNote(line("Card fee", 185, [], { kind: "markup", percent: 250 }))).toBe("2.5%");
    expect(percentNote(line("Card", 10, [], { kind: "markup", percent: 5 }))).toBe("0.05%");
    expect(percentNote(line("Tip", 842, [], { kind: "tip" }))).toBeNull();
    // A name that says the percent already is not followed by it again.
    expect(percentNote(line("Service 10%", 842, [], { kind: "fee", percent: 1000 }))).toBeNull();
    expect(percentNote(line("Service 10%", 421, [], { kind: "fee", percent: 500 }))).toBe("5%");
    // A person's part of charges that were added up has no line, only a name or none.
    expect(percentNote({ name: null, percent: 1500 })).toBe("15%");
    expect(percentNote({ name: null })).toBeNull();
  });
});

describe("how a line is shared, in one line", () => {
  const lines = [line("a", 600, ["me"]), line("b", 300, ["ana", "bo"])];
  const said = (one: SplitLine, among = people) => howShared(one, among, [...lines, one], name);

  it("names the people who share it equally", () => {
    expect(said(line("x", 100, ["ana"]))).toBe("Only Ana");
    expect(said(line("x", 100, ["ana", "me"]))).toBe("You and Ana, equally");
    expect(said(line("x", 100, ["me", "ana", "bo"]))).toBe("Everyone, equally");
    // Two people are named even when they are everyone: it is short enough.
    expect(said(line("x", 100, ["me", "ana"]), ["me", "ana"])).toBe("You and Ana, equally");
    expect(said(line("x", 100, []))).toBe("Nobody yet");
  });

  it("gives each one's parts or percent", () => {
    expect(said(line("x", 300, ["me", "ana"], { weights: { unit: "parts", of: { me: 2, ana: 1 } } }))).toBe("You 2, Ana 1");
    expect(said(line("x", 300, ["bo", "ana"], { weights: { unit: "percent", of: { ana: 3000, bo: 7000 } } }))).toBe("Ana 30%, Bo 70%");
  });

  it("says that a fee, a tip or a discount follows the items until it is given to people", () => {
    expect(said(line("x", 90, [], { kind: "fee" }))).toBe("In proportion to items");
    expect(said(line("x", 90, ["me", "bo"], { kind: "tip" }))).toBe("You and Bo, equally");
    expect(said(line("x", -100, ["me", "ana", "bo"], { kind: "discount" }))).toBe("Everyone, equally");
  });
});
