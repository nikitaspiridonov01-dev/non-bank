import { describe, expect, it } from "vitest";
import { type Foreign, type ForeignEntry, type OwnEntry, OUR_HEAD, Unreadable, planImport, planOwn, readForeign } from "../src/exchange/index.ts";

const unix = (y: number, m: number, d: number, hh = 12, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime() / 1000;
const NOW = unix(2026, 12, 27);

const read = (...lines: string[]): Foreign => {
  const foreign = readForeign([OUR_HEAD, ...lines].join("\n"));
  if (!foreign) throw new Error("not read");
  return foreign;
};
const own = (foreign: Foreign) => foreign.own!.map(({ key: _key, ...entry }) => entry);
const plain = ({ key: _key, ...entry }: ForeignEntry) => entry;
/** The first row of the user's own, as little of it as tells it apart. */
const one = (line: string) => { const [entry] = read(line).own!; return entry && [entry.income ? "+" : "-", entry.total, entry.currency]; };
const day = (text: string) => read(`expense,"${text}",Coffee,,3.40,EUR,,,`).own![0]?.date;
/** Who gave and who has what, by name. */
const shares = (foreign: Foreign, at = 0) => foreign.entries[at]!.shares.map(({ who, paid, owed }) => [foreign.people[who], paid, owed]);
const split = (payers: string, sharers: string, amount = "84.00") => read(`expense,2026-05-02,Dinner,Food,${amount},EUR,"${payers}","${sharers}",`);
const problems = (...lines: string[]) => read(...lines).issues!.map(({ row, title, problems: all }) => [row, title, all.map(({ what, said }) => (said ? `${what}: ${said}` : what))]);

const EXAMPLE = [
  "expense,2026-05-01,Coffee,Food,3.40,EUR,me,,",
  "expense,2026-05-02,Dinner,Food,84.00,EUR,me,me; Mila; Dan,",
  "expense,2026-05-03,Taxi,Transport,25.00,EUR,Dan,me=10.00; Dan=15.00,to the airport",
  "income,2026-05-05,Salary,Salary,2400.00,EUR,,,",
  "payback,2026-05-10,,,28.00,EUR,Mila,me,",
];

describe("the table an AI makes", () => {
  it("has what is the user's alone, what is shared, and what was given back", () => {
    const foreign = read(...EXAMPLE);
    expect({ ...foreign, entries: foreign.entries.map(plain), own: own(foreign) }).toEqual({
      service: "ours", name: "", people: ["me", "Mila", "Dan"], me: 0, skipped: 0, unsure: [], issues: [],
      own: [
        { income: false, date: unix(2026, 5, 1), title: "Coffee", category: "Food", currency: "EUR", total: 340, note: "" },
        { income: true, date: unix(2026, 5, 5), title: "Salary", category: "Salary", currency: "EUR", total: 240000, note: "" },
      ],
      entries: [
        { payback: false, date: unix(2026, 5, 2), title: "Dinner", category: "Food", emoji: "", currency: "EUR", total: 8400, note: "",
          shares: [{ who: 0, paid: 8400, owed: 2800 }, { who: 1, paid: 0, owed: 2800 }, { who: 2, paid: 0, owed: 2800 }] },
        { payback: false, date: unix(2026, 5, 3), title: "Taxi", category: "Transport", emoji: "", currency: "EUR", total: 2500, note: "to the airport",
          shares: [{ who: 0, paid: 0, owed: 1000 }, { who: 2, paid: 2500, owed: 1500 }] },
        { payback: true, date: unix(2026, 5, 10), title: "", category: "", emoji: "", currency: "EUR", total: 2800, note: "",
          shares: [{ who: 0, paid: 0, owed: 2800 }, { who: 1, paid: 2800, owed: 0 }] },
      ],
    });
  });

  it("is found in the middle of an answer, in a block, drawn with lines, or in several parts", () => {
    const [coffee, dinner] = [EXAMPLE[0]!, EXAMPLE[1]!];
    const counts = (text: string) => { const foreign = readForeign(text)!; return [foreign.own!.length, foreign.entries.length, foreign.issues!.length]; };
    expect(counts(`Here you are, all 2 of them:\n\n\`\`\`csv\n${OUR_HEAD}\n${coffee}\n${dinner}\n\`\`\`\n\nI assumed that Dan, Mila, you, and nobody else were at dinner.`)).toEqual([1, 1, 0]);
    expect(counts(`${OUR_HEAD}\r\n${coffee}\r\n\r\n${dinner}\r\n\r\nWhat I assumed: the coffee, the dinner, the year, the currency\r\n`)).toEqual([1, 1, 0]);
    expect(counts([
      "Here is the table:", "",
      "| nonbank-1 | date | title | category | amount | currency | paid_by | for | note |",
      "|---|:---:|---|---|---:|---|---|---|---|",
      "| expense | 2026-05-01 | Coffee | Food | 3.40 | EUR | me |  |  |",
      "| expense | 2026-05-02 | Dinner, with wine | Food | 84.00 | EUR | me | me; Mila; Dan |  |", "",
      "Tell me if | is wrong.",
    ].join("\n"))).toEqual([1, 1, 0]);
    expect(counts(`Part 1\n\`\`\`\n${OUR_HEAD}\n${coffee}\n\`\`\`\nPart 2, the rest of it, as asked, here:\n\`\`\`\n${OUR_HEAD}\n${dinner}\n\`\`\``)).toEqual([1, 1, 0]);
    // As a page is copied, with tabs; and as Excel writes it where a comma is what a fraction begins with.
    expect(counts([OUR_HEAD, coffee, dinner].join("\n").replaceAll(",", "\t"))).toEqual([1, 1, 0]);
    expect(counts([OUR_HEAD, coffee, 'expense,02.05.2026,Dinner,Food,"84,00",EUR,me,"me; Mila; Dan",'].join("\n").replaceAll(/,(?!00)/g, ";"))).toEqual([1, 1, 0]);
    expect(readForeign("nonbank-2,date,title\nexpense,2026-05-01,Coffee")).toBeNull();
    expect(readForeign("Write nonbank-1 first, then the names")).toBeNull();
  });

  it("knows its columns by their names in any order, and those in another language by their place", () => {
    const foreign = readForeign("nonbank-1,Amount,Date,Paid by,Split between,Currency,Description\nexpense,84.00,2026-05-02,me,me; Mila,EUR,Dinner\n")!;
    expect([foreign.entries[0]!.title, shares(foreign)]).toEqual(["Dinner", [["me", 8400, 4200], ["Mila", 0, 4200]]]);
    expect(readForeign("nonbank-1,дата,название,категория,сумма,валюта,кто платил,за кого,заметка\nрасход,2026-05-01,Кофе,Еда,3.40,EUR,я,,с собой\n")!.own![0]).toMatchObject({ title: "Кофе", category: "Еда", total: 340, note: "с собой" });
    expect(() => readForeign("nonbank-1,title,amount\nexpense,Coffee,3.40\n")).toThrow(Unreadable);
    expect(() => readForeign("nonbank-1,date,title\nexpense,2026-05-01,Coffee\n")).toThrow(Unreadable);
  });

  it("puts a cell together that a comma without quotes has cut", () => {
    expect(own(read("expense,2026-05-01,Bread, milk, eggs,Food,12.00,EUR,me,,"))[0]).toMatchObject({ title: "Bread, milk, eggs", category: "Food", total: 1200 });
    expect(own(read("expense,2026-05-01,Coffee,Food,3,40,EUR,me,,"))[0]).toMatchObject({ title: "Coffee", category: "Food", total: 340 });
    expect(own(read("expense,2026-05-01,Coffee,Food,3.40,EUR,me,,on the way, late"))[0]).toMatchObject({ title: "Coffee", note: "on the way, late" });
    expect(own(read("expense,2026-05-01,Coffee,Food,3.40,EUR,me,,,"))[0]).toMatchObject({ title: "Coffee", total: 340, note: "" });
    expect(shares(read("expense,2026-05-02,Dinner,Food,84.00,EUR,me,me, Mila, Dan,"))).toEqual([["me", 8400, 2800], ["Mila", 0, 2800], ["Dan", 0, 2800]]);
    expect(own(read('expense, 2026-05-01, "Bread, milk", Food, 12.00, EUR, me, ,'))[0]).toMatchObject({ title: "Bread, milk", total: 1200 });
  });
});

describe("a day of it", () => {
  it("is read in any way of writing that can mean one day only", () => {
    const first = unix(2026, 5, 1);
    expect(["2026-05-01", "2026-5-1", "2026/05/01", "2026.05.01", "01.05.2026", "1.5.26", "2026-05-01 18:30", "2026-05-01T18:30:00Z", "01.05.2026, 9:05"].map(day))
      .toEqual([first, first, first, first, first, first, unix(2026, 5, 1, 18, 30), unix(2026, 5, 1, 18, 30), unix(2026, 5, 1, 9, 5)]);
    expect(["05/05/2026", "17/05/2026", "05/17/2026"].map(day)).toEqual([unix(2026, 5, 5), unix(2026, 5, 17), unix(2026, 5, 17)]);
  });

  it("is not guessed: the third of April or the fourth of March is as another date of the table has it", () => {
    const dates = (...texts: string[]) => { const foreign = read(...texts.map((text) => `expense,${text},Coffee,,3.40,EUR,,,`)); return [foreign.own!.map(({ date }) => date), foreign.issues!.map(({ row }) => row)]; };
    expect(dates("03/04/2026", "17/04/2026")).toEqual([[unix(2026, 4, 3), unix(2026, 4, 17)], []]);
    expect(dates("03/04/2026", "04/17/2026")).toEqual([[unix(2026, 3, 4), unix(2026, 4, 17)], []]);
    expect(dates("03/04/2026")).toEqual([[], [2]]);
    expect(dates("03/04/2026", "17/04/2026", "04/17/2026")).toEqual([[unix(2026, 4, 17), unix(2026, 4, 17, 12, 1)], [2]]);
  });

  it("is none where it says none", () => {
    expect(["", "May", "2026-05", "2026-02-30", "31.04.2026", "00.00.2026"].map(day)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it("keeps the order of the table within it", () => {
    expect(read("expense,2026-05-01,A,,1.00,EUR,,,", "expense,2026-05-01,B,,1.00,EUR,me,me; Mila,", "expense,2026-05-01,C,,1.00,EUR,,,").own!.map(({ title, date }) => [title, date]))
      .toEqual([["A", unix(2026, 5, 1)], ["C", unix(2026, 5, 1, 12, 2)]]);
  });
});

describe("a sum of it", () => {
  it("is read however it is written", () => {
    const sum = (amount: string, currency = "EUR") => one(`expense,2026-05-01,Coffee,,"${amount}",${currency},,,`);
    expect(["3.40", "3,40", "1234.50", "1,234.50", "1.234,50", "1 234,50", "1’234.50", "€3.40", "3.40 €", "3.40 EUR", "~3.40", "3.4", "1.234.567"].map((amount) => sum(amount)?.[1]))
      .toEqual([340, 340, 123450, 123450, 123450, 123450, 123450, 340, 340, 340, 340, 340, 123456700]);
    expect([sum("€3.40", ""), sum("3.40 usd", ""), sum("3.40", ""), sum("3.40", "€"), sum("340", "JPY"), sum("0.0021", "BTC")])
      .toEqual([["-", 340, "EUR"], ["-", 340, "USD"], ["-", 340, null], ["-", 340, "EUR"], ["-", 340, "JPY"], ["-", 210000, "BTC"]]);
    expect(["", "0", "a lot", "40 or 50", "1.234", "999999999999"].map((amount) => sum(amount))).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it("is money that came back where it alone is below zero, and what was spent where a bank writes it so", () => {
    expect(read("expense,2026-05-01,Shoes,,90.00,EUR,,,", "expense,2026-05-02,Socks,,9.00,EUR,,,", "expense,2026-05-03,Shoes returned,,-90.00,EUR,,,").own!.map(({ income }) => income)).toEqual([false, false, true]);
    expect(read("expense,2026-05-01,Shoes,,-90.00,EUR,,,", "expense,2026-05-02,Socks,,-9.00,EUR,,,", "income,2026-05-03,Salary,,2000.00,EUR,,,").own!.map(({ income }) => income)).toEqual([false, false, true]);
  });
});

describe("what is shared in it", () => {
  it("is shared equally, by amounts, by percent, or with the rest between those nothing is said of", () => {
    expect(shares(split("me", "me; Mila; Dan"))).toEqual([["me", 8400, 2800], ["Mila", 0, 2800], ["Dan", 0, 2800]]);
    expect(shares(split("me", "me=20.00; Mila=64.00"))).toEqual([["me", 8400, 2000], ["Mila", 0, 6400]]);
    expect(shares(split("me", "me: €20,00; Mila: €64,00"))).toEqual([["me", 8400, 2000], ["Mila", 0, 6400]]);
    expect(shares(split("me", "me (25%); Mila (75%)"))).toEqual([["me", 8400, 2100], ["Mila", 0, 6300]]);
    expect(shares(split("me", "me=24.00; Mila; Dan"))).toEqual([["me", 8400, 2400], ["Mila", 0, 3000], ["Dan", 0, 3000]]);
    expect(shares(split("Mila", ""))).toEqual([["Mila", 8400, 0], ["me", 0, 8400]]);
    expect(shares(split("me=50.00; Mila=34.00", "me; Mila"))).toEqual([["me", 5000, 4200], ["Mila", 3400, 4200]]);
  });

  it("comes to the amount, whatever was rounded on the way; what is off by more is told about", () => {
    expect(shares(split("me", "me=33; Mila=33; Dan=33", "100"))).toEqual([["me", 10000, 3334], ["Mila", 0, 3333], ["Dan", 0, 3333]]);
    expect(shares(split("me", "me=33%; Mila=33%; Dan=33%", "100"))).toEqual([["me", 10000, 3334], ["Mila", 0, 3333], ["Dan", 0, 3333]]);
    expect(shares(split("me", "me=3.34; Mila=3.34; Dan=3.34", "10.00"))).toEqual([["me", 1000, 334], ["Mila", 0, 333], ["Dan", 0, 333]]);
    expect(split("me", "me=20; Mila=62").issues![0]!.problems[0]).toMatchObject({ what: "shares", comes: 8200 });
    expect(split("me", "me=20.00; Mila=60.00").issues).toEqual([{ row: 2, title: "Dinner", problems: [{ what: "shares", said: "", comes: 8000, total: 8400, currency: "EUR" }] }]);
    expect(split("me=50.00; Mila=50.00", "me; Mila").issues).toEqual([{ row: 2, title: "Dinner", problems: [{ what: "paid", said: "", comes: 10000, total: 8400, currency: "EUR" }] }]);
    expect(split("me", "me=2; Mila=1").issues![0]!.problems[0]).toMatchObject({ what: "shares", comes: 300 });
  });

  it("says where several paid and it doesn't say how much each", () => {
    const foreign = split("me; Mila", "me; Mila; Dan");
    expect([shares(foreign), foreign.unsure]).toEqual([[["me", 4200, 2800], ["Mila", 4200, 2800], ["Dan", 0, 2800]], ["Dinner"]]);
  });

  it("knows one person by one name, however it is written, and the user by any word for oneself", () => {
    expect(read("expense,2026-05-02,A,,10.00,EUR,Me,я; mila,", "expense,2026-05-03,B,,10.00,EUR,Mila,me; MILA; Boris (2nd floor),").people).toEqual(["me", "mila", "Boris (2nd floor)"]);
    expect(shares(split("me", "me=10; Mila=20; Mila=54"))).toEqual([["me", 8400, 1000], ["Mila", 0, 7400]]);
  });

  it("owes the others what came in for all of them to whoever took it", () => {
    expect(shares(read("income,2026-05-02,Deposit returned,,90.00,EUR,me,me; Mila; Dan,"))).toEqual([["me", 3000, 9000], ["Mila", 3000, 0], ["Dan", 3000, 0]]);
  });

  it("is given back by one to one, and to several as many times", () => {
    const foreign = read("payback,2026-05-10,for May,,30.00,EUR,me,Mila=10.00; Dan=20.00,", "payback,2026-05-11,,,20.00,EUR,Mila; Dan,,");
    expect(foreign.entries.map((entry, at) => [entry.payback, entry.total, entry.note, shares(foreign, at)])).toEqual([
      [true, 1000, "for May", [["Mila", 0, 1000], ["me", 1000, 0]]], [true, 2000, "for May", [["Dan", 0, 2000], ["me", 2000, 0]]],
      [true, 1000, "", [["Mila", 1000, 0], ["me", 0, 1000]]], [true, 1000, "", [["Dan", 1000, 0], ["me", 0, 1000]]],
    ]);
    expect(new Set(foreign.entries.map(({ key }) => key)).size).toBe(4);
  });

  it("leaves out what someone else paid for themselves", () => {
    expect(split("Mila", "Mila")).toMatchObject({ entries: [], own: [], issues: [], skipped: 1 });
  });
});

describe("what is wrong in it", () => {
  it("is said by the number of the row, all of it at once", () => {
    expect(problems(
      "expense,2026-05-01,Coffee,Food,3.40,EUR,me,,",
      "expense,,Lunch,Food,,EUR,me,,",
      "purchased,03/04/2026,Taxi,Transport,a lot,euros,me,,",
      "expense,2026-05-02,Dinner,Food,84.00,EUR,,me; Mila,",
      "payback,2026-05-10,,,28.00,EUR,me,,",
      "payback,2026-05-10,,,28.00,EUR,,,",
      "payback,2026-05-10,,,28.00,EUR,me; Mila,Dan; Boris,",
    )).toEqual([
      [3, "Lunch", ["day", "amount"]],
      [4, "Taxi", ["kind: purchased", "day: 03/04/2026", "amount: a lot", "currency: euros"]],
      [5, "Dinner", ["payer"]],
      [6, "", ["payee"]],
      [7, "", ["payer", "payee"]],
      [8, "", ["payback"]],
    ]);
  });
});

describe("the keys of its rows", () => {
  const keys = (foreign: Foreign) => [...foreign.own!, ...foreign.entries].map(({ key }) => key);

  it("stay when it is written in another way or has more in it, and tell two alike apart", () => {
    const first = keys(read(...EXAMPLE));
    expect(new Set(first).size).toBe(5);
    expect(keys(read("expense,2026-04-30,Tea,Food,2.00,EUR,,,", ...EXAMPLE)).slice(1)).toEqual(first);
    expect(keys(read("expense,01.05.2026,COFFEE,Drinks,\"€3,40\",,me,me,", 'expense,2026/05/02,Dinner,,84,€,Me,"Dan, Mila, me",late', ...EXAMPLE.slice(2)))).toEqual(first);
    const twice = keys(read(EXAMPLE[0]!, EXAMPLE[0]!));
    expect([twice[0], twice[1] !== twice[0]]).toEqual([first[0], true]);
  });
});

describe("what it comes to here", () => {
  it("is splits with the others, and expenses of the user's own", () => {
    const foreign = read(...EXAMPLE);
    const { splits, left } = planImport(foreign, {
      who: ["u1001", "pMila00000000", "pDan000000000"], me: "u1001", currency: "USD", kindOf: ({ category }) => ({ category: category.toLowerCase(), emoji: "🧾" }), handed: () => "", now: NOW,
    });
    expect([left, splits.map(({ kind, mode, title, total }) => [kind, mode, title, total])]).toEqual([0, [["expense", "equal", "Dinner", 8400], ["expense", "amounts", "Taxi", 2500], ["payback", "amounts", "", 2800]]]);
    const mine = planOwn(foreign.own!, { currency: "USD", kindOf: ({ category }) => ({ category: category.toLowerCase() }), now: NOW });
    expect(mine).toEqual({ left: 0, expenses: [
      { id: expect.stringMatching(/^f[0-9a-z]{11}$/), income: false, amount: 340, currency: "EUR", date: unix(2026, 5, 1), category: "food", title: "Coffee", note: "" },
      { id: expect.stringMatching(/^f[0-9a-z]{11}$/), income: true, amount: 240000, currency: "EUR", date: unix(2026, 5, 5), category: "salary", title: "Salary", note: "" },
    ] });
  });

  it("is in the currency the user names where a row names none, in its own units, and only where a day can be", () => {
    const { own: mine } = read("expense,2026-05-01,A,,1200,,,,", "expense,1999-05-01,B,,1,EUR,,,", "expense,2040-05-01,C,,1,EUR,,,", "expense,2026-05-01,D,,0.004,KWD,,,");
    const plan = (currency: string) => planOwn(mine as OwnEntry[], { currency, kindOf: () => ({ category: "general" }), now: NOW });
    expect([plan("EUR").expenses.map(({ amount, currency }) => [amount, currency]), plan("EUR").left]).toEqual([[[120000, "EUR"], [4, "KWD"]], 2]);
    expect(plan("JPY").expenses[0]).toMatchObject({ amount: 1200, currency: "JPY" });
    expect(plan("KWD").expenses[0]).toMatchObject({ amount: 1200000, currency: "KWD" });
  });
});
