// A split while it is being put together. Amounts stay as typed text until
// it is saved.

import {
  type Minor, type SplitLine, type SplitMode, allocate, equalShares, itemShares, linesTotal, splitEvenly, unassigned,
} from "@nonbank/core";
import type { Split, SplitData } from "@nonbank/server";
import { typedAmount, typing } from "./typed.ts";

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
  /** Typed total. By items it is the sum of the lines instead. */
  total: string;
  people: readonly string[];
  /** For "amounts". */
  owed: Typed;
  /** One person, or how much each of several put in. */
  paid: string | Typed;
  lines: readonly SplitLine[];
}

export type Problem = "amount" | "people" | "unassigned" | "owed_left" | "owed_over" | "paid_left" | "paid_over";

export function draftTotal(draft: Draft): Minor {
  return draft.mode === "items" ? linesTotal(draft.lines) : typedAmount(draft.total, draft.currency);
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
  return fillIn(draft.owed, draft.people, draftTotal(draft), draft.currency).amounts;
}

export function draftPaid(draft: Draft): Map<string, Minor> {
  const total = draftTotal(draft);
  if (typeof draft.paid === "string") return new Map([[draft.paid, total]]);
  // Only people with an amount are payers: nobody pays by being forgotten.
  const named = Object.keys(draft.paid);
  return new Map([...fillIn(draft.paid, named, total, draft.currency).amounts].filter(([, amount]) => amount > 0));
}

/** The sum nobody has yet (positive) or that is too much (negative), for "amounts" or for several payers. */
export function draftLeft(draft: Draft, side: "owed" | "paid"): Minor {
  const typed = side === "owed" ? draft.owed : draft.paid;
  if (typeof typed === "string" || (side === "owed" && draft.mode !== "amounts")) return 0;
  return fillIn(typed, side === "owed" ? draft.people : Object.keys(typed), draftTotal(draft), draft.currency).left;
}

/** Why it can't be saved, or null. */
export function draftProblem(draft: Draft): Problem | null {
  if (draftTotal(draft) <= 0) return "amount";
  if (draft.people.length === 0) return "people";
  if (draft.mode === "items" && unassigned(draft.lines, draft.people).length > 0) return "unassigned";
  const owed = draftLeft(draft, "owed");
  if (owed !== 0) return owed > 0 ? "owed_left" : "owed_over";
  const paid = draftLeft(draft, "paid");
  if (paid !== 0) return paid > 0 ? "paid_left" : "paid_over";
  return null;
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
  return {
    data: {
      kind: "expense", mode: draft.mode, title: draft.title.trim(), emoji: draft.emoji, category: draft.category, note: draft.note.trim(),
      currency: draft.currency, total, date: draft.date ?? now,
      members: everyone.map((id) => ({ id, paid: paid.get(id) ?? 0, owed: shares.get(id) ?? 0 })),
    },
    lines: draft.mode === "items" ? [...draft.lines] : [],
  };
}

/** Back to a draft, to edit a saved split. */
export function fromSplit(split: Split, lines: readonly SplitLine[]): Draft {
  const text = (amount: Minor) => typing(amount, split.currency);
  const paying = split.members.filter((m) => m.paid > 0);
  // Someone with neither was there and had nothing; a payer without a share only paid.
  const sharing = split.members.filter((m) => m.owed > 0 || m.paid === 0);
  return {
    title: split.title, emoji: split.emoji, category: split.category, note: split.note, currency: split.currency, date: split.date,
    mode: split.mode === "items" && lines.length === 0 ? "amounts" : split.mode,
    total: text(split.total),
    people: sharing.map((m) => m.id),
    owed: split.mode === "equal" ? {} : Object.fromEntries(sharing.map((m) => [m.id, text(m.owed) || "0"])),
    paid: paying.length === 1 ? paying[0]!.id : Object.fromEntries(paying.map((m) => [m.id, text(m.paid)])),
    lines,
  };
}
