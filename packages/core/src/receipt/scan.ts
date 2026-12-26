// Reading a receipt from one photo or several: when a photo goes to the server
// whole, when in bands, and when it is worth another read. Every extra request
// is paid only by a receipt whose items don't add up to its printed total.

import { type PhotoEdges, type ReceiptRead, ReceiptReadError } from "./api.ts";
import { joinBands } from "./bands.ts";
import { cleanReceipt } from "./clean.ts";
import { BAND_ENLARGEMENT, ENLARGED_BAND_MAX_SIDE } from "./geometry.ts";
import { type NewId, type ParsedReceipt, headerOf, itemsTotal, lineTotal, newItemId } from "./items.ts";
import { mergePhotos } from "./photos.ts";
import { correctedTotal, fixedByQuantity, repaired, secondReadSettles } from "./reconcile.ts";
import { type Confidence, ROUNDING, closerToTotal, missesTotal, totalGap, totalsMatch } from "./total.ts";

export interface ReadOptions {
  /** One band of a tall receipt: the server then accepts that there are no items on it. */
  readonly band?: boolean;
  /**
   * One photo of several of one receipt. It is told so: read as a whole
   * receipt, a photo that starts with the numbers of a row named on the photo
   * before had every row's numbers pinned on the name below, and one with
   * only the total on it was no receipt at all.
   */
  readonly part?: boolean;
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
  /** Provider that must not answer. */
  readonly exclude?: string;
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
  /** Of one photo of several, before they are put together. */
  readonly edges?: PhotoEdges;
}

/**
 * Reads a photo whose text is upright. Rejects with a `ReceiptReadError` when
 * the server can't read it.
 */
export async function scanReceipt<Image>(
  photo: Image,
  operations: ScanOperations<Image>,
  { wholeReceipt = true, exclude, newId = newItemId }: ScanOptions = {},
): Promise<ScanResult> {
  const bands = await operations.tallBands(photo, 1);
  if (bands) {
    const tiled = wholeReceipt ? await readInBands(operations, photo, bands) : await readBands(operations, bands, { exclude }, null);
    if (tiled) return { ...tiled, layout: "tiled" };
  }
  const small = await operations.downscaled(photo);
  let whole: ScanResult;
  try {
    whole = await readWhole(operations, small, wholeReceipt, exclude);
  } catch (error) {
    throw error instanceof ReceiptReadError ? error : new ReceiptReadError("unexpected", { cause: error });
  }
  if (bands || !wholeReceipt || !missesTotal(whole.receipt)) return whole;
  return readAgain(operations, photo, small, whole, newId);
}

/**
 * Reads one receipt from several photos of it, top to bottom or screen by
 * screen. Each is read on its own; whether they were read right only shows
 * when they are put together and compared with the total, which is on one of
 * them. If it doesn't fit, the photos are read again by other providers, one
 * at a time, until some combination of the reads does.
 *
 * Rejects when no photo can be read. If only some can't, they are tried once
 * more; the others still make a receipt worth looking at.
 */
export async function scanPhotos<Image>(
  photos: readonly Image[],
  operations: ScanOperations<Image>,
  { newId = newItemId }: Pick<ScanOptions, "newId"> = {},
): Promise<ScanResult> {
  if (photos.length === 1) return scanReceipt(photos[0]!, operations, { newId });
  const read = (index: number, exclude?: string) =>
    scanReceipt(photos[index]!, operations, { wholeReceipt: false, exclude, newId });

  let failure: unknown = new RangeError("Nothing to read");
  const reads: (ScanResult | null)[] = [];
  for (const index of photos.keys()) {
    reads.push(await read(index).catch((error: unknown) => {
      if (reads.every((other) => other !== null)) failure = error;
      return null;
    }));
  }
  // One was read and another wasn't: a passing failure. When none was, there is no use in asking again.
  if (reads.some((result) => result !== null)) {
    for (const index of photos.keys()) reads[index] ??= await orNull(() => read(index));
  }
  const together = (choice: readonly (ScanResult | null)[]) => {
    const known = choice.filter((result) => result !== null);
    return known.length === 0 ? null : checked(mergePhotos(known, newId));
  };
  const first = together(reads);
  if (first === null) throw failure;
  if (!missesTotal(first.receipt)) return first;

  const others: (ScanResult | null)[] = photos.map(() => null);
  for (const index of byDoubt(reads, first.receipt)) {
    others[index] = await orNull(() => read(index, reads[index]?.provider));
    if (others[index] === null) continue;
    // The new read of this photo with every choice of reads for the rest, as they are first.
    const choices = reads.reduce<(ScanResult | null)[][]>((all, own, i) => {
      const options = i === index ? [others[i]!] : others[i] ? [own, others[i]!] : [own];
      return options.flatMap((option) => all.map((choice) => [...choice, option]));
    }, [[]]);
    for (const choice of choices) {
      const settled = settledBy(first, together(choice)!, newId);
      if (settled) return { ...settled, passes: 2 };
    }
  }
  return { ...first, passes: 2 };
}

/** The photos to read again, first the one whose lines could explain the gap: a line that is there twice, or was counted once. */
function byDoubt(reads: readonly (ScanResult | null)[], { items, totalAmount }: ParsedReceipt): number[] {
  const gap = Math.abs((totalAmount ?? 0) - itemsTotal(items));
  const explains = (result: ScanResult | null) => result === null
    || result.receipt.items.some((item) => [1, 2, 3].some((times) => Math.abs(Math.abs(lineTotal(item)) * times - gap) <= ROUNDING));
  const all = [...reads.keys()];
  return [...all.filter((i) => explains(reads[i]!)), ...all.filter((i) => !explains(reads[i]!))];
}

/** The result, with a line put right that its own quantity contradicts, if that is what the total was missing. */
function checked(result: ScanResult): ScanResult {
  const receipt = fixedByQuantity(result.receipt);
  return receipt === null ? result : { ...result, receipt, confidence: "high" };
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
  return { ...(second && settledBy(first, second, newId) || first), passes };
}

/** What two reads of a receipt come to when together they add up to its total; null when they don't. */
function settledBy(first: ScanResult, second: ScanResult, newId: NewId): ScanResult | null {
  if (secondReadSettles(second.receipt, first.receipt)) return second;
  const totalAmount = correctedTotal(first.receipt, second.receipt);
  if (totalAmount !== null) return { ...first, receipt: { ...first.receipt, totalAmount }, confidence: "high" };
  return repairedResult(first, second, newId) ?? repairedResult(second, first, newId);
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
  // A total that is no checksum is that of several photos, and this is one of them.
  const read = await operations.read(image, totalIsChecksum ? { exclude } : { exclude, part: true });
  const result = resultOf([read], cleanReceipt(read.receipt, totalIsChecksum));
  if (totalIsChecksum) return checked(result);
  return read.edges ? { ...result, edges: read.edges } : result;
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
  const read = async (images: readonly Image[], options: ReadOptions) => {
    const result = await readBands(operations, images, options, knownTotal);
    return result && checked(result);
  };
  const first = await read(bands, {});
  if (!first || !missesTotal(first.receipt)) return first;

  const enlarged = await operations.tallBands(image, BAND_ENLARGEMENT);
  const second = enlarged && await read(enlarged, { maxSide: ENLARGED_BAND_MAX_SIDE });
  if (second && !missesTotal(second.receipt)) return { ...second, passes: 2 };

  const third = await read(bands, { exclude: first.provider });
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
