// Several photos of one receipt, usually screenshots taken while scrolling
// through an order in a delivery app. Each was read on its own; what none of
// them can tell is which lines are the same line seen twice, and which total
// is the receipt's.

import { type Lines, type ReceiptItem, headerOf, itemsTotal, lineTotal } from "./items.ts";
import { itemKey, keyLength, sameLine } from "./match.ts";
import type { ScanResult } from "./scan.ts";
import { type Seam, findSeam, skips } from "./seam.ts";
import { ROUNDING, tolerance } from "./total.ts";

/**
 * One receipt out of the reads of its photos.
 *
 * The total is printed once, at the bottom, so one photo has it. The others
 * have none, or a sum the model made up from the lines it saw: adding them
 * together gives a total no receipt ever printed. The real one is found by
 * trying: every way to join the photos (`readings`) against every total, and
 * the pair that adds up wins. If nothing does, the photos are joined the
 * usual way and the total is the last one that is clearly printed, so the
 * review still shows that something is off.
 */
export function mergePhotos(results: readonly ScanResult[]): ScanResult {
  const [only] = results;
  if (only === undefined) throw new RangeError("Nothing to merge");
  if (results.length === 1) return only;

  const receipts = results.map((result) => result.receipt);
  const photos = receipts.map((receipt) => receipt.items);
  const candidates = readings(photos);
  const usual = candidates[0]!.lines;

  // Last photo first: that is where the bottom of the receipt is.
  const totals = [...receipts].reverse().flatMap(({ items, totalAmount: value }) => {
    if (value === null || value <= 0) return [];
    // Equal to the photo's own items, it may as well be made up.
    return [{ value, printed: Math.abs(value - itemsTotal(items)) > tolerance(value) }];
  });
  // Different receipts photographed together: the bill is the sum of their
  // totals. Photos that overlap show one receipt.
  if (totals.length > 1 && usual.length === photos.flat().length) {
    totals.push({ value: totals.reduce((sum, total) => sum + total.value, 0), printed: false });
  }

  let best: { cents: number; departures: number; lines: Lines; total: number } | null = null;
  for (const { lines, departures } of candidates) {
    for (const { value, printed } of totals) {
      const gap = Math.abs(itemsTotal(lines) - value);
      if (gap > (printed ? tolerance(value) : ROUNDING)) continue;
      const cents = Math.round(gap * 100);
      if (best === null || cents < best.cents || (cents === best.cents && departures < best.departures)) {
        best = { cents, departures, lines, total: value };
      }
    }
  }
  const totalAmount = best?.total ?? totals.find((total) => total.printed)?.value ?? null;

  return {
    receipt: { ...headerOf(receipts), items: best?.lines ?? usual, totalAmount },
    confidence: best !== null || totalAmount === null ? "high" : "medium",
    provider: only.provider,
    attemptedProviders: Math.max(...results.map((result) => result.attemptedProviders)),
    poolRemaining: Math.min(...results.map((result) => result.poolRemaining)),
    poolLow: results.some((result) => result.poolLow),
    passes: Math.max(...results.map((result) => result.passes)),
    layout: (["framed", "tiled"] as const).find((layout) => results.some((r) => r.layout === layout)) ?? "whole",
  };
}

/** One way to join the photos, and how many choices it makes against the usual one. */
export interface Reading {
  readonly lines: Lines;
  readonly departures: number;
}

/**
 * Every way worth testing against the totals; the first is the usual one.
 * For each plausible order of the photos, all combinations of how to read
 * their seams; then two that ignore the seams: lines already seen on an
 * earlier photo left out, and everything as it is.
 */
export function readings(photos: readonly Lines[]): Reading[] {
  const picked = photos.map((_, i) => i);
  const overlap = overlaps(photos);
  const found = bestOrder(picked, overlap);
  // The order they were picked in stands unless another overlaps clearly better.
  const reordered = chainLength(found, overlap) >= chainLength(picked, overlap) + 2;
  const orders = reordered ? [found, picked] : [picked, found];

  const result = orders
    .filter((order, i) => i === 0 || order.join() !== orders[0]!.join())
    .flatMap((order, penalty) => seamReadings(order.map((i) => photos[i]!))
      .map(({ lines, departures }) => ({ lines, departures: departures + penalty })));
  const worst = Math.max(...result.map((reading) => reading.departures)) + 1;
  const ordered = orders[0]!.map((i) => photos[i]!);
  result.push({ lines: withoutRepeats(ordered), departures: worst });
  result.push({ lines: ordered.flat(), departures: worst + 1 });
  return result;
}

/** The photos joined in the order given, every seam read the usual way. */
export const stitch = (photos: readonly Lines[]): Lines => seamReadings(photos)[0]!.lines;

type SeamReading = "asFound" | "withoutUnmatched" | "noOverlap";

/** Every combination of ways to read the seams, the usual one first. Real scans make a few dozen. */
function seamReadings(photos: readonly Lines[]): Reading[] {
  const result: Reading[] = [];
  const walk = (index: number, joined: Lines, departures: number): void => {
    if (result.length >= 256) return;
    const next = photos[index];
    if (next === undefined) {
      result.push({ lines: joined, departures });
      return;
    }
    if (joined.length === 0 || next.length === 0) {
      walk(index + 1, joined.length === 0 ? next : joined, departures);
      return;
    }
    const seam = photoSeam(joined, next);
    walk(index + 1, join(joined, next, seam, "asFound"), departures);
    if (skips(seam) > 0) walk(index + 1, join(joined, next, seam, "withoutUnmatched"), departures + 1);
    // Two identical lines that really were ordered twice.
    if (seam.run > 0) walk(index + 1, join(joined, next, seam, "noOverlap"), departures + 1);
  };
  walk(0, [], 0);
  return result;
}

/**
 * Lines around the shared ones that the other photo doesn't have are either
 * cut by the edge of the screen or missed on the other photo. As found, those
 * with a price stay: a duplicate shows up in the total, a lost line may not.
 */
function join(upper: Lines, lower: Lines, seam: Seam, reading: SeamReading): Lines {
  if (reading === "noOverlap") return [...upper, ...lower];
  const { run, skippedAbove, skippedBelow } = seam;
  const end = upper.length - skippedAbove;
  const unmatched = [...upper.slice(end), ...lower.slice(0, skippedBelow)];
  return [
    ...upper.slice(0, end - run),
    ...upper.slice(end - run, end).map((line, k) => fuller(line, lower[skippedBelow + k]!)),
    ...(reading === "asFound" ? unmatched.filter((line) => lineTotal(line) !== 0) : []),
    ...lower.slice(skippedBelow + run),
  ];
}

/** Of a line seen twice, the one with a price; then the one with more of its name left. */
function fuller(mine: ReceiptItem, theirs: ReceiptItem): ReceiptItem {
  const [mineHasPrice, theirsHasPrice] = [lineTotal(mine) !== 0, lineTotal(theirs) !== 0];
  if (mineHasPrice !== theirsHasPrice) return theirsHasPrice ? theirs : mine;
  return keyLength(theirs) > keyLength(mine) ? theirs : mine;
}

/**
 * All lines but those that repeat one from an earlier photo. Each earlier
 * line stands for at most one on every later photo, so two of the same on
 * one screen stay two.
 */
function withoutRepeats(photos: readonly Lines[]): Lines {
  const kept: ReceiptItem[] = [];
  for (const photo of photos) {
    const earlier = [...kept];
    for (const line of photo) {
      const seen = earlier.findIndex((candidate) => sameLineOnPhotos(candidate, line));
      if (seen === -1) kept.push(line);
      else earlier.splice(seen, 1);
    }
  }
  return kept;
}

/**
 * The order of the photos in which they overlap the most, with the order they
 * were picked in winning ties. Tries them all up to six photos; beyond that
 * it goes from photo to photo along the longest overlap.
 */
export function photoOrder(photos: readonly Lines[]): readonly number[] {
  return bestOrder(photos.map((_, i) => i), overlaps(photos));
}

/** overlap[i][j]: how many lines photo j repeats from the end of photo i. */
type Overlaps = readonly (readonly number[])[];

const overlaps = (photos: readonly Lines[]): Overlaps =>
  photos.map((upper, i) => photos.map((lower, j) => (i === j ? 0 : photoSeam(upper, lower).run)));

const chainLength = (order: readonly number[], overlap: Overlaps): number =>
  order.slice(1).reduce((sum, photo, i) => sum + overlap[order[i]!]![photo]!, 0);

function bestOrder(picked: readonly number[], overlap: Overlaps): readonly number[] {
  const candidates = picked.length <= 6 ? permutations(picked) : [followOverlaps(picked, overlap)];
  return candidates.reduce(
    (best, order) => (chainLength(order, overlap) > chainLength(best, overlap) ? order : best),
    picked,
  );
}

function followOverlaps(picked: readonly number[], overlap: Overlaps): readonly number[] {
  // The top of the receipt continues no other photo.
  let last = picked.find((photo) => picked.every((other) => overlap[other]![photo] === 0)) ?? 0;
  const order = [last];
  while (order.length < picked.length) {
    last = picked
      .filter((photo) => !order.includes(photo))
      .reduce((best, photo) => (overlap[last]![photo]! > overlap[last]![best]! ? photo : best));
    order.push(last);
  }
  return order;
}

function permutations(list: readonly number[]): readonly number[][] {
  if (list.length <= 1) return [[...list]];
  return list.flatMap((first, i) =>
    permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [first, ...rest]));
}

/**
 * One shared line counts only right at the edge of both photos, and a run
 * with unmatched lines on both sides needs three: anything less is too likely
 * the same dish ordered again.
 */
export function photoSeam(upper: Lines, lower: Lines): Seam {
  return findSeam(upper, lower, {
    same: sameLineOnPhotos,
    maxSkip: 2,
    convincing: (seam) => {
      if (seam.run === 1) return skips(seam) === 0;
      return seam.run >= 3 || seam.skippedAbove === 0 || seam.skippedBelow === 0;
    },
  });
}

/**
 * `sameLine`, or one name inside the other at the very same price: delivery
 * apps show dishes in two languages, and one photo may have only half of the
 * name.
 */
export function sameLineOnPhotos(x: ReceiptItem, y: ReceiptItem): boolean {
  if (sameLine(x, y)) return true;
  const [a, b] = [lineTotal(x), lineTotal(y)];
  if (a === 0 || b === 0 || Math.abs(a - b) > 0.005) return false;
  const [short, long] = keyLength(x) <= keyLength(y) ? [x, y] : [y, x];
  return keyLength(short) >= 8 && itemKey(long).includes(itemKey(short));
}
