// The bills of IHateMoney and of Cospend (Nextcloud): one family of files,
// each of the two reads the other's.
//
//   what,bill_type,amount,currency,date,payer_name,payer_weight,owers          IHateMoney, bills.csv
//   x,Expense,30.0,XXX,2026-12-26,Ginger,1.0,"Ginger, Fab, Bubuche"
//
//   name,weight,active,color                                                   Cospend: several tables in one file,
//   "Alice",1,1,"#112233"                                                      an empty line between them
//
//   what,amount,date,timestamp,payer_name,payer_weight,payer_active,owers,…,categoryid,…,comment,deleted
//   "Dinner",42.5,2024-01-15,1705276800,"Alice",1,1,"Alice,Bob",…
//
// One person pays a bill, and it is shared between those it was for by
// their weights: there are no amounts of one's own. A weight is the
// person's, the same in every bill. IHateMoney has the same bills as JSON,
// with the names in a list.

import { toMinor } from "../money.ts";
import { type Draft, type Foreign, MAX_PEOPLE, type Service, currencyOf, evened, isHandOver, keyed, noon, sharesOf } from "./foreign.ts";
import { isBlank, number } from "./table.ts";

const NEEDED = ["what", "amount", "payer_name", "owers"] as const;
/** What Cospend files a payback under. */
const REIMBURSEMENT = "-11";

const lower = (row: readonly string[]): string[] => row.map((name) => name.trim().toLowerCase());
const isBillsHead = (row: readonly string[]): boolean => { const names = lower(row); return NEEDED.every((name) => names.includes(name)); };

export const looksLikeBills = (rows: readonly (readonly string[])[]): boolean => rows.some(isBillsHead);

export function looksLikeBillsJson(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.length > 0
    && value.every((bill) => typeof bill === "object" && bill !== null && "payer_name" in bill && "owers" in bill && "amount" in bill);
}

interface Bill {
  what: string;
  amount: number | null;
  currency: string;
  /** "2024-01-15", and Unix seconds where the file has them. */
  day: string;
  timestamp: number | null;
  payer: string;
  payerWeight: number | null;
  owers: string[];
  payback: boolean;
  /** The id of its category in the file, for a file that has a table of them. */
  kind: string;
  note: string;
}

/** The tables of a file, each from its head to the next empty line. */
function tables(rows: readonly (readonly string[])[]): (readonly string[])[][] {
  const out: (readonly string[])[][] = [];
  let open = false;
  for (const row of rows) {
    if (isBlank(row)) open = false;
    else if (open) out[out.length - 1]!.push(row);
    else { out.push([row]); open = true; }
  }
  return out;
}

export function readBills(rows: readonly (readonly string[])[]): Foreign {
  const weights = new Map<string, number>();
  const kinds = new Map<string, { name: string; icon: string }>();
  const bills: Bill[] = [];
  let service: Service = "ihatemoney";
  for (const [head, ...body] of tables(rows)) {
    const names = lower(head!);
    const column = (name: string) => names.indexOf(name);
    if (names.includes("name") && names.includes("weight") && !names.includes("what")) {
      // Cospend's people, each with their weight.
      service = "cospend";
      for (const row of body) {
        const weight = number(row[column("weight")] ?? "");
        if (weight !== null && weight > 0) weights.set((row[column("name")] ?? "").trim(), weight);
      }
    } else if (names.includes("categoryname") && names.includes("categoryid")) {
      for (const row of body) kinds.set((row[column("categoryid")] ?? "").trim(), { name: (row[column("categoryname")] ?? "").trim(), icon: (row[column("icon")] ?? "").trim() });
    } else if (isBillsHead(head!)) {
      if (names.includes("payer_active") || names.includes("categoryid")) service = "cospend";
      for (const row of body) {
        const read = (name: string) => (column(name) < 0 ? "" : (row[column(name)] ?? "").trim());
        if (read("deleted") === "1") continue;
        const stamp = number(read("timestamp"));
        bills.push({
          what: read("what"), amount: number(read("amount")), currency: read("currency"), day: read("date"), timestamp: stamp !== null && stamp > 0 ? stamp : null,
          payer: read("payer_name"), payerWeight: number(read("payer_weight")),
          owers: read("owers").split(",").map((name) => name.trim()).filter((name) => name !== ""),
          payback: read("bill_type").toLowerCase() === "reimbursement" || read("categoryid") === REIMBURSEMENT,
          kind: read("categoryid"), note: decoded(read("comment")),
        });
      }
    }
  }
  return fromBills(service, bills, weights, kinds);
}

export function readBillsJson(list: readonly Record<string, unknown>[]): Foreign {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");
  return fromBills("ihatemoney", list.map((bill) => ({
    what: text(bill.what), amount: number(text(bill.amount)), currency: text(bill.currency), day: text(bill.date), timestamp: null,
    payer: text(bill.payer_name), payerWeight: number(text(bill.payer_weight)),
    owers: (Array.isArray(bill.owers) ? bill.owers : text(bill.owers).split(",")).map(text).filter((name) => name !== ""),
    payback: text(bill.bill_type).toLowerCase() === "reimbursement", kind: "", note: "",
  })), new Map(), new Map());
}

/** Cospend writes a comment as a web address would have it. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    return text;
  }
}

function fromBills(service: Service, bills: readonly Bill[], given: ReadonlyMap<string, number>, kinds: ReadonlyMap<string, { name: string; icon: string }>): Foreign {
  const foreign: Foreign = { service, name: "", people: [], entries: [], skipped: 0, unsure: [] };
  const place = new Map<string, number>();
  const who = (name: string) => {
    let index = place.get(name);
    if (index === undefined) place.set(name, (index = foreign.people.push(name) - 1));
    return index;
  };
  // A file without the people's weights still has that of whoever paid a bill.
  const weights = new Map(given);
  for (const { payer, payerWeight } of bills) if (!weights.has(payer) && payerWeight !== null && payerWeight > 0) weights.set(payer, payerWeight);
  const drafts: Draft[] = [];
  for (const bill of bills) {
    const date = bill.timestamp ?? noon(bill.day);
    const code = bill.currency.toUpperCase();
    // "XXX" is how a group without a currency says so.
    const currency = code === "" || code === "XXX" ? null : currencyOf(code);
    if (date === null || bill.amount === null || bill.amount === 0 || bill.payer === "" || bill.owers.length === 0 || (currency === null && code !== "" && code !== "XXX")) {
      foreign.skipped += 1;
      continue;
    }
    const payer = who(bill.payer);
    const owers = bill.owers.map(who);
    // Two places, as both apps count, for a file that names no currency.
    const total = toMinor(Math.abs(bill.amount), currency ?? "USD");
    const paid = foreign.people.map((_, index) => (index === payer ? 1 : 0));
    const owed = foreign.people.map(() => 0);
    bill.owers.forEach((name, i) => { owed[owers[i]!] = owed[owers[i]!]! + (weights.get(name) ?? 1); });
    // A bill below zero is money that came in: whoever took it owes it to those it was for.
    const even = bill.amount < 0 ? evened(total, owed, paid) : evened(total, paid, owed);
    if (!even) {
      foreign.skipped += 1;
      continue;
    }
    const shares = sharesOf(even.paid, even.owed);
    const payback = bill.payback && isHandOver(shares);
    const kind = payback ? undefined : kinds.get(bill.kind);
    drafts.push({
      payback, date, title: payback ? "" : bill.what, category: kind?.name ?? "", emoji: kind?.icon ?? "", currency, total, shares, note: bill.note,
      said: [bill.timestamp === null ? bill.day : String(bill.timestamp), bill.what, String(bill.amount), bill.payer, ...[...bill.owers].sort()],
    });
  }
  if (foreign.people.length > MAX_PEOPLE) return { ...foreign, people: [], skipped: foreign.skipped + drafts.length };
  foreign.entries = keyed(service, drafts);
  return foreign;
}
