import type { Minor } from "./money.ts";
import { type Rates, convert } from "./currency.ts";
import { type Member, compareIds } from "./split.ts";

/** `from` owes `to`. */
export interface Transfer {
  from: string;
  to: string;
  amount: Minor;
}

/**
 * Who owes whom after one split, with as few transfers as the amounts allow:
 * the largest creditor is paired with the largest debtor until nothing is
 * left. Everyone who looks at the split gets the same answer, because it is
 * worked out from the members alone and ties are broken by id.
 */
export function transfers(members: readonly Member[]): Transfer[] {
  const net = members.map((m) => ({ id: m.id, amount: m.paid - m.owed }));
  const creditors = net.filter((m) => m.amount > 0);
  const debtors = net.filter((m) => m.amount < 0).map((m) => ({ id: m.id, amount: -m.amount }));
  const byAmount = (a: { id: string; amount: Minor }, b: { id: string; amount: Minor }) =>
    b.amount - a.amount || compareIds(a.id, b.id);

  const out: Transfer[] = [];
  for (;;) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const creditor = creditors[0];
    const debtor = debtors[0];
    if (!creditor || !debtor) return out;
    const amount = Math.min(creditor.amount, debtor.amount);
    out.push({ from: debtor.id, to: creditor.id, amount });
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) creditors.shift();
    if (debtor.amount === 0) debtors.shift();
  }
}

/** What moved between two people in one split: positive when `other` owes `me`. */
export function between(members: readonly Member[], me: string, other: string): Minor {
  return transfers(members).reduce(
    (acc, t) =>
      t.to === me && t.from === other ? acc + t.amount
      : t.from === me && t.to === other ? acc - t.amount
      : acc,
    0,
  );
}

export type Position =
  /** Neither paid nor has a share: someone else's split. */
  | { kind: "none" }
  | { kind: "lent"; amount: Minor }
  | { kind: "borrowed"; amount: Minor }
  /** Takes part, and what they paid equals their share. */
  | { kind: "even" };

/** Where one person stands in one split as a whole. */
export function position(members: readonly Member[], me: string): Position {
  const own = members.find((m) => m.id === me);
  if (!own || (own.paid === 0 && own.owed === 0)) return { kind: "none" };
  const net = own.paid - own.owed;
  if (net > 0) return { kind: "lent", amount: net };
  if (net < 0) return { kind: "borrowed", amount: -net };
  return { kind: "even" };
}

export interface SplitForBalance {
  currency: string;
  members: readonly Member[];
  /** Unix seconds. A split dated in the future is not a debt yet. */
  date: number;
}

/** Amounts by currency; zero entries are left out. */
export type ByCurrency = Record<string, Minor>;

/**
 * What stands between `me` and everyone they share splits with, by person
 * and by currency; positive amounts are owed to `me`. Each split is settled
 * on its own and only then added up, so a balance with a friend is exactly
 * the sum of what moved between the two of you — never money that moved
 * between other people. People with a zero balance are kept with no amounts.
 */
export function balances(
  splits: Iterable<SplitForBalance>,
  me: string,
  now: number = Math.floor(Date.now() / 1000),
): Map<string, ByCurrency> {
  const result = new Map<string, ByCurrency>();
  for (const split of splits) {
    if (split.date > now) continue;
    for (const member of split.members) {
      if (member.id !== me && !result.has(member.id)) result.set(member.id, {});
    }
    for (const t of transfers(split.members)) {
      const other = t.to === me ? t.from : t.from === me ? t.to : null;
      if (other === null) continue;
      const sums = result.get(other)!;
      const next = (sums[split.currency] ?? 0) + (t.to === me ? t.amount : -t.amount);
      if (next === 0) delete sums[split.currency];
      else sums[split.currency] = next;
    }
  }
  return result;
}

/**
 * A sum of several currencies in one of them. `missing` lists currencies
 * without a rate: the screen says so instead of adding the wrong number.
 */
export function inCurrency(
  sums: ByCurrency,
  currency: string,
  rates: Rates | null,
): { amount: Minor; missing: string[] } {
  let amount = 0;
  const missing: string[] = [];
  for (const [code, value] of Object.entries(sums)) {
    const converted = convert(value, code, currency, rates);
    if (converted === null) missing.push(code);
    else amount += converted;
  }
  return { amount, missing };
}

export function addSums(a: ByCurrency, b: ByCurrency): ByCurrency {
  const out: ByCurrency = { ...a };
  for (const [code, value] of Object.entries(b)) {
    const next = (out[code] ?? 0) + value;
    if (next === 0) delete out[code];
    else out[code] = next;
  }
  return out;
}
