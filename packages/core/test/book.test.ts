import { describe, expect, it } from "vitest";
import {
  Book, CloudLog, type CloudStore, DEFAULT_CATEGORIES, type Expense, GENERAL, type Repeat, categoryOf, dueExpenses, ownCategoryId, randomId,
  reminders,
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
    expect(book.settings()).toEqual({ currency: "USD", backupAt: 0, copies: true, remind: true });
    await book.saveSettings({ currency: "RSD" });
    await book.saveSettings({ backupAt: 5 });
    expect(book.settings()).toEqual({ currency: "RSD", backupAt: 5, copies: true, remind: true });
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
