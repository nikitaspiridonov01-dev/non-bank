// Shares given as percent or as parts instead of amounts. What was typed
// stays as typed; the amounts are worked out from it, so they follow the
// total when it changes. A saved split keeps the amounts, and next to them
// what was typed: it opens for changes the way it was made.

import { type Member, type Minor, type ShareWeights, MAX_PARTS, WHOLE_PERCENT, allocate, weightsFit } from "@nonbank/core";
import type { Typed } from "./draft.ts";
import type { Key } from "./typed.ts";

export type Unit = "percent" | "parts";

export interface Weights {
  unit: Unit;
  /** Per person: a percent like "33.33", or a whole number of parts. */
  of: Typed;
}

/** All of it, in hundredths of a percent. */
export const WHOLE = WHOLE_PERCENT;
export { MAX_PARTS };

/** A typed percent in hundredths: "12.5" is 1250. */
export function percentOf(text: string | undefined): number {
  return Math.round((Number(text) || 0) * 100);
}

/** Parts are whole numbers. Someone who was never asked has one, like everyone else. */
export function partsOf(text: string | undefined): number {
  if (text === undefined) return 1;
  return Math.min(Math.max(Math.floor(Number(text) || 0), 0), MAX_PARTS);
}

export function weightOf(weights: Weights, id: string): number {
  return weights.unit === "percent" ? percentOf(weights.of[id]) : partsOf(weights.of[id]);
}

/**
 * What nobody has yet (positive) or what is too much (negative), in
 * hundredths of a percent. Parts always come out even: they are missing,
 * all of them, only when nobody has any.
 */
export function weightsLeft(weights: Weights, people: readonly string[]): number {
  const sum = people.reduce((acc, id) => acc + weightOf(weights, id), 0);
  if (weights.unit === "parts") return sum > 0 ? 0 : WHOLE;
  return WHOLE - sum;
}

/** Nobody has been given anything yet. */
export function weightsUnset(weights: Weights, people: readonly string[]): boolean {
  return people.every((id) => weightOf(weights, id) === 0);
}

/**
 * Everyone's amount. When the percents make a hundred, or with parts, the
 * amounts add up to the total to the cent. Until then each percent shows
 * what it would come to on its own.
 */
export function weighted(weights: Weights, people: readonly string[], total: Minor): Map<string, Minor> {
  const each = people.map((id) => weightOf(weights, id));
  const amounts = weightsLeft(weights, people) === 0
    ? allocate(total, each)
    : each.map((weight) => (weights.unit === "percent" ? Math.round((total * weight) / WHOLE) : 0));
  return new Map(people.map((id, i) => [id, amounts[i] ?? 0]));
}

/** What one part comes to, and whether that is to the cent. */
export function onePart(weights: Weights, people: readonly string[], total: Minor): { amount: Minor; exact: boolean } | null {
  const parts = people.reduce((acc, id) => acc + partsOf(weights.of[id]), 0);
  if (parts === 0) return null;
  return { amount: Math.round(total / parts), exact: total % parts === 0 };
}

/** A percent after a key: two decimals at most, and never more than a hundred. The same text when the key does nothing. */
export function pressPercent(text: string, key: Key): string {
  if (key === "back") return text.slice(0, -1);
  const [whole = "", fraction] = text.split(".");
  const next = key === "." ? (fraction !== undefined ? text : `${whole || "0"}.`)
    : fraction !== undefined ? (fraction.length < 2 ? text + key : text)
    : whole === "0" ? key : text + key;
  return Number(next) * 100 > WHOLE ? text : next;
}

/** Text that types a percent given in hundredths: 4000 is "40", 1250 is "12.5". */
export function typingPercent(hundredths: number): string {
  return hundredths === 0 ? "" : String(hundredths / 100);
}

/** What was typed, as a split keeps it: a number for everyone. Null until it adds up, for then there is nothing to keep. */
export function toKeep(weights: Weights, people: readonly string[]): ShareWeights | null {
  if (people.length === 0 || weightsLeft(weights, people) !== 0) return null;
  return { unit: weights.unit, of: Object.fromEntries(people.map((id) => [id, weightOf(weights, id)])) };
}

/**
 * What a saved split kept, as the text that types it. Null when it no
 * longer says what the members' shares are: the amounts are then all there is.
 */
export function fromKept(kept: ShareWeights | null | undefined, total: Minor, members: readonly Member[]): Weights | null {
  if (!kept || !weightsFit(kept, total, members)) return null;
  const typed = (weight: number) => (kept.unit === "percent" ? typingPercent(weight) : String(weight));
  return { unit: kept.unit, of: Object.fromEntries(Object.entries(kept.of).map(([id, weight]) => [id, typed(weight)])) };
}

/** One person's weight as a card says it: "60%", "12.5%", or "2 of 5 parts" through `parts`. */
export function keptShare(kept: ShareWeights, id: string): { unit: "percent"; percent: number } | { unit: "parts"; parts: number; of: number } | null {
  const weight = kept.of[id];
  if (weight === undefined) return null;
  if (kept.unit === "percent") return { unit: "percent", percent: weight / 100 };
  return { unit: "parts", parts: weight, of: Object.values(kept.of).reduce((a, b) => a + b, 0) };
}

