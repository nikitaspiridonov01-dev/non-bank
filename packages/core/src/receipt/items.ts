import { classifyLine } from "./classify.ts";

/**
 * Picks the line's icon and how a split by items treats it: items are
 * assigned to people, the rest is spread over what those people had.
 */
export type ItemKind = "item" | "discount" | "fee" | "tip";

/** One line of a receipt. Amounts are decimals in major units, as the server sends them. */
export interface ReceiptItem {
  readonly id: string;
  readonly name: string;
  readonly quantity: number | null;
  readonly price: number | null;
  readonly total: number | null;
  /** Who had it, in a split by items. Empty: nobody yet. */
  readonly assignees: readonly string[];
  /**
   * Wins over the kind the name suggests. Only for a tip added by hand: a
   * "Tips" line read off a receipt stays an ordinary item.
   */
  readonly forcedKind: ItemKind | null;
}

/** Lines of a receipt, top to bottom. */
export type Lines = readonly ReceiptItem[];

export interface ParsedReceipt {
  readonly storeName: string | null;
  /** The day it was bought, with the time where one is printed, as the model wrote it: `boughtOf` makes sure of it. */
  readonly date: string | null;
  readonly items: Lines;
  readonly totalAmount: number | null;
  readonly currency: string | null;
  /** The model's pick from the category names it was given. */
  readonly suggestedCategory: string | null;
  /** Two-letter code of the receipt's main language. */
  readonly language: string | null;
}

/** What several reads of one receipt say about it, items and total aside: the first one that knows. */
export function headerOf(receipts: readonly ParsedReceipt[]): Omit<ParsedReceipt, "items" | "totalAmount"> {
  const first = (field: "storeName" | "date" | "currency" | "suggestedCategory" | "language", like = /\S/) =>
    receipts.map((receipt) => receipt[field]).find((value) => value && like.test(value)) ?? null;
  return {
    storeName: first("storeName"),
    // The top of a receipt often has the day alone, and the foot of it the time as well.
    date: first("date", /\d:\d/) ?? first("date"),
    currency: first("currency"),
    suggestedCategory: first("suggestedCategory"),
    language: first("language"),
  };
}

/** Makes an id for a new line. Ids have to differ across all the photos of one scan. */
export type NewId = () => string;

let made = 0;

/** Counted, so it never repeats within a run; random, so it doesn't meet the ids of another device. */
export const newItemId: NewId = () => {
  made += 1;
  return `${made.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export function makeItem(
  fields: Pick<ReceiptItem, "name"> & Partial<Omit<ReceiptItem, "id">>,
  newId: NewId = newItemId,
): ReceiptItem {
  return { id: newId(), quantity: null, price: null, total: null, assignees: [], forcedKind: null, ...fields };
}

/** Has a name and an amount. The amount may be negative: discounts are lines too. */
export function isUsable(item: ReceiptItem): boolean {
  return item.name.trim() !== "" && ((item.price ?? 0) !== 0 || (item.total ?? 0) !== 0);
}

/** The printed total of the line with its sign, or quantity × price when only the unit price was read. */
export function lineTotal(item: ReceiptItem): number {
  return item.total || (item.quantity ?? 1) * (item.price ?? 0);
}

export function itemsTotal(items: Lines): number {
  return items.reduce((sum, item) => sum + lineTotal(item), 0);
}

/**
 * The sign is stronger than the name. A line that lowers the total is a
 * discount whatever it is called, and one that was paid for never is:
 * "Promo Box" and "Discount bundle" are products.
 */
export function classifyKind(name: string, amount: number): ItemKind {
  if (amount < 0) return "discount";
  const verdict = classifyLine(name);
  if (verdict === "fee") return "fee";
  return verdict === "discount" && amount === 0 ? "discount" : "item";
}

export function itemKind(item: ReceiptItem): ItemKind {
  return item.forcedKind ?? classifyKind(item.name, lineTotal(item));
}

export { formatQuantity } from "./quantity.ts";
