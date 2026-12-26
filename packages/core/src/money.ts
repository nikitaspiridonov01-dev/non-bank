// Money as whole numbers of a currency's smallest unit (cents, para, yen).
// Amounts are never kept as fractions: dividing 38.99 between three people
// has to give 13.00 + 13.00 + 12.99, not three times 12.9966….

import { coinDigits, isCoin } from "./crypto.ts";

/** Whole number of a currency's smallest units. May be negative. */
export type Minor = number;

/** Currencies that don't have two decimals (ISO 4217). */
const DIGITS: Readonly<Record<string, number>> = {
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0,
  RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
};

/** How many decimals a currency has: 2 for most, 0 for yen, 3 for dinars, 8 for bitcoin. */
export function minorDigits(currency: string): number {
  return DIGITS[currency] ?? coinDigits(currency) ?? 2;
}

/**
 * How many decimals an amount that has any is written with at least. All of
 * them for money: "12.50", "0.500" dinars. Two for a coin, whose last places
 * are mostly noughts: "0.50", and "0.0021" as long as it is.
 */
export function shownDigits(currency: string): number {
  const digits = minorDigits(currency);
  return isCoin(currency) ? Math.min(digits, 2) : digits;
}

/**
 * How many digits an amount may have before its point. Eight for money. A
 * coin gets as many as a number still holds exactly together with its
 * decimals, twelve at most: one of some coins is worth next to nothing, and
 * a dinner is a hundred million of them.
 */
export function wholeDigits(currency: string): number {
  return isCoin(currency) ? Math.min(12, 15 - minorDigits(currency)) : 8;
}

/**
 * Rounds a decimal amount to whole minor units, halves away from zero.
 * Reads the number the way it is written: 1.005 is a half, although the
 * nearest double lies just below it.
 */
export function toMinor(amount: number, currency: string): Minor {
  if (!Number.isFinite(amount)) return 0;
  const scaled = Math.abs(amount) * 10 ** minorDigits(currency);
  const whole = Math.round(Number(scaled.toPrecision(15)));
  return amount < 0 && whole !== 0 ? -whole : whole;
}

/** The decimal amount, for formatting and for APIs that take decimals. */
export function toMajor(minor: Minor, currency: string): number {
  return minor / 10 ** minorDigits(currency);
}

/** Largest amount an input accepts: eight digits before the point, and more of a coin (see `wholeDigits`). */
export function maxAmount(currency: string): Minor {
  return 10 ** (wholeDigits(currency) + minorDigits(currency)) - 1;
}

/**
 * The amount as a plain decimal number, for typing it and for files:
 * "12.5", "585", "0.0000021". Made of its digits, not by dividing: a small
 * number writes itself as "2.1e-6", and a long one loses its last place.
 */
export function plainMajor(minor: Minor, currency: string): string {
  const digits = minorDigits(currency);
  const text = String(Math.abs(Math.round(minor))).padStart(digits + 1, "0");
  const fraction = text.slice(text.length - digits).replace(/0+$/, "");
  return `${minor < 0 ? "-" : ""}${digits === 0 ? text : text.slice(0, text.length - digits)}${digits > 0 && fraction ? `.${fraction}` : ""}`;
}

/**
 * Splits `total` in proportion to `weights`, exactly: the parts always add
 * up to `total`. Everyone gets the whole part of their share, and what is
 * left goes one unit each to the largest fractions, in input order on ties.
 * Zero and negative weights get nothing; when all weights are zero, nothing
 * is handed out.
 */
export function allocate(total: Minor, weights: readonly number[]): Minor[] {
  const parts = weights.map(() => 0);
  const sum = weights.reduce((acc, w) => acc + Math.max(w, 0), 0);
  if (sum <= 0) return parts;

  const units = Math.abs(total);
  const fractions: { index: number; fraction: number }[] = [];
  let left = units;
  weights.forEach((weight, index) => {
    if (weight <= 0) return;
    const ideal = (units * weight) / sum;
    const whole = Math.floor(ideal);
    parts[index] = whole;
    left -= whole;
    fractions.push({ index, fraction: ideal - whole });
  });

  fractions.sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of fractions) {
    if (left <= 0) break;
    parts[index] = parts[index]! + 1;
    left -= 1;
  }
  return total < 0 ? parts.map((p) => (p === 0 ? 0 : -p)) : parts;
}

/** Splits `total` between `count` people; the first ones carry the extra units. */
export function splitEvenly(total: Minor, count: number): Minor[] {
  return count > 0 ? allocate(total, new Array<number>(count).fill(1)) : [];
}

/**
 * Reads an amount someone typed or pasted: "1 234,56", "1,234.56", "€12".
 * Returns null when there is no amount in it. The last separator is the
 * decimal point if at most `minorDigits` digits follow it; "1,234" is a
 * thousand in a currency with two decimals.
 */
export function parseAmount(text: string, currency: string): Minor | null {
  const cleaned = text.replace(/[^\d.,-]/g, "");
  const negative = /^-/.test(cleaned);
  const body = cleaned.replace(/-/g, "");
  if (!/\d/.test(body)) return null;

  const digits = minorDigits(currency);
  const last = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
  let whole = body;
  let fraction = "";
  if (last >= 0) {
    const tail = body.slice(last + 1);
    const separators = body.replace(/\d/g, "");
    const mixed = separators.includes(".") && separators.includes(",");
    const decimal = tail.length <= Math.max(digits, 1) || /^0*[.,]/.test(body);
    if (mixed || (separators.length === 1 && decimal)) {
      whole = body.slice(0, last);
      fraction = tail;
    }
  }
  const value = Number(`${whole.replace(/[.,]/g, "") || "0"}.${fraction || "0"}`);
  const minor = toMinor(value, currency);
  if (minor > maxAmount(currency)) return null;
  return negative ? (minor === 0 ? 0 : -minor) : minor;
}

export interface FormatOptions {
  locale?: string;
  /** "always" puts a plus on positive amounts. */
  sign?: "auto" | "always" | "never";
  /**
   * Whether the typeface of the screen has a shape for a currency's sign.
   * One it has none for is written as the currency's code, "VND 50,000" and
   * not "₫50,000": a sign taken from another font stands thinner and at
   * another height in the middle of an amount. Without it every sign is kept.
   */
  drawn?: (sign: string) => boolean;
}

/** Signs of more than one currency. In their longer form they differ: "CA$", "CN¥", "NOK". */
const SHARED_SIGNS = new Set(["$", "£", "¥", "kr", "Rs"]);

/** Making one is slow, and a screen full of amounts needs the same few. With each, the sign it writes. */
const formats = new Map<string, { format: Intl.NumberFormat; sign: string }>();

function formatOf(locale: string, currency: string, digits: number, drawn?: (sign: string) => boolean): Intl.NumberFormat {
  const make = (currencyDisplay: "narrowSymbol" | "symbol" | "code") =>
    new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay, minimumFractionDigits: digits, maximumFractionDigits: digits });
  const signOf = (format: Intl.NumberFormat) => format.formatToParts(0).find((part) => part.type === "currency")?.value ?? "";
  const key = `${locale} ${currency} ${digits}`;
  let known = formats.get(key);
  if (!known) {
    let format = make("narrowSymbol");
    if (SHARED_SIGNS.has(signOf(format))) format = make("symbol");
    known = { format, sign: signOf(format) };
    formats.set(key, known);
  }
  if (!drawn || drawn(known.sign)) return known.format;
  // By its code, set as the language sets a code: with a space where a sign has none.
  let coded = formats.get(`${key} code`);
  if (!coded) {
    coded = { format: make("code"), sign: currency };
    formats.set(`${key} code`, coded);
  }
  return coded.format;
}

/** The code of no currency: an amount of it is set as the language sets one whose currency is written by its code. */
const NO_CURRENCY = "XXX";

/**
 * A coin's amount: grouped as the language groups, with as many decimals as
 * it has, two at least when it has any. A coin has no sign, so it is set as
 * the language sets a currency written by its code, the letters where they
 * stand for such a one: "USDT 12.50" like "RSD 5,890" here, "12,50 USDT"
 * like "5.890 RSD" in German. Whoever reads amounts finds the currency in
 * one place, whatever kind of money it is.
 */
const coinFormats = new Map<string, Intl.NumberFormat>();
function coinFormat(locale: string, least: number, most: number): Intl.NumberFormat {
  const key = `${locale} ${least} ${most}`;
  let format = coinFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, { style: "currency", currency: NO_CURRENCY, currencyDisplay: "code", minimumFractionDigits: least, maximumFractionDigits: most });
    coinFormats.set(key, format);
  }
  return format;
}

/** "€1,290", "€12.50", "RSD 5,890", "BTC 0.0021": decimals only when there are any. */
export function formatMoney(minor: Minor, currency: string, options: FormatOptions = {}): string {
  return moneyParts(minor, currency, options).map((p) => p.value).join("");
}

/** The same text in pieces, so a screen can set the decimals smaller. */
export function moneyParts(
  minor: Minor,
  currency: string,
  { locale = "en", sign = "auto", drawn }: FormatOptions = {},
): { type: "sign" | "currency" | "whole" | "fraction" | "literal"; value: string }[] {
  const digits = minorDigits(currency);
  const hasFraction = minor % 10 ** digits !== 0;
  const amount = Math.abs(toMajor(minor, currency));
  let parts: Intl.NumberFormatPart[];
  try {
    // A coin has no sign: its code stands where the language puts the code of a currency.
    parts = isCoin(currency)
      ? coinFormat(locale, hasFraction ? shownDigits(currency) : 0, digits).formatToParts(amount).map((part) => (part.type === "currency" ? { ...part, value: currency } : part))
      : formatOf(locale, currency, hasFraction ? digits : 0, drawn).formatToParts(amount);
  } catch {
    // A code Intl doesn't know: plain number after the code.
    parts = [
      { type: "currency", value: currency },
      { type: "literal", value: " " },
      { type: "integer", value: amount.toFixed(hasFraction ? digits : 0) },
    ];
  }
  const out: ReturnType<typeof moneyParts> = [];
  if (sign !== "never" && minor < 0) out.push({ type: "sign", value: "−" });
  if (sign === "always" && minor > 0) out.push({ type: "sign", value: "+" });
  for (const part of parts) {
    const type =
      part.type === "currency" ? "currency"
      : part.type === "integer" || part.type === "group" ? "whole"
      : part.type === "decimal" || part.type === "fraction" ? "fraction"
      : "literal";
    const previous = out[out.length - 1];
    if (previous && previous.type === type) previous.value += part.value;
    else out.push({ type, value: part.value });
  }
  return out;
}
