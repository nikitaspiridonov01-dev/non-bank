import { describe, expect, it } from "vitest";
import { GROUP_KEY, MAX_GROUP_NAME, MAX_NOTE, NOTE_KEY, cleanGroupName, cleanNote, noteAbout, noteLines, readGroups } from "../src/index.ts";

const reader = (lines: Record<string, unknown>) => (key: string) => lines[key];
const dan = { id: "u7", aliases: ["pOldDan00001", "pOlderDan002"] };

describe("a note about a friend", () => {
  it("is kept as it was written, a few lines at most", () => {
    expect(cleanNote("  IBAN XX00 \r\n  second\tline  \n\n\n\nlast\u0000\u2028\n ")).toBe("IBAN XX00\n  second line\n\nlast");
    expect(cleanNote(" \n ")).toBe("");
    expect(cleanNote("x".repeat(MAX_NOTE + 50))).toHaveLength(MAX_NOTE);
  });

  it("is found under any id the friend has had", () => {
    expect(noteAbout(reader({}), dan)).toBe("");
    expect(noteAbout(reader({ [`${NOTE_KEY}pOlderDan002`]: "cash" }), dan)).toBe("cash");
    // The one of today says, when there are several.
    expect(noteAbout(reader({ [`${NOTE_KEY}pOldDan00001`]: "old", [`${NOTE_KEY}u7`]: "new" }), dan)).toBe("new");
    // What isn't a note is none.
    expect(noteAbout(reader({ [`${NOTE_KEY}u7`]: 5, [`${NOTE_KEY}pOldDan00001`]: "   " }), dan)).toBe("");
  });

  it("is written under the id of today, and the older lines go", () => {
    expect(noteLines(dan, "  cash \n")).toEqual({ put: [["n:u7", "cash"]], gone: ["n:pOldDan00001", "n:pOlderDan002"] });
    expect(noteLines(dan, "  \n")).toEqual({ put: [], gone: ["n:u7", "n:pOldDan00001", "n:pOlderDan002"] });
    expect(noteLines({ id: "pNew000000001", aliases: [] }, "x")).toEqual({ put: [["n:pNew000000001", "x"]], gone: [] });
  });
});

describe("groups of friends, as they were kept before the server had them", () => {
  const friends = [dan, { id: "u8", aliases: [] }, { id: "pVera00000001", aliases: [] }];

  it("are read by name, with everyone under the id of today", () => {
    const groups = readGroups([
      [`${GROUP_KEY}trip`, { name: "  Trip   to Rome ", people: ["pOldDan00001", "u8", "u7", "pGone00000001"] }],
      [`${GROUP_KEY}flat`, { name: "Flat", people: [] }],
      [`${GROUP_KEY}bad1`, { name: "", people: ["u8"] }],
      [`${GROUP_KEY}bad2`, { name: "No list" }],
      [`${GROUP_KEY}bad3`, "text"],
      [`${GROUP_KEY}bad4`, null],
    ], friends);
    expect(groups).toEqual([{ id: "flat", name: "Flat", people: [] }, { id: "trip", name: "Trip to Rome", people: ["u7", "u8"] }]);
  });

  it("have a short name", () => {
    expect(cleanGroupName("  a \n b  ")).toBe("a b");
    expect(cleanGroupName("x".repeat(60))).toHaveLength(MAX_GROUP_NAME);
  });
});
