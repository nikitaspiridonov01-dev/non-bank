// What happened before the demo opens: three weeks of splits between
// friends, and Alex's own expenses.

import { type Expense, type SplitLine, Book, CloudLog, breakdown, equalShares, itemShares } from "@nonbank/core";
import type { SplitData } from "@nonbank/server";
import { RECEIPT, evening, receiptLines } from "./receipt.ts";
import { CAST, type World } from "./world.ts";

const ALEX = `u${CAST.alex.id}`;
const MILA = `u${CAST.mila.id}`;
const BORIS = `u${CAST.boris.id}`;
const DAY = 86_400;

/** Returns the token of the invite Alex sent to Dan. */
export async function fill(world: World): Promise<{ invite: string }> {
  const [alex, mila, boris] = [world.api(CAST.alex), world.api(CAST.mila), world.api(CAST.boris)];
  const now = Math.floor(Date.now() / 1000);
  const at = (days: number) => now - Math.round(days * DAY);

  let vera = "";
  let dan = "";
  // Three coffees, each paid for by whoever drank it: that is how they met here.
  await world.ago(24, async () => {
    const [m, b] = [await alex("person_save", { name: "Mila" }), await alex("person_save", { name: "Boris" })];
    const members = [ALEX, m.id, b.id].map((id) => ({ id, paid: 320, owed: 320 }));
    const id = world.newId();
    await alex("split_save", { id, base: 0, split: split("Coffee", "☕️", "food", 960, at(24), members) });
    const { token } = await alex("invite_create", { split: id });
    await mila("invite_accept", { token, person: m.id });
    await boris("invite_accept", { token, person: b.id });
    dan = (await alex("person_save", { name: "Dan" })).id;
    vera = (await alex("person_save", { name: "Vera" })).id;
  });

  const save = (api: typeof alex, data: SplitData, lines?: SplitLine[]) => {
    const id = world.newId();
    return api("split_save", { id, base: 0, split: lines ? { ...data, lines } : data }).then(() => id);
  };
  const equally = (title: string, emoji: string, category: string, total: number, date: number, payer: string, people: string[], currency = "EUR") =>
    split(title, emoji, category, total, date,
      [...equalShares(total, people)].map(([id, owed]) => ({ id, paid: id === payer ? total : 0, owed })), "equal", currency);

  // Boris has said where to pay him: Alex, who owes him, sees it on his page and where the debt is settled.
  await world.ago(20, () => boris("details_save", { details: "Revolut @boris.demo\nIBAN DE00 0000 0000 0000 0000 00" }));
  // The two Alex shares most with are a group of their own, and some of what they shared since is counted in it.
  const group = "WeekendCrew1";
  await world.ago(20, () => alex("group_create", { id: group, name: "Weekend crew", people: [MILA, BORIS] }));
  const house = await world.ago(19, () => save(boris, equally("Weekend house", "🏡", "hotel", 36_000, at(19), BORIS, [ALEX, MILA, BORIS])));
  await world.ago(18, () => alex("group_bring", { id: group, splits: [house] }));
  // From here on it is said as they are made.
  await world.ago(15, () => save(alex, { ...equally("Concert tickets", "🎸", "entertainment", 9_600, at(15), ALEX, [ALEX, MILA, BORIS]), group }));
  await world.ago(12, () => save(alex, { ...payback(ALEX, BORIS, 5_000, at(12)), group }));
  await world.ago(9, () => save(alex, equally("Present for Vera’s sister", "🎁", "gift", 4_500, at(9), vera, [ALEX, MILA, vera])));
  await world.ago(6, () => save(boris, equally("Taxi to the airport", "🚕", "transport", 240_000, at(6), BORIS, [ALEX, BORIS], "RSD")));

  // The dinner, by items. Mila corrected it later.
  let dinner = "";
  await world.ago(3, async () => {
    const people = [ALEX, MILA, BORIS, dan];
    const had = [[ALEX], [BORIS], [MILA], [ALEX, MILA], [MILA, BORIS], [dan], [ALEX, dan], people, []];
    const lines = receiptLines().map((line, i) => ({ ...line, assignees: had[i]! }));
    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    const data = (now: SplitLine[]): SplitData => ({
      ...split(RECEIPT.store, "🍕", "food", total, at(3), [...itemShares(now, people)].map(([id, owed]) => ({ id, paid: id === ALEX ? total : 0, owed })), "items"),
      bought: evening(at(3)),
    });
    dinner = await save(alex, data(lines), lines);
    const fixed = lines.map((line, i) => (i === 3 ? { ...line, assignees: [ALEX] } : line));
    await mila("sync");
    await mila("split_save", { id: dinner, base: 1, split: { ...data(fixed), lines: fixed } });
    if (breakdown(fixed, people).size !== people.length) throw new Error("unreachable");
  });
  await world.ago(1.1, () => save(alex, equally("Groceries for the party", "🛒", "groceries", 6_240, at(1.1), ALEX, [ALEX, MILA, dan])));

  await personal(world, at);
  return { invite: (await alex("invite_create", { split: dinner })).token };
}

function split(
  title: string, emoji: string, category: string, total: number, date: number, members: SplitData["members"],
  mode: SplitData["mode"] = "amounts", currency = "EUR",
): SplitData {
  return { kind: "expense", mode, title, emoji, category, note: "", currency, total, date, members };
}

function payback(from: string, to: string, amount: number, date: number): SplitData {
  return {
    ...split("", "💸", "payback", amount, date, [{ id: from, paid: amount, owed: 0 }, { id: to, paid: 0, owed: amount }]),
    kind: "payback",
  };
}

async function personal(world: World, at: (days: number) => number): Promise<void> {
  const { cloud, local } = world.storage("alex");
  const book = new Book(new CloudLog({ cloud, local, device: "laptop" }));
  await book.log.refresh();
  const spent: [days: number, amount: number, category: string, title: string, currency?: string][] = [
    [0.1, 340, "food", "Coffee and a croissant"], [0.4, 1_870, "groceries", "Maxi"], [1.2, 260, "transport", "Bus"],
    [2.1, 2_990, "fashion", "Scarf"], [2.3, 940, "food", "Lunch"], [3.2, 1_240, "healthcare", "Pharmacy"],
    [4.1, 380, "food", "Coffee"], [4.6, 4_310, "groceries", "Lidl"], [5.4, 1_450, "food", "Ramen"],
    [7.2, 129_000, "utilities", "Electricity", "RSD"], [8.1, 1_099, "subscription", "Music"], [9.3, 790, "food", "Lunch"],
    [10.5, 5_200, "groceries", "Market"], [12.2, 1_800, "entertainment", "Cinema"], [14.1, 620, "transport", "Fuel share"],
    [16.4, 3_640, "groceries", "Lidl"], [18.3, 2_400, "family", "Flowers for mom"], [21.5, 45_000, "rent", "Rent"],
    [23.2, 890, "food", "Bakery"], [26.1, 6_900, "electronics", "Headphones"], [29.4, 4_100, "groceries", "Lidl"],
    [33.2, 1_250, "food", "Pho"], [36.4, 2_100, "pet", "Cat food"], [39.5, 3_300, "groceries", "Market"],
  ];
  const month = (day: number, amount: number, category: string, title: string) => ({
    id: world.newId().slice(0, 8),
    rule: { every: "month" as const, days: [day], time: "10:00" },
    template: { income: false, amount, currency: "EUR", category, title, note: "" },
    done: at(0),
  });
  const repeats = [month(1, 45_000, "rent", "Rent"), month(28, 1_099, "subscription", "Music")];
  // What a repeat added last month has the id a repeat gives: the app marks such an expense as one that came by itself.
  const idOf = (title: string, date: number) => {
    const repeat = repeats.find(({ template }) => template.title === title);
    return repeat ? `${repeat.id}.${Math.floor(date / 60).toString(36)}` : world.newId().slice(0, 8);
  };
  // One of them was read from a receipt: what was bought is kept with it.
  const receipts: Record<string, [name: string, amount: number, quantity?: number][]> = {
    Maxi: [["Milk 1L", 258, 2], ["Bread", 149], ["Eggs", 319, 10], ["Cheese", 465], ["Tomatoes", 239, 0.6], ["Olive oil", 440]],
  };
  const expense = ([days, amount, category, title, currency = "EUR"]: (typeof spent)[number], income = false): Expense => ({
    id: idOf(title, at(days)), income, amount, currency, date: at(days), category, title, note: "",
    ...(receipts[title] ? { bought: evening(at(days)), lines: receipts[title].map(([name, cost, quantity]) => ({ name, amount: cost, kind: "item" as const, ...(quantity ? { quantity } : {}) })) } : {}),
  });
  await book.save(...spent.map((entry) => expense(entry)), expense([22.2, 240_000, "salary", "Salary"], true));
  await book.saveRepeat(...repeats);
  await book.saveSettings({ currency: "EUR" });
}
