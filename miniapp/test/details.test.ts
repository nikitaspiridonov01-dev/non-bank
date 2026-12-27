import { describe, expect, it } from "vitest";
import { MAX_DETAILS, cleanDetails, firstLine, payWord } from "../src/lib/details.ts";

describe("where to pay someone, as it is written", () => {
  it("keeps its lines, tidied", () => {
    expect(cleanDetails("  Revolut @me \r\n\r\n\r\n\r\nIBAN DE00\u00070000\u2028cash is fine  ")).toBe("Revolut @me\n\nIBAN DE00 0000\ncash is fine");
    expect(cleanDetails(" \n \n")).toBe("");
  });

  it("is never more than the server takes: eight lines, three hundred characters", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join("\n");
    expect(cleanDetails(ten)).toBe("line 1\nline 2\nline 3\nline 4\nline 5\nline 6\nline 7\nline 8 line 9 line 10");
    expect(cleanDetails(ten).split("\n")).toHaveLength(8);
    const long = cleanDetails(`${"x".repeat(299)} y z`);
    expect(long).toBe("x".repeat(299));
    expect(cleanDetails("9".repeat(400))).toHaveLength(MAX_DETAILS);
  });

  it("has a first line for where one fits", () => {
    expect(firstLine("\n  Revolut @me \nIBAN")).toBe("Revolut @me");
    expect(firstLine("")).toBe("");
  });
});

describe("what a split says about where to pay the one who looks at it", () => {
  const split = { kind: "expense", createdBy: "u2", createdAt: 1000 };
  const me = { id: "u1", details: "", detailsAt: 0 };

  it("hints at saying it, until it is said or the hint is put away", () => {
    expect(payWord(split, me, true)).toBe("tip");
    // On the user's own split as well: there they are the one to be paid.
    expect(payWord({ ...split, createdBy: "u1" }, me, true)).toBe("tip");
    expect(payWord(split, me, false)).toBeNull();
    // Something more pressing stands in its place.
    expect(payWord(split, me, true, true)).toBeNull();
  });

  it("asks whether it is still right on a split a friend made since it was looked at", () => {
    const said = { ...me, details: "Card 0000", detailsAt: 900 };
    expect(payWord(split, said, true)).toBe("ask");
    // The question is not a hint: it is asked whatever else the card says, and after the hint was put away.
    expect(payWord(split, said, false, true)).toBe("ask");
    // Answered since, or written since: nothing to ask.
    expect(payWord(split, { ...said, detailsAt: 1000 }, true)).toBeNull();
    // The user's own split shows nobody anything new.
    expect(payWord({ ...split, createdBy: "u1" }, said, true)).toBeNull();
  });

  it("says nothing on what was paid back, or before the server has been heard", () => {
    expect(payWord({ ...split, kind: "payback" }, me, true)).toBeNull();
    expect(payWord({ ...split, kind: "payback" }, { ...me, details: "Card", detailsAt: 1 }, true)).toBeNull();
    expect(payWord(split, { ...me, details: null }, true)).toBeNull();
  });
});
