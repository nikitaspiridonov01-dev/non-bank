import { type ParsedReceipt, type ReceiptItem, itemsTotal, makeItem } from "../../src/receipt/index.ts";

export type Row = readonly [name: string, total: number];

/** A line as most models give it: quantity 1, the same price and total. */
export const item = (name: string, total: number): ReceiptItem => makeItem({ name, quantity: 1, price: total, total });

/** Lines with nothing but the line total. */
export const totalsOnly = (rows: readonly Row[]): ReceiptItem[] =>
  rows.map(([name, total]) => makeItem({ name, total }));

export const receipt = (
  items: readonly ReceiptItem[],
  totalAmount: number | null = null,
  rest: Partial<ParsedReceipt> = {},
): ParsedReceipt => ({
  storeName: null, date: null, items, totalAmount, currency: null, suggestedCategory: null, language: null, ...rest,
});

export const names = (items: readonly ReceiptItem[]): string[] => items.map((line) => line.name);
export const ids = (items: readonly ReceiptItem[]): string[] => items.map((line) => line.id);
export const sum = itemsTotal;
