// The table Settle Up sends by e-mail ("Export data"): one row for each
// transaction, with who paid and for whom in cells of their own.
//
//   "Who paid","Amount","Currency","For whom","Split amounts","Purpose","Category","Date & time","Timezone",
//   "Exchange rate","Converted amount","Type","Receipt"
//   "Ann","10.2","EUR","Ann;Ben","5.1;5.1","Lunch","🍕","2025-04-20 12:30:00","+03:00","1.16","8.74","expense",""
//
// Names and amounts of several people stand in one cell, with semicolons
// between them and in the same order. A transfer is money handed over; an
// income is an expense with amounts below zero. The columns are known by
// their names, so one more or one less of them is no trouble.

import { toMinor } from "../money.ts";
import { type Draft, type Foreign, MAX_PEOPLE, currencyOf, evened, isHandOver, keyed, noon, sharesOf } from "./foreign.ts";
import { isBlank, number } from "./table.ts";

const NEEDED = ["who paid", "amount", "currency", "for whom"] as const;

const headOf = (rows: readonly (readonly string[])[]): number =>
  rows.findIndex((row) => { const names = row.map((name) => name.trim().toLowerCase()); return NEEDED.every((name) => names.includes(name)); });

export const looksLikeSettleUp = (rows: readonly (readonly string[])[]): boolean => headOf(rows) >= 0;

const several = (text: string): string[] => text.split(";").map((part) => part.trim()).filter((part) => part !== "");

/** The moment a cell names: with the hours from Greenwich where the file gives them, on this device's clock where it doesn't. */
function moment(text: string, zone: string): number | null {
  const [, year, month, day, hour, minute, second] = /^(\d{4})-(\d{1,2})-(\d{1,2})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text.trim()) ?? [];
  if (!year) return noon(text);
  const parts = [Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second ?? 0)] as const;
  // "+03:00", "-0500", "GMT+2", "UTC": anything else is a place by name, and the clock of this device stands in for it.
  const [, name, sign, hours, minutes] = /^(Z|UTC|GMT)?(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/i.exec(zone.trim()) ?? [];
  const at = sign || name
    ? Date.UTC(...parts) - (sign === "-" ? -1 : 1) * (Number(hours ?? 0) * 60 + Number(minutes ?? 0)) * 60_000
    : new Date(...parts).getTime();
  return Number.isFinite(at) ? Math.floor(at / 1000) : null;
}

export function readSettleUp(rows: readonly (readonly string[])[]): Foreign {
  const head = headOf(rows);
  const names = (rows[head] ?? []).map((name) => name.trim().toLowerCase());
  const column = (name: string) => names.indexOf(name);
  const at = {
    payers: column("who paid"), amount: column("amount"), currency: column("currency"), owers: column("for whom"), parts: column("split amounts"),
    purpose: column("purpose"), category: column("category"), date: column("date & time"), zone: column("timezone"), type: column("type"),
  };
  const foreign: Foreign = { service: "settleup", name: "", people: [], entries: [], skipped: 0, unsure: [] };
  const place = new Map<string, number>();
  const who = (name: string) => {
    let index = place.get(name);
    if (index === undefined) place.set(name, (index = foreign.people.push(name) - 1));
    return index;
  };
  const drafts: Draft[] = [];
  for (const row of rows.slice(head + 1)) {
    if (isBlank(row)) continue;
    const read = (index: number) => (index < 0 ? "" : (row[index] ?? "").trim());
    const currency = currencyOf(read(at.currency));
    const date = moment(read(at.date), read(at.zone));
    const payers = several(read(at.payers));
    const owers = several(read(at.owers));
    const amounts = several(read(at.amount)).map(number);
    const parts = several(read(at.parts)).map(number);
    if (currency === null || date === null || payers.length === 0 || owers.length === 0 || amounts.length === 0 || amounts.includes(null) || parts.includes(null)) {
      foreign.skipped += 1;
      continue;
    }
    const sum = (amounts as number[]).reduce((all, part) => all + part, 0);
    const total = toMinor(Math.abs(sum), currency);
    const title = read(at.purpose);
    // One amount for each of those who paid, or one for all of them: then the file doesn't say who paid how much of it.
    const each = amounts.length === payers.length;
    if (!each && payers.length > 1) foreign.unsure.push(title);
    const gave = payers.map((_, i) => (each ? Math.abs(amounts[i]!) : 1));
    const took = owers.map((_, i) => (parts.length === owers.length ? Math.abs(parts[i]!) : 1));
    // Everyone of the row has a place among the people before anything is put there.
    const all = [...new Set([...payers, ...owers])].map(who);
    const spread = (people: readonly string[], weights: readonly number[]) => {
      const out = foreign.people.map(() => 0);
      people.forEach((name, i) => { out[who(name)] = out[who(name)]! + weights[i]!; });
      return out;
    };
    // Money that came in rather than went out: whoever took it owes it to those it was for.
    const income = sum < 0;
    const even = evened(total, spread(income ? owers : payers, income ? took : gave), spread(income ? payers : owers, income ? gave : took));
    if (!even || all.length > MAX_PEOPLE) {
      foreign.skipped += 1;
      continue;
    }
    const shares = sharesOf(even.paid, even.owed);
    const kind = read(at.category);
    // The category is a picture there; a word is a category by name.
    const picture = kind !== "" && !/[\p{L}\p{N}]/u.test(kind);
    const payback = read(at.type).toLowerCase() === "transfer" && isHandOver(shares);
    drafts.push({
      payback, date, title: payback ? "" : title, category: picture ? "" : kind, emoji: picture ? kind : "", currency, total, shares, note: "",
      said: [read(at.date), title, read(at.amount), currency, read(at.payers), read(at.owers), read(at.parts)],
    });
  }
  if (foreign.people.length > MAX_PEOPLE) return { ...foreign, people: [], entries: [], skipped: foreign.skipped + drafts.length };
  foreign.entries = keyed("settleup", drafts);
  return foreign;
}
