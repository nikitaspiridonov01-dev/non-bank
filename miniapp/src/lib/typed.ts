// An amount while it is being typed on the app's own keypad: a string like
// "12.5", because "12." and "12.50" are steps on the way to a number.

import { type Minor, minorDigits, plainMajor, shownDigits, toMinor, wholeDigits } from "@nonbank/core";
import { moneyPieces } from "./format.ts";

export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/** The text after a key; the same text when the key does nothing. */
export function press(text: string, key: Key, currency: string): string {
  const digits = minorDigits(currency);
  const [whole = "", fraction] = text.split(".");
  if (key === "back") return text.slice(0, -1);
  if (key === ".") return digits === 0 || fraction !== undefined ? text : `${whole || "0"}.`;
  if (fraction !== undefined) return fraction.length < digits ? text + key : text;
  if (whole === "0") return key;
  return whole.length < wholeDigits(currency) ? text + key : text;
}

export function typedAmount(text: string, currency: string): Minor {
  return toMinor(Number(text) || 0, currency);
}

/** Text that types a given amount, for editing it: 1250 → "12.5", 1200 → "12". */
export function typing(amount: Minor, currency: string): string {
  return amount === 0 ? "" : plainMajor(amount, currency);
}

/**
 * What was typed, as it stands in another currency: the same text where that
 * currency has places for all of it, and else the amount it comes to there.
 * "5.25" is "5" in yen, which have no hundredths.
 */
export function retyped(text: string, currency: string): string {
  const fraction = text.split(".")[1];
  const digits = minorDigits(currency);
  if (fraction === undefined || (digits > 0 && fraction.length <= digits)) return text;
  return typing(typedAmount(text, currency), currency);
}

const points = new Map<string, string>();

/** What a language writes between the whole of a number and the rest of it: a point here, a comma in Russian. The key that types it shows the same. */
export function pointOf(locale: string): string {
  let point = points.get(locale);
  if (point === undefined) points.set(locale, (point = new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")?.value ?? "."));
  return point;
}

/**
 * The typed text as money: grouped whole part, then exactly the decimals
 * typed so far, and separately the zeros still to come.
 */
export function typedParts(text: string, currency: string, locale: string): { before: string; typed: string; ghost: string; after: string } {
  const [whole = "", places] = text.split(".");
  // A sample with every place in it shows where this language puts the symbol.
  const parts = moneyPieces(toMinor(Number(whole) || 0, currency), currency, undefined, locale);
  const at = parts.findIndex((part) => part.type === "whole");
  const point = pointOf(locale);
  const digits = minorDigits(currency);
  // A text typed for another currency may have more places than this one: they are not shown, and are no reason to fail.
  const fraction = places === undefined || digits === 0 ? undefined : places.slice(0, digits);
  return {
    before: parts.slice(0, at).map((part) => part.value).join(""),
    typed: parts[at]!.value + (fraction === undefined ? "" : point + fraction),
    // The places still to come: all of them for money, and of a coin's eight only the two it is always written with.
    ghost: fraction === undefined ? "" : "0".repeat(Math.max(0, shownDigits(currency) - fraction.length)),
    after: parts.slice(at + 1).map((part) => part.value).join(""),
  };
}

/**
 * A percent as far as it is typed, in the pieces an amount is shown in: the
 * number, and what the language puts before it or after it. "12.5" and "%"
 * here, "12,5" and " %" in French, "%" and "12,5" in Turkish.
 */
export function percentParts(text: string, locale: string): { before: string; typed: string; ghost: string; after: string } {
  const [whole = "", fraction] = text.split(".");
  const point = pointOf(locale);
  const parts = new Intl.NumberFormat(locale, { style: "percent" }).formatToParts((Number(whole) || 0) / 100);
  const at = parts.findIndex((part) => part.type === "integer");
  return {
    before: parts.slice(0, at).map((part) => part.value).join(""),
    typed: parts[at]!.value + (fraction === undefined ? "" : point + fraction),
    ghost: "",
    after: parts.slice(at + 1).map((part) => part.value).join(""),
  };
}

/** A percent as far as it is typed, the way the language writes one: "12.5%", "12,5 %". */
export function typedPercent(text: string, locale: string): string {
  const { before, typed, after } = percentParts(text, locale);
  return before + typed + after;
}
