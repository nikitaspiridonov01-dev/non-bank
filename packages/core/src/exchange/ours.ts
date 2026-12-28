// The table of this app's own, for whatever no other reader knows: notes, a
// chat, a bank's list, photos of receipts. The user gives those to an AI of
// theirs with a request the app writes (miniapp/src/exchange/ask.ts), and
// brings back the table it makes of them:
//
//   nonbank-1,date,title,category,amount,currency,paid_by,for,note
//   expense,2026-05-01,Coffee,Food,3.40,EUR,me,,
//   expense,2026-05-02,Dinner,Food,84.00,EUR,me,me; Mila; Dan,
//   expense,2026-05-03,Taxi,Transport,25.00,EUR,Dan,me=10.00; Dan=15.00,
//   payback,2026-05-10,,,28.00,EUR,Mila,me,
//
// The first name of the first line says what this is, with the version of
// it: another way of writing it will be another number. Nobody looks at
// what an AI writes before it gets here, so whatever can mean one thing
// only is read however it is written: a table in the middle of an answer,
// dates with points, sums with their signs. A row that can't be read is
// told about, by its number, as a spreadsheet counts them, and by all that
// is wrong with it: the AI can mend it from that.

import { type Minor, maxAmount, minorDigits, toMinor } from "../money.ts";
import { type Draft, type Foreign, MAX_PEOPLE, type OwnEntry, type Problem, Unreadable, currencyOf, currencyOfSign, evened, keyed, nameKey, sharesOf } from "./foreign.ts";
import { isBlank, number, readTable } from "./table.ts";

/** The first line of the table, as the app asks for it. */
export const OUR_HEAD = "nonbank-1,date,title,category,amount,currency,paid_by,for,note";
/** What that line begins with, whatever is drawn around it. */
const MARK = /^[\s|"'`*]*nonbank-1\b/i;

/** The columns, in the order of that line. */
const ORDER = ["kind", "date", "title", "category", "amount", "currency", "payers", "sharers", "note"] as const;
type Field = (typeof ORDER)[number];
/** What a column may be called instead, in letters alone. */
const COLUMNS = byName<Field>({
  date: ["date", "day", "when"],
  title: ["title", "name", "description", "what"],
  category: ["category"],
  amount: ["amount", "total", "sum", "cost", "price"],
  currency: ["currency"],
  payers: ["paidby", "payer", "payers", "paid", "whopaid"],
  sharers: ["for", "forwhom", "splitbetween", "sharedby", "sharedwith", "participants"],
  note: ["note", "notes", "comment"],
});

type Kind = "expense" | "income" | "payback";
/** The three words asked for, and what an AI may put for them in the user's own language. */
const KINDS = byName<Kind>({
  expense: ["", "expense", "expenses", "spending", "purchase", "расход", "трата", "ausgabe", "gasto", "dépense"],
  income: ["income", "refund", "доход", "einnahme", "ingreso", "revenu"],
  payback: ["payback", "repayment", "settlement", "reimbursement", "возврат", "rückzahlung", "devolución", "remboursement"],
});

/** The user, as an AI writes of them. */
const ME = "me";
const ME_TOO = new Set([ME, "myself", "i", "я", "ich", "yo", "moi"]);

function byName<T extends string>(names: Partial<Record<T, readonly string[]>>): ReadonlyMap<string, T> {
  return new Map(Object.entries<readonly string[] | undefined>(names).flatMap(([field, all]) => (all ?? []).map((name) => [name, field as T] as const)));
}

/** Whether there is such a table in a text, whatever else is around it. */
export const looksLikeOurs = (text: string): boolean => text.split(/[\r\n]+/).some((line) => MARK.test(line));

/**
 * The rows of the table, with its head. An AI may give a long one in several
 * parts, each with a head of its own and with words between them: what is
 * around the parts is left out.
 */
function rowsIn(text: string): string[][] {
  const lines = text.split(/\r\n|\r|\n/);
  const from = lines.findIndex((line) => MARK.test(line));
  // Drawn with lines between the cells, as an AI writes a table to be looked at.
  if (lines[from]!.includes("|")) {
    let within = false;
    return lines.flatMap((line) => {
      within = MARK.test(line) || (within && line.includes("|"));
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      return within && !cells.every((cell) => /^:?-+:?$/.test(cell)) ? [cells] : [];
    });
  }
  const rows: string[][] = [];
  let [within, gap] = [false, false];
  for (const row of readTable(lines.slice(from).join("\n"))) {
    const head = MARK.test(row[0]!);
    if (head) within = true;
    else if (/^\s*```/.test(row[0]!)) within = false;
    if (!within) continue;
    if (isBlank(row)) {
      gap = true;
      continue;
    }
    // Under an empty line there may be a word or two about the table: a row there is what looks like one.
    if (gap && !head && !(row.length > 3 && (KINDS.has(row[0]!.trim().toLowerCase()) || momentOf(row[1]!.trim(), "day")))) continue;
    gap = false;
    rows.push(row);
  }
  return rows;
}

type Places = Readonly<Record<Field, number>>;

/** Where each column is. One with a name nobody knows, in another language it may be, is the one that is asked for in its place. */
function placesIn(head: readonly string[]): Places {
  const fields = head.map((name, i) => (i === 0 ? "kind" : COLUMNS.get(name.toLowerCase().replace(/[^\p{L}]/gu, ""))));
  return Object.fromEntries(ORDER.map((field, place) => {
    const index = fields.indexOf(field);
    return [field, index >= 0 ? index : head.length === ORDER.length && fields[place] === undefined ? place : -1];
  })) as Record<Field, number>;
}

/**
 * A row with as many cells as its head has: a comma that should have been
 * in quotes makes two cells of one. Which one shows by what is in the
 * others then: a sum where the sums are, and a currency next to it.
 */
function mended(row: readonly string[], at: Places, width: number): readonly string[] {
  const more = row.length - width;
  if (more <= 0) return row;
  const blank = (cells: readonly string[]) => cells.every((cell) => cell.trim() === "");
  const money = (text: string) => text.trim() === "" || currencyOfSign(text) !== null;
  const fits = (cells: readonly string[]) => {
    const sum = sumIn(cells[at.amount]!);
    return sum !== null && money(sum.rest) && (at.currency < 0 || money(cells[at.currency]!));
  };
  if (blank(row.slice(width)) && fits(row.slice(0, width))) return row;
  // With nothing in the last cell, it is not the note that has the comma.
  const ends = blank(row.slice(-1)) ? (["sharers", "note"] as const) : (["note", "sharers"] as const);
  for (const place of (["amount", "title", ...ends] as const).map((field) => at[field])) {
    const joined = [...row.slice(0, place), row.slice(place, place + more + 1).join(","), ...row.slice(place + more + 1)];
    if (place >= 0 && fits(joined)) return joined;
  }
  return row;
}

/** A sum as a cell has it: "3.40", "€3,40", "1 234.50 EUR", "-12". `rest` is what else is there: the currency, more often than not. */
function sumIn(text: string): { value: number; rest: string } | null {
  const [found = ""] = /(?:\d|[.,]\d)[\d\s.,'’]*/.exec(text) ?? [];
  const value = number(found.replaceAll("’", "").replace(/[.,\s]+$/, ""));
  const rest = text.replace(found, " ").trim();
  if (value === null || /\d/.test(rest)) return null;
  const minus = /[-−–]/.test(rest) || /^\(.*\)$/.test(text.trim());
  return { value: minus ? -value : value, rest: rest.replace(/[-−–+()~≈\s]/g, "") };
}

const SHORT = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;

/**
 * The moment a cell names, on this device: the hour is noon where it has
 * only the day. `said` is the same in one way of writing, for the key. Null
 * for a cell that names no day, and for one that may name two: the third of
 * April or the fourth of March. `first` says which it is, where that is known.
 */
function momentOf(text: string, first: "day" | "month" | null): { at: number; said: string } | null {
  const long = /^(\d{4})([-./])(\d{1,2})\2(\d{1,2})(?!\d)/.exec(text);
  const short = long ? null : SHORT.exec(text);
  let [year, month, date] = long ? [Number(long[1]), Number(long[3]), Number(long[4])] : [0, 0, 0];
  if (short) {
    const [one, two] = [Number(short[1]), Number(short[3])];
    const order = short[2] === "." || one > 12 || one === two ? "day" : two > 12 ? "month" : first;
    if (order === null) return null;
    year = Number(short[4]) + (short[4]!.length === 2 ? 2000 : 0);
    [date, month] = order === "day" ? [one, two] : [two, one];
  }
  const [, hour, minute] = /[T\s,]\s*(\d{1,2}):(\d{2})/.exec(text) ?? [];
  const at = new Date(year, month - 1, date, Number(hour ?? 12), Number(minute ?? 0));
  // The 31st of a month that has thirty days is not a day; neither is the nought of none.
  if (year === 0 || at.getMonth() !== month - 1 || at.getDate() !== date) return null;
  return { at: Math.floor(at.getTime() / 1000), said: [year, month, date, hour, minute].join("-") };
}

/** Which comes first in dates such as 03/04/2026, where another date of the table shows it: one with a number over twelve in it. */
function firstOf(dates: readonly string[]): "day" | "month" | null {
  const orders = new Set(dates.flatMap((text) => {
    const [, one, sign, two] = SHORT.exec(text) ?? [];
    return !one || sign === "." ? [] : Number(one) > 12 ? ["day" as const] : Number(two) > 12 ? ["month" as const] : [];
  }));
  return orders.size === 1 ? [...orders][0]! : null;
}

/** Someone a cell names, with what it says of their part, if anything: a sum, or a percent, and to how many places. */
interface Part { name: string; value: number | null; percent: boolean; places: number }

/** The people of a cell: "me; Mila; Dan", "me=20.00; Mila=64.00", "me: 40%". Between them are semicolons, or commas where there are none. */
function partsOf(text: string): Part[] {
  const parts = new Map<string, Part>();
  for (const piece of text.split(/[;\n]/.test(text) ? /[;\n]/ : /,(?!\d)/)) {
    const [, before = "", said = ""] = /^(.*?)\s*[=:(]\s*([^=:()]*\d[^=:()]*?)\s*\)?\s*$/.exec(piece) ?? [];
    const sum = sumIn(said.replace("%", ""));
    // "Boris (2nd floor)" is a name, not a part of two.
    const part = sum && (sum.rest === "" || currencyOfSign(sum.rest)) ? sum.value : null;
    const written = (part === null ? piece : before).replace(/\s+/g, " ").trim();
    if (written === "") continue;
    const name = ME_TOO.has(nameKey(written)) ? ME : written;
    const earlier = parts.get(nameKey(name));
    if (earlier && part === null) continue;
    // Someone named twice has both parts.
    parts.set(nameKey(name), {
      name: earlier?.name ?? name, value: part === null ? null : part + (earlier?.value ?? 0),
      percent: said.includes("%"), places: /[.,](\d+)\D*$/.exec(said)?.[1]?.length ?? 0,
    });
  }
  return [...parts.values()];
}

/**
 * What each of them has of a sum: what is said, and the rest of it in equal
 * parts for those nothing is said of. Where that doesn't come together, what
 * the parts do come to. They are rounded when they are written down: three
 * times 33 is a hundred, and three times 3.34 is ten, in a currency with
 * two `digits` after the point.
 */
function divided(parts: readonly Part[], total: number, digits: number): number[] | { comes: number } {
  const said = parts.map(({ value, percent }) => (value === null ? null : percent ? (total * value) / 100 : value));
  const open = said.filter((value) => value === null).length;
  if (open === parts.length) return parts.map(() => 1);
  const comes = said.reduce<number>((all, value) => all + (value ?? 0), 0);
  const rounded = parts.reduce((all, { value, percent, places }) =>
    all + (value === null ? 0 : percent ? 0.5 * 10 ** -places * (total / 100) : places < digits ? 0.5 * 10 ** -places : 10 ** -digits), total * 1e-9);
  if (said.some((value) => value !== null && value < 0) || comes > total + rounded || (open === 0 && comes < total - rounded)) return { comes };
  return said.map((value) => value ?? Math.max(0, total - comes) / open);
}

/** Rows of one moment are a minute after each other, so that they stay in the order of the table: as many as this. */
const MINUTES = 600;

/** Throws `Unreadable` for a table without its dates or its amounts. */
export function readOurs(text: string): Foreign {
  const own: { draft: Omit<OwnEntry, "key">; said: string[] }[] = [];
  const drafts: Draft[] = [];
  const foreign: Foreign & Required<Pick<Foreign, "own" | "issues">> =
    { service: "ours", name: "", people: [], entries: [], skipped: 0, unsure: [], me: null, own: [], issues: [] };

  // Every row with its number and the columns of the head over it: the first head is the first row.
  const rows: { row: number; read: (field: Field) => string }[] = [];
  let [at, width] = [placesIn([]), 0];
  rowsIn(text).forEach((cells, index) => {
    if (MARK.test(cells[0]!)) {
      [at, width] = [placesIn(cells), cells.length];
      if (at.date < 0 || at.amount < 0) throw new Unreadable("columns");
      return;
    }
    const [places, whole] = [at, mended(cells, at, width)];
    rows.push({ row: index + 1, read: (field) => (places[field] < 0 ? "" : (whole[places[field]] ?? "").trim()) });
  });

  const kindOf = (row: (typeof rows)[number]) => KINDS.get(row.read("kind").toLowerCase());
  const first = firstOf(rows.map((row) => row.read("date")));
  // A bank writes what was spent with a minus. Where only a few rows have it, it is money that came back.
  const spent = rows.flatMap((row) => (kindOf(row) === "expense" ? [sumIn(row.read("amount"))?.value ?? 0] : []));
  const bank = spent.filter((value) => value < 0).length * 2 > spent.length;

  const place = new Map<string, number>();
  const who = ({ name }: Part) => {
    let index = place.get(nameKey(name));
    if (index === undefined) place.set(nameKey(name), (index = foreign.people.push(name) - 1));
    return index;
  };
  const taken = new Map<number, number>();

  for (const row of rows) {
    const [title, payers] = [row.read("title"), partsOf(row.read("payers"))];
    let sharers = partsOf(row.read("sharers"));
    const problems: Problem[] = [];
    const wrong = (what: Problem["what"], said = "") => { problems.push({ what, said }); };

    const kind = kindOf(row);
    if (!kind) wrong("kind", row.read("kind"));
    const day = momentOf(row.read("date"), first);
    if (!day) wrong("day", row.read("date"));
    const [amount, named] = [row.read("amount"), row.read("currency")];
    const sum = sumIn(amount);
    const currency = named === "" ? currencyOfSign(sum?.rest ?? "") : currencyOf(named) ?? currencyOfSign(named);
    // What names no currency is counted in hundredths, until the user says which it is.
    const units = currency ?? "EUR";
    const total: Minor = Math.abs(toMinor(sum?.value ?? 0, units));
    // "1.234" is a thousand and more, or one and a bit: only whoever wrote it knows.
    const unclear = minorDigits(units) < 3 && /^\D*[1-9]\d{0,2}\.\d{3}\D*$/.test(amount);
    if (total === 0 || total > maxAmount(units) || unclear) wrong("amount", amount);
    if (named !== "" && currency === null) wrong("currency", named);

    const mine = [...payers, ...sharers].every(({ name }) => name === ME);
    const alone = mine && kind !== "payback";
    if (!alone) {
      if (payers.length === 0) wrong("payer");
      if (sharers.length === 0 && mine) wrong("payee");
      // Nobody is named: it was for the user, or was given back to them.
      else if (sharers.length === 0) sharers = [{ name: ME, value: null, percent: false, places: 0 }];
      if (kind === "payback" && payers.length > 1 && sharers.length > 1) wrong("payback");
    }
    const [gave, took] = [payers, sharers].map((parts) => divided(parts, Math.abs(sum?.value ?? 0), minorDigits(units))) as [ReturnType<typeof divided>, ReturnType<typeof divided>];
    if (!alone && problems.length === 0) {
      if (!Array.isArray(gave)) problems.push({ what: "paid", said: "", comes: toMinor(gave.comes, units), total, currency });
      if (!Array.isArray(took)) problems.push({ what: "shares", said: "", comes: toMinor(took.comes, units), total, currency });
    }
    if (problems.length > 0 || !kind || !day || !sum) {
      foreign.issues.push({ row: row.row, title, problems });
      continue;
    }

    const later = taken.get(day.at) ?? 0;
    taken.set(day.at, later + 1);
    // Money that came in rather than went out.
    const income = kind === "income" || (kind === "expense" && sum.value < 0 && !bank);
    const about = { date: day.at + Math.min(later, MINUTES) * 60, title, category: row.read("category"), currency, note: row.read("note") };
    const said = [kind, day.said, nameKey(title), String(income ? -total : total), currency ?? ""];
    if (alone || !Array.isArray(gave) || !Array.isArray(took)) {
      own.push({ draft: { ...about, income, total }, said });
      continue;
    }

    // Everyone of the row has a place among the people before anything is put there.
    [...payers, ...sharers].forEach(who);
    const spread = (parts: readonly Part[], weights: readonly number[]) => {
      const out = foreign.people.map(() => 0);
      parts.forEach((part, i) => { out[who(part)] = weights[i]!; });
      return out;
    };
    const [paid, owed] = [spread(payers, gave), spread(sharers, took)];
    // Whoever took money that came in owes it to those it was for.
    const even = income ? evened(total, owed, paid) : evened(total, paid, owed);
    const shares = even ? sharesOf(even.paid, even.owed) : [];
    if (shares.every((share) => share.paid === share.owed)) {
      // Someone else's own, and nobody's debt.
      foreign.skipped += 1;
      continue;
    }
    const names = (parts: readonly Part[]) => parts.map(({ name, value }) => `${nameKey(name)}=${value ?? ""}`).sort().join(";");
    said.push(names(payers), names(sharers));
    if (payers.length > 1 && payers.every(({ value }) => value === null)) foreign.unsure.push(title);
    if (kind !== "payback") {
      drafts.push({ ...about, payback: false, emoji: "", total, shares, said });
      continue;
    }
    // Money given back to several, or by several, is a payback for each of them.
    const [side, other] = payers.length > 1 ? (["paid", "owed"] as const) : (["owed", "paid"] as const);
    const one = shares.find((share) => share[other] > 0)!.who;
    for (const { who: each, [side]: part } of shares) {
      if (part === 0) continue;
      const pair = [{ who: each, paid: 0, owed: 0, [side]: part }, { who: one, paid: 0, owed: 0, [other]: part }];
      drafts.push({ ...about, payback: true, title: "", category: "", emoji: "", note: about.note || title, total: part, shares: pair, said: [...said, foreign.people[each]!] });
    }
  }

  if (foreign.people.length > MAX_PEOPLE) return { ...foreign, people: [], skipped: foreign.skipped + drafts.length, own: ownKeyed(own) };
  return { ...foreign, entries: keyed("ours", drafts), me: place.get(ME) ?? null, own: ownKeyed(own) };
}

/** What is the user's alone, each with a key as the rest has. */
function ownKeyed(own: readonly { draft: Omit<OwnEntry, "key">; said: string[] }[]): OwnEntry[] {
  const keys = keyed("ours", own.map(({ draft, said }) => ({ ...draft, payback: false, emoji: "", shares: [], said })));
  return own.map(({ draft }, i) => ({ ...draft, key: keys[i]!.key }));
}
