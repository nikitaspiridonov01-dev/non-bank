// The server's receipt reader: what goes with the photo, and what the answer
// means.

import { type NewId, type ParsedReceipt, type ReceiptItem, isUsable, makeItem, newItemId } from "./items.ts";
import { ReceiptReadError } from "./failure.ts";

export { type ReadFailure, ReceiptReadError } from "./failure.ts";

/** One answer of the server: the receipt as one model read it. */
export interface ReceiptRead {
  readonly receipt: ParsedReceipt;
  /** Whose model it was. */
  readonly provider: string;
  /** How many providers the server went through to get an answer. */
  readonly attemptedProviders: number;
  /** Reads left today, all providers together. */
  readonly poolRemaining: number;
  readonly poolLow: boolean;
  /** Of one photo of several: the halves of the rows that its edges cut in two. */
  readonly edges?: PhotoEdges;
}

/**
 * What the top and the bottom of a photo cut off, where a receipt prints the
 * name on one line and the numbers on the next and was shot in parts. Each
 * half alone is no line; with the other half, from the photo before or
 * after, it is one (`photos.ts`).
 */
export interface PhotoEdges {
  /** Numbers at the very top whose name is on the photo before. */
  readonly above: Pick<ReceiptItem, "quantity" | "price" | "total"> | null;
  /** A name at the very bottom whose numbers are on the photo after. */
  readonly below: string | null;
}

/**
 * The prompt this logic was tuned with. Revision 2 knows receipts that print
 * the numbers on a line of their own under each name.
 */
export const PROMPT_REVISION = "2";

export interface RequestHints {
  /** The photo is one band of a tall receipt. */
  readonly band?: boolean;
  /** The photo is one of several that were taken of one receipt. */
  readonly part?: boolean;
  /** For how many seconds the caller waits for the answer, when that is longer than the server takes it to be. */
  readonly wait?: number;
  /** Provider whose model must not answer. */
  readonly exclude?: string;
  /** The user's categories, for the model to pick one. */
  readonly categories?: readonly { readonly name: string; readonly emoji?: string }[];
  /** Tells apart currencies that share a sign. */
  readonly locale?: string;
  /**
   * The day it is for whoever took the photo, "2026-12-28". The model then
   * knows which year a date without one is of, and says the time as well.
   */
  readonly today?: string;
}

/** The text fields of the upload form. The photo and whatever identifies the user are up to the caller. */
export function requestFields({ band, part, wait, exclude, categories = [], locale, today }: RequestHints): Record<string, string> {
  return {
    ...(categories.length > 0 && {
      categories: JSON.stringify(categories.map(({ name, emoji }) => ({ name, emoji }))),
    }),
    ...(locale && { locale }),
    ...(today && { today }),
    ...(exclude && { exclude_provider: exclude }),
    // "No items" is a fine answer for the header or the footer of a receipt, and only for those.
    // A server that doesn't know parts reads one as a band: the next best thing.
    ...((band || part) && { band: "1" }),
    ...(part && { part: "1" }),
    // Time for the slower models to answer when the quick ones are out.
    ...(wait !== undefined && wait > 0 && { wait: String(Math.round(wait)) }),
    prompt_rev: PROMPT_REVISION,
  };
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : null);

/** A number, also one a model wrote as text: "1 234,50". "-" and other rubbish is null. */
function amount(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  const digits = value.replaceAll(" ", "").replaceAll(",", ".");
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(digits) ? Number(digits) : null;
}

function decodeEdges(json: unknown): PhotoEdges | null {
  if (!isObject(json)) return null;
  const numbers = isObject(json.above)
    ? { quantity: amount(json.above.quantity), price: amount(json.above.price), total: amount(json.above.total) }
    : null;
  const above = numbers && ((numbers.total ?? 0) !== 0 || (numbers.price ?? 0) !== 0) ? numbers : null;
  const below = text(json.below)?.trim() || null;
  return above || below ? { above, below } : null;
}

/** Lines without a name or an amount are left out. */
function decodeReceipt(json: Json, newId: NewId): ParsedReceipt {
  const rows = Array.isArray(json.items) && json.items.every(isObject) ? json.items : [];
  return {
    storeName: text(json.storeName),
    date: text(json.date),
    items: rows
      .map((row) => makeItem({
        name: text(row.name) ?? "",
        quantity: amount(row.quantity),
        price: amount(row.price),
        total: amount(row.total),
      }, newId))
      .filter(isUsable),
    totalAmount: amount(json.totalAmount),
    currency: text(json.currency),
    suggestedCategory: text(json.suggestedCategory),
    language: text(json.language),
  };
}

/** The answer to an upload, from its HTTP status and body. Throws a `ReceiptReadError` for anything but a receipt. */
export function decodeResponse(status: number, body: string, newId: NewId = newItemId): ReceiptRead {
  let json: Json = {};
  try {
    const parsed: unknown = JSON.parse(body);
    if (isObject(parsed)) json = parsed;
  } catch {
    // An error page of the network in between; the status says enough.
  }

  if (status === 503) {
    const attempts = (Array.isArray(json.attempts) ? json.attempts : [])
      .filter(isObject)
      .map(({ provider, error }) => `${provider}: ${String(error).slice(0, 80)}`);
    throw new ReceiptReadError("providersUnavailable", {
      status, attempts, message: ["No provider could read the receipt", ...attempts].join("; "),
    });
  }
  // One device over its limit, or a whole network behind one address.
  if (status === 429 && (json.error === "device_rate_limited" || json.error === "ip_rate_limited")) {
    const resetAt = typeof json.reset_at === "number" ? new Date(json.reset_at * 1000) : null;
    throw new ReceiptReadError("rateLimited", { status, resetAt, message: `Daily limit reached: ${json.error}` });
  }
  if (status < 200 || status >= 300) {
    throw new ReceiptReadError("badStatus", { status, message: `The server said ${status}: ${body.slice(0, 200)}` });
  }

  const { receipt, provider, pool_remaining: poolRemaining, pool_low: poolLow } = json;
  const attemptedProviders = json.attempted_providers_count ?? 1;
  if (
    !isObject(receipt) || typeof provider !== "string" || typeof poolRemaining !== "number"
    || typeof poolLow !== "boolean" || typeof attemptedProviders !== "number"
  ) {
    throw new ReceiptReadError("badResponse", { status, message: `Not a receipt: ${body.slice(0, 200)}` });
  }
  const edges = decodeEdges(json.edges);
  return { receipt: decodeReceipt(receipt, newId), provider, attemptedProviders, poolRemaining, poolLow, ...(edges && { edges }) };
}
