import { describe, expect, it } from "vitest";
import type { Foreign } from "@nonbank/core/exchange";
import { readFile, textOf } from "../src/exchange/read.ts";
import { ME, guessed } from "../src/exchange/who.ts";
import { x } from "../src/exchange/words.ts";
import { SAMPLE_FILES } from "../src/demo/files.ts";

const utf8 = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
/** Two bytes a letter, the low one first or the high one, with the mark that says which or without. */
function wide(text: string, { big = false, mark = true } = {}): ArrayBuffer {
  const whole = (mark ? "\uFEFF" : "") + text;
  const units = Array.from({ length: whole.length }, (_, at) => whole.charCodeAt(at));
  const bytes = new Uint8Array(units.length * 2);
  units.forEach((unit, at) => bytes.set(big ? [unit >> 8, unit & 255] : [unit & 255, unit >> 8], at * 2));
  return bytes.buffer;
}

const SPLITWISE = "Date,Description,Category,Cost,Currency,Ann,Bo\n\n2026-07-06,Кофе ☕,General,6.00,EUR,3.00,-3.00\n\n2026-07-07,Total balance, , ,EUR,3.00,-3.00\n\n";
const SETTLE_UP = [
  '"Who paid","Amount","Currency","For whom","Split amounts","Purpose","Category","Date & time","Timezone","Exchange rate","Converted amount","Type","Receipt"',
  '"Ann","10","EUR","Ann;Bo","5;5","Cinéma","🎬","2026-07-06 20:15:00","+02:00","","","expense",""',
].join("\n");

describe("the text of a file the user chose", () => {
  it("is read as UTF-8, with the mark at its start or without", () => {
    expect(textOf(utf8("Кофе ☕"))).toBe("Кофе ☕");
    expect(textOf(utf8("\uFEFFDate,Cost"))).toBe("Date,Cost");
    expect(textOf(utf8(""))).toBe("");
  });

  it("is read two bytes a letter where it is written so", () => {
    for (const how of [{}, { mark: false }, { big: true }]) expect(textOf(wide("Who paid;Amount\nAnn;10", how)), JSON.stringify(how)).toBe("Who paid;Amount\nAnn;10");
    // Cyrillic from its first letter on has no empty byte to tell by, and is told by the mark.
    expect(textOf(wide("Кто платил", {}))).toBe("Кто платил");
  });
});

describe("what a chosen file turns out to be", () => {
  it("is the file of an app it knows, in whatever bytes", () => {
    const read = readFile(utf8(SPLITWISE));
    expect("foreign" in read && [read.foreign.service, read.foreign.people, read.foreign.entries.map((entry) => [entry.title, entry.total])])
      .toEqual(["splitwise", ["Ann", "Bo"], [["Кофе ☕", 600]]]);
    const settled = readFile(wide(SETTLE_UP));
    expect("foreign" in settled && [settled.foreign.service, settled.foreign.entries.map((entry) => [entry.title, entry.emoji, entry.total])])
      .toEqual(["settleup", [["Cinéma", "🎬", 1000]]]);
  });

  it("is said to be nothing it can read, in words there are for it", () => {
    const trouble = (bytes: ArrayBuffer) => {
      const read = readFile(bytes);
      return "trouble" in read ? read.trouble : null;
    };
    expect(trouble(utf8("just some notes\nabout nothing"))).toBe("unknown");
    expect(trouble(utf8('{"a":1}'))).toBe("unknown");
    expect(trouble(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]).buffer)).toBe("unknown");
    expect(trouble(utf8(""))).toBe("unknown");
    // A file with the head of a table and no rows under it.
    expect(trouble(utf8('{"id":"g","name":"Trip","currency":"€","currencyCode":"EUR","participants":[{"id":"a","name":"Ann"}],"expenses":[]}'))).toBe("nothing");
    // Spliit's table has no payer to go by.
    expect(trouble(utf8("Date,Description,Category,Currency,Cost,Original cost,Original currency,Conversion rate,Is Reimbursement,Split mode,Ann,Bo\n2026-07-06,Coffee,General,EUR,6.00,,,,No,Evenly,3.00,-3.00\n"))).toBe("spliitTable");
    // Far more than years of splits come to.
    expect(trouble(new Uint8Array(8_000_001).buffer)).toBe("unknown");
    for (const word of ["unknown", "nothing", "spliitTable"] as const) expect(x[word].length, word).toBeGreaterThan(20);
  });

  it("reads the files the demo has for trying", () => {
    const held = SAMPLE_FILES.map(({ name, text }) => {
      const read = readFile(utf8(text));
      return "foreign" in read ? [name, read.foreign.service, read.foreign.people.join(" "), read.foreign.entries.length, read.foreign.skipped] : [name, read.trouble];
    });
    expect(held).toEqual([["Splitwise", "splitwise", "Alex Mila Boris Nora", 6, 0], ["Spliit", "spliit", "Alex Dan Kira", 4, 0]]);
  });
});

describe("who the names of a file are", () => {
  const file = (...people: string[]): Foreign => ({ service: "splitwise", name: "", people, entries: [], skipped: 0, unsure: [] });
  const friend = (id: string, name: string, ...aliases: string[]) => ({ id, name, aliases });
  const friends = [friend("pMila", "Mila"), friend("u7", "Boris Ivanov"), friend("pDan", "Dan"), friend("pDan2", "Dan K")];

  it("is told by the names: the user's own, and a friend's, whatever the case and the spaces", () => {
    expect(guessed(file("Mila", " alex ", "BORIS  IVANOV", "Nora"), friends, "Alex", {})).toEqual({ me: 1, who: ["pMila", null, "u7", null] });
    // Nobody of the file is called as the user is: they say who they are.
    expect(guessed(file("Mila", "Sasha"), friends, "Alex", {})).toEqual({ me: null, who: ["pMila", null] });
  });

  it("is told by the first name where it is nobody else's", () => {
    // "Boris" there is the one Boris here; the user's full name there is the user.
    expect(guessed(file("Alex Smith", "Boris", "Mila Jones"), friends, "Alex", {})).toEqual({ me: 0, who: [null, "u7", "pMila"] });
    // Two Dans here, and two people called Mila there: neither is guessed.
    expect(guessed(file("Alex", "Dan", "Mila A", "Mila B"), [friend("pMila", "Mila"), friend("pDan", "Dan K"), friend("pDan2", "Dan L")], "Alex", {}))
      .toEqual({ me: 0, who: [null, null, null, null] });
    // A name that is a friend's to the letter is the friend, though it begins as the user's does.
    expect(guessed(file("Alex B", "Sasha"), [friend("pAlex", "Alex B")], "Alex", {})).toEqual({ me: null, who: ["pAlex", null] });
    // One friend is one name: the one called just so.
    expect(guessed(file("Alex", "Boris", "Boris Ivanov"), [friend("u7", "Boris Ivanov")], "Alex", {})).toEqual({ me: 0, who: [null, null, "u7"] });
  });

  it("is what was said of the names the last time, before anything else", () => {
    const said = { sasha: ME, alex: "pMila", nora: "pGone", boris: "pOld" };
    // Sasha is the user, as they said, and Alex is the friend they said; Nora's friend is gone, and Boris is known by a name he had.
    expect(guessed(file("Alex", "Sasha", "Nora", "Boris"), [...friends, friend("u9", "Borya", "pOld")], "Alex", said)).toEqual({ me: 1, who: ["pMila", null, null, "u9"] });
  });

  it("says in a line what came of a file", () => {
    expect(x.added(6, 0, 0)).toBe("Added 6 splits");
    expect(x.added(4, 2, 0)).toBe("Added 4 splits. 2 were here already.");
    expect(x.added(1, 1, 0)).toBe("Added 1 split. 1 was here already.");
    expect(x.added(0, 6, 0)).toBe("Everything in this file is here already");
    expect(x.added(1, 0, 3)).toBe("Added 1 split. 3 of yours are with a friend who brought this file first: ask them for an invite.");
    expect(x.added(2, 1, 1)).toBe("Added 2 splits. 1 was here already. 1 of yours is with a friend who brought this file first: ask them for an invite.");
    expect(x.added(0, 2, 4)).toBe("Nothing new to add. 4 of yours are with a friend who brought this file first: ask them for an invite.");
  });
});
