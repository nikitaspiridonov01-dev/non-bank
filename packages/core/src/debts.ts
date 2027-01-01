import type { Minor } from "./money.ts";
import { type Rates, convert } from "./currency.ts";
import { type Member, type SplitKind, compareIds } from "./split.ts";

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

/** A split as the balances of groups need it. */
export interface SplitOfGroup extends SplitForBalance {
  id: string;
  kind: SplitKind;
  /** The group it belongs to. Without one it is outside of all of them. */
  group?: string | null;
}

/** What is outside of every group, among the balances by group. */
export const NO_GROUP = "";
/**
 * Stands before the id of a group the user has left, or that is gone, in
 * what a split says of its group. The split is free for another one, but
 * what was paid back in that group still counts there and nowhere else: the
 * sums of the other groups stay what they were.
 */
export const LEFT_GROUP = "~";

/**
 * The balances of `balances`, by the group they come from: for each group,
 * and for what is outside of all of them (`NO_GROUP`), what stands between
 * `me` and each person there. Zero is left out.
 *
 * An expense of a group is owed in that group, and money handed over in a
 * group pays what is owed there. Money handed over outside of any group
 * pays what is open between the two, wherever it comes from: once a friend
 * has paid all there was between them and `me`, they owe nothing in any
 * group either. So the parts always add up to the balance with a person.
 *
 * Which group a split is in can differ between two people: each of them
 * sees groups of their own, and one may keep a list the other has not come
 * into, or has left. What one of the two owes in a group, the other may owe
 * outside of it then. So money handed over in a group, where less than
 * that is owed there, pays what else is open between the two, and only the
 * rest of it stays in the group.
 */
export function groupBalances(splits: Iterable<SplitOfGroup>, me: string, now: number = Math.floor(Date.now() / 1000)): Map<string, Map<string, ByCurrency>> {
  const pairs = new Map<string, Map<string, Open>>();
  // In the order things happened in: what a payment paid is what was open on that day.
  const past = [...splits].filter((split) => split.date <= now).sort((a, b) => a.date - b.date || compareIds(a.id, b.id));
  for (const { members, currency, kind, group } of past) {
    for (const t of transfers(members)) {
      const other = t.to === me ? t.from : t.from === me ? t.to : null;
      if (other === null) continue;
      if (!pairs.has(other)) pairs.set(other, new Map());
      const sums = pairs.get(other)!;
      if (!sums.has(currency)) sums.set(currency, new Map());
      const open = sums.get(currency)!;
      const amount = t.to === me ? t.amount : -t.amount;
      if (kind === "expense") owe(open, group || NO_GROUP, amount);
      else if (group) payIn(open, group, amount);
      else payOff(open, amount);
    }
  }
  const result = new Map<string, Map<string, ByCurrency>>();
  for (const [person, sums] of pairs) {
    for (const [currency, open] of sums) {
      const ahead = open.get(AHEAD) ?? 0;
      open.delete(AHEAD);
      add(open, NO_GROUP, ahead);
      for (const [group, amount] of open) {
        if (!result.has(group)) result.set(group, new Map());
        const people = result.get(group)!;
        people.set(person, { ...people.get(person), [currency]: amount });
      }
    }
  }
  return result;
}

/** What is open between two people in one currency, by group, the longest open first. */
type Open = Map<string, Minor>;
/** Among those: what one has given the other outside of any group when there was nothing to pay. It is for what comes to be owed later. */
const AHEAD = "+";

function add(open: Open, group: string, by: Minor): void {
  const next = (open.get(group) ?? 0) + by;
  if (next === 0) open.delete(group);
  else open.set(group, next);
}

/** Pays with `amount` what is open the other way round, the longest open first. Returns what is left of it. */
function against(open: Open, amount: Minor): Minor {
  let left = amount;
  for (const [group, sum] of [...open]) {
    if (left === 0) break;
    if (sum > 0 === left > 0) continue;
    const part = Math.sign(left) * Math.min(Math.abs(sum), Math.abs(left));
    add(open, group, part);
    left -= part;
  }
  return left;
}

function owe(open: Open, group: string, amount: Minor): void {
  const ahead = new Map([...open].filter(([key]) => key === AHEAD));
  const left = against(ahead, amount);
  if (left !== amount) add(open, AHEAD, amount - left);
  add(open, group, left);
}

/** Money handed over in a group: for what is owed there first, then for what is open elsewhere. What is left of it is ahead in that group. */
function payIn(open: Open, group: string, amount: Minor): void {
  const owed = open.get(group) ?? 0;
  const there = owed !== 0 && owed > 0 !== amount > 0 ? Math.sign(amount) * Math.min(Math.abs(owed), Math.abs(amount)) : 0;
  add(open, group, there);
  add(open, group, against(open, amount - there));
}

function payOff(open: Open, amount: Minor): void {
  const sums = [...open.values()];
  const net = sums.reduce((all, sum) => all + sum, 0);
  if (net !== 0 && net > 0 !== amount > 0 && Math.abs(amount) >= Math.abs(net)) {
    // The two are even by it, or past that. Debts that went both ways, each in a group of its own, are gone with it.
    const owed = sums.reduce((all, sum) => all + Math.max(sum, 0), 0);
    const both = Math.min(owed, owed - net);
    against(open, both);
    against(open, -both);
  }
  add(open, AHEAD, against(open, amount));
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
