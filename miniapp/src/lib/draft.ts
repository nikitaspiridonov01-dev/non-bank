// An expense while it is being put together: the user's own, or a split
// with other people. Amounts stay as typed text until it is saved.

import {
  type Minor, type SplitLine, type SplitMode, allocate, equalShares, itemShares, keepPeople, linesTotal, minorDigits, settled, sharedLike, splitEvenly, tidyLine,
  withHonestPercents,
  unassigned, unsettled,
} from "@nonbank/core";
import type { SplitData } from "@nonbank/server";
import { retyped, typedAmount, typing } from "./typed.ts";
import { type Weights, fromKept, toKeep, weighted, weightsLeft, weightsUnset } from "./weights.ts";

/** Typed amounts by person. People who aren't here share what is left. */
export type Typed = Readonly<Record<string, string>>;

export interface Draft {
  title: string;
  emoji: string;
  category: string;
  note: string;
  currency: string;
  /** Unix seconds, or null for the moment of saving. */
  date: number | null;
  mode: SplitMode;
  /** Typed total. With a receipt it is the sum of its lines instead. */
  total: string;
  /** Everyone with a share. The user alone, paying for themselves, is not a split at all. */
  people: readonly string[];
  /** For "amounts". */
  owed: Typed;
  /** For "amounts", when the shares were given as percent or as parts instead: the amounts follow the total. */
  weights?: Weights | undefined;
  /** One person, or how much each of several put in. With nothing typed for any of them they paid the same, whatever the total is. */
  paid: string | Typed;
  lines: readonly SplitLine[];
  /** When it was bought, as the receipt says: kept and shown with its lines, and not the date above. */
  bought?: string | null | undefined;
  /**
   * The group a hand has said for it, where the people are picked. Null once that was taken back, undefined where nothing was ever said: then
   * it is in the group whose rule takes it, if one does (lib/place.ts).
   */
  group?: string | null | undefined;
  /**
   * By the items of a receipt, and those in `todo` are to tick their own themselves (core `Waiting`): until they have, nobody owes anybody,
   * and an item may be nobody's. It counts only while the expense is shared by items.
   */
  waiting?: { readonly todo: readonly string[] } | undefined;
}

/**
 * The receipt waits for those in it to tick their own: see `Draft.waiting`.
 * With nobody left to wait for and nothing left over it is shared out, and
 * waits no more.
 */
export function waits(draft: Draft): boolean {
  if (draft.mode !== "items" || draft.waiting === undefined || !draft.lines.some((line) => line.kind === "item")) return false;
  return draft.waiting.todo.some((id) => draft.people.includes(id)) || unassigned(draft.lines, draft.people).length > 0;
}

export type Problem =
  | "amount" | "people" | "no_receipt" | "unassigned"
  | "owed_unset" | "owed_left" | "owed_over"
  | "paid_left" | "paid_over";

/** How an expense is shared, as the screens name it: the stored mode plus the two shapes that need no arithmetic. */
export type Way = "own" | "for" | SplitMode;

/**
 * The same expense in another currency: the numbers stay what they are, as
 * far as that currency has places for them. What was typed stays typed, and
 * the lines of a receipt keep their prices: 12.50 is 12.50 in francs and
 * 13 in yen, not 1,250 of them.
 */
export function inCurrency(draft: Draft, currency: string): Draft {
  const each = (typed: Typed): Typed => Object.fromEntries(Object.entries(typed).map(([id, text]) => [id, retyped(text, currency)]));
  const places = minorDigits(currency) - minorDigits(draft.currency);
  const price = (amount: Minor): Minor => (places >= 0 ? amount * 10 ** places : Math.round(amount / 10 ** -places));
  return {
    ...draft, currency,
    total: retyped(draft.total, currency),
    owed: each(draft.owed),
    paid: typeof draft.paid === "string" ? draft.paid : each(draft.paid),
    // What was given as a percent is that percent of the new prices.
    lines: places === 0 ? draft.lines : settled(draft.lines.map((line) => ({ ...line, amount: price(line.amount) }))),
  };
}

/** A receipt fixes the total, however it is split. */
export function draftTotal(draft: Draft): Minor {
  return draft.lines.length > 0 ? linesTotal(draft.lines) : typedAmount(draft.total, draft.currency);
}

/** The user paid for themselves and nobody else is in it. */
export function isOwn(draft: Draft, me: string): boolean {
  return draft.paid === me && draft.people.length === 1 && draft.people[0] === me;
}

/** One person paid all of it for one other person. */
export function payingFor(draft: Draft): { payer: string; other: string } | null {
  const [other, ...rest] = draft.people;
  if (typeof draft.paid !== "string" || other === undefined || rest.length > 0 || other === draft.paid) return null;
  return { payer: draft.paid, other };
}

export function draftWay(draft: Draft, me: string): Way {
  if (isOwn(draft, me)) return "own";
  // By items it stays a receipt: the lines say what the other person had.
  if (draft.mode !== "items" && payingFor(draft)) return "for";
  return draft.mode;
}

export function draftPayers(draft: Draft): string[] {
  return typeof draft.paid === "string" ? [draft.paid] : Object.keys(draft.paid);
}

/** Everyone with a part in it: the user first, then those with a share, then those who only paid. */
export function involved(draft: Draft, me: string): string[] {
  const all = [...new Set([...draft.people, ...draftPayers(draft)])];
  return all.includes(me) ? [me, ...all.filter((id) => id !== me)] : all;
}

/** What was typed, and the rest equally between everyone else. `left` is what nobody has. */
function fillIn(typed: Typed, people: readonly string[], total: Minor, currency: string): { amounts: Map<string, Minor>; left: Minor } {
  const amounts = new Map<string, Minor>();
  const open = people.filter((id) => !typed[id]);
  let left = total;
  for (const id of people) {
    if (!typed[id]) continue;
    const amount = typedAmount(typed[id], currency);
    amounts.set(id, amount);
    left -= amount;
  }
  if (left > 0 && open.length > 0) {
    splitEvenly(left, open.length).forEach((amount, i) => amounts.set(open[i]!, amount));
    left = 0;
  }
  for (const id of open) if (!amounts.has(id)) amounts.set(id, 0);
  return { amounts, left };
}

/** Everyone's share as the screen shows it, also while it doesn't add up yet. */
export function draftShares(draft: Draft): Map<string, Minor> {
  if (draft.mode === "equal") return equalShares(draftTotal(draft), draft.people);
  if (draft.mode === "items") return itemShares(draft.lines, draft.people);
  if (draft.weights) return weighted(draft.weights, draft.people, draftTotal(draft));
  return fillIn(draft.owed, draft.people, draftTotal(draft), draft.currency).amounts;
}

/** Several people paid and none of them has an amount of their own: they paid the same. */
export function paidEvenly(draft: Draft): boolean {
  return typeof draft.paid !== "string" && Object.keys(draft.paid).length > 1 && Object.values(draft.paid).every((text) => !text);
}

export function draftPaid(draft: Draft): Map<string, Minor> {
  const total = draftTotal(draft);
  if (typeof draft.paid === "string") return new Map([[draft.paid, total]]);
  // Only people with an amount are payers: nobody pays by being forgotten.
  const named = Object.keys(draft.paid);
  return new Map([...fillIn(draft.paid, named, total, draft.currency).amounts].filter(([, amount]) => amount > 0));
}

/** Who paid, to be told in words. Before there is an amount nobody has put any in: then it is everyone who was named. */
export function payersOf(draft: Draft): string[] {
  const paid = [...draftPaid(draft).keys()];
  return paid.length > 0 || typeof draft.paid === "string" ? paid : Object.keys(draft.paid);
}

/** The sum nobody has yet (positive) or that is too much (negative), for "amounts" or for several payers. */
export function draftLeft(draft: Draft, side: "owed" | "paid"): Minor {
  const typed = side === "owed" ? draft.owed : draft.paid;
  if (typeof typed === "string" || (side === "owed" && draft.mode !== "amounts")) return 0;
  // Percent and parts are short of a hundred, not of a sum: the sign is what counts here.
  if (side === "owed" && draft.weights) return Math.sign(weightsLeft(draft.weights, draft.people)) * draftTotal(draft);
  return fillIn(typed, side === "owed" ? draft.people : Object.keys(typed), draftTotal(draft), draft.currency).left;
}

/** Why it can't be saved, or null. */
export function draftProblem(draft: Draft): Problem | null {
  if (draftTotal(draft) <= 0) return "amount";
  if (draft.people.length === 0) return "people";
  // By the items of a receipt that isn't there yet, nobody owes anything.
  if (draft.mode === "items" && draft.lines.length === 0) return "no_receipt";
  // What is nobody's yet may be somebody's who hasn't said so yet.
  if (draft.mode === "items" && !waits(draft) && unassigned(draft.lines, draft.people).length > 0) return "unassigned";
  // Nobody has typed a share yet: equal ones would not be "by amount".
  if (draft.mode === "amounts" && (draft.weights ? weightsUnset(draft.weights, draft.people) : draft.people.every((id) => !draft.owed[id]))) return "owed_unset";
  const owed = draftLeft(draft, "owed");
  if (owed !== 0) return owed > 0 ? "owed_left" : "owed_over";
  const paid = draftLeft(draft, "paid");
  if (paid !== 0) return paid > 0 ? "paid_left" : "paid_over";
  return null;
}

/** People who left take their shares and their lines with them. */
export function withPeople(draft: Draft, people: readonly string[]): Draft {
  return {
    ...draft, people,
    owed: Object.fromEntries(Object.entries(draft.owed).filter(([id]) => people.includes(id))),
    weights: draft.weights && { ...draft.weights, of: Object.fromEntries(Object.entries(draft.weights.of).filter(([id]) => people.includes(id))) },
    lines: draft.lines.map((line) => keepPeople(line, people)),
  };
}

/**
 * New lines for the receipt. A tip or a markup that was given as a percent
 * is worked out again: it follows what the receipt comes to now. When the
 * last line goes, the amount they came to stays as if it had been typed.
 */
export function withLines(draft: Draft, changed: readonly SplitLine[]): Draft {
  const lines = settled(changed);
  if (lines.length > 0 || draft.lines.length === 0) return { ...draft, lines };
  return { ...draft, lines, bought: undefined, total: typing(draftTotal(draft), draft.currency) };
}

export function toSplit(draft: Draft, now: number): { data: SplitData; lines: SplitLine[] } {
  const total = draftTotal(draft);
  let shares = draftShares(draft);
  const sum = [...shares.values()].reduce((a, b) => a + b, 0);
  // A discount bigger than what someone had leaves cents that belong to nobody.
  if (sum !== total && draft.mode === "items") {
    const parts = allocate(total, [...shares.values()]);
    shares = new Map([...shares.keys()].map((id, i) => [id, parts[i]!]));
  }
  const paid = draftPaid(draft);
  const everyone = [...new Set([...draft.people, ...paid.keys()])];
  // Shares typed as percent or as parts are kept as typed, next to the amounts they come to.
  const kept = draft.mode === "amounts" && draft.weights ? toKeep(draft.weights, draft.people) : null;
  const members = everyone.map((id) => ({ id, paid: paid.get(id) ?? 0, owed: shares.get(id) ?? 0 }));
  // While the receipt waits for someone's ticks, it is shared by nobody: the server keeps it so whatever is sent, and it is shown so at once.
  const waiting = waits(draft) ? { todo: draft.waiting!.todo.filter((id) => draft.people.includes(id)) } : null;
  return {
    data: {
      kind: "expense", mode: draft.mode, title: draft.title.trim(), emoji: draft.emoji, category: draft.category, note: draft.note.trim(),
      currency: draft.currency, total, date: draft.date ?? now,
      members: waiting ? unsettled(members) : members,
      ...(waiting ? { waiting } : {}),
      ...(kept ? { weights: kept } : {}),
      ...(draft.lines.length > 0 ? { bought: draft.bought ?? null } : {}),
      ...(draft.group === undefined ? {} : { group: draft.group }),
    },
    // The receipt stays with the split however it is shared; whose each line is, only by items.
    lines: draft.mode === "items" ? draft.lines.map(tidyLine) : draft.lines.map((line) => sharedLike(line, { assignees: [] })),
  };
}

/** Back to a draft, to edit a saved split. */
export function fromSplit(split: SplitData, lines: readonly SplitLine[]): Draft {
  const text = (amount: Minor) => typing(amount, split.currency);
  const paying = split.members.filter((m) => m.paid > 0);
  const evenly = splitEvenly(split.total, paying.length).every((amount, i) => amount === paying[i]!.paid);
  // Typed as percent or as parts when it was made: it is changed the same way, and the amounts follow the total.
  const weights = split.mode === "amounts" ? fromKept(split.weights, split.total, split.members) : null;
  // Someone with neither was there and had nothing; a payer without a share only paid. With weights, whoever has one shares.
  const sharing = split.members.filter((m) => (weights ? m.id in weights.of : m.owed > 0 || m.paid === 0));
  return {
    title: split.title, emoji: split.emoji, category: split.category, note: split.note, currency: split.currency, date: split.date,
    mode: split.mode === "items" && lines.length === 0 ? "amounts" : split.mode,
    total: text(split.total),
    people: sharing.map((m) => m.id),
    owed: split.mode === "equal" ? {} : Object.fromEntries(sharing.map((m) => [m.id, text(m.owed) || "0"])),
    ...(weights ? { weights } : {}),
    // Payments that are the total in equal parts were most likely made that way: they go on following the total. Anything else
    // was typed, and stays what it is.
    paid: paying.length === 1 ? paying[0]!.id
      : Object.fromEntries(paying.map((m) => [m.id, evenly ? "" : text(m.paid)])),
    // A percent is kept only where the amount is what it comes to: opening a split never changes what it comes to.
    lines: withHonestPercents(lines), bought: split.bought,
    ...(split.group ? { group: split.group } : {}),
    ...(split.waiting ? { waiting: { todo: [...split.waiting.todo] } } : {}),
  };
}
