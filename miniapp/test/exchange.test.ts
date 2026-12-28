import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { type Foreign, OUR_HEAD } from "@nonbank/core/exchange";
import { answerIn, mending, request, why } from "../src/exchange/ask.ts";
import { type Dated, already, hereOf } from "../src/exchange/known.ts";
import { readFile, textOf } from "../src/exchange/read.ts";
import { ME, guessed } from "../src/exchange/who.ts";
import { x } from "../src/exchange/words.ts";
import { SAMPLE_FILES } from "../src/demo/files.ts";
import { LANGUAGES, setLanguage } from "../src/i18n/index.ts";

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
    // This app's own table without what it can't do without, and with nothing under its head.
    expect(trouble(utf8("nonbank-1,title,category\nexpense,Coffee,Food"))).toBe("columns");
    expect(trouble(utf8(OUR_HEAD))).toBe("nothing");
    for (const word of ["unknown", "nothing", "spliitTable", "columns"] as const) expect(x[word].length, word).toBeGreaterThan(20);
  });

  it("is something to show where all of its rows need mending, or where it is all the user's own", () => {
    const read = readFile(utf8(`${OUR_HEAD}\nexpense,someday,Coffee,,3.40,EUR,me,,`));
    expect("foreign" in read && [read.foreign.entries.length, read.foreign.own, read.foreign.issues?.map((issue) => [issue.row, why(issue)])]).toEqual([0, [], [[2, "the day isn’t clear: someday"]]]);
    const own = readFile(utf8(`Here you are!\n\n${OUR_HEAD}\nexpense,2026-05-01,Coffee,,3.40,EUR,me,,`));
    expect("foreign" in own && [own.foreign.entries.length, own.foreign.own?.map((entry) => entry.title)]).toEqual([0, ["Coffee"]]);
  });

  it("reads the files the demo has for trying", () => {
    const held = SAMPLE_FILES.map(({ name, text }) => {
      const read = readFile(utf8(text));
      return "foreign" in read ? [name, read.foreign.service, read.foreign.people.join(" "), read.foreign.entries.length, read.foreign.skipped] : [name, read.trouble];
    });
    expect(held).toEqual([["Splitwise", "splitwise", "Alex Mila Boris Nora", 6, 0], ["Spliit", "spliit", "Alex Dan Kira", 4, 0], ["AI", "ours", "me Mila Dan Nora Boris", 6, 0]]);
    // The last of them has all there can be: what is the user's own, and rows to mend.
    const last = readFile(utf8(SAMPLE_FILES.at(-1)!.text));
    expect("foreign" in last && [last.foreign.own?.length, last.foreign.issues?.map((issue) => `${issue.row}: ${why(issue)}`)])
      .toEqual([4, ["6: the day isn’t clear: 31/11", "10: the shares come to €110, not €120"]]);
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

  it("is said by a table made for this app, where the user's own name may stand as well", () => {
    const table = (...people: string[]) => ({ ...file(...people), me: people.indexOf("me") });
    // An AI has written "me" in one place, and the name it found in another.
    expect(guessed(table("Mila", "me", "Alex"), friends, "Alex", {})).toEqual({ me: 1, who: ["pMila", null, ME] });
    // What was said to be the user before is, too; and a friend called as the user is stays the friend.
    expect(guessed(table("me", "Sasha", "Dan"), friends, "Alex", { sasha: ME })).toEqual({ me: 0, who: [null, ME, "pDan"] });
    expect(guessed(table("me", "Alex"), [friend("pAlex", "Alex")], "Alex", {})).toEqual({ me: 0, who: [null, "pAlex"] });
    // Without a "me" it is asked, as with any other file.
    expect(guessed({ ...file("Mila", "Kira"), me: null }, friends, "Alex", {})).toEqual({ me: null, who: ["pMila", null] });
  });

  it("says in a line what came of a file", () => {
    expect(x.added(6, "splits", 0, 0)).toBe("Added 6 splits");
    expect(x.added(4, "splits", 2, 0)).toBe("Added 4 splits. 2 were here already.");
    expect(x.added(1, "splits", 1, 0)).toBe("Added 1 split. 1 was here already.");
    expect(x.added(0, "splits", 6, 0)).toBe("Everything in this file is here already");
    expect(x.added(1, "splits", 0, 3)).toBe("Added 1 split. 3 of yours are with a friend who brought this file first: ask them for an invite.");
    expect(x.added(2, "splits", 1, 1)).toBe("Added 2 splits. 1 was here already. 1 of yours is with a friend who brought this file first: ask them for an invite.");
    expect(x.added(0, "splits", 2, 4)).toBe("Nothing new to add. 4 of yours are with a friend who brought this file first: ask them for an invite.");
    expect(x.added(1, "expenses", 0, 0)).toBe("Added 1 expense");
    expect(x.added(12, "all", 3, 0)).toBe("Added 12 entries. 3 were here already.");
  });
});

describe("what of a file is here already", () => {
  const noon = (day: number) => Math.floor(new Date(2026, 4, day, 12).getTime() / 1000);
  const row = (id: string, day: number, amount: number, title: string, more: Partial<Dated> = {}): Dated => ({ id, date: noon(day), currency: "EUR", amount, way: "out", title, ...more });
  const found = (rows: Dated[], here: Dated[]) => Object.fromEntries([...already(rows, here)].map(([id, one]) => [id, one.id]));

  it("is what has the same sum on the same day, whatever it is called and at whatever hour", () => {
    const here = [row("h1", 3, 8400, "Dinner with Dan", { date: noon(3) + 9 * 3600 }), row("h2", 4, 340, "Coffee"), row("h3", 5, 2800, "", { way: "back" }), row("h4", 6, 5000, "Refund", { way: "in" })];
    expect(found([row("a", 3, 8400, "Restaurant"), row("b", 4, 340, "Coffee"), row("c", 5, 2800, "", { way: "back" }), row("d", 6, 5000, "Shoes", { way: "in" })], here))
      .toEqual({ a: "h1", b: "h2", c: "h3", d: "h4" });
    // Another day, another sum, another currency, or the money going the other way is something else.
    expect(found([row("a", 2, 8400, "Dinner"), row("b", 4, 341, "Coffee"), row("c", 4, 340, "Coffee", { currency: "USD" }), row("d", 6, 5000, "Refund")], here)).toEqual({});
  });

  it("stands for one row each, the one called the same first", () => {
    const coffees = [row("a", 4, 340, "Tea"), row("b", 4, 340, " coffee "), row("c", 4, 340, "Coffee")];
    expect(found(coffees, [row("h", 4, 340, "Coffee")])).toEqual({ b: "h" });
    expect(found(coffees, [row("h", 4, 340, "Coffee"), row("i", 4, 340, "Cake")])).toEqual({ b: "h", a: "i" });
  });

  it("is what came from the very same row before, whatever has become of it since", () => {
    // The user has put another sum there: brought again, the row would undo that.
    expect(found([row("f1", 4, 340, "Coffee"), row("f2", 4, 400, "Cake")], [row("f1", 4, 400, "Coffee and a cake")])).toEqual({ f1: "f1" });
    // The server keeps a split of a file under the row's id and whose file it was.
    const split = { date: noon(4), currency: "EUR", total: 9000, kind: "expense" as const, title: "Dinner", members: [] };
    const here = hereOf([{ ...split, id: "x0123456789abcdefgh-5001" }, { ...split, id: "someothersplit01" }] as never, []);
    expect(found([row("0123456789abcdefgh", 4, 8400, "Dinner")], here)).toEqual({ "0123456789abcdefgh": "0123456789abcdefgh" });
    expect(here.map(({ id }) => id)).toEqual(["0123456789abcdefgh", "someothersplit01"]);
  });
});

describe("what the user hands to an AI", () => {
  const now = Math.floor(new Date(2026, 11, 28, 15).getTime() / 1000);
  const asked = () => request(DEFAULT_CATEGORIES, "RSD", now);
  beforeEach(() => { vi.stubGlobal("document", { documentElement: {} }); });
  afterEach(async () => {
    await setLanguage("en");
    vi.unstubAllGlobals();
  });

  it("has all it needs of the user's in it, and nobody's name", () => {
    expect(asked()).toContain("today is 2026-12-28.");
    expect(asked()).toContain("Where none is named, it is RSD.");
    expect(asked()).toContain("where none fits: Groceries, Food, Transport,");
    expect(asked()).not.toMatch(/[{}]/);
    // A category with a comma in its name would be read as two.
    expect(request([...DEFAULT_CATEGORIES, { id: "x1", emoji: "🎣", title: "Fishing, boats" }], "EUR", now)).toContain("Groceries; Food; Transport;");
  });

  it.each(Object.keys(LANGUAGES))("gives an example this app reads itself, in %s", async (code) => {
    await setLanguage(code);
    const read = readFile(utf8(asked()));
    if (!("foreign" in read)) throw new Error(read.trouble);
    const { entries, own, issues, skipped, unsure, me } = read.foreign;
    expect([issues, skipped, unsure, me]).toEqual([[], 0, [], 0]);
    expect(own?.map((entry) => [entry.income, entry.total, entry.currency, entry.category])).toEqual([[false, 340, "EUR", expect.stringMatching(/./)], [true, 240000, "EUR", expect.stringMatching(/./)]]);
    expect(entries.map((entry) => [entry.payback, entry.total, entry.shares.map((share) => [share.who, share.paid, share.owed])])).toEqual([
      [false, 8400, [[0, 8400, 2800], [1, 0, 2800], [2, 0, 2800]]],
      [false, 2500, [[0, 0, 1000], [2, 2500, 1500]]],
      [true, 2800, [[0, 0, 2800], [1, 2800, 0]]],
    ]);
  });

  it.each(Object.keys(LANGUAGES))("is told from the answer to it, in %s", async (code) => {
    await setLanguage(code);
    const answer = `${OUR_HEAD}\nexpense,2026-05-01,Coffee,,3.40,EUR,me,,`;
    expect(answerIn(answer)).toBe(answer);
    // The whole conversation, and the request alone.
    expect(answerIn(`${asked()}\nmy notes\n\n${answer}`).trim()).toBe(`my notes\n\n${answer}`);
    expect(answerIn(asked()).trim()).toBe("");
  });

  it("says of the rows to mend which they are and all that is wrong with them", () => {
    const read = readFile(utf8([
      OUR_HEAD, "expense,2026-05-01,Coffee,,3.40,EUR,me,,", "gift,,Lunch with everyone from the office,,,EUR,me,,", "expense,2026-05-02,Dinner,,42.00,EUR,me,me=20.00; Mila=20.00,",
      "payback,2026-05-02,,,12.00,Tugriks,Mila; Dan,me; Vera,", "expense,2026-05-03,,,8.00,EUR,,Mila,",
    ].join("\n")));
    if (!("foreign" in read)) throw new Error(read.trouble);
    expect(mending(read.foreign.issues!)).toBe([
      "These rows of the table can’t be read. Mend them and give me the whole table once more, in the same form:",
      "- Row 3, Lunch with everyone from the office: “gift” is neither an expense, an income nor a payback, no day, no amount",
      "- Row 4, Dinner: the shares come to €40, not €42",
      "- Row 5: no such currency: Tugriks, several people gave and several got it",
      "- Row 6: it doesn’t say who paid",
    ].join("\n"));
    expect(why({ problems: [{ what: "day", said: "the last Sunday before we left for the sea" }] })).toBe("the day isn’t clear: the last Sunday before…");
  });
});
