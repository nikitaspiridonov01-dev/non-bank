import { describe, expect, it } from "vitest";
import {
  type Foreign, type ForeignEntry, type OwnSplit, Unreadable, type Written, categoryFor, dayOf, planImport, readForeign, readTable, toWrite, writeBills, writeTable,
} from "../src/exchange/index.ts";
import { number } from "../src/exchange/table.ts";

const unix = (y: number, m: number, d: number, hh = 12, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime() / 1000;
const NOW = unix(2026, 12, 27);

/** An entry without its key, for comparing what was read. */
const plain = ({ key: _key, ...entry }: ForeignEntry) => entry;
const read = (text: string): Foreign => {
  const foreign = readForeign(text);
  if (!foreign) throw new Error("not read");
  return foreign;
};
const expense = { payback: false, emoji: "", note: "" };
const payback = { payback: true, title: "", category: "", emoji: "", note: "" };

describe("tables as text", () => {
  it("reads cells in quotes, with the separators and line breaks inside them", () => {
    expect(readTable('a,"b, c","d ""e"""\r\n1,,"two\nlines"\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "", "two\nlines"]]);
  });

  it("finds what stands between the cells in the first line that has any", () => {
    expect(readTable("a note above\n\nx;y;z\n1,5;2;3")).toEqual([["a note above"], [""], ["x", "y", "z"], ["1,5", "2", "3"]]);
    expect(readTable('\uFEFF"a"\t"b"\r"1"\t"2"')).toEqual([["a", "b"], ["1", "2"]]);
    expect(readTable('"a;b",c\n')).toEqual([["a;b", "c"]]);
  });

  it("reads a number however it is written", () => {
    expect(["12.50", "1,234.56", "1.234,56", "12,5", "1,234", "1.234", "-3.00", "+7", "1 000,5", "10.2", ".5", "5."].map(number))
      .toEqual([12.5, 1234.56, 1234.56, 12.5, 1234, 1.234, -3, 7, 1000.5, 10.2, 0.5, 5]);
    expect(["", " ", "abc", "1e5", ".", "12 EUR"].map(number)).toEqual([null, null, null, null, null, null]);
  });
});

const GROUP = [
  "Date,Description,Category,Cost,Currency,Sam,Alex",
  "",
  "2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00",
  '2026-07-08,"Dinner, with wine",Dining out,84.00,EUR,42.00,-42.00',
  "2026-08-30,Sam paid Alex,Payment,490.74,EUR,490.74,-490.74",
  "2026-09-02,Solo lunch,Dining out,12.00,EUR,0.00,0.00",
  "",
  "2026-11-28,Total balance, , ,EUR,529.74,-529.74",
  "",
].join("\n");

describe("the table of Splitwise", () => {
  it("is read: who came out ahead paid, and what is above their gain was their own share", () => {
    const foreign = read(GROUP);
    expect({ ...foreign, entries: foreign.entries.map(plain) }).toEqual({
      service: "splitwise", name: "", people: ["Sam", "Alex"], skipped: 0, unsure: [],
      entries: [
        { ...expense, date: unix(2026, 7, 6), title: "Soap", category: "Household supplies", currency: "EUR", total: 600, shares: [{ who: 0, paid: 0, owed: 300 }, { who: 1, paid: 600, owed: 300 }] },
        { ...expense, date: unix(2026, 7, 8), title: "Dinner, with wine", category: "Dining out", currency: "EUR", total: 8400, shares: [{ who: 0, paid: 8400, owed: 4200 }, { who: 1, paid: 0, owed: 4200 }] },
        // Money handed over. The lunch someone paid for themselves alone is nobody's debt, and is not there.
        { ...payback, date: unix(2026, 8, 30), currency: "EUR", total: 49074, shares: [{ who: 0, paid: 49074, owed: 0 }, { who: 1, paid: 0, owed: 49074 }] },
      ],
    });
  });

  it("is read between three, with the share of whoever paid worked out from the cost", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2022-07-05,desc,cat1,8.20,EUR,-2.73,5.47,-2.74\n");
    expect(foreign.entries.map((entry) => entry.shares)).toEqual([[{ who: 0, paid: 0, owed: 273 }, { who: 1, paid: 820, owed: 273 }, { who: 2, paid: 0, owed: 274 }]]);
  });

  it("is read in another language: the columns are known by their place, a payment by its category or by how it is described", () => {
    const german = read([
      "Datum,Beschreibung,Kategorie,Kosten,Währung,Person1,Person2,Person3",
      "",
      "2026-11-01,Einkauf,Lebensmittel,30.00,EUR,20.00,-10.00,-10.00",
      "2026-11-04,Person1 zahlte Person2,Zahlung,3.60,EUR,3.60,-3.60,0.00",
      "",
      "2026-11-28,Gesamtbilanz, , ,EUR,23.60,-13.60,-10.00",
      "",
      "Notiz: enthält keine Gruppenausgaben",
    ].join("\n"));
    expect(german.people).toEqual(["Person1", "Person2", "Person3"]);
    expect(german.entries.map(plain)).toEqual([
      { ...expense, date: unix(2026, 11, 1), title: "Einkauf", category: "Lebensmittel", currency: "EUR", total: 3000, shares: [{ who: 0, paid: 3000, owed: 1000 }, { who: 1, paid: 0, owed: 1000 }, { who: 2, paid: 0, owed: 1000 }] },
      { ...payback, date: unix(2026, 11, 4), currency: "EUR", total: 360, shares: [{ who: 0, paid: 360, owed: 0 }, { who: 1, paid: 0, owed: 360 }] },
    ]);

    const swedish = read([
      "Note: does not include group expenses",
      "",
      "Datum,Beskrivning,Kategori,Kostnad,Valuta,Sam,Alex",
      "",
      "2026-05-01,Sam betalade Alex,Betalning,20.00,SEK,20.00,-20.00",
      "2026-05-02,Sam bought the tickets for Alex,Allmänt,20.00,SEK,20.00,-20.00",
    ].join("\n"));
    expect(swedish.entries.map((entry) => [entry.payback, entry.title])).toEqual([[true, ""], [false, "Sam bought the tickets for Alex"]]);
  });

  it("is read where several came out ahead: each paid their gain and an equal part of what they kept between them", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2026-10-01,Trip,General,100.00,EUR,30.00,10.00,-40.00\n");
    expect(foreign.entries[0]).toMatchObject({ total: 10000, shares: [{ who: 0, paid: 6000, owed: 3000 }, { who: 1, paid: 4000, owed: 3000 }, { who: 2, paid: 0, owed: 4000 }] });
  });

  it("mends a unit lost to rounding, and leaves out a row that doesn't come to nothing, one in a currency unknown here, one without a day", () => {
    const foreign = read([
      "Date,Description,Category,Cost,Currency,A,B,C",
      "",
      "2026-05-03,Thirds,General,10.00,EUR,6.67,-3.33,-3.33",
      "2026-05-04,Odd,General,10.00,EUR,5.00,-2.00,0.00",
      "2026-05-05,Moon money,General,10.00,ABC,5.00,-5.00,0.00",
      "2026-02-30,No such day,General,10.00,EUR,5.00,-5.00,0.00",
      "2026-05-06,In yen,General,3000,JPY,1500,-1500,0",
    ].join("\n"));
    expect(foreign.skipped).toBe(3);
    expect(foreign.entries.map((entry) => [entry.title, entry.currency, entry.total, entry.shares])).toEqual([
      ["Thirds", "EUR", 1000, [{ who: 0, paid: 1000, owed: 334 }, { who: 1, paid: 0, owed: 333 }, { who: 2, paid: 0, owed: 333 }]],
      ["In yen", "JPY", 3000, [{ who: 0, paid: 3000, owed: 1500 }, { who: 1, paid: 0, owed: 1500 }]],
    ]);
  });

  it("leaves out the people nothing is about", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2026-05-03,Tea,General,4.00,EUR,0.00,2.00,-2.00\n");
    expect([foreign.people, foreign.entries[0]!.shares]).toEqual([["B", "C"], [{ who: 0, paid: 400, owed: 200 }, { who: 1, paid: 0, owed: 200 }]]);
  });

  it("gives every row a key that stays when the file is read again with more in it, and tells two rows alike apart", () => {
    const twice = GROUP.replace("2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00", "2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00\n2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00");
    const [first, again, more] = [read(GROUP), read(GROUP), read(twice)];
    const keys = (foreign: Foreign) => foreign.entries.map((entry) => entry.key);
    expect(keys(again)).toEqual(keys(first));
    expect(new Set(keys(more)).size).toBe(4);
    expect(keys(more).filter((key) => keys(first).includes(key))).toEqual(keys(first));
    expect(keys(first).every((key) => /^[0-9a-z]{22}$/.test(key))).toBe(true);
    // The two bars of soap of one day stand in the order of the file.
    expect(more.entries.slice(0, 2).map((entry) => entry.date)).toEqual([unix(2026, 7, 6), unix(2026, 7, 6) + 1]);
  });

  const people = ["Alex", "Mila", "Boris"];
  const entries: Written[] = [
    { day: "2026-12-02", payback: false, title: "Dinner, with wine", category: "food", categoryTitle: "Food", currency: "EUR", total: 9000, shares: [{ who: 0, paid: 9000, owed: 3000 }, { who: 1, paid: 0, owed: 3000 }, { who: 2, paid: 0, owed: 3000 }] },
    { day: "2026-12-01", payback: false, title: "Taxi", category: "transport", categoryTitle: "Transport", currency: "USD", total: 1000, shares: [{ who: 1, paid: 1000, owed: 500 }, { who: 0, paid: 0, owed: 500 }] },
    { day: "2026-12-03", payback: true, title: "", category: "payback", categoryTitle: "", currency: "EUR", total: 3000, shares: [{ who: 1, paid: 3000, owed: 0 }, { who: 0, paid: 0, owed: 3000 }] },
    { day: "2026-12-03", payback: false, title: "=SUM(A1)", category: "c-own", categoryTitle: "Board games", currency: "JPY", total: 900, shares: [{ who: 2, paid: 900, owed: 300 }, { who: 0, paid: 0, owed: 600 }] },
  ];

  it("is written to the letter: an empty line under the head and above the balances, a balance for each currency, an empty line at the end", () => {
    expect(writeTable(people, entries, NOW)).toBe([
      "Date,Description,Category,Cost,Currency,Alex,Mila,Boris",
      "",
      "2026-12-01,Taxi,Transportation - Other,10.00,USD,-5.00,5.00,0.00",
      '2026-12-02,"Dinner, with wine",Dining out,90.00,EUR,60.00,-30.00,-30.00',
      "2026-12-03,Mila paid Alex,Payment,30.00,EUR,-30.00,30.00,0.00",
      "2026-12-03,'=SUM(A1),Board games,900.00,JPY,-600.00,0.00,600.00",
      "",
      "2026-12-27,Total balance, , ,EUR,30.00,0.00,-30.00",
      "2026-12-27,Total balance, , ,JPY,-600.00,0.00,600.00",
      "2026-12-27,Total balance, , ,USD,-5.00,5.00,0.00",
      "",
      "",
    ].join("\n"));
  });

  it("comes back as it was written", () => {
    const foreign = read(writeTable(people, entries, NOW));
    expect([foreign.service, foreign.people, foreign.skipped]).toEqual(["splitwise", people, 0]);
    expect(foreign.entries.map((entry) => [entry.payback, entry.title, entry.currency, entry.total, entry.shares])).toEqual([
      [false, "Taxi", "USD", 1000, [{ who: 0, paid: 0, owed: 500 }, { who: 1, paid: 1000, owed: 500 }]],
      [false, "Dinner, with wine", "EUR", 9000, [{ who: 0, paid: 9000, owed: 3000 }, { who: 1, paid: 0, owed: 3000 }, { who: 2, paid: 0, owed: 3000 }]],
      [true, "", "EUR", 3000, [{ who: 0, paid: 0, owed: 3000 }, { who: 1, paid: 3000, owed: 0 }]],
      [false, "'=SUM(A1)", "JPY", 900, [{ who: 0, paid: 0, owed: 600 }, { who: 2, paid: 900, owed: 300 }]],
    ]);
    expect(foreign.entries.map((entry) => categoryFor(entry.category))).toEqual(["transport", "food", null, null]);
  });

  it("gives every person a column of their own name, with nothing in it that would break the table", () => {
    const text = writeTable(["Ann", "ann", 'Bo, "the boss"', "=Cy", ""], [], NOW);
    expect(text.split("\n")[0]).toBe("Date,Description,Category,Cost,Currency,Ann,ann 2,Bo the boss,Cy,?");
  });
});

describe("the table of Settle Up", () => {
  const head = '"Who paid","Amount","Currency","For whom","Split amounts","Purpose","Category","Date & time","Timezone","Exchange rate","Converted amount","Type","Receipt"';
  const file = [
    head,
    '"Ann","10.2","EUR","Ann;Ben","5.1;5.1","Lunch","🍕","2025-04-20 12:30:00","+03:00","","","expense",""',
    '"Ben","40","EUR","Ann","40","","","2025-04-21 09:00:00","+03:00","","","transfer",""',
    '"Ann","-30","EUR","Ann;Ben","-15;-15","Refund","","2025-04-22 10:00:00","+03:00","","","expense",""',
    '"Ann;Ben","60;30","EUR","Ann;Ben;Cy","30;30;30","Tickets","Fun","2025-04-23 18:00:00","+03:00","","","expense",""',
  ].join("\r\n");
  const at = (day: number, hh: number, mm = 0) => Date.UTC(2025, 3, day, hh - 3, mm) / 1000;

  it("is read: who paid and for whom, a transfer, money that came in, several who paid", () => {
    const foreign = read(`\uFEFF${file}`);
    expect({ ...foreign, entries: foreign.entries.map(plain) }).toEqual({
      service: "settleup", name: "", people: ["Ann", "Ben", "Cy"], skipped: 0, unsure: [],
      entries: [
        { ...expense, date: at(20, 12, 30), title: "Lunch", category: "", emoji: "🍕", currency: "EUR", total: 1020, shares: [{ who: 0, paid: 1020, owed: 510 }, { who: 1, paid: 0, owed: 510 }] },
        { ...payback, date: at(21, 9), currency: "EUR", total: 4000, shares: [{ who: 0, paid: 0, owed: 4000 }, { who: 1, paid: 4000, owed: 0 }] },
        // Ann took thirty that was for both: she owes Ben his half.
        { ...expense, date: at(22, 10), title: "Refund", category: "", currency: "EUR", total: 3000, shares: [{ who: 0, paid: 1500, owed: 3000 }, { who: 1, paid: 1500, owed: 0 }] },
        { ...expense, date: at(23, 18), title: "Tickets", category: "Fun", currency: "EUR", total: 9000, shares: [{ who: 0, paid: 6000, owed: 3000 }, { who: 1, paid: 3000, owed: 3000 }, { who: 2, paid: 0, owed: 3000 }] },
      ],
    });
  });

  it("is read with tabs or semicolons between the cells, without quotes, without the columns it can do without", () => {
    const tabs = read(["Who paid\tAmount\tCurrency\tFor whom\tPurpose\tDate & time", "Ann\t12\tUSD\tAnn;Ben\tCoffee\t2025-04-20 08:15", "Ben;Ann\t30\tUSD\tCy\tGift\t2025-04-21"].join("\n"));
    expect(tabs.entries.map((entry) => [entry.title, entry.date, entry.total, entry.shares])).toEqual([
      ["Coffee", unix(2025, 4, 20, 8, 15), 1200, [{ who: 0, paid: 1200, owed: 600 }, { who: 1, paid: 0, owed: 600 }]],
      // One amount for two who paid: the file doesn't say who paid how much of it, so halves are assumed, and said.
      ["Gift", unix(2025, 4, 21), 3000, [{ who: 0, paid: 1500, owed: 0 }, { who: 1, paid: 1500, owed: 0 }, { who: 2, paid: 0, owed: 3000 }]],
    ]);
    expect(tabs.unsure).toEqual(["Gift"]);
  });

  it("counts the rows it can't read", () => {
    const foreign = read([head, '"Ann","","EUR","Ben","","Nothing","","2025-04-20 12:30:00","","","","expense",""', '"Ann","5","EUR","Ben","5","No day","","","","","","expense",""'].join("\n"));
    expect([foreign.entries.length, foreign.skipped]).toEqual([0, 2]);
  });
});

describe("the file of Spliit", () => {
  const share = (participantId: string, shares: number) => ({ participantId, shares });
  const group = {
    id: "grp1", name: "Trip", currency: "€", currencyCode: "EUR",
    participants: [{ id: "a", name: "Ann" }, { id: "b", name: "Ben" }, { id: "c", name: "Cy" }],
    expenses: [
      { id: "e1", expenseDate: "2025-01-06T00:00:00.000Z", title: "Hotel", category: { grouping: "Travel", name: "Hotel" }, amount: 30000, paidById: "a", paidFor: [share("a", 100), share("b", 100), share("c", 100)], isReimbursement: false, splitMode: "EVENLY", notes: "two nights" },
      { id: "e2", expenseDate: "2025-01-07T00:00:00.000Z", title: "Wine", category: null, amount: 1000, paidById: "b", paidFor: [share("a", 300), share("b", 100)], isReimbursement: false, splitMode: "BY_SHARES" },
      { id: "e3", expenseDate: "2025-01-07T00:00:00.000Z", title: "Taxi", category: null, amount: 2000, paidById: "c", paidFor: [share("a", 2500), share("b", 7500)], isReimbursement: false, splitMode: "BY_PERCENTAGE" },
      { id: "e4", expenseDate: "2025-01-08T00:00:00.000Z", title: "Museum", category: null, amount: 3000, paidById: "a", paidFor: [share("b", 1200), share("c", 1800)], isReimbursement: false, splitMode: "BY_AMOUNT" },
      { id: "e5", expenseDate: "2025-01-09T00:00:00.000Z", title: "Ben to Ann", category: null, amount: 5000, paidById: "b", paidFor: [share("a", 100)], isReimbursement: true, splitMode: "EVENLY" },
      { id: "e6", expenseDate: "2025-01-10T00:00:00.000Z", title: "Deposit back", category: null, amount: -9000, paidById: "a", paidFor: [share("a", 100), share("b", 100), share("c", 100)], isReimbursement: false, splitMode: "EVENLY" },
      { id: "e7", expenseDate: "", title: "No day", category: null, amount: 100, paidById: "a", paidFor: [share("b", 100)], isReimbursement: false, splitMode: "EVENLY" },
    ],
  };

  it("is read: evenly, by parts, by percent, by amounts, a payback, money that came in", () => {
    const foreign = read(JSON.stringify(group));
    expect({ ...foreign, entries: foreign.entries.map(plain) }).toEqual({
      service: "spliit", name: "Trip", people: ["Ann", "Ben", "Cy"], skipped: 1, unsure: [],
      entries: [
        { ...expense, date: unix(2025, 1, 6), title: "Hotel", category: "Hotel", currency: "EUR", total: 30000, note: "two nights", shares: [{ who: 0, paid: 30000, owed: 10000 }, { who: 1, paid: 0, owed: 10000 }, { who: 2, paid: 0, owed: 10000 }] },
        { ...expense, date: unix(2025, 1, 7), title: "Wine", category: "", currency: "EUR", total: 1000, shares: [{ who: 0, paid: 0, owed: 750 }, { who: 1, paid: 1000, owed: 250 }] },
        { ...expense, date: unix(2025, 1, 7) + 1, title: "Taxi", category: "", currency: "EUR", total: 2000, shares: [{ who: 0, paid: 0, owed: 500 }, { who: 1, paid: 0, owed: 1500 }, { who: 2, paid: 2000, owed: 0 }] },
        { ...expense, date: unix(2025, 1, 8), title: "Museum", category: "", currency: "EUR", total: 3000, shares: [{ who: 0, paid: 3000, owed: 0 }, { who: 1, paid: 0, owed: 1200 }, { who: 2, paid: 0, owed: 1800 }] },
        { ...payback, date: unix(2025, 1, 9), currency: "EUR", total: 5000, shares: [{ who: 0, paid: 0, owed: 5000 }, { who: 1, paid: 5000, owed: 0 }] },
        { ...expense, date: unix(2025, 1, 10), title: "Deposit back", category: "", currency: "EUR", total: 9000, shares: [{ who: 0, paid: 3000, owed: 9000 }, { who: 1, paid: 3000, owed: 0 }, { who: 2, paid: 3000, owed: 0 }] },
      ],
    });
  });

  it("keeps the key of an expense that has an id there, whatever is changed in it later", () => {
    const changed = { ...group, expenses: group.expenses.map((each) => (each.id === "e1" ? { ...each, title: "Hotel Astoria", amount: 31000 } : each)) };
    expect(read(JSON.stringify(changed)).entries.map((entry) => entry.key)).toEqual(read(JSON.stringify(group)).entries.map((entry) => entry.key));
  });

  it("is read as older versions wrote it: a sign for a currency, hundredths whatever it is, no ids", () => {
    const old = (currency: string) => read(JSON.stringify({
      name: "Tokyo", currency, participants: group.participants,
      expenses: [{ expenseDate: "2024-03-01T00:00:00.000Z", title: "Ramen", category: null, amount: 300000, paidById: "a", paidFor: [share("a", 100), share("b", 100)], isReimbursement: false, splitMode: "EVENLY" }],
    }));
    expect(old("¥").entries.map((entry) => [entry.currency, entry.total, entry.shares])).toEqual([["JPY", 3000, [{ who: 0, paid: 3000, owed: 1500 }, { who: 1, paid: 0, owed: 1500 }]]]);
    // A sign that is no currency's own: the user says which it is.
    expect(old("kr").entries.map((entry) => [entry.currency, entry.total])).toEqual([[null, 300000]]);
    expect(old("¥").entries[0]!.key).toBe(old("kr").entries[0]!.key);
  });

  it("is not read as a table: whoever paid without a share of their own is not in it", () => {
    const table = '\uFEFF"Date","Description","Category","Currency","Cost","Original cost","Original currency","Conversion rate","Is Reimbursement","Split mode","Ann","Ben"\n"2025-01-06","Hotel","Travel","EUR","300.00","","","","No","Evenly","150.00","150.00"';
    expect(() => readForeign(table)).toThrow(Unreadable);
  });
});

describe("the bills of IHateMoney and Cospend", () => {
  const bills = [
    "what,bill_type,amount,currency,date,payer_name,payer_weight,owers",
    'Groceries,Expense,30.0,EUR,2026-12-26,Ginger,1.0,"Ginger, Fab, Bubuche"',
    "Settlement,Reimbursement,15.29,EUR,2026-12-13,Fab,1.0,Ginger",
    'Cake,Expense,12.0,XXX,2026-12-20,Bubuche,2.0,"Ginger, Bubuche"',
    "Moon cake,Expense,12.0,ABC,2026-12-20,Bubuche,2.0,Ginger",
    "",
  ].join("\r\n");
  const expected = [
    // Someone who counts for two has two parts of everything they share.
    { ...expense, date: unix(2026, 12, 26), title: "Groceries", category: "", currency: "EUR", total: 3000, shares: [{ who: 0, paid: 3000, owed: 750 }, { who: 1, paid: 0, owed: 750 }, { who: 2, paid: 0, owed: 1500 }] },
    { ...payback, date: unix(2026, 12, 13), currency: "EUR", total: 1529, shares: [{ who: 0, paid: 0, owed: 1529 }, { who: 1, paid: 1529, owed: 0 }] },
    { ...expense, date: unix(2026, 12, 20), title: "Cake", category: "", currency: null, total: 1200, shares: [{ who: 0, paid: 0, owed: 400 }, { who: 2, paid: 1200, owed: 800 }] },
  ];

  it("are read from the table of IHateMoney", () => {
    const foreign = read(bills);
    expect({ ...foreign, entries: foreign.entries.map(plain) }).toEqual({ service: "ihatemoney", name: "", people: ["Ginger", "Fab", "Bubuche"], skipped: 1, unsure: [], entries: expected });
  });

  it("are read from its JSON, with the same keys", () => {
    const json = JSON.stringify([
      { what: "Groceries", bill_type: "Expense", amount: 30.0, currency: "EUR", date: "2026-12-26", payer_name: "Ginger", payer_weight: 1.0, owers: ["Ginger", "Fab", "Bubuche"] },
      { what: "Settlement", bill_type: "Reimbursement", amount: 15.29, currency: "EUR", date: "2026-12-13", payer_name: "Fab", payer_weight: 1.0, owers: ["Ginger"] },
      { what: "Cake", bill_type: "Expense", amount: 12.0, currency: "XXX", date: "2026-12-20", payer_name: "Bubuche", payer_weight: 2.0, owers: ["Ginger", "Bubuche"] },
    ]);
    expect(read(json).entries.map(plain)).toEqual(expected);
  });

  it("are read from the file of Cospend: its people with their weights, its categories, without what was deleted there", () => {
    const foreign = read([
      "name,weight,active,color",
      '"Alice",1,1,"#112233"',
      '"Bob",2,1,"#445566"',
      '"Carl",1,0,"#778899"',
      "",
      "what,amount,date,timestamp,payer_name,payer_weight,payer_active,owers,repeat,repeatfreq,repeatallactive,repeatuntil,categoryid,paymentmode,paymentmodeid,comment,deleted",
      '"Dinner",42,2024-01-15,1705276800,"Alice",1,1,"Alice,Bob",n,,0,,3,n,0,"with%20wine",0',
      '"Gone",10,2024-01-16,1705363200,"Bob",2,1,"Alice,Bob",n,,0,,0,n,0,"",1',
      '"Back",14,2024-01-17,1705449600,"Bob",2,1,"Alice",n,,0,,-11,n,0,"",0',
      "",
      "categoryname,categoryid,icon,color",
      '"Restaurant",3,"🍴","#aabbcc"',
      "",
      "currencyname,exchange_rate",
      "",
    ].join("\n"));
    expect({ ...foreign, entries: foreign.entries.map(plain) }).toEqual({
      service: "cospend", name: "", people: ["Alice", "Bob"], skipped: 0, unsure: [],
      entries: [
        { ...expense, date: 1705276800, title: "Dinner", category: "Restaurant", emoji: "🍴", currency: null, total: 4200, note: "with wine", shares: [{ who: 0, paid: 4200, owed: 1400 }, { who: 1, paid: 0, owed: 2800 }] },
        { ...payback, date: 1705449600, currency: null, total: 1400, shares: [{ who: 0, paid: 0, owed: 1400 }, { who: 1, paid: 1400, owed: 0 }] },
      ],
    });
  });

  const people = ["Alex", "Mila", "Boris"];
  const entries: Written[] = [
    { day: "2026-12-02", payback: false, title: "Dinner, with wine", category: "food", categoryTitle: "Food", currency: "EUR", total: 9000, shares: [{ who: 0, paid: 9000, owed: 3000 }, { who: 1, paid: 0, owed: 3000 }, { who: 2, paid: 0, owed: 3000 }] },
    { day: "2026-12-01", payback: false, title: "Taxi", category: "transport", categoryTitle: "Transport", currency: "JPY", total: 1000, shares: [{ who: 1, paid: 1000, owed: 500 }, { who: 0, paid: 0, owed: 500 }] },
    { day: "2026-12-03", payback: true, title: "", category: "payback", categoryTitle: "", currency: "EUR", total: 3000, shares: [{ who: 1, paid: 3000, owed: 0 }, { who: 0, paid: 0, owed: 3000 }] },
    { day: "2026-12-04", payback: false, title: "Wine", category: "food", categoryTitle: "Food", currency: "EUR", total: 10000, shares: [{ who: 0, paid: 10000, owed: 2000 }, { who: 1, paid: 0, owed: 8000 }] },
    { day: "2026-12-05", payback: false, title: "", category: "entertainment", categoryTitle: "Fun", currency: "EUR", total: 9005, shares: [{ who: 0, paid: 6005, owed: 3005 }, { who: 1, paid: 3000, owed: 3000 }, { who: 2, paid: 0, owed: 3000 }] },
  ];

  it("are written: one bill for what one person paid and all shared evenly, several for anything else", () => {
    expect(writeBills(people, entries)).toBe([
      "what,bill_type,amount,currency,date,payer_name,payer_weight,owers",
      'Taxi,Expense,1000,JPY,2026-12-01,Mila,1.0,"Mila, Alex"',
      '"Dinner, with wine",Expense,90.00,EUR,2026-12-02,Alex,1.0,"Alex, Mila, Boris"',
      "Settlement,Reimbursement,30.00,EUR,2026-12-03,Mila,1.0,Alex",
      // One person paid, the shares differ: a bill for each share.
      "Wine,Expense,20.00,EUR,2026-12-04,Alex,1.0,Alex",
      "Wine,Expense,80.00,EUR,2026-12-04,Alex,1.0,Mila",
      // Two paid: a bill for each debt it leaves.
      "Fun,Expense,30.00,EUR,2026-12-05,Alex,1.0,Boris",
      "",
    ].join("\r\n"));
  });

  it("come back owing what they owed", () => {
    const foreign = read(writeBills(people, entries));
    const owes = (list: readonly { currency: string | null; shares: ForeignEntry["shares"] }[], names: readonly string[]) => {
      const sums = new Map<string, number>();
      for (const { currency, shares } of list) for (const share of shares) sums.set(`${names[share.who]} ${currency}`, (sums.get(`${names[share.who]} ${currency}`) ?? 0) + share.paid - share.owed);
      return Object.fromEntries([...sums].filter(([, sum]) => sum !== 0).sort());
    };
    expect(foreign.service).toBe("ihatemoney");
    expect(owes(foreign.entries, foreign.people)).toEqual(owes(entries, people));
    expect(foreign.entries.map((entry) => entry.payback)).toEqual([false, false, true, false, false, false]);
  });
});

describe("a file of another app", () => {
  it("is none of the known ones", () => {
    for (const text of ["", "hello", "{}", "[1, 2]", "{ not json", '{"app":"non-bank-telegram","expenses":[]}', "date,type,title,category,emoji,amount,currency,note\n2026-12-01,expense,Tea,Food,🍵,3.00,EUR,"]) {
      expect(readForeign(text)).toBeNull();
    }
  });

  it("names a category of this app for the ones Splitwise and Spliit have", () => {
    expect(["Groceries", "Dining out", " plane ", "TV/Phone/Internet", "Rent", "General", "Lebensmittel", ""].map(categoryFor))
      .toEqual(["groceries", "food", "transport", "utilities", "rent", null, null, null]);
  });
});

describe("the splits a file comes to", () => {
  const kindOf = (entry: ForeignEntry) => ({ category: categoryFor(entry.category) ?? "general", emoji: entry.emoji || "🧾" });
  const ME = "u1001";
  const SAM = "pSam000000000";
  const handed = (from: string, to: string) => `${from} paid ${to}`;

  it("are those of its entries, between whoever its people are said to be", () => {
    const foreign = read(GROUP);
    const { splits, left } = planImport(foreign, { who: [SAM, ME], me: ME, currency: "USD", kindOf, handed, now: NOW });
    expect(left).toBe(0);
    expect(splits).toEqual([
      { id: foreign.entries[0]!.key, kind: "expense", mode: "equal", title: "Soap", category: "general", emoji: "🧾", note: "", currency: "EUR", total: 600, date: unix(2026, 7, 6), members: [{ id: SAM, paid: 0, owed: 300 }, { id: ME, paid: 600, owed: 300 }] },
      { id: foreign.entries[1]!.key, kind: "expense", mode: "equal", title: "Dinner, with wine", category: "food", emoji: "🧾", note: "", currency: "EUR", total: 8400, date: unix(2026, 7, 8), members: [{ id: SAM, paid: 8400, owed: 4200 }, { id: ME, paid: 0, owed: 4200 }] },
      { id: foreign.entries[2]!.key, kind: "payback", mode: "amounts", title: "", category: "payback", emoji: "💸", note: "", currency: "EUR", total: 49074, date: unix(2026, 8, 30), members: [{ id: SAM, paid: 49074, owed: 0 }, { id: ME, paid: 0, owed: 49074 }] },
    ]);
  });

  it("are shared by amounts where the shares differ or someone paid for the others alone", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2026-05-01,Thirds,General,10.00,EUR,6.67,-3.33,-3.33\n2026-05-02,Uneven,General,10.00,EUR,8.00,-3.00,-5.00\n2026-05-03,Treat,General,10.00,EUR,10.00,-5.00,-5.00\n");
    expect(planImport(foreign, { who: [ME, SAM, "pCy0000000000"], me: ME, currency: "USD", kindOf, handed, now: NOW }).splits.map((split) => [split.title, split.mode])).toEqual([["Thirds", "equal"], ["Uneven", "amounts"], ["Treat", "amounts"]]);
  });

  it("count two names given to one person as that person, and leave out what is then between them and themselves", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2022-07-05,desc,cat1,8.20,EUR,-2.73,5.47,-2.74\n2022-07-06,B paid C,Payment,5.00,EUR,0.00,5.00,-5.00\n");
    const { splits, left } = planImport(foreign, { who: [ME, SAM, SAM], me: ME, currency: "USD", kindOf, handed, now: NOW });
    expect([left, splits.map((split) => split.members)]).toEqual([1, [[{ id: ME, paid: 0, owed: 273 }, { id: SAM, paid: 820, owed: 547 }]]]);
  });

  it("write what two friends handed each other as what one of them paid and the other owes: a payback is said by one of the two", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B,C\n\n2026-05-01,B paid C,Payment,5.00,EUR,0.00,5.00,-5.00\n2026-05-02,A paid C,Payment,7.00,EUR,7.00,0.00,-7.00\n");
    expect(planImport(foreign, { who: [ME, SAM, "pCy0000000000"], me: ME, currency: "USD", kindOf, handed, now: NOW }).splits.map(({ kind, mode, title, category, emoji, members }) => ({ kind, mode, title, category, emoji, members }))).toEqual([
      { kind: "expense", mode: "amounts", title: "B paid C", category: "general", emoji: "💸", members: [{ id: SAM, paid: 500, owed: 0 }, { id: "pCy0000000000", paid: 0, owed: 500 }] },
      { kind: "payback", mode: "amounts", title: "", category: "payback", emoji: "💸", members: [{ id: ME, paid: 700, owed: 0 }, { id: "pCy0000000000", paid: 0, owed: 700 }] },
    ]);
  });

  it("are in the currency the user names where the file names none, in its own units", () => {
    const foreign = read("what,bill_type,amount,currency,date,payer_name,payer_weight,owers\nCake,Expense,1200.0,,2026-12-20,B,1.0,\"A, B, C\"\nCrumb,Expense,0.004,,2026-12-20,B,1.0,A\n");
    const plan = (currency: string) => planImport(foreign, { who: [SAM, ME, "pCy0000000000"], me: ME, currency, kindOf, handed, now: NOW });
    expect(plan("EUR").splits.map((split) => [split.currency, split.total, split.members.map((member) => [member.paid, member.owed])])).toEqual([["EUR", 120000, [[120000, 40000], [0, 40000], [0, 40000]]]]);
    expect(plan("JPY").splits.map((split) => [split.currency, split.total, split.members.map((member) => [member.paid, member.owed])])).toEqual([["JPY", 1200, [[1200, 400], [0, 400], [0, 400]]]]);
    expect(plan("KWD").splits.map((split) => [split.currency, split.total])).toEqual([["KWD", 1200000]]);
    expect(foreign.skipped).toBe(1);
  });

  it("leave out an entry dated where no split can be, and one whose people are not all said", () => {
    const foreign = read("Date,Description,Category,Cost,Currency,A,B\n\n1999-05-01,Old,General,10.00,EUR,5.00,-5.00\n2040-05-01,Far,General,10.00,EUR,5.00,-5.00\n2026-05-01,Fine,General,10.00,EUR,5.00,-5.00\n");
    expect(planImport(foreign, { who: [ME, SAM], me: ME, currency: "USD", kindOf, handed, now: NOW })).toMatchObject({ left: 2, splits: [{ title: "Fine" }] });
    expect(planImport(foreign, { who: [ME], me: ME, currency: "USD", kindOf, handed, now: NOW })).toMatchObject({ left: 3, splits: [] });
  });
});

describe("splits to write for another app", () => {
  const splits: OwnSplit[] = [
    { kind: "expense", title: "Dinner", category: "food", currency: "EUR", total: 9000, date: unix(2026, 12, 2, 20), members: [{ id: "u1", paid: 9000, owed: 3000 }, { id: "pM", paid: 0, owed: 3000 }, { id: "pB", paid: 0, owed: 3000 }] },
    { kind: "expense", title: "Taxi", category: "transport", currency: "USD", total: 1000, date: unix(2026, 12, 1, 9), members: [{ id: "pM", paid: 1000, owed: 500 }, { id: "u1", paid: 0, owed: 500 }, { id: "pB", paid: 0, owed: 0 }] },
    { kind: "payback", title: "", category: "payback", currency: "EUR", total: 3000, date: unix(2026, 12, 3, 9), members: [{ id: "pM", paid: 3000, owed: 0 }, { id: "u1", paid: 0, owed: 3000 }] },
    { kind: "expense", title: "Theirs", category: "general", currency: "EUR", total: 400, date: unix(2026, 12, 4, 9), members: [{ id: "pM", paid: 400, owed: 200 }, { id: "pB", paid: 0, owed: 200 }] },
  ];
  const categoryTitle = (id: string) => ({ food: "Food", transport: "Transport" })[id] ?? "";

  it("are everyone's, oldest first, with the user in the first column", () => {
    const { people, entries, left } = toWrite(splits, { only: null, me: "u1", categoryTitle });
    expect([people, left, entries.map((entry) => entry.title)]).toEqual([["u1", "pM", "pB"], 0, ["Taxi", "Dinner", "", "Theirs"]]);
    expect(entries[0]).toEqual({ day: "2026-12-01", payback: false, title: "Taxi", category: "transport", categoryTitle: "Transport", currency: "USD", total: 1000, shares: [{ who: 1, paid: 1000, owed: 500 }, { who: 0, paid: 0, owed: 500 }] });
  });

  it("are those between some people alone", () => {
    const { people, entries, left } = toWrite(splits, { only: new Set(["u1", "pM"]), me: "u1", categoryTitle });
    expect([people, left, entries.map((entry) => entry.day)]).toEqual([["u1", "pM"], 2, ["2026-12-01", "2026-12-03"]]);
    expect(toWrite(splits, { only: new Set(["pM", "pB"]), me: "u1", categoryTitle })).toMatchObject({ people: ["pM", "pB"], left: 3 });
  });

  it("name the day of a moment as it is on this device", () => {
    expect([dayOf(unix(2026, 1, 5, 0, 1)), dayOf(unix(2026, 12, 31, 23, 59))]).toEqual(["2026-01-05", "2026-12-31"]);
  });
});
