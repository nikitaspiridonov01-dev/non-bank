// The demo with a great deal in it: what the screens come to for someone who
// has shared everything with everyone for a year. Twenty friends, debts in a
// dozen currencies, dinners of fifteen, long names, tiny and huge amounts.
// It is laid over the usual story, so everybody of that is in it as well.

import { type Expense, type SplitLine, Book, CloudLog, allocate, equalShares, itemShares, minorDigits, settled } from "@nonbank/core";
import { WALLET_KEY, encodeWallet, recognise, walletId } from "@nonbank/core/chains";
import type { SplitData } from "@nonbank/server";
import { SAMPLE_WALLETS } from "./chain.ts";
import { evening } from "./receipt.ts";
import { fill } from "./story.ts";
import { CAST, type World } from "./world.ts";

const ALEX = `u${CAST.alex.id}`;
const MILA = `u${CAST.mila.id}`;
const BORIS = `u${CAST.boris.id}`;
const DAY = 86_400;

/** The same numbers on every visit: what was looked at once can be looked at again. */
function dice(seed: number): (from: number, to: number) => number {
  let state = seed;
  return (from, to) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fff_ffff;
    return from + Math.floor((state / 0x8000_0000) * (to - from + 1));
  };
}

/** Friends who aren't in the app: long names and short ones, two of the same name, other alphabets. */
const FRIENDS = {
  sasha: "Александра Константинопольская", max: "Maximilian von Hohenstein-Waldburg", anna: "Anna", annaP: "Anna P.", yo: "Йо", soren: "Søren",
  giorgos: "Γιώργος Παπαδόπουλος", lyosha: "Лёша из Казани", priya: "Priya", jb: "Jean-Baptiste", chloe: "Chloé", tomas: "Tomás", yuki: "Yuki", noor: "Noor",
  katya: "Катя (соседка)", leo: "Leo",
} as const;
type Name = keyof typeof FRIENDS;

/** The dinner for fifteen: two and thirty lines, some of them had by many. The numbers say who had each, from the head of the table. */
const FEAST: readonly [name: string, amount: number, whose: readonly number[] | "all", quantity?: number][] = [
  ["Оливье", 1_450, "all", 3], ["Селёдка под шубой", 1_290, [0, 3, 5, 7, 9, 11], 2], ["Холодец с хреном", 990, [3, 9, 10]], ["Burrata, heirloom tomatoes and basil oil", 1_690, [1, 2, 4]],
  ["Борщ с пампушками", 850, [0]], ["Борщ с пампушками", 850, [3]], ["Борщ без пампушек", 790, [9]], ["French onion soup", 920, [12]],
  ["Утка с яблоками на компанию, подаётся с брусничным соусом", 7_800, [0, 1, 2, 3, 5, 6, 8, 10], 2], ["Ribeye 400 g", 4_350, [4]], ["Ribeye 400 g", 4_350, [7]], ["Sea bass", 2_890, [11]],
  ["Mushroom risotto", 1_750, [12]], ["Вареники с вишней", 890, [9, 10]], ["Пельмени", 1_090, [13]], ["Veggie burger", 1_390, [14]], ["Fries", 520, [13, 14], 2],
  ["Prosecco", 3_600, [0, 1, 2, 5, 6, 7, 11, 12], 3], ["Barolo 2019", 8_900, [4, 7, 8]], ["Морс клюквенный", 450, [3]], ["Морс клюквенный", 450, [10]], ["Компот", 300, [9]],
  ["Lemonade", 480, [13]], ["Lemonade", 480, [14]], ["Espresso", 280, [4]], ["Espresso", 280, [7]], ["Cappuccino", 390, [1]], ["Чай с чабрецом", 650, "all", 2],
  ["Медовик", 690, [0, 3, 9]], ["Наполеон", 720, [5, 6, 10]], ["Cheesecake", 750, [2]], ["Sparklers", 100, "all", 15],
];

export async function crowd(world: World): Promise<void> {
  await fill(world);
  const [alex, mila, boris] = [world.api(CAST.alex), world.api(CAST.mila), world.api(CAST.boris)];
  const now = Math.floor(Date.now() / 1000);
  const at = (days: number) => now - Math.round(days * DAY);

  const id = {} as Record<Name, string>;
  await world.ago(300, async () => {
    for (const name of Object.keys(FRIENDS) as Name[]) id[name] = (await alex("person_save", { name: FRIENDS[name] })).id;
  });
  const f = id;

  type Api = typeof alex;
  const save = async (api: Api, days: number, data: SplitData, lines?: readonly SplitLine[]): Promise<string> => {
    const split = world.newId();
    await world.ago(days, () => api("split_save", { id: split, base: 0, split: lines ? { ...data, lines } : data }));
    return split;
  };
  interface About { title: string; emoji: string; category: string; currency?: string; note?: string }
  const split = (about: About, days: number, total: number, mode: SplitData["mode"], members: SplitData["members"], more: Partial<SplitData> = {}): SplitData =>
    ({ kind: "expense", mode, currency: "EUR", note: "", ...about, total, date: at(days), members, ...more });
  /** What everyone put in, next to what everyone owes. */
  const both = (owed: ReadonlyMap<string, number>, paid: Readonly<Record<string, number>>): SplitData["members"] =>
    [...new Set([...owed.keys(), ...Object.keys(paid)])].map((who) => ({ id: who, paid: paid[who] ?? 0, owed: owed.get(who) ?? 0 }));
  const evenly = (about: About, days: number, total: number, payer: string, people: readonly string[]) =>
    split(about, days, total, "equal", both(equalShares(total, people), { [payer]: total }));
  const back = (days: number, from: string, to: string, amount: number, currency = "EUR"): SplitData =>
    ({ kind: "payback", mode: "amounts", title: "", emoji: "💸", category: "payback", note: "", currency, total: amount, date: at(days), members: both(new Map([[to, amount]]), { [from]: amount }) });

  // By items, fifteen at the table, with a discount, the service and a tip as percents of what stands before them.
  const table = [ALEX, MILA, BORIS, f.sasha, f.max, f.anna, f.annaP, f.jb, f.chloe, f.lyosha, f.katya, f.soren, f.giorgos, f.yo, f.leo];
  const feast = settled<SplitLine>([
    ...FEAST.map(([name, amount, whose, quantity], i): SplitLine => ({
      id: `f${i}`, kind: "item", name, amount, assignees: whose === "all" ? table : whose.map((seat) => table[seat]!), ...(quantity ? { quantity } : {}),
      // The duck was had by eight, and three of them had twice as much of it.
      ...(name.startsWith("Утка") ? { weights: { unit: "parts" as const, of: Object.fromEntries((whose as readonly number[]).map((seat, k) => [table[seat]!, k < 3 ? 2 : 1])) } } : {}),
    })),
    { id: "off", kind: "discount", name: "Birthday discount", amount: 0, percent: 1000, assignees: [] },
    { id: "service", kind: "fee", name: "Сервисный сбор", amount: 0, percent: 1250, assignees: [] },
    { id: "tip", kind: "tip", name: "Tip", amount: 0, percent: 500, assignees: [] },
  ]);
  const bill = feast.reduce((sum, line) => sum + line.amount, 0);
  const printed = { bought: evening(at(2.2)) };
  const dinner = await save(alex, 2.2, split({ title: "New Year’s dinner for fifteen", emoji: "🎄", category: "food" }, 2.2, bill, "items", both(itemShares(feast, table), { [ALEX]: bill }), printed), feast);
  // It was put right many times since, by three people: a long history.
  let version = 1;
  for (const [n, api] of [mila, boris, alex, mila, alex, boris, mila, alex].entries()) {
    const lines = feast.map((line, i) => (i === n + 4 ? { ...line, assignees: [...line.assignees, table[n + 1]!].filter((who, k, all) => all.indexOf(who) === k) } : line));
    await world.ago(2 - n * 0.2, async () => {
      await api("sync");
      await api("split_save", { id: dinner, base: version, split: { ...split({ title: n % 2 ? "New Year’s dinner for fifteen" : "New Year’s dinner, all of us", emoji: "🎄", category: "food" }, 2.2, bill, "items", both(itemShares(lines, table), { [ALEX]: bill }), printed), lines } });
    });
    version += 1;
  }

  // By days, by parts and by percent.
  const by = (about: About, days: number, total: number, unit: "days" | "parts" | "percent", of: Record<string, number>, paid: Record<string, number>) => {
    const people = Object.keys(of);
    const parts = allocate(total, Object.values(of));
    return split(about, days, total, "amounts", both(new Map(people.map((who, i) => [who, parts[i]!])), paid), { weights: { unit, of } });
  };
  await save(boris, 41, by({ title: "Ski chalet, seven nights", emoji: "🎿", category: "hotel", currency: "CHF" }, 41, 462_000, "days",
    { [ALEX]: 7, [MILA]: 7, [BORIS]: 7 }, { [BORIS]: 462_000 }));
  await save(alex, 40, by({ title: "Lift passes and lessons", emoji: "🚠", category: "entertainment", currency: "CHF" }, 40, 128_450, "days",
    { [ALEX]: 5, [MILA]: 5, [f.sasha]: 7, [f.soren]: 3, [f.jb]: 2, [f.chloe]: 2, [f.anna]: 6, [f.leo]: 1, [f.yo]: 7 }, { [f.sasha]: 128_450 }));
  await save(alex, 25, by({ title: "Office party", emoji: "🎉", category: "food", currency: "RON" }, 25, 348_050, "parts",
    { [ALEX]: 2, [f.sasha]: 1, [f.max]: 1, [f.anna]: 1, [f.annaP]: 1, [f.priya]: 1, [f.tomas]: 3, [f.yuki]: 1, [f.noor]: 1, [f.giorgos]: 2, [f.lyosha]: 1, [f.leo]: 1 }, { [ALEX]: 348_050 }));
  await save(alex, 17, by({ title: "Shared flat: electricity, gas and water", emoji: "💡", category: "utilities" }, 17, 21_737, "percent",
    { [ALEX]: 3_333, [f.katya]: 2_175, [f.lyosha]: 2_175, [f.soren]: 1_250, [f.yo]: 1_067 }, { [f.katya]: 21_737 }));
  // By amounts, and three of them put in something.
  await save(alex, 33, split({ title: "Flat, petrol and the ferry", emoji: "⛴️", category: "transport", note: "Ferry 118, petrol 96.40, the rest is the flat" }, 33, 96_440, "amounts",
    both(new Map([[ALEX, 24_110], [MILA, 30_000], [BORIS, 18_220], [f.tomas, 24_110]]), { [ALEX]: 50_000, [MILA]: 11_800, [f.tomas]: 34_640 })));
  // Paid for someone else.
  await save(alex, 12, split({ title: "Flight for Chloé", emoji: "✈️", category: "transport", currency: "CHF" }, 12, 18_990, "equal", both(new Map([[f.chloe, 18_990]]), { [ALEX]: 18_990 })));
  await save(alex, 13, split({ title: "Headphones", emoji: "🎧", category: "electronics", currency: "GBP" }, 13, 24_900, "equal", both(new Map([[ALEX, 24_900]]), { [f.priya]: 24_900 })));

  // Everyone, and an amount that doesn't divide; a name as long as it can be, with a long note.
  const all = [ALEX, MILA, BORIS, ...Object.values(f)];
  await save(alex, 8, evenly({ title: "Cake for everyone", emoji: "🎂", category: "food" }, 8, 10_001, ALEX, all));
  await save(alex, 4.4, evenly({
    title: "Подарок Кате и Лёше: кофемашина, зерно и курс бариста вдвоём", emoji: "🎁", category: "gift",
    note: "Скидываемся до пятницы.\n\n1. Кофемашина, 612 евро, заказана, приедет в среду\n2. Зерно: Эфиопия и Колумбия, по килограмму\n3. Курс бариста на двоих, запись открыта до марта\n\nАдрес доставки у Александры. Если кто-то ещё захочет участвовать, напишите мне, и я пересчитаю доли. Открытка подписана от всех, но место для ваших слов ещё есть. Спасибо!",
  }, 4.4, 74_850, MILA, [ALEX, MILA, BORIS, f.sasha, f.max, f.anna, f.priya, f.noor]));

  // Amounts of every size, in every kind of money: none after the point, three after it, coins.
  await save(alex, 60, evenly({ title: "Villa with a pool, two weeks", emoji: "🏝️", category: "hotel", currency: "IDR" }, 60, 4_530_000_000, f.max, [ALEX, f.max, f.priya, f.yuki]));
  await save(alex, 58, evenly({ title: "Ramen", emoji: "🍜", category: "food", currency: "JPY" }, 58, 3_401, ALEX, [ALEX, f.yuki]));
  await save(alex, 57, back(57, f.yuki, ALEX, 1_699, "JPY"));
  await save(alex, 30, evenly({ title: "Desert tour", emoji: "🐪", category: "entertainment", currency: "KWD" }, 30, 97_355, f.noor, [ALEX, f.noor, f.priya]));
  await save(alex, 28, evenly({ title: "Domain and hosting", emoji: "🌐", category: "subscription", currency: "USDT" }, 28, 241 * 10 ** minorDigits("USDT") + 1, ALEX, [ALEX, f.priya]));
  await save(alex, 27, evenly({ title: "A bet on the final", emoji: "⚽️", category: "entertainment", currency: "BTC" }, 27, Math.round(0.00084 * 10 ** minorDigits("BTC")), f.leo, [ALEX, f.leo]));
  await save(alex, 90, evenly({ title: "Kitchen", emoji: "🛠️", category: "maintenance", currency: "USD" }, 90, 2_469_134, ALEX, [ALEX, f.max]));
  await save(alex, 26, evenly({ title: "Baklava", emoji: "🍯", category: "food", currency: "TRY" }, 26, 128_000, BORIS, [ALEX, BORIS]));

  // Debts in many kinds of money at once, some one way and some the other: Mila in six, Sasha in francs and in lei.
  await save(mila, 45, evenly({ title: "Fondue", emoji: "🫕", category: "food", currency: "CHF" }, 45, 13_260, MILA, [ALEX, MILA]));
  await save(alex, 44, evenly({ title: "Train to Brașov", emoji: "🚆", category: "transport", currency: "RON" }, 44, 21_400, ALEX, [ALEX, MILA, f.sasha]));
  await save(mila, 37, evenly({ title: "Theatre in London", emoji: "🎭", category: "entertainment", currency: "GBP" }, 37, 15_700, MILA, [ALEX, MILA]));
  await save(alex, 36, evenly({ title: "Pancakes", emoji: "🥞", category: "food", currency: "USD" }, 36, 3_862, ALEX, [ALEX, MILA]));
  await save(mila, 35, evenly({ title: "Sushi", emoji: "🍣", category: "food", currency: "JPY" }, 35, 9_800, MILA, [ALEX, MILA]));
  await save(alex, 22, evenly({ title: "Hut in the Carpathians", emoji: "⛰️", category: "hotel", currency: "RON" }, 22, 96_000, f.sasha, [ALEX, f.sasha]));

  // All square, by one payment and by two splits that cancel out.
  await save(alex, 70, evenly({ title: "Bouillabaisse", emoji: "🍲", category: "food" }, 70, 8_400, ALEX, [ALEX, f.jb]));
  await save(alex, 65, back(65, f.jb, ALEX, 4_200));
  await save(alex, 55, evenly({ title: "Padel court", emoji: "🎾", category: "entertainment" }, 55, 3_200, ALEX, [ALEX, f.giorgos]));
  await save(alex, 54, evenly({ title: "Padel court again", emoji: "🎾", category: "entertainment" }, 54, 3_200, f.giorgos, [ALEX, f.giorgos]));

  // And a year of small things with whoever was there.
  const roll = dice(2027);
  const SMALL: readonly [title: string, emoji: string, category: string, from: number, to: number][] = [
    ["Pizza", "🍕", "food", 1_800, 6_400], ["Taxi", "🚕", "transport", 700, 3_900], ["Кино", "🍿", "entertainment", 1_600, 4_800], ["Groceries", "🛒", "groceries", 1_900, 11_000],
    ["Кофе", "☕️", "food", 480, 1_900], ["Brunch", "🍳", "food", 2_400, 9_900], ["Petrol", "⛽️", "transport", 3_800, 9_500], ["Боулинг", "🎳", "entertainment", 2_800, 9_000],
    ["Museum", "🏛️", "entertainment", 1_200, 6_600], ["Баня", "🧖", "entertainment", 4_000, 16_000], ["Board games café", "🎲", "entertainment", 1_500, 6_000], ["Суши", "🍣", "food", 2_600, 12_000],
  ];
  for (let i = 0; i < 64; i += 1) {
    const [title, emoji, category, from, to] = SMALL[roll(0, SMALL.length - 1)]!;
    const friends = Object.values(f);
    const people = new Set([ALEX]);
    if (i % 3 === 0) people.add(MILA);
    if (i % 4 === 0) people.add(BORIS);
    for (let more = roll(1, 4); more > 0; more -= 1) people.add(friends[roll(0, friends.length - 1)]!);
    const list = [...people];
    const days = 5 + i * 4.4 + roll(0, 3);
    await save(alex, days, evenly({ title, emoji, category }, days, roll(from, to), list[i % 2 === 0 ? 0 : roll(0, list.length - 1)]!, list));
  }

  // Splits still to come: for a day, every month, every week.
  const plan = async (name: About, total: number, people: readonly string[], rule: object | null, first: number, step: number, times: number) => {
    const { date: _, ...template } = evenly(name, 0, total, ALEX, people);
    await alex("plan_save", { id: world.newId().replace(/[^0-9A-Za-z]/g, "0").slice(0, 12), base: 0, split: template, ...(rule ? { rule } : {}), at: Array.from({ length: times }, (_, i) => now + Math.round((first + i * step) * DAY)) } as never);
  };
  await plan({ title: "Flights to Lisbon", emoji: "✈️", category: "transport" }, 84_300, [ALEX, MILA, f.anna, f.tomas], null, 21, 0, 1);
  await plan({ title: "Rent for the three of us", emoji: "🏠", category: "rent" }, 165_000, [ALEX, f.katya, f.lyosha], { every: "month", days: [5], time: "10:00" }, 9, 30, 12);
  await plan({ title: "Cleaning", emoji: "🧹", category: "maintenance" }, 4_500, [ALEX, f.katya, f.lyosha], { every: "week", days: [6], time: "09:00" }, 4, 7, 12);
  await world.ago(20, () => mila("details_save", { details: "Bank of the Example, Zürich\nMila Example\nIBAN CH00 0000 0000 0000 0000 0\nBIC EXAMPLEXXX\n\nRevolut @mila.demo\nPayPal mila@example.org" }));

  // Groups of every size: a large one with many kinds of money in it, and with someone from outside; one that nothing was brought into yet,
  // though there is what could be (`null`); and two in which nothing was ever shared.
  const groups: [id: string, name: string, people: string[], also: string[] | null][] = [
    ["SkiInTheAlps", "Лыжи", [MILA, BORIS, f.sasha, f.soren, f.jb, f.chloe, f.anna, f.leo, f.yo], ["Flat, petrol and the ferry"]],
    ["BakerStreet1", "Flat on Baker Street", [f.katya, f.lyosha, f.soren, f.yo], []],
    ["GamesOnWed12", "Настольные игры в среду", [MILA, f.priya, f.noor, f.yuki], null],
    ["OfficeLunch1", "Office", [f.sasha, f.max, f.anna, f.annaP, f.priya, f.tomas, f.yuki, f.noor, f.giorgos, f.lyosha, f.leo], []],
  ];
  const free = new Map((await alex("sync")).splits.map((split) => [split.id, split]));
  for (const [group, name, people, also] of groups) {
    const inside = new Set([ALEX, ...people]);
    const theirs = [...free.values()].filter((split) => also?.includes(split.title) || split.members.every((member) => inside.has(member.id)));
    for (const split of theirs) free.delete(split.id);
    await world.ago(100, () => alex("group_create", { id: group, name, people }));
    if (also) await alex("group_bring", { id: group, splits: theirs.map((split) => split.id) });
  }
  await world.ago(110, () => alex("group_create", { id: "FamilyOfFour", name: "Семья", people: [f.max, f.katya] }));
  await world.ago(120, () => alex("group_create", { id: "TheBandAgain", name: "Band", people: [f.tomas, f.giorgos] }));

  await personal(world, f, at, roll);
}

/** Alex's own: a year of expenses, categories of their own, everything that repeats, notes and wallets. */
async function personal(world: World, f: Record<Name, string>, at: (days: number) => number, roll: ReturnType<typeof dice>): Promise<void> {
  const { cloud, local } = world.storage("alex");
  const book = new Book(new CloudLog({ cloud, local, device: "desktop" }));
  await book.log.refresh();
  const own: [id: string, emoji: string, title: string][] = [
    ["bike", "🚲", "Велосипед и запчасти"], ["kids", "🧸", "Дети"], ["coffee", "☕️", "Coffee beans"], ["garden", "🪴", "Растения"], ["taxes", "🧾", "Налоги и пошлины"],
    ["books", "📚", "Books"], ["barber", "💈", "Стрижка"], ["charity", "💛", "Благотворительность"], ["music", "🎹", "Уроки музыки"], ["photo", "📷", "Film and prints"], ["vinyl", "💿", "Vinyl"],
  ];
  for (const [id, emoji, title] of own) await book.saveCategory({ id, emoji, title });
  const OWN: readonly [title: string, category: string, from: number, to: number, currency?: string][] = [
    ["Lidl", "groceries", 1_200, 7_900], ["Пятёрочка", "groceries", 600, 3_400], ["Lunch", "food", 850, 1_900], ["Coffee", "food", 280, 590], ["Bus", "transport", 180, 320], ["Bolt", "transport", 450, 1_900],
    ["Аптека", "healthcare", 520, 4_300], ["Книга", "books", 900, 3_200], ["Стрижка", "barber", 1_800, 3_000], ["Beans, 1 kg", "coffee", 1_900, 3_400], ["Кофе", "food", 250, 520], ["Bakery", "food", 190, 780],
    ["Тормозные колодки", "bike", 1_100, 4_900], ["Plant pots", "garden", 700, 3_600], ["Донат", "charity", 1_000, 5_000], ["Piano lesson", "music", 3_500, 3_500], ["Cat food", "pet", 1_400, 5_200],
    ["Fondue set", "general", 4_900, 8_900, "CHF"], ["Souvenirs", "gift", 900, 6_000, "RON"], ["Metro card", "transport", 1_500, 3_000, "JPY"], ["T-shirt", "fashion", 1_500, 4_500], ["Vinyl", "vinyl", 1_800, 4_200],
  ];
  const id = () => world.newId().slice(0, 8);
  const spent: Expense[] = [];
  for (let days = 0.7; days < 380; days += roll(6, 26) / 20) {
    const [title, category, from, to, currency = "EUR"] = OWN[roll(0, OWN.length - 1)]!;
    spent.push({ id: id(), income: false, amount: roll(from, to), currency, date: at(days), category, title, note: roll(0, 14) === 0 ? "По скидке, в следующий раз взять сразу две упаковки" : "" });
  }
  for (let month = 0; month < 12; month += 1) spent.push({ id: id(), income: true, amount: 312_000 + month * 1_500, currency: "EUR", date: at(20 + month * 30.4), category: "salary", title: "Salary", note: "" });
  spent.push({ id: id(), income: true, amount: 123_456_789, currency: "EUR", date: at(75), category: "investments", title: "Sold the flat", note: "" });
  await book.save(...spent);
  const every = (rule: object, amount: number, category: string, title: string, currency = "EUR") =>
    ({ id: id(), rule, template: { income: false, amount, currency, category, title, note: "" }, done: at(0) }) as never;
  await book.saveRepeat(
    every({ every: "month", days: [3], time: "10:00" }, 3_990, "utilities", "Internet"), every({ every: "month", days: [12], time: "10:00" }, 1_500, "subscription", "Phone"),
    every({ every: "week", days: [2], time: "19:00" }, 3_500, "music", "Piano lesson"), every({ every: "month", days: [15], time: "09:00" }, 4_900, "healthcare", "Gym"),
    every({ every: "month", days: [20], time: "09:00" }, 999, "subscription", "Облако для фотографий и резервных копий"), every({ every: "year", month: 3, day: 14, time: "09:00" }, 38_000, "general", "Insurance", "CHF"),
  );
  await book.log.put([
    [`n:${f.sasha}`, "Карта для переводов: 0000 0000 0000 0000, банк «Пример»\nНе ест рыбу и орехи"], [`n:${f.max}`, "IBAN DE00 0000 0000 0000 0000 00"], [`n:${MILA}`, "Любит, когда долг возвращают в франках"],
  ]);
  await book.log.put(SAMPLE_WALLETS.slice(0, 2).flatMap((address, i): [string, unknown][] => {
    const read = recognise(address);
    if (!read) return [];
    const wallet = { ...read, id: walletId(read.family, read.address), name: ["Кошелёк на каждый день", "Savings"][i]!, added: at(60) };
    return [[WALLET_KEY + wallet.id, encodeWallet(wallet)]];
  }));
}
