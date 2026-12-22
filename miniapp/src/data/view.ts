// What screens read from the state.

import { type ByCurrency, type Minor, convert, inCurrency, rate } from "@nonbank/core";
import { createContext, useContext, useSyncExternalStore } from "react";
import { t } from "../i18n/index.ts";
import { ApiFailure, type FailureCode } from "./api.ts";
import type { Split, State, Store } from "./store.ts";

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("no store above this screen");
  return store;
}

/** A part of the state; `select` must return the same object while nothing changed. */
export function useApp<T>(select: (state: State) => T): T {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, () => select(store.state));
}

export function nameOf(state: Pick<State, "me" | "people">, id: string): string {
  if (id === state.me.id) return t.you;
  return state.people.find((person) => person.id === id)?.name ?? t.someone;
}

/** Currencies of a balance, the one with the most money in it first. */
export function byValue(sums: ByCurrency, state: Pick<State, "settings" | "rates">): [currency: string, amount: Minor][] {
  const value = (currency: string, amount: Minor) => Math.abs(convert(amount, currency, state.settings.currency, state.rates) ?? 0);
  return Object.entries(sums).sort(([a, x], [b, y]) => value(b, y) - value(a, x));
}

/** Every open debt and what they come to. */
export interface Overview {
  /** The main currency, or one the debts are in when none of them can be converted to it. */
  currency: string;
  /** Everyone with an open debt, the largest first. */
  open: { id: string; sums: ByCurrency; amount: Minor }[];
  /** Negative when the user owes more than they get back. */
  net: Minor;
  /** Something had to be converted: show "≈". */
  about: boolean;
  /** Currencies left out because there is no rate. */
  missing: string[];
}

export function overview({ debts, settings, rates }: Pick<State, "debts" | "settings" | "rates">): Overview {
  const all = [...debts].filter(([, sums]) => Object.keys(sums).length > 0);
  const codes = [...new Set(all.flatMap(([, sums]) => Object.keys(sums)))];
  const known = codes.length === 0 || codes.some((code) => rate(code, settings.currency, rates) !== null);
  const currency = known ? settings.currency : codes[0]!;
  const missing = codes.filter((code) => rate(code, currency, rates) === null);
  const open = all
    .map(([id, sums]) => ({ id, sums, amount: inCurrency(sums, currency, rates).amount }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || (a.id < b.id ? -1 : 1));
  return {
    currency, open, missing,
    net: open.reduce((sum, { amount }) => sum + amount, 0),
    about: codes.some((code) => code !== currency && !missing.includes(code)),
  };
}

/** Who paid for a split, by the size of what they put in. */
export function payers(split: Pick<Split, "members">): string[] {
  return split.members.filter((m) => m.paid > 0).sort((a, b) => b.paid - a.paid).map((m) => m.id);
}

/** A sentence for an error a screen can't do anything about. */
export function explain(error: unknown): string {
  return sentence(error instanceof ApiFailure ? error.code : "internal");
}

export function sentence(code: FailureCode): string {
  if (code === "offline") return t.errors.offline;
  if (code === "unauthorized") return t.errors.unauthorized;
  if (code === "conflict") return t.split.conflict;
  if (code === "in_use") return t.friend.inUse;
  if (code === "taken") return t.invite.taken;
  if (code === "too_often") return t.friend.remindedAlready;
  if (code === "invite_expired") return t.invite.expired;
  if (code === "cant_write") return t.errors.cantWrite;
  return t.errors.internal;
}
