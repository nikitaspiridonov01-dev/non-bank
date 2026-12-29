import { describe, expect, it } from "vitest";
import {
  BACKUP_APP, type BackupSplit, Book, CloudLog, type CloudStore, DEFAULT_CATEGORIES, type Expense, NotABackup, type Repeat,
  type TableRow, makeBackup, readBackup, restoreBackup, toCsv, writeBackup,
} from "../src/index.ts";

const memory = (): CloudStore => {
  const data = new Map<string, string>();
  return {
    keys: async () => [...data.keys()],
    get: async (keys) => Object.fromEntries(keys.map((key) => [key, data.get(key) ?? ""])),
    set: async (key, value) => void data.set(key, value),
    remove: async (keys) => keys.forEach((key) => data.delete(key)),
  };
};
const open = async (cloud = memory(), device = "phone") => {
  const saved = new Map<string, string>();
  const log = new CloudLog({
    cloud, device,
    local: { get: async (key) => saved.get(key) ?? null, set: async (key, value) => void saved.set(key, value) },
  });
  await log.refresh();
  return new Book(log);
};
const unix = (y: number, m: number, d: number, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime() / 1000;
const NOW = unix(2026, 12, 22, 12);

const lunch: Expense = {
  id: "abc", income: false, amount: 129_900, currency: "RSD", date: unix(2026, 12, 20, 13, 5),
  category: "food", title: "Lunch, “Ћирилица” 🍜", note: "with Ana",
};
const pay: Expense = { id: "pay.1", income: true, amount: 240_000, currency: "EUR", date: unix(2026, 12, 1, 9), category: "salary", title: "", note: "" };
const rent: Repeat = {
  id: "rent", rule: { every: "month", days: [1], time: "09:00" }, done: unix(2026, 12, 1, 9),
  template: { income: false, amount: 50_000, currency: "EUR", category: "rent", title: "Flat", note: "bank" },
};
const dinner: BackupSplit = {
  id: "split1", kind: "expense", mode: "equal", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 3000, date: NOW - 86_400,
  members: [{ id: "u1", name: "Alex", paid: 3000, owed: 1500 }, { id: "p2", name: "Mila", paid: 0, owed: 1500 }],
};
const me = { id: "u1", name: "Alex" };

async function filled(): Promise<Book> {
  const book = await open();
  await book.save(lunch, pay);
  await book.saveRepeat(rent);
  await book.saveCategory({ id: "food", emoji: "🍜", title: "Eating out" });
  await book.saveCategory({ id: "x7hobby", emoji: "🎣", title: "Fishing" });
  await book.deleteCategory("pet");
  await book.saveSettings({ currency: "RSD", backupAt: 5, copies: false });
  return book;
}

describe("a copy of the user's data", () => {
  it("holds everything personal, and the splits to read", async () => {
    const copy = makeBackup(await filled(), me, [dinner], NOW);
    expect(copy).toMatchObject({ app: BACKUP_APP, version: 1, madeAt: NOW, me, splits: [dinner] });
    // What was chosen, and not what was left as it comes.
    expect(copy.settings).toEqual({ currency: "RSD", copies: false });
    expect(copy.expenses.map(({ id }) => id)).toEqual(["abc", "pay.1"]);
    expect(copy.repeats).toEqual([rent]);
    expect(copy.categories.find(({ id }) => id === "food")).toEqual({ id: "food", emoji: "🍜", title: "Eating out" });
    expect(copy.categories.some(({ id }) => id === "pet")).toBe(false);
    // When the last copy was made says nothing about the data.
    expect(copy.settings).not.toHaveProperty("backupAt");
  });

  it("is written with every record on a line of its own, and is still JSON", async () => {
    const copy = makeBackup(await filled(), me, [dinner], NOW);
    const text = writeBackup({ ...copy, expenses: [{ ...lunch, note: "two\nlines" }, pay] });
    expect(JSON.parse(text)).toEqual({ ...copy, expenses: [{ ...lunch, note: "two\nlines" }, pay] });
    const lines = text.split("\n");
    expect(lines.at(-1)).toBe("");
    expect(lines.filter((line) => line.startsWith('{"id":"abc"'))).toEqual([`${JSON.stringify({ ...lunch, note: "two\nlines" })},`]);
    expect(lines.filter((line) => line.startsWith('{"id":"split1"'))).toEqual([JSON.stringify(dinner)]);
    expect(lines).toContain('"repeats":[');
    // The head, four lists with their brackets, the records, and the end of the last line.
    expect(lines).toHaveLength(1 + 4 * 2 + (copy.categories.length + 2 + 1 + 1) + 1);

    const empty = writeBackup({ ...copy, categories: [], expenses: [], repeats: [], splits: [] });
    expect(JSON.parse(empty)).toMatchObject({ app: BACKUP_APP, expenses: [], splits: [] });
    expect(empty.split("\n")).toHaveLength(1 + 4 + 1);
  });

  it("comes back into an empty cloud the same, through a file", async () => {
    const before = await filled();
    const file = writeBackup(makeBackup(before, me, [dinner], NOW));
    const after = await open();
    await restoreBackup(after, readBackup(JSON.parse(file)));
    expect(after.expenses()).toEqual(before.expenses());
    expect(after.repeats()).toEqual(before.repeats());
    expect(after.settings()).toMatchObject({ currency: "RSD", copies: false, backupAt: 0 });
    const names = (book: Book) => book.categories().filter(({ id }) => id !== "pet").map(({ id, emoji, title }) => `${id} ${emoji} ${title}`);
    expect(names(after)).toEqual(names(before));
    // Nothing is hidden on the way back: what the file doesn't mention may be in use here.
    expect(after.categories()).toHaveLength(DEFAULT_CATEGORIES.length + 1);
  });

  it("takes the receipts of expenses along, and back", async () => {
    const shop: Expense = {
      ...lunch, id: "shop", amount: 949, title: "Maxi", bought: "2026-12-19T19:42",
      lines: [{ name: "Milk 1L", amount: 258, kind: "item", quantity: 2 }, { name: "Bread", amount: 640, kind: "item" }, { name: "", amount: 51, kind: "fee" }],
    };
    const before = await filled();
    await before.save(shop);
    const file = writeBackup(makeBackup(before, me, [], NOW));
    expect(file).toContain('"lines":[{"name":"Milk 1L","amount":258,"kind":"item","quantity":2},');
    const after = await open();
    await restoreBackup(after, readBackup(JSON.parse(file)));
    expect(after.expenses()).toEqual(before.expenses());
    expect(after.expenses().find(({ id }) => id === "shop")).toEqual(shop);

    // An amount changed by hand in the file wins: a list that says another sum is left in the file.
    const edited = readBackup(JSON.parse(file.replace('"amount":949', '"amount":900')));
    expect(edited.expenses.find(({ id }) => id === "shop")).toEqual({ ...lunch, id: "shop", amount: 900, title: "Maxi" });
    const broken = readBackup(JSON.parse(file.replace('"kind":"fee"', '"kind":"tax"')));
    expect(broken.expenses.find(({ id }) => id === "shop")).not.toHaveProperty("lines");
    // A date that is none is not taken for one; the receipt is as good without it.
    const { bought: _, ...undated } = shop;
    expect(readBackup(JSON.parse(file.replace("2026-12-19T19:42", "2026-13-19"))).expenses.find(({ id }) => id === "shop")).toEqual(undated);
  });

  it("takes along the addresses the user watches and what they said about them, as the lines of the log they are", async () => {
    const before = await filled();
    expect(makeBackup(before, me, [], NOW)).not.toHaveProperty("wallets");
    const lines: [string, unknown][] = [
      ["w:wAbc123", ["ton", "0:83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8", "Main", 1_700_000_000]],
      ["a:bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", ["Corner café", 0, "", "coffee"]],
      ["a:-1:3333333333333333333333333333333333333333333333333333333333333333", ["", 1, "", ""]],
      ["x:mQwe456", [0, "", null, "a loan back"]],
    ];
    await before.log.put(lines);
    const copy = makeBackup(before, me, [], NOW);
    expect(new Map(copy.wallets)).toEqual(new Map(lines));
    const file = writeBackup(copy);
    // Each on a line of its own, like everything else in the file.
    expect(file).toContain('\n["x:mQwe456",[0,"",null,"a loan back"]]');
    const after = await open();
    await restoreBackup(after, readBackup(JSON.parse(file)));
    for (const [id, value] of lines) expect(after.log.get(id)).toEqual(value);

    // A file changed by hand can't write under any other key of the log, nor anything that isn't such a line.
    const edited = readBackup({ ...JSON.parse(file), wallets: [["e:abc", [1]], ["w:ok", ["btc", "1abc", "", 0]], ["w:bad key", []], ["x:", []], ["a:x", "text"], "w:y", null] });
    expect(edited.wallets).toEqual([["w:ok", ["btc", "1abc", "", 0]]]);
    expect(readBackup({ ...JSON.parse(file), wallets: "all of them" })).not.toHaveProperty("wallets");
  });

  it("takes along what the user keeps about friends: a note about each, and the groups", async () => {
    const before = await filled();
    expect(makeBackup(before, me, [], NOW)).not.toHaveProperty("friends");
    const lines: [string, unknown][] = [
      ["n:u7", "IBAN XX00 0000\nor cash"],
      ["n:pAbcdefgh1234", "Pays late"],
      ["g:trip2026", { name: "Trip", people: ["u7", "pAbcdefgh1234"] }],
    ];
    await before.log.put(lines);
    const copy = makeBackup(before, me, [], NOW);
    expect(new Map(copy.friends)).toEqual(new Map(lines));
    const file = writeBackup(copy);
    expect(file).toContain('\n["n:pAbcdefgh1234","Pays late"]');
    const after = await open();
    await restoreBackup(after, readBackup(JSON.parse(file)));
    for (const [id, value] of lines) expect(after.log.get(id)).toEqual(value);

    // A file changed by hand writes notes and groups only, about people only, and no longer than the app would.
    const edited = readBackup({ ...JSON.parse(file), friends: [
      ["s:settings", "x"], ["n:nobody", "x"], ["n:u7", ""], ["n:u7", 5], ["n:u8", "y".repeat(600)], "n:u9", null,
      ["g:", { name: "x", people: [] }], ["g:ok0001", { name: "  " + "z".repeat(40), people: ["u7", "who?", 5, "u7"] }], ["g:ok0002", { name: "", people: [] }],
      ["g:ok0003", { name: "No list" }], ["g:ok0004", "text"],
    ] });
    expect(edited.friends).toEqual([["n:u8", "y".repeat(500)], ["g:ok0001", { name: "z".repeat(24), people: ["u7", "u7"] }]]);
    expect(readBackup({ ...JSON.parse(file), friends: "all of them" })).not.toHaveProperty("friends");
  });

  it("replaces what it knows and leaves alone what it doesn't", async () => {
    const copy = makeBackup(await filled(), me, [], NOW);
    const book = await open();
    const newer: Expense = { ...lunch, id: "new", title: "Newer than the copy" };
    await book.save({ ...lunch, title: "Changed after the copy" }, newer);
    await restoreBackup(book, copy);
    expect(book.expenses().map(({ id, title }) => [id, title])).toEqual([["new", "Newer than the copy"], ["abc", lunch.title], ["pay.1", ""]]);
    // Twice is the same as once.
    await restoreBackup(book, copy);
    expect(book.expenses()).toHaveLength(3);
  });

  it("doesn't send a repeating expense back in time, or add again what it has added since", async () => {
    const copy = makeBackup(await filled(), me, [], NOW);
    const book = await open();
    // A month later the same repeat has moved on, and its January bill was corrected by hand.
    const later = unix(2027, 1, 1, 9);
    await book.saveRepeat({ ...rent, done: later });
    const [january] = (await (async () => { const fresh = await open(); await fresh.saveRepeat(rent); return fresh.catchUp(later); })());
    await book.save({ ...january!, amount: 52_000 });
    await restoreBackup(book, copy);
    expect(book.repeats()).toEqual([{ ...rent, done: later }]);
    expect(await book.catchUp(later + 60)).toEqual([]);
    expect(book.expenses().find(({ id }) => id === january!.id)?.amount).toBe(52_000);

    // Deleted here since the copy: it comes back as it was, catches up, and still leaves the corrected bill alone.
    await book.deleteRepeat("rent");
    await restoreBackup(book, copy);
    expect(book.repeats()).toEqual([rent]);
    expect(await book.catchUp(later + 60)).toEqual([]);
    expect(book.repeats()).toEqual([{ ...rent, done: later }]);
    expect(book.expenses().find(({ id }) => id === january!.id)?.amount).toBe(52_000);
  });

  it("is told from any other file", () => {
    for (const other of [null, [], "text", {}, { app: BACKUP_APP, version: 2 }, { schemaVersion: 1, transactions: [] }]) {
      expect(() => readBackup(other)).toThrow(NotABackup);
    }
  });

  it("is read as far as it makes sense", () => {
    const copy = readBackup({
      app: BACKUP_APP, version: 1, madeAt: "yesterday", me: "nobody", settings: { currency: "Dollars", remind: false, copies: "no", backupAt: 99 },
      categories: [{ id: "ok", emoji: "🙂", title: " Fine " }, { id: "no title", emoji: "🙂", title: "x" }, { id: "x1", emoji: 5, title: "x" }, "words"],
      expenses: [
        lunch, { ...lunch, id: "bad id!" }, { ...lunch, id: "neg", amount: -1 }, { ...lunch, id: "frac", amount: 1.5 },
        { ...lunch, id: "cur", currency: "rsd" }, { ...lunch, id: "long", title: "x".repeat(200), note: 7 }, null,
      ],
      repeats: [rent, { ...rent, id: "norule", rule: { every: "fortnight" } }, { ...rent, id: "nobody", template: null }],
      splits: [dinner],
    });
    expect(copy.madeAt).toBe(0);
    expect(copy.me).toEqual({ id: "", name: "" });
    expect(copy.settings).toEqual({ remind: false });
    expect(copy.categories).toEqual([{ id: "ok", emoji: "🙂", title: "Fine" }]);
    expect(copy.expenses.map(({ id }) => id)).toEqual(["abc", "long"]);
    expect(copy.expenses[1]).toMatchObject({ title: "x".repeat(60), note: "" });
    expect(copy.repeats).toEqual([rent]);
    expect(copy.splits).toEqual([]);
  });
});

describe("the table for a spreadsheet", () => {
  const row = (more: Partial<TableRow> = {}): TableRow => ({
    date: unix(2026, 12, 20, 13, 5), type: "expense", title: "Lunch", category: "Food", emoji: "🍽️", amount: 129_900, currency: "RSD", note: "", ...more,
  });
  const lines = (rows: TableRow[], point?: string) => toCsv(rows, point).replace("\uFEFF", "").trimEnd().split("\r\n");

  it("has a header, local dates and amounts in whole units of the currency", () => {
    expect(toCsv([row()]).startsWith("\uFEFF")).toBe(true);
    expect(lines([row(), row({ type: "income", amount: 5, currency: "JPY", emoji: "💰" }), row({ type: "split", amount: 1234, currency: "KWD" })])).toEqual([
      "date,type,title,category,emoji,amount,currency,note",
      "2026-12-20 13:05,expense,Lunch,Food,🍽️,1299,RSD,",
      "2026-12-20 13:05,income,Lunch,Food,💰,5,JPY,",
      "2026-12-20 13:05,split,Lunch,Food,🍽️,1.234,KWD,",
    ]);
  });

  it("keeps commas, quotes and line breaks inside one cell", () => {
    expect(lines([row({ title: "Pizza, “two”", note: 'He said "no"\nthen yes' })])[1])
      .toBe('2026-12-20 13:05,expense,"Pizza, “two”",Food,🍽️,1299,RSD,"He said ""no""\nthen yes"');
  });

  it("is what a spreadsheet expects where a fraction is written with a comma", () => {
    expect(lines([row({ amount: 2210, currency: "EUR", title: "Milk, bread", note: "two; or three" }), row({ amount: 1234, currency: "KWD" })], ",")).toEqual([
      "date;type;title;category;emoji;amount;currency;note",
      '2026-12-20 13:05;expense;Milk, bread;Food;🍽️;22,1;EUR;"two; or three"',
      "2026-12-20 13:05;expense;Lunch;Food;🍽️;1,234;KWD;",
    ]);
  });

  it("doesn't let a title be taken for a formula", () => {
    const [, first, second] = lines([row({ title: "=HYPERLINK(\"http://x\")", note: "+1" }), row({ title: "-5 for parking", category: "@home" })]);
    expect(first).toBe('2026-12-20 13:05,expense,"\'=HYPERLINK(""http://x"")",Food,🍽️,1299,RSD,\'+1');
    expect(second).toBe("2026-12-20 13:05,expense,'-5 for parking,'@home,🍽️,1299,RSD,");
  });
});
