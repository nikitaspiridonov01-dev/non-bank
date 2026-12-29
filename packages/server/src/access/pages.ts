// What is read at the address of a copy: a page that tells the whole of it
// in short, the expenses of a period, what they come to in one sentence, and
// the debts. Each of them is a text, which is what an AI reads best and an
// automation can show or say, and most of them are data for a program too.
//
// An AI opens addresses it has been given, and hardly makes up its own; some
// refuse to. So every page says in full where else to look. It reads some
// twenty thousand letters of a page and leaves the rest, so what matters
// stands first, and a long list goes on at another address.
//
// Amounts in a text are plain: "1240.50 EUR", never "1.240,50 €", which is
// something else to a reader from another country. Only the one sentence is
// written the way its language writes money: that one is for people.

import type { AccessRow } from "../../../core/src/access/index.ts";
import { type Minor, cellText, convert, csv, formatMoney, plainMajor, shownDigits } from "../../../core/src/index.ts";
import type { Platform } from "../context.ts";
import { type Words, wordsFor } from "../words.ts";
import { type Copy, openCopy } from "./copy.ts";
import { NAMED, type Period, periodOf, plusMonths } from "./period.ts";

/** A list goes on at another address after so many lines, or so many letters. */
const MOST_LINES = 200;
const MOST_LETTERS = 14_000;
/** And of data after so many. */
const MOST_DATA = 1000;
/** What the first page shows of the past: months, and the latest expenses, so many of them or so many letters. */
const MONTHS = 12;
const LATEST = 50;
const LATEST_LETTERS = 9000;
/** A name and a note of an expense are as long as this in a list. */
const MAX_NAME = 120;
const MAX_NOTE = 300;
/** How dates and periods can be asked for besides the names. */
const DATED = ["2026", "2026-11", "2026-11-28", "2026-11-01..2026-11-15"];

export interface Asked {
  /** The secret in the address, and what comes after it: "", "/expenses/month.csv". */
  secret: string;
  path: string;
  /** What comes after a question mark. */
  query: Readonly<Record<string, string>>;
  /** Somebody looks at it in a browser: there it is set as a page, with addresses to tap. */
  browser?: boolean;
  /** Only whether there is something at the address: that isn't counted. */
  peek?: boolean;
  /** What to say it in when there is no copy that tells the language. */
  lang?: string | null;
}

export interface Page {
  status: number;
  form: "text" | "html" | "json" | "csv";
  body: string;
}

/** Why something can't be answered, in words for whoever asked. */
export class Refusal extends Error {
  readonly status: number;
  constructor(status: number, words: string) {
    super(words);
    this.name = "Refusal";
    this.status = status;
  }
}

/** One page, in each of the forms it can be asked for in. */
export interface Told {
  text: () => string;
  data?: () => unknown;
  table?: () => string;
}

/** What the server says at an address. Never throws for what is asked wrongly: the page says it. */
export async function readAccess(platform: Platform, { secret, path, query, browser = false, peek = false, lang = null }: Asked): Promise<Page> {
  const [, asked = "", ending = ""] = /^(.*?)(?:\.(json|csv|txt))?\/?$/i.exec(path) ?? [];
  const form = ending.toLowerCase();
  const answer = (status: number, title: string, text: string): Page =>
    form === "json" ? { status, form: "json", body: JSON.stringify(status === 200 ? text : { error: text }) }
    : browser && form === "" ? { status, form: "html", body: setAsPage(title, text) }
    : { status, form: "text", body: `${text}\n` };
  const copy = await openCopy(platform, secret, { peek });
  if (typeof copy === "string") {
    const { access } = wordsFor(lang);
    return answer(copy === "often" ? 429 : 404, "Non Bank", access[copy]);
  }
  const { access } = copy.words;
  try {
    const told = await pageAt(copy, asked, query);
    if (form === "json" && told.data) return { status: 200, form: "json", body: JSON.stringify(told.data(), null, 1) };
    if (form === "csv" && told.table) return { status: 200, form: "csv", body: told.table() };
    if (form === "json" || form === "csv") throw new Refusal(404, access.noPage(ends()));
    return answer(200, access.title, told.text());
  } catch (error) {
    if (error instanceof Refusal) return answer(error.status, access.title, error.message);
    throw error;
  }
}

const ends = () => ["/expenses/month", "/expenses/month.csv", "/expenses/month.json", "/spent/today", "/debts"].join(", ");

async function pageAt(copy: Copy, path: string, query: Asked["query"]): Promise<Told> {
  const [, name = "", period = "month"] = /^\/?([a-z]*)(?:\/([^/]+))?$/i.exec(path) ?? [undefined, "none"];
  const which = { period: decoded(period), category: query.category, search: query.search ?? query.q, page: Number(query.page ?? 1) };
  switch (name.toLowerCase()) {
    case "": return overview(copy);
    case "expenses": return expenses(copy, which);
    case "spent": return spent(copy, which);
    case "debts": return debts(copy);
    default: throw new Refusal(404, copy.words.access.noPage(ends()));
  }
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

// ---- What they come to ----

/** An amount in the user's currency, and what there is no rate for, each in its own. */
interface Sum { main: Minor; other: Map<string, Minor> }
interface Totals { spent: Sum; received: Sum; kinds: Map<string, Sum> }

const none = (): Sum => ({ main: 0, other: new Map() });
const isNone = ({ main, other }: Sum) => main === 0 && other.size === 0;

function add({ about }: Copy, sum: Sum, amount: Minor, currency: string): void {
  const converted = convert(amount, currency, about.currency, about.rates);
  if (converted === null) sum.other.set(currency, (sum.other.get(currency) ?? 0) + amount);
  else sum.main += converted;
}

function totalsOf(copy: Copy, rows: readonly AccessRow[]): Totals {
  const totals: Totals = { spent: none(), received: none(), kinds: new Map() };
  for (const { type, amount, currency, category } of rows) {
    add(copy, type === "income" ? totals.received : totals.spent, amount, currency);
    if (type === "income") continue;
    let kind = totals.kinds.get(category);
    if (!kind) totals.kinds.set(category, (kind = none()));
    add(copy, kind, amount, currency);
  }
  return totals;
}

const byMost = <T>(kinds: ReadonlyMap<T, Sum>): [T, Sum][] => [...kinds].sort(([, a], [, b]) => b.main - a.main);

function byMonth(rows: readonly AccessRow[]): [month: string, rows: AccessRow[]][] {
  const months = new Map<string, AccessRow[]>();
  for (const row of rows) {
    const month = row.at.slice(0, 7);
    const of = months.get(month);
    if (of) of.push(row);
    else months.set(month, [row]);
  }
  return [...months].sort(([a], [b]) => (a < b ? 1 : -1));
}

// ---- How it is written ----

/** "12.50", "585": with as many places as the currency has, when it has any. */
function digits(amount: Minor, currency: string): string {
  const [whole, fraction] = plainMajor(amount, currency).split(".");
  return fraction === undefined ? whole! : `${whole}.${fraction.padEnd(shownDigits(currency), "0")}`;
}
const plain = (amount: Minor, currency: string) => `${digits(amount, currency)} ${currency}`;
const decimal = (amount: Minor, currency: string) => Number(plainMajor(amount, currency));

/** A sum with what couldn't be converted behind it: "312.40 EUR + 5 GEL". */
function summed(copy: Copy, { main, other }: Sum, write = plain): string {
  return [...(main === 0 && other.size > 0 ? [] : [write(main, copy.about.currency)]), ...[...other].map(([currency, amount]) => write(amount, currency))].join(" + ");
}

/** What people have typed, in one line and without the bars that stand between columns. */
const typed = (text: string) => text.replace(/\s+/g, " ").replaceAll("|", "/").trim();

const labelled = ({ access }: Words, label: string, text: string) => `${label}${access.colon}${text}`;
const categoryName = ({ about }: Copy, id: string) => about.categories[id] ?? id;
const personName = ({ about, words }: Copy, id: string) => (id === about.me ? words.access.me : about.people[id] ?? words.someone);

/** A date as the user's language writes it. `day` is one, "2026-12-28", or only the beginning of one. */
function written({ words }: Copy, day: string): string {
  const parts = day.length === 4 ? {} : day.length === 7 ? { month: "long" } as const : { day: "numeric", month: "long" } as const;
  // By its number alone: a year has a word behind it in some languages, and that one is in the words already.
  if (day.length === 4) return day;
  return new Intl.DateTimeFormat(words.card.dates, { ...parts, year: "numeric", timeZone: "UTC" }).format(Date.parse(day));
}

function moment({ words }: Copy, at: string): string {
  return new Intl.DateTimeFormat(words.card.dates, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" })
    .format(Date.parse(`${at}Z`));
}

/** A period as it follows "Spent": "today", "in December 2026". */
function during(copy: Copy, { said, from, to }: Period): string {
  const { access } = copy.words;
  if (said === "day") return access.day(written(copy, from));
  if (said === "of-month") return access.month(written(copy, from.slice(0, 7)));
  if (said === "of-year") return access.year(written(copy, from.slice(0, 4)));
  if (said === "range") return access.range(written(copy, from), written(copy, to));
  return access.periods[said];
}

/** What stands at the head of every page: from when it is, and how to read it. */
function head(copy: Copy, title: string): string[] {
  const { access } = copy.words;
  return [
    `# ${title}`,
    `${access.readOnly} ${access.asOf(moment(copy, copy.asOf), copy.about.zone)} ${access.main(copy.about.currency)}`,
    access.signs,
    access.typed,
  ];
}

function totalLines(copy: Copy, { spent, received, kinds }: Totals): string[] {
  const { access } = copy.words;
  return [
    labelled(copy.words, access.spent, summed(copy, spent)),
    ...byMost(kinds).map(([id, sum]) => `- ${labelled(copy.words, typed(categoryName(copy, id)), summed(copy, sum))}`),
    ...(isNone(received) ? [] : [labelled(copy.words, access.received, summed(copy, received))]),
  ];
}

/** An expense in a line of a list. */
function rowLine(copy: Copy, row: AccessRow): string {
  const { about, words: { access } } = copy;
  const converted = row.currency === about.currency ? null : convert(row.amount, row.currency, about.currency, about.rates);
  const names = (ids: readonly string[]) => ids.map((id) => typed(personName(copy, id))).join(", ");
  const details = [
    ...(converted === null ? [] : [`≈ ${plain(converted, about.currency)}`]),
    ...(row.type === "share" && row.total !== undefined ? [access.share(plain(row.total, row.currency))] : []),
    ...(row.paid?.length ? [labelled(copy.words, access.payer, names(row.paid))] : []),
    ...(row.people?.length ? [labelled(copy.words, access.others, names(row.people))] : []),
    ...(row.group && about.groups[row.group] ? [labelled(copy.words, access.group, typed(about.groups[row.group]!))] : []),
    ...(row.note ? [labelled(copy.words, access.note, typed(row.note).slice(0, MAX_NOTE))] : []),
  ];
  return [
    row.at.replace("T", " "), `${row.type === "income" ? "+" : "-"}${plain(row.amount, row.currency)}`, typed(row.title).slice(0, MAX_NAME) || "—", typed(categoryName(copy, row.category)), details.join("; "),
  ].join(" | ").trimEnd();
}

/** The same for a program. */
function rowData(copy: Copy, row: AccessRow) {
  const { about } = copy;
  const converted = convert(row.amount, row.currency, about.currency, about.rates);
  return {
    id: row.id, date: row.at.slice(0, 10), time: row.at.slice(11), type: row.type, title: row.title, category: categoryName(copy, row.category),
    amount: decimal(row.amount, row.currency), currency: row.currency, inMainCurrency: converted === null ? null : decimal(converted, about.currency),
    ...(row.note && { note: row.note }),
    ...(row.type === "share" && {
      share: {
        of: decimal(row.total ?? row.amount, row.currency), paidBy: (row.paid ?? []).map((id) => (id === about.me ? "me" : personName(copy, id))),
        with: (row.people ?? []).map((id) => personName(copy, id)), ...(row.group && about.groups[row.group] && { group: about.groups[row.group] }),
      },
    }),
  };
}

const sumData = ({ about }: Copy, { main, other }: Sum) => ({
  amount: decimal(main, about.currency), currency: about.currency,
  ...(other.size > 0 && { notConverted: [...other].map(([currency, amount]) => ({ amount: decimal(amount, currency), currency })) }),
});
const totalData = (copy: Copy, { spent, received, kinds }: Totals) => ({
  spent: sumData(copy, spent), received: sumData(copy, received), categories: byMost(kinds).map(([id, sum]) => ({ category: categoryName(copy, id), spent: sumData(copy, sum) })),
});
const aboutData = ({ asOf, about }: Copy) => ({ asOf, timeZone: about.zone, currency: about.currency });

/** An address of a page of this copy. */
function address({ base, fresh }: Copy, path: string, query: Readonly<Record<string, string | undefined>> = {}): string {
  const asked = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])).map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
  return `${base}${path}?${[...asked, fresh].join("&")}`;
}

// ---- The pages ----

/** Everything in short, and where the rest is. What a reader begins with. */
export async function overview(copy: Copy): Promise<Told> {
  const { about, now, words } = copy;
  const { access } = words;
  const month = now.slice(0, 7);
  const rows = await copy.rows(`${plusMonths(month, 1 - MONTHS)}-01`, now.slice(0, 10));
  const months = byMonth(rows);
  const of = (which: string) => totalsOf(copy, months.find(([name]) => name === which)?.[1] ?? []);
  const [current, last] = [month, plusMonths(month, -1)] as const;
  return {
    text: () => {
      const section = (title: string, which: string) => ["", `## ${labelled(words, title, written(copy, which))}`, ...totalLines(copy, of(which))];
      // An example that is one: with a category of theirs.
      const example = byMost(of(current).kinds)[0]?.[0] ?? byMost(of(last).kinds)[0]?.[0] ?? Object.keys(about.categories)[0];
      return [
        ...head(copy, access.title),
        ...section(access.thisMonth, current),
        ...section(access.lastMonth, last),
        "", `## ${access.byMonth}`, `${access.months} | ${access.byCategory}`,
        ...months.map(([name, those]) => {
          const totals = totalsOf(copy, those);
          return [name, summed(copy, totals.spent), summed(copy, totals.received), byMost(totals.kinds).map(([id, sum]) => `${typed(categoryName(copy, id))} ${summed(copy, sum)}`).join(", ")].join(" | ").trimEnd();
        }),
        ...(months.length === 0 ? [access.none] : []),
        "", `## ${access.debts}`, ...debtLines(copy),
        "", `## ${access.latest}`, access.columns, ...inPages(rows.slice(0, LATEST).map((row) => rowLine(copy, row)), LATEST, LATEST_LETTERS)[0] ?? [],
        ...(rows.length === 0 ? [access.none] : []),
        "", `## ${access.pages}`,
        labelled(words, access.links.month, address(copy, "/expenses/month")),
        labelled(words, access.links.lastMonth, address(copy, "/expenses/last-month")),
        labelled(words, access.links.year, address(copy, "/expenses/year")),
        labelled(words, access.links.all, address(copy, "/expenses/all")),
        labelled(words, access.links.debts, address(copy, "/debts")),
        labelled(words, access.links.again, address(copy, "")),
        "", `## ${access.programs}`,
        labelled(words, access.sum, `${copy.base}/spent/today`),
        labelled(words, access.table, `${copy.base}/expenses/all.csv`),
        labelled(words, access.data, `${copy.base}/expenses/month.json`),
        access.anyPeriod([...NAMED, ...DATED].join(", ")),
        labelled(words, access.narrower, `?category=${example === undefined ? "…" : encodeURIComponent(categoryName(copy, example))}, ?search=…`),
      ].join("\n");
    },
    data: () => ({
      ...aboutData(copy),
      thisMonth: { month: current, ...totalData(copy, of(current)) }, lastMonth: { month: last, ...totalData(copy, of(last)) },
      months: months.map(([name, those]) => ({ month: name, ...totalData(copy, totalsOf(copy, those)) })),
      debts: debtData(copy), latest: rows.slice(0, LATEST).map((row) => rowData(copy, row)),
    }),
  };
}

export interface Which {
  /** "month", "2026-11", … (period.ts) */
  period: string;
  /** By its name or its id. */
  category?: string | undefined;
  search?: string | undefined;
  /** From one on. */
  page?: number | undefined;
}

/** What is told apart by nobody who types a word: large letters, accents, "ё" and "е". */
const folded = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** The period that is asked for, and what is in it of what is looked for. */
async function chosen(copy: Copy, { period: asked, category, search }: Which): Promise<{ period: Period; rows: AccessRow[]; kind: string | null; words: string }> {
  const { about, words: { access } } = copy;
  const period = periodOf(asked, copy.now.slice(0, 10));
  if (period === null) throw new Refusal(400, access.noPeriod(typed(asked).slice(0, 40), [...NAMED, ...DATED].join(", ")));
  let kind: string | null = null;
  if (category?.trim()) {
    const like = folded(category);
    kind = Object.entries(about.categories).find(([id, name]) => folded(name) === like || id === like)?.[0] ?? null;
    if (kind === null) throw new Refusal(400, access.noCategory(typed(category).slice(0, 40), Object.values(about.categories).map(typed).join(", ")));
  }
  const words = typed(search ?? "").slice(0, 80);
  const like = folded(words);
  const has = ({ title, note, people = [], paid = [], group }: AccessRow) =>
    [title, note ?? "", ...[...people, ...paid].map((id) => about.people[id] ?? ""), (group && about.groups[group]) ?? ""].some((text) => folded(text).includes(like));
  const rows = (await copy.rows(period.from, period.to)).filter((row) => (kind === null || row.category === kind) && (like === "" || has(row)));
  return { period, rows, kind, words };
}

/** The first day of a period: of all time, the one of the first expense. */
const beginning = ({ said, from, to }: Period, rows: readonly AccessRow[]) => (said === "all" ? rows.at(-1)?.at.slice(0, 10) ?? to : from);

/** Every expense of a period, the newest first, with what they come to before them. */
export async function expenses(copy: Copy, which: Which): Promise<Told> {
  const { access } = copy.words;
  const { period, rows, kind, words } = await chosen(copy, which);
  const totals = totalsOf(copy, rows);
  const from = beginning(period, rows);
  const query = { category: which.category, search: which.search };
  const path = `/expenses/${encodeURIComponent(which.period.trim())}`;
  /** Which of the pages, of so many: a number that is none is the first. */
  const at = (count: number) => Math.min(Math.max(Math.trunc(Number(which.page)) || 1, 1), Math.max(count, 1));
  return {
    text: () => {
      const pages = inPages(rows.map((row) => rowLine(copy, row)), MOST_LINES, MOST_LETTERS);
      const page = at(pages.length);
      const before = pages.slice(0, page - 1).reduce((count, those) => count + those.length, 0);
      const lines = pages[page - 1] ?? [];
      const months = byMonth(rows);
      const only = [...(kind === null ? [] : [labelled(copy.words, access.category, typed(categoryName(copy, kind)))]), ...(words === "" ? [] : [labelled(copy.words, access.search, words)])];
      return [
        ...head(copy, `${access.title}, ${during(copy, period)}`),
        ...(only.length === 0 ? [] : [`${access.only} ${only.join(", ")}.`]),
        ...(page > 1 ? [] : [
          "", `## ${from} … ${period.to}`, ...totalLines(copy, totals),
          ...(months.length < 2 ? [] : ["", `## ${access.byMonth}`, access.months, ...months.map(([name, those]) => {
            const { spent, received } = totalsOf(copy, those);
            return `${name} | ${summed(copy, spent)} | ${summed(copy, received)}`;
          })]),
        ]),
        "", ...(lines.length === 0 ? [access.none] : [
          `## ${labelled(copy.words, access.all, access.lines(before + 1, before + lines.length, rows.length))}`, access.columns, ...lines,
        ]),
        ...(page < pages.length ? ["", labelled(copy.words, access.next, address(copy, path, { ...query, page: String(page + 1) }))] : []),
      ].join("\n");
    },
    data: () => {
      const count = Math.ceil(rows.length / MOST_DATA);
      const page = at(count);
      return {
        ...aboutData(copy), from, to: period.to, ...totalData(copy, totals),
        count: rows.length, expenses: rows.slice((page - 1) * MOST_DATA, page * MOST_DATA).map((row) => rowData(copy, row)),
        next: page < count ? address(copy, `${path}.json`, { ...query, page: String(page + 1) }) : null,
      };
    },
    // All of it: a spreadsheet opens one address, and no second one.
    table: () => csv([
      ["date", "type", "title", "category", "amount", "currency", "main_amount", "main_currency", "total", "paid_by", "with", "group", "note"],
      ...rows.map((row) => {
        const { about } = copy;
        const converted = convert(row.amount, row.currency, about.currency, about.rates);
        const names = (ids: readonly string[] = []) => cellText(ids.map((id) => personName(copy, id)).join(", "));
        return [
          row.at.replace("T", " "), row.type, cellText(row.title), cellText(categoryName(copy, row.category)), plainMajor(row.amount, row.currency), row.currency,
          converted === null ? "" : plainMajor(converted, about.currency), about.currency, row.total === undefined ? "" : plainMajor(row.total, row.currency),
          names(row.paid), names(row.people), cellText((row.group && about.groups[row.group]) ?? ""), cellText(row.note ?? ""),
        ];
      }),
    ]),
  };
}

/** Lines in pages: as many on each as fit, and one at least. */
function inPages(lines: readonly string[], mostLines: number, mostLetters: number): string[][] {
  const pages: string[][] = [];
  let letters = 0;
  for (const line of lines) {
    const page = pages.at(-1);
    if (page && page.length < mostLines && letters + line.length < mostLetters) {
      page.push(line);
      letters += line.length + 1;
    } else {
      pages.push([line]);
      letters = line.length + 1;
    }
  }
  return pages;
}

/** What was spent in a period, in one sentence that can be shown or said as it is. */
export async function spent(copy: Copy, which: Which): Promise<Told> {
  const { words } = copy;
  const { period, rows, kind } = await chosen(copy, which);
  const totals = totalsOf(copy, rows);
  return {
    text: () => {
      const label = [words.access.spentWhen(during(copy, period)), ...(kind === null ? [] : [typed(categoryName(copy, kind))])].join(", ");
      const sentence = labelled(words, label, summed(copy, totals.spent, (amount, currency) => formatMoney(amount, currency, { locale: words.locale })));
      // Nothing has come from the app since before the last day of it: what it says may be less than there was.
      const until = period.to < copy.now.slice(0, 10) ? period.to : copy.now.slice(0, 10);
      return copy.asOf.slice(0, 10) < until ? `${sentence}. ${words.access.asOf(moment(copy, copy.asOf), copy.about.zone)}` : sentence;
    },
    data: () => ({ ...aboutData(copy), from: beginning(period, rows), to: period.to, ...totalData(copy, totals) }),
  };
}

type Debts = Map<string, [currency: string, amount: Minor][]>;

/** Who owes the user, and whom the user owes. */
function owedOf({ about }: Copy): { owed: Debts; owe: Debts } {
  const [owed, owe]: [Debts, Debts] = [new Map(), new Map()];
  for (const [person, currency, amount] of about.debts) {
    const side = amount > 0 ? owed : owe;
    side.set(person, [...side.get(person) ?? [], [currency, Math.abs(amount)]]);
  }
  return { owed, owe };
}

function debtLines(copy: Copy): string[] {
  const { access } = copy.words;
  const { owed, owe } = owedOf(copy);
  if (owed.size === 0 && owe.size === 0) return [access.square];
  return ([[access.owed, owed], [access.owe, owe]] as const).filter(([, debts]) => debts.size > 0).flatMap(([label, debts]) => {
    const all = none();
    for (const [currency, amount] of [...debts.values()].flat()) add(copy, all, amount, currency);
    return [
      labelled(copy.words, label, summed(copy, all)),
      ...[...debts].map(([person, amounts]) => `- ${labelled(copy.words, typed(personName(copy, person)), amounts.map(([currency, amount]) => plain(amount, currency)).join(" + "))}`),
    ];
  });
}

function debtData(copy: Copy) {
  const { owed, owe } = owedOf(copy);
  const list = (debts: Debts) => [...debts].map(([person, amounts]) => ({
    person: personName(copy, person), amounts: amounts.map(([currency, amount]) => ({ amount: decimal(amount, currency), currency })),
  }));
  return { owedToMe: list(owed), iOwe: list(owe) };
}

export async function debts(copy: Copy): Promise<Told> {
  const { access } = copy.words;
  return {
    text: () => [
      `# ${access.debts}`, `${access.readOnly} ${access.asOf(moment(copy, copy.asOf), copy.about.zone)} ${access.main(copy.about.currency)}`, access.typed, "", ...debtLines(copy),
    ].join("\n"),
    data: () => ({ ...aboutData(copy), ...debtData(copy) }),
  };
}

// ---- In a browser ----

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** The same text as a page: headings, and addresses that can be tapped. Nothing runs on it and nothing is fetched for it. */
export function setAsPage(title: string, text: string): string {
  const line = (of: string) => escaped(of).replace(/https?:\/\/[^\s<]+/g, (address) => `<a href="${address}">${address}</a>`);
  const body = text.split("\n").map((of) => (of.startsWith("## ") ? `<h2>${line(of.slice(3))}</h2>` : of.startsWith("# ") ? `<h1>${line(of.slice(2))}</h1>` : of === "" ? "" : `<p>${line(of)}</p>`)).join("\n");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${escaped(title)}</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 720px; padding: 24px 16px 64px; font: 16px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
h1 { font-size: 24px; line-height: 1.25; margin: 0 0 12px; }
h2 { font-size: 18px; line-height: 1.3; margin: 28px 0 8px; }
p { margin: 0 0 6px; overflow-wrap: anywhere; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}
