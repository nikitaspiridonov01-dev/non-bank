// Reading one photo of a receipt: when it goes to the server whole, when in
// bands, and when it is worth another read. Every extra request is paid only
// by a receipt whose items don't add up to its printed total.

import { type ReceiptRead, ReceiptReadError } from "./api.ts";
import { joinBands } from "./bands.ts";
import { cleanReceipt } from "./clean.ts";
import { BAND_ENLARGEMENT, ENLARGED_BAND_MAX_SIDE } from "./geometry.ts";
import { type NewId, type ParsedReceipt, headerOf, newItemId } from "./items.ts";
import { correctedTotal, repaired, secondReadSettles } from "./reconcile.ts";
import { type Confidence, ROUNDING, closerToTotal, missesTotal, totalGap, totalsMatch } from "./total.ts";

export interface ReadOptions {
  /** One band of a tall receipt: the server then accepts that there are no items on it. */
  readonly band?: boolean;
  /** Provider that must not answer: a second opinion has to come from another model. */
  readonly exclude?: string;
  /** Longest side to upload, when it isn't the usual `PHOTO_MAX_SIDE`. */
  readonly maxSide?: number;
}

type Awaitable<T> = T | Promise<T>;

/** What a scan needs done with images. It never looks inside one. */
export interface ScanOperations<Image> {
  /** Uploads the image (`requestFields`) and decodes the answer (`decodeResponse`). Throws when there is none. */
  read(image: Image, options: ReadOptions): Promise<ReceiptRead>;
  /**
   * The image cut along `bandRects`: each band shrunk to `BAND_MAX_SIDE`,
   * then enlarged by `scale`, then sharpened. Null when it isn't tall.
   */
  tallBands(image: Image, scale: number): Awaitable<readonly Image[] | null>;
  /** The receipt cut out of the photo around it; null when there is nothing to cut off, or no telling where it is. */
  framed(image: Image): Awaitable<Image | null>;
  /** The image within `PHOTO_MAX_SIDE`. */
  downscaled(image: Image): Awaitable<Image>;
}

export interface ScanOptions {
  /** False for each photo of several: the total is on one of them, the items on all. */
  readonly wholeReceipt?: boolean;
  readonly newId?: NewId;
}

/** How the image was read: in one piece; in bands, being tall; or in bands after the receipt was cut out of it. */
export type Layout = "whole" | "tiled" | "framed";

export interface ScanResult {
  readonly receipt: ParsedReceipt;
  readonly confidence: Confidence;
  readonly provider: string;
  readonly attemptedProviders: number;
  /** The lowest number seen during the scan. */
  readonly poolRemaining: number;
  readonly poolLow: boolean;
  /** 1 when the first read was good; more when it took others to check it. */
  readonly passes: number;
  readonly layout: Layout;
}

/**
 * Reads a photo whose text is upright. Rejects with a `ReceiptReadError` when
 * the server can't read it.
 */
export async function scanReceipt<Image>(
  photo: Image,
  operations: ScanOperations<Image>,
  { wholeReceipt = true, newId = newItemId }: ScanOptions = {},
): Promise<ScanResult> {
  const bands = await operations.tallBands(photo, 1);
  if (bands) {
    const tiled = await readInBands(operations, photo, bands);
    if (tiled) return { ...tiled, layout: "tiled" };
  }
  const small = await operations.downscaled(photo);
  let whole: ScanResult;
  try {
    whole = await readWhole(operations, small, wholeReceipt);
  } catch (error) {
    throw error instanceof ReceiptReadError ? error : new ReceiptReadError("unexpected", { cause: error });
  }
  if (bands || !wholeReceipt || !missesTotal(whole.receipt)) return whole;
  return readAgain(operations, photo, small, whole, newId);
}

/**
 * The items miss the total. A long receipt shot in one frame is a narrow
 * strip, and its print may have been too small: cut out of the photo it can
 * be read in bands, at full size. Not before the whole image was tried,
 * which has no seams to go wrong at. The read closer to its total is kept.
 */
async function readAgain<Image>(
  operations: ScanOperations<Image>,
  photo: Image,
  small: Image,
  whole: ScanResult,
  newId: NewId,
): Promise<ScanResult> {
  const strip = await operations.framed(photo);
  const bands = strip === null ? null : await operations.tallBands(strip, 1);
  if (strip === null || !bands) return secondOpinion(operations, small, whole, newId);

  const inBands = await readInBands(operations, strip, bands, whole.receipt.totalAmount);
  if (!inBands) return whole;
  const passes = inBands.passes + 1;
  const framed: ScanResult = { ...inBands, layout: "framed", passes };
  const kept = closerToTotal(framed.receipt, whole.receipt) ? framed : { ...whole, passes };
  if (!missesTotal(kept.receipt)) return kept;

  const fixed = repairedResult(whole, framed, newId) ?? repairedResult(framed, whole, newId);
  if (fixed) return { ...fixed, passes };
  const second = await secondOpinion(operations, small, whole, newId);
  return totalGap(second.receipt) <= ROUNDING ? { ...second, passes: passes + 1 } : kept;
}

/**
 * The same image read by another provider's model: two models rarely miss the
 * same line or misread the same digit. Its read may replace the first, give
 * it the right total, or have the line it lacks; otherwise the first stands
 * and the review shows that it doesn't add up.
 */
async function secondOpinion<Image>(
  operations: ScanOperations<Image>,
  image: Image,
  first: ScanResult,
  newId: NewId,
): Promise<ScanResult> {
  const passes = 2;
  const second = await orNull(() => readWhole(operations, image, true, first.provider));
  if (!second) return { ...first, passes };
  if (secondReadSettles(second.receipt, first.receipt)) return { ...second, passes };
  const totalAmount = correctedTotal(first.receipt, second.receipt);
  if (totalAmount !== null) {
    return { ...first, receipt: { ...first.receipt, totalAmount }, confidence: "high", passes };
  }
  const fixed = repairedResult(first, second, newId) ?? repairedResult(second, first, newId);
  return { ...(fixed ?? first), passes };
}

function repairedResult(result: ScanResult, other: ScanResult, newId: NewId): ScanResult | null {
  const receipt = repaired(result.receipt, other.receipt, newId);
  return receipt && { ...result, receipt, confidence: "high" };
}

async function readWhole<Image>(
  operations: ScanOperations<Image>,
  image: Image,
  totalIsChecksum: boolean,
  exclude?: string,
): Promise<ScanResult> {
  const read = await operations.read(image, { exclude });
  return resultOf([read], cleanReceipt(read.receipt, totalIsChecksum));
}

/**
 * Bands, checked against the printed total: as they are, then enlarged, then
 * by another provider, until the items add up. If they never do, the first
 * try is kept. Null when the bands can't be read at all.
 */
async function readInBands<Image>(
  operations: ScanOperations<Image>,
  image: Image,
  bands: readonly Image[],
  knownTotal: number | null = null,
): Promise<ScanResult | null> {
  const first = await readBands(operations, bands, {}, knownTotal);
  if (!first || !missesTotal(first.receipt)) return first;

  const enlarged = await operations.tallBands(image, BAND_ENLARGEMENT);
  const second = enlarged
    && await readBands(operations, enlarged, { maxSide: ENLARGED_BAND_MAX_SIDE }, knownTotal);
  if (second && !missesTotal(second.receipt)) return { ...second, passes: 2 };

  const third = await readBands(operations, bands, { exclude: first.provider }, knownTotal);
  return { ...(third && !missesTotal(third.receipt) ? third : first), passes: 3 };
}

async function readBands<Image>(
  operations: ScanOperations<Image>,
  bands: readonly Image[],
  options: ReadOptions,
  knownTotal: number | null,
): Promise<ScanResult | null> {
  const reads: ReceiptRead[] = [];
  // One at a time: side by side, the uploads of a phone slow each other down into the timeout.
  for (const band of bands) {
    // A failure is mostly a passing one. The second try asks for nothing special: any provider, the usual size.
    const read = await orNull(() => operations.read(band, { ...options, band: true }))
      ?? await orNull(() => operations.read(band, { band: true }));
    // Going on would lose this band's lines without a trace. The whole image is the better read.
    if (!read) return null;
    reads.push(read);
  }
  const receipts = reads.map((read) => cleanReceipt(read.receipt, false));
  const totalAmount = totalOf(receipts, knownTotal);
  const items = joinBands(receipts.map((receipt) => receipt.items), totalAmount);
  // One band without items is a header or a footer; all of them missed the receipt.
  return items.length === 0 ? null : resultOf(reads, { ...headerOf(receipts), items, totalAmount });
}

/**
 * The total is printed at the bottom, so the last band has it. A model may
 * still have missed it there: then the one a read of the whole photo gave,
 * or else the largest on any band.
 */
function totalOf(receipts: readonly ParsedReceipt[], knownTotal: number | null): number | null {
  const totals = receipts.map(({ totalAmount }) => totalAmount ?? 0);
  const last = totals.at(-1) ?? 0;
  if (last > 0) return last;
  const total = knownTotal !== null && knownTotal > 0 ? knownTotal : Math.max(0, ...totals);
  return total > 0 ? total : null;
}

function resultOf(reads: readonly ReceiptRead[], receipt: ParsedReceipt): ScanResult {
  return {
    receipt,
    confidence: totalsMatch(receipt) ? "high" : "medium",
    provider: reads[0]!.provider,
    attemptedProviders: Math.max(...reads.map((read) => read.attemptedProviders)),
    poolRemaining: Math.min(...reads.map((read) => read.poolRemaining)),
    poolLow: reads.some((read) => read.poolLow),
    passes: 1,
    layout: "whole",
  };
}

async function orNull<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}
