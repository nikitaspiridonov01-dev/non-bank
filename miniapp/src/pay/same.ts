// One purchase, twice in the list. It comes by itself when it is paid for
// with the phone, and the user adds it once more: they photograph the
// receipt to split it, or type it in as they always have. Which of the two
// comes first doesn't matter, and which of them is to stay is clear: what
// the user added themselves says more. But two coffees do cost the same, so
// they are asked before the other one goes.

import type { Expense } from "@nonbank/core";
import type { Split } from "../data/store.ts";
import { paidByPhone } from "../lib/feed.ts";

/** Between a payment and what was added by hand there may be so much, in seconds: a receipt is often looked at the day after. */
const APART = 36 * 3600;

/** A payment, and what the user has added themselves. */
export interface Same { paid: Expense; own: Expense | Split }

/**
 * A payment with the phone that is most likely in the list once more: for
 * the same sum, at about the same time; of several, the one that is nearest
 * to its other half. `known` are the ids that were there before, or have been
 * asked about: something new has to be in it. Null when there is none.
 */
export function same(expenses: readonly Expense[], splits: readonly Split[], me: string, known: ReadonlySet<string>): Same | null {
  /** What the user has added, by what it cost them at the till: of a split that is what they have paid, not their share of it. */
  const own = new Map<string, (Expense | Split)[]>();
  const add = (one: Expense | Split, amount: number) => {
    const key = `${one.currency} ${amount}`;
    own.set(key, [...own.get(key) ?? [], one]);
  };
  for (const expense of expenses) if (!expense.income && !paidByPhone(expense.id)) add(expense, expense.amount);
  for (const split of splits) if (split.kind === "expense") add(split, split.members.find(({ id }) => id === me)?.paid ?? 0);

  let [found, nearest]: [Same | null, number] = [null, APART];
  for (const paid of expenses) {
    if (!paidByPhone(paid.id) || paid.amount === 0) continue;
    for (const one of own.get(`${paid.currency} ${paid.amount}`) ?? []) {
      const apart = Math.abs(one.date - paid.date);
      if (apart > nearest || (known.has(paid.id) && known.has(one.id))) continue;
      [found, nearest] = [{ paid, own: one }, apart];
    }
  }
  return found;
}
