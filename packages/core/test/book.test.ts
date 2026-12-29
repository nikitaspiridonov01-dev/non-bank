import { describe, expect, it } from "vitest";
import {
  Book, CHUNK, CloudLog, type CloudStore, DEFAULT_CATEGORIES, type Expense, type ExpenseLine, GENERAL, type Repeat, categoryOf, dueExpenses,
  ownCategoryId, randomId, receiptOf, reminders,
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
const open = async (cloud: CloudStore, device = "phone") => {
  const saved = new Map<string, string>();
  const log = new CloudLog({
    cloud, device,
    local: { get: async (key) => saved.get(key) ?? null, set: async (key, value) => void saved.set(key, value) },
  });
  await log.refresh();
  return new Book(log);
};
const unix = (y: number, m: number, d: number, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime() / 1000;

const lunch: Expense = {
  id: "abc", income: false, amount: 129_900, currency: "RSD", date: unix(2026, 12, 20, 13, 5),
  category: "food", title: "Lunch, “Ћирилица” 🍜", note: "",
};
/** Read from a receipt: what was bought, a bag, a service charge and a discount. */
const shop: Expense = {
  ...lunch, id: "shop", amount: 1049, title: "Maxi",
  lines: [
    { name: "Milk 1L", amount: 258, kind: "item", quantity: 2 },
    { name: "Bread", amount: 640, kind: "item" },
    { name: "Сыр, 0.432 kg", amount: 201, kind: "item", quantity: 0.432 },
    { name: "", amount: 50, kind: "fee" },
    { name: "Card", amount: -100, kind: "discount" },
  ],
};
const rent: Repeat = {
  id: "rent", rule: { every: "month", days: [1], time: "09:00" }, done: unix(2026, 9, 15),
  template: { income: false, amount: 50_000, currency: "EUR", category: "rent", title: "Flat", note: "bank" },
};

describe("Book", () => {
  it("keeps expenses, newest first, on every device", async () => {
    const cloud = memory();
    const book = await open(cloud);
    const pay: Expense = { ...lunch, id: "pay", income: true, amount: 5, date: lunch.date + 60, title: "", note: "n" };
    await book.save(lunch, pay);
    expect(book.expenses()).toEqual([pay, lunch]);
    expect((await open(cloud, "laptop")).expenses()).toEqual([pay, lunch]);
    await book.delete("pay");
    expect(book.expenses()).toEqual([lunch]);
  });

  it("fits a usual expense into about a hundred characters", async () => {
    const book = await open(memory());
    await book.save({ ...lunch, id: randomId(8, (bytes) => crypto.getRandomValues(bytes)), title: "Maxi supermarket" });
    const [entry] = [...book.log.list("e:")];
    expect(JSON.stringify(entry).length).toBeLessThan(100);
  });

  it("keeps the receipt an expense was read from, on every device", async () => {
    const cloud = memory();
    const book = await open(cloud);
    await book.save(shop);
    expect(book.expenses()).toEqual([shop]);
    expect((await open(cloud, "laptop")).expenses()).toEqual([shop]);
    // An expense without one is stored as it always was.
    expect([...book.log.list("l:")]).toHaveLength(1);
    expect(book.log.get("e:abc")).toBeUndefined();
    await book.save(lunch);
    expect([...book.log.list("l:")]).toHaveLength(1);
    expect(book.log.get<unknown[]>("e:abc")).toHaveLength(5);

    // Without its receipt from now on: the lines go with it.
    const { lines: _, ...bare } = shop;
    await book.save(bare);
    expect(book.expenses().find(({ id }) => id === "shop")).toEqual(bare);
    expect([...book.log.list("l:")]).toEqual([]);
    expect((await open(cloud, "tablet")).expenses().find(({ id }) => id === "shop")).toEqual(bare);
  });

  it("keeps when it was bought with the receipt that says so, and never without one", async () => {
    const cloud = memory();
    const book = await open(cloud);
    const dated: Expense = { ...shop, bought: "2026-12-19T19:42" };
    await book.save(dated);
    expect(book.expenses()).toEqual([dated]);
    expect((await open(cloud, "laptop")).expenses()).toEqual([dated]);
    // The date of the expense is another one, and stays what it is.
    expect(book.expenses()[0]!.date).toBe(lunch.date);

    // It goes with the receipt, and there is nothing to keep it for without one.
    const { lines: _, ...bare } = dated;
    await book.save(bare);
    const { bought: __, ...plain } = bare;
    expect(book.expenses()).toEqual([plain]);
    expect(book.log.get<unknown[]>("e:shop")).toHaveLength(5);
    // While the lines are not all here, it isn't said either: it is about them.
    await book.save(dated);
    await book.log.put([["l:shop/0", []]]);
    expect(book.expenses()).toEqual([plain]);

    // What is no date is left out, and the receipt stays.
    await book.save({ ...shop, bought: "yesterday" });
    expect(book.expenses()).toEqual([shop]);
    await book.log.put([["e:shop", [...book.log.get<unknown[]>("e:shop")!, "2026-02-31"]]]);
    expect(book.expenses()).toEqual([shop]);
  });

  it("keeps a receipt of any length, in pieces that fit into the cloud", async () => {
    const cloud = memory();
    const book = await open(cloud);
    const long: ExpenseLine[] = Array.from({ length: 180 }, (_, i) => ({ name: `Товар № ${i}, “очень” длинное название с \"кавычками\" `.repeat(2), amount: 100 + i, kind: "item" }));
    const big: Expense = { ...lunch, id: "ios8F2C4C0E-1B1D-4C56-9A47-3C9E5F0D7A11", amount: long.reduce((sum, line) => sum + line.amount, 0), lines: long };
    await book.save(big);
    const pieces = [...book.log.list("l:")];
    expect(pieces.length).toBeGreaterThan(3);
    // Every line of the log, with its key and its revision, fits into one value.
    for (const [key, value] of pieces) expect(JSON.stringify([key, Date.now() * 10, value]).length).toBeLessThanOrEqual(CHUNK);
    expect(book.expenses()).toEqual([big]);
    expect((await open(cloud, "laptop")).expenses()).toEqual([big]);

    // Lines that fill a piece to the last character: its key and its revision still fit next to it.
    const tiny: Expense = { ...lunch, id: "sixsix", amount: 600, lines: Array.from({ length: 600 }, () => ({ name: "a", amount: 1, kind: "item" as const })) };
    await book.save(tiny);
    expect(book.expenses().find(({ id }) => id === "sixsix")).toEqual(tiny);
    await book.delete("sixsix");

    // A shorter one over it leaves nothing of the longer one behind.
    const short = { ...big, amount: 100, lines: long.slice(0, 1) };
    await book.save(short);
    expect([...book.log.list("l:")].map(([key]) => key)).toEqual([`l:${big.id}/0`]);
    expect((await open(cloud, "tablet")).expenses()).toEqual([short]);

    await book.save(big, shop);
    await book.delete(big.id);
    expect([...book.log.list("l:")].map(([key]) => key)).toEqual(["l:shop/0"]);
    const other = await open(cloud, "watch");
    expect(other.expenses()).toEqual([shop]);
    expect([...other.log.list("l:")]).toHaveLength(1);
  });

  it("never lets a receipt say another sum than the expense", async () => {
    const book = await open(memory());
    // One that doesn't come to the amount is left out when saving…
    await book.save({ ...shop, amount: shop.amount + 1 });
    expect(book.expenses()).toEqual([{ ...lunch, id: "shop", amount: shop.amount + 1, title: "Maxi" }]);
    expect([...book.log.list("l:")]).toEqual([]);

    // …and one whose pieces haven't all come yet, or came from another version, when reading.
    await book.save(shop);
    const [piece] = [...book.log.list<unknown[]>("l:")].map(([, value]) => value);
    const stored = book.log.get<unknown[]>("e:shop")!;
    await book.log.put([["e:shop", [...stored.slice(0, 6), 2]]]);
    expect(book.expenses()[0]).not.toHaveProperty("lines");
    await book.log.put([["l:shop/1", []]]);
    expect(book.expenses()[0]!.lines).toEqual(shop.lines);
    await book.log.put([["l:shop/0", [...piece!.slice(1)]]]);
    expect(book.expenses()[0]).not.toHaveProperty("lines");
    await book.log.put([["l:shop/0", "words"]]);
    expect(book.expenses()[0]).toMatchObject({ id: "shop", amount: shop.amount });
    expect(book.expenses()[0]).not.toHaveProperty("lines");
  });

  it("takes a receipt only in the shape it knows", () => {
    const milk = { name: "Milk", amount: 129, kind: "item" };
    expect(receiptOf([milk], 129)).toEqual([milk]);
    // What a line is can be left out for an item; a quantity of one says nothing.
    expect(receiptOf([{ name: "Milk", amount: 129, quantity: 1 }], 129)).toEqual([milk]);
    expect(receiptOf([{ ...milk, quantity: 0.5 }, { name: "Card", amount: -29, kind: "discount" }], 100))
      .toEqual([{ ...milk, quantity: 0.5 }, { name: "Card", amount: -29, kind: "discount" }]);
    expect(receiptOf([{ ...milk, name: "x".repeat(500) }], 129)![0]!.name).toHaveLength(160);
    for (const bad of [[], [milk, null], [{ ...milk, amount: 1.5 }], [{ ...milk, name: 5 }], [{ ...milk, kind: "tax" }], ["Milk"]]) {
      expect(receiptOf(bad, 129), JSON.stringify(bad)).toBeUndefined();
    }
    expect(receiptOf([milk], 130)).toBeUndefined();
  });

  it("keeps a markup, and a percent where the amount is what it comes to", () => {
    const dinner = { name: "Dinner", amount: 8415, kind: "item" };
    const tip = { name: "", amount: 842, kind: "tip", percent: 1000 };
    const card = { name: "Card fee", amount: 185, kind: "markup", percent: 200 };
    expect(receiptOf([dinner, tip, card], 9442)).toEqual([dinner, tip, card]);
    // The amount is what was paid: a percent that says another one is forgotten, and so is one that is no percent.
    expect(receiptOf([dinner, { ...tip, amount: 800 }], 9215)).toEqual([dinner, { name: "", amount: 800, kind: "tip" }]);
    expect(receiptOf([dinner, { ...tip, percent: "10" }], 9257)).toEqual([dinner, { name: "", amount: 842, kind: "tip" }]);
    expect(receiptOf([{ ...dinner, percent: 1000 }], 8415)).toEqual([dinner]);
  });

  it("adds categories, changes and hides built-in ones", async () => {
    const book = await open(memory());
    expect(book.categories()).toEqual(DEFAULT_CATEGORIES);
    await book.saveCategory({ id: "climb", emoji: "🧗", title: "Climbing" });
    await book.saveCategory({ id: "food", emoji: "🍕", title: "Eating out" });
    await book.deleteCategory("pet");
    const categories = book.categories();
    expect(categories.find((c) => c.id === "food")).toEqual({ id: "food", emoji: "🍕", title: "Eating out" });
    expect(categories.some((c) => c.id === "pet")).toBe(false);
    expect(categories.at(-1)!.id).toBe("climb");
    expect(categories.some((c) => c.id === GENERAL)).toBe(true);
    await book.deleteCategory("climb");
    expect(book.categories().some((c) => c.id === "climb")).toBe(false);
  });

  it("always has a category for what has none, under whatever name", async () => {
    const book = await open(memory());
    await book.deleteCategory(GENERAL);
    expect(book.categories()).toEqual(DEFAULT_CATEGORIES);
    // Even with a line that hides it, as an older version or another app might have left.
    await book.log.put([[`c:${GENERAL}`, 0]]);
    expect(book.categories().some((c) => c.id === GENERAL)).toBe(true);
    await book.saveCategory({ id: GENERAL, emoji: "📦", title: "Everything else" });
    expect(categoryOf(book.categories(), "no-such-category")).toEqual({ id: GENERAL, emoji: "📦", title: "Everything else" });
    expect(categoryOf(book.categories(), "food").title).toBe("Food");
    expect(categoryOf([], "food")).toEqual({ id: GENERAL, emoji: "🙂", title: "General" });
  });

  it("gives a named category the same id wherever it is made", async () => {
    expect(ownCategoryId("Climbing")).toMatch(/^x[0-9a-z]+$/);
    expect(ownCategoryId("  climbing ")).toBe(ownCategoryId("Climbing"));
    expect(ownCategoryId("Climbing")).not.toBe(ownCategoryId("Fishing"));
    expect(ownCategoryId("Рыбалка")).toBe(ownCategoryId("рыбалка"));
    // Deleted and made again, it is the same category: its expenses have it back.
    const book = await open(memory());
    const fishing = { id: ownCategoryId("Fishing"), emoji: "🎣", title: "Fishing" };
    await book.saveCategory(fishing);
    await book.deleteCategory(fishing.id);
    expect(categoryOf(book.categories(), fishing.id).id).toBe(GENERAL);
    await book.saveCategory({ ...fishing, id: ownCategoryId("fishing"), emoji: "🐟" });
    expect(categoryOf(book.categories(), fishing.id)).toEqual({ ...fishing, emoji: "🐟" });
  });

  it("has settings with defaults", async () => {
    const book = await open(memory());
    expect(book.settings()).toEqual({ currency: "USD", backupAt: 0, copies: true, remind: true, payTip: true, sounds: true, receiptDate: false, language: "", access: "" });
    await book.saveSettings({ currency: "RSD" });
    await book.saveSettings({ backupAt: 5 });
    expect(book.settings()).toEqual({ currency: "RSD", backupAt: 5, copies: true, remind: true, payTip: true, sounds: true, receiptDate: false, language: "", access: "" });
    // What was put away stays put away: only what was ever chosen is kept, next to the defaults.
    await book.saveSettings({ payTip: false });
    expect(book.settings()).toEqual({ currency: "RSD", backupAt: 5, copies: true, remind: true, payTip: false, sounds: true, receiptDate: false, language: "", access: "" });
  });
});

describe("repeating expenses", () => {
  it("adds everything that came due and moves on", () => {
    const { expenses, repeats } = dueExpenses([rent], unix(2026, 12, 20));
    expect(expenses.map((e) => e.date)).toEqual([unix(2026, 10, 1, 9), unix(2026, 11, 1, 9), unix(2026, 12, 1, 9)]);
    expect(expenses[0]).toMatchObject({ amount: 50_000, currency: "EUR", title: "Flat", note: "bank" });
    expect(repeats[0]!.done).toBe(unix(2026, 12, 1, 9));
    expect(dueExpenses(repeats, unix(2026, 12, 31))).toEqual({ expenses: [], repeats: [] });
  });

  it("adds an occurrence once when two devices are opened at the same time", async () => {
    const cloud = memory();
    const [phone, laptop] = [await open(cloud), await open(cloud, "laptop")];
    await phone.saveRepeat(rent);
    await laptop.log.refresh();
    await Promise.all([phone.catchUp(unix(2026, 12, 20)), laptop.catchUp(unix(2026, 12, 20))]);
    await Promise.all([phone.log.refresh(), laptop.log.refresh()]);
    expect(phone.expenses()).toHaveLength(3);
    expect(laptop.expenses()).toEqual(phone.expenses());
  });

  it("doesn't bring back an occurrence the user deleted", async () => {
    const book = await open(memory());
    await book.saveRepeat(rent);
    const added = await book.catchUp(unix(2026, 12, 20));
    await book.delete(added[0]!.id);
    await book.catchUp(unix(2026, 12, 21));
    expect(book.expenses()).toHaveLength(2);
  });
});

describe("reminders", () => {
  const now = unix(2026, 12, 20, 20);

  it("cover planned expenses and repeats, with no amounts", () => {
    const planned: Expense = { ...lunch, id: "plan", date: unix(2026, 12, 24, 18), title: "Dentist", category: "healthcare" };
    const list = reminders([lunch, planned], [rent], DEFAULT_CATEGORIES, now);
    expect(list.map((r) => [r.id, r.emoji, r.text])).toEqual([["plan", "💊", "Dentist"], ["rent", "🏠", "Flat"]]);
    expect(list[0]!.at).toEqual([planned.date]);
    expect(list[1]!.at).toHaveLength(18);
    expect(list[1]!.at[0]).toBe(unix(2027, 1, 1, 9));
    expect(JSON.stringify(list)).not.toContain("50000");
  });

  it("use the category's name when there is no title", () => {
    const [reminder] = reminders([{ ...lunch, date: now + 60, title: "" }], [], DEFAULT_CATEGORIES, now);
    expect(reminder!.text).toBe("Food");
  });
});

describe("randomId", () => {
  it("has only characters that are safe in links, all equally likely", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      const id = randomId(16, (bytes) => crypto.getRandomValues(bytes));
      expect(id).toMatch(/^[0-9A-Za-z]{16}$/);
      for (const c of id) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    expect(counts.size).toBe(62);
    const expected = (4000 * 16) / 62;
    for (const n of counts.values()) expect(Math.abs(n - expected)).toBeLessThan(expected * 0.2);
  });
});
