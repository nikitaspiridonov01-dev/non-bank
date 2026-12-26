// A sum worked out on the keys of an amount, the way a pocket calculator
// does it: one operation at a time, "80 − 15%". What it comes to so far is
// the amount; another operation goes on from there.

import { type Minor, maxAmount, shownDigits, toMajor, toMinor } from "@nonbank/core";
import { type Key, press, typing } from "./typed.ts";

export type Operator = "+" | "-" | "*" | "/";

export const OPERATORS: readonly Operator[] = ["/", "*", "-", "+"];

/** As they are written: a minus as long as a plus is wide, not a hyphen. */
export const OPERATOR_SIGN: Readonly<Record<Operator, string>> = { "+": "+", "-": "−", "*": "×", "/": "÷" };

/** An operation that is being typed: both numbers as far as they are typed, like an amount is. */
export interface Sum {
  left: string;
  op: Operator;
  right: string;
  /** The second number is a percent: of the first one when it is added or taken off, a part of it otherwise. */
  percent: boolean;
}

const number = (text: string) => Number(text) || 0;

/** Halves away from zero, read the way the number is written. */
const round = (value: number) => Math.sign(value) * Math.round(Number(Math.abs(value).toPrecision(15)));

/**
 * What the operation comes to, or null when that is no amount: divided by
 * nothing, less than nothing, or more than an amount may be. Without a
 * second number it is the first one.
 */
export function sumOf({ left, op, right, percent }: Sum, currency: string): Minor | null {
  const first = toMinor(number(left), currency);
  if (right === "" || right === ".") return first;
  const typed = number(right);
  let result: number;
  if (percent) {
    // "80 − 15%" takes fifteen percent of the eighty off; "200 × 15%" is fifteen percent of two hundred.
    const part = (first * typed) / 100;
    if (op === "/" && typed === 0) return null;
    result = op === "+" ? first + round(part) : op === "-" ? first - round(part) : op === "*" ? round(part) : round((first * 100) / typed);
  } else if (op === "+" || op === "-") {
    const second = toMinor(typed, currency);
    result = op === "+" ? first + second : first - second;
  } else {
    if (op === "/" && typed === 0) return null;
    result = round(op === "*" ? first * typed : first / typed);
  }
  return Number.isFinite(result) && result >= 0 && result <= maxAmount(currency) ? result : null;
}

/**
 * The amount as it is typed while the operation stands: what it comes to so
 * far, or nothing where that is no amount. With all its places when it has
 * any, "21.40": it was worked out, there is nothing more of it to come.
 */
export function sumTyped(sum: Sum, currency: string): string {
  const result = sumOf(sum, currency);
  if (result === null) return "";
  const [whole = "", fraction] = typing(result, currency).split(".");
  return fraction === undefined ? whole : `${whole}.${fraction.padEnd(shownDigits(currency), "0")}`;
}

/**
 * An operation is asked for. With a number there, it begins with that
 * number; with one begun, it goes on from what that one comes to, or only
 * changes its mind about the sign while nothing follows it yet. Null when
 * there is nothing to begin with.
 */
export function operate(total: string, sum: Sum | null, op: Operator, currency: string): Sum | null {
  if (sum && (sum.right === "" || sum.right === ".")) return { ...sum, op, right: "" };
  const left = sum ? sumTyped(sum, currency) : total.endsWith(".") ? total.slice(0, -1) : total;
  return left === "" ? null : { left, op, right: "", percent: false };
}

/**
 * A key of the amount while the operation stands: it types the second
 * number. Taking back goes the way it came: the percent, the digits, and
 * at last the operation itself (null then: the first number is the amount
 * again).
 */
export function pressSum(sum: Sum, key: Key, currency: string): Sum | null {
  if (key === "back") {
    if (sum.percent) return { ...sum, percent: false };
    return sum.right === "" ? null : { ...sum, right: sum.right.slice(0, -1) };
  }
  // A percent is closed: what is typed after it would have to go in front of the sign.
  if (sum.percent) return sum;
  const right = press(sum.right, key, currency);
  return right === sum.right ? sum : { ...sum, right };
}

/** The second number becomes a percent, or stops being one. Nothing to make one of: the same sum. */
export function percentOf(sum: Sum): Sum {
  return number(sum.right) === 0 && !sum.percent ? sum : { ...sum, percent: !sum.percent };
}

/** The first number as the line shows it while the second is typed: as an amount, with all its places when it has any. */
export function leftAmount(sum: Sum, currency: string): Minor {
  return toMinor(number(sum.left), currency);
}

/** For a test of the arithmetic in plain numbers. */
export const major = (amount: Minor | null, currency: string) => (amount === null ? null : toMajor(amount, currency));
