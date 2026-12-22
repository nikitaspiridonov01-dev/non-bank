// Tidying up what a model read before anyone sees it: lines that aren't
// items go, discounts get their minus sign. An item is only ever dropped on
// evidence. A wrong line left in shows up as a receipt that doesn't add up;
// a line taken out by mistake may make it add up and go unnoticed.

import { classifyLine, isBareLabel, isTaxLine } from "./classify.ts";
import { type Lines, type ParsedReceipt, type ReceiptItem, itemsTotal, lineTotal } from "./items.ts";
import { tolerance } from "./total.ts";

/** Two amounts this close are the same amount. */
const CENT = 0.011;

/**
 * `totalIsChecksum`: the image shows the whole receipt, so its items should
 * add up to its total. Not so for one band of a tall receipt or one photo of
 * several: the total there belongs to all of them and decides nothing.
 */
export function cleanReceipt(receipt: ParsedReceipt, totalIsChecksum = true): ParsedReceipt {
  const lines: ReceiptItem[] = [];
  const suspects: number[] = [];
  for (const item of receipt.items.map(withoutFiscalSuffix)) {
    const verdict = classifyLine(item.name);
    if (verdict === "notProduct" || verdict === "total") {
      if (isTaxLine(item.name)) continue;
      suspects.push(lines.length);
    }
    // "Super Deal 380,00" was paid for. Only without a positive amount does the word decide.
    lines.push(verdict === "discount" && lineTotal(item) <= 0 ? asDeduction(item) : item);
  }
  const labels = findLabels(lines, suspects, receipt.totalAmount, totalIsChecksum);
  const items = positiveIfAllNegative(lines.filter((_, i) => !labels.has(i)));
  return { ...receipt, items: totalIsChecksum ? dropStrayTotals(items, receipt.totalAmount) : items };
}

/**
 * Some fiscal printers put a code, a unit and a tax letter after the name:
 * "Nutella sladoled/KOM/9004375 (Б)". They have to go first: the code reads
 * as a phone number, and one band may have it where the next doesn't, which
 * leaves the same line in twice. The whole shape is required, so "5/8 bolt"
 * and "Vitamin C (E)" stay as they are.
 */
export function withoutFiscalSuffix(item: ReceiptItem): ReceiptItem {
  const name = item.name.replace(/\s*\/(?:\p{L}{1,5}\/)?\p{Nd}{4,}\s*\(\s*\p{L}\s*\)\s*$/u, "").trim();
  return name === "" || name === item.name.trim() ? item : { ...item, name };
}

/**
 * Which of the `suspects`, lines whose name has a word like "total" or
 * "card" in it, are labels and not products. The words alone can't tell:
 * "Colgate Total", "Table salt" and "Merci" were bought.
 *
 * By its looks a line is a label when its name is nothing but such words, or
 * when it costs as much as the whole receipt ("Card payment"). Where the
 * total is a checksum it decides instead: the lines to drop are those without
 * which the items add up. A chocolate called "Merci" stays when the total
 * needs it, and "Change due" goes when it doesn't.
 */
export function findLabels(
  lines: Lines,
  suspects: readonly number[],
  totalAmount: number | null,
  totalIsChecksum: boolean,
): ReadonlySet<number> {
  const total = totalAmount !== null && totalAmount > 0 ? totalAmount : null;
  const byLooks = new Set(suspects.filter((i) => {
    const line = lines[i]!;
    return isBareLabel(line.name) || (total !== null && lineTotal(line) >= total - tolerance(total));
  }));
  // Receipts have one or two of these; ten already make 1024 combinations.
  if (suspects.length === 0 || !totalIsChecksum || total === null || suspects.length > 10) return byLooks;

  const others = itemsTotal(lines.filter((_, i) => !suspects.includes(i)));
  let best: { drop: Set<number>; gap: number; agreement: number } | null = null;
  for (let kept = 0; kept < 1 << suspects.length; kept++) {
    let sum = others;
    const drop = new Set<number>();
    suspects.forEach((index, bit) => {
      if (kept & (1 << bit)) sum += lineTotal(lines[index]!);
      else drop.add(index);
    });
    const gap = Math.abs(sum - total);
    if (gap > tolerance(total)) continue;
    // Between readings that fit equally well, the one that agrees with the looks.
    const agreement = suspects.filter((i) => drop.has(i) === byLooks.has(i)).length;
    const better = best === null
      || gap < best.gap - CENT
      || (Math.abs(gap - best.gap) <= CENT && agreement > best.agreement);
    if (better) best = { drop, gap, agreement };
  }
  return best?.drop ?? byLooks;
}

function asDeduction(item: ReceiptItem): ReceiptItem {
  const negative = (amount: number | null) => (amount ? -Math.abs(amount) : amount);
  return { ...item, price: negative(item.price), total: negative(item.total) };
}

/** A receipt can't be all discounts: when every line is negative, the model got the signs wrong. */
function positiveIfAllNegative(items: Lines): Lines {
  if (!items.every((item) => lineTotal(item) < 0)) return items;
  const positive = (amount: number | null) => (amount === null ? null : Math.abs(amount));
  return items.map((item) => ({ ...item, price: positive(item.price), total: positive(item.total) }));
}

/** How many of the last positive lines may be a total or a payment: those two, with room to spare. */
const STRAY_TAIL = 4;

interface Drop {
  /** Indexes of the lines to drop. */
  readonly lines: readonly number[];
  /** How far from the total the rest is. */
  readonly gap: number;
}

/** Fewest lines, then the closest fit, then the lines further down. */
function isBetter(a: Drop, b: Drop): boolean {
  if (a.lines.length !== b.lines.length) return a.lines.length < b.lines.length;
  if (Math.abs(a.gap - b.gap) > CENT) return a.gap < b.gap;
  return a.lines[0]! > b.lines[0]!;
}

/**
 * Drops a total, payment or change line in a language the keywords don't
 * cover. Such lines stand under the items, and without them the items add up
 * to the cent, or within the tolerance when the line is as large as the
 * receipt, since cash totals are rounded. If no line at the end explains the
 * excess, everything stays: it is a misread price or a missed discount.
 */
export function dropStrayTotals(items: Lines, totalAmount: number | null): Lines {
  if (totalAmount === null || totalAmount <= 0) return items;
  const sum = itemsTotal(items);
  const slack = tolerance(totalAmount);
  if (sum - totalAmount <= slack) return items;
  // More than three times the total: the total itself was misread, "11.243,86" as 1243.86.
  if (sum > totalAmount * 3) return items;

  const tail = items.flatMap((item, i) => (lineTotal(item) > 0 ? [i] : [])).slice(-STRAY_TAIL);
  let best: Drop | null = null;
  for (let mask = 1; mask < 1 << tail.length; mask++) {
    const lines = tail.filter((_, bit) => mask & (1 << bit));
    const dropped = lines.map((i) => items[i]!);
    const drop = { lines, gap: Math.abs(sum - itemsTotal(dropped) - totalAmount) };
    const asLargeAsReceipt = dropped.some((line) => lineTotal(line) >= totalAmount - slack);
    if (drop.gap > (asLargeAsReceipt ? slack : CENT)) continue;
    if (best === null || isBetter(drop, best)) best = drop;
  }
  return best === null ? items : items.filter((_, i) => !best.lines.includes(i));
}
