// Sizes and cuts for the photo before it is uploaded. Pixels are the caller's.

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/** Longest side of a whole photo. At 2048 small print near the ends of a long receipt got lost. */
export const PHOTO_MAX_SIDE = 2560;

/**
 * Longest side of one band. A band is only a slice of the height, so this
 * leaves it wider than the whole receipt would be, and width is what makes
 * the print of a narrow receipt readable.
 */
export const BAND_MAX_SIDE = 2200;

/**
 * Bands of a receipt that doesn't add up are enlarged this much for another
 * try. There is no more detail in them, but a model looks at a bigger image
 * in finer steps.
 */
export const BAND_ENLARGEMENT = 1.6;

/** Longest side of an enlarged band: high enough not to undo the enlargement. */
export const ENLARGED_BAND_MAX_SIDE = 3600;

/**
 * Height to width above which a photo is read in bands. That is a long
 * supermarket receipt; ordinary ones and restaurant bills are below it and
 * read well whole.
 */
export const TALL_RATIO = 2.4;

/** Height to width of one band, before the overlap. Models take this in without shrinking it. */
const BAND_RATIO = 1.6;

/** How far a band reaches into its neighbours, as a share of its height: a line cut by one is whole in the other. */
const BAND_OVERLAP = 0.16;

/**
 * Sharpening for bands, after resizing: contrast, then an unsharp mask. The
 * thin strokes that tell 8 from 0 are the first to go when a model shrinks
 * the image. Kept gentle, stronger settings draw strokes that aren't there.
 */
export const BAND_SHARPENING = { contrast: 1.08, radius: 1.8, amount: 0.7 } as const;

/**
 * JPEG qualities to try in turn, each good if the file is within `maxBytes`.
 * The server takes 5 MB. Softer edges cost small print, so the first step is
 * high enough for nearly every receipt.
 */
export const JPEG_STEPS = [
  { quality: 0.9, maxBytes: 4_000_000 },
  { quality: 0.75, maxBytes: 4_500_000 },
  { quality: 0.55, maxBytes: Infinity },
] as const;

/** `size` scaled down to fit `maxSide`; never up. Whole pixels. */
export function fitWithin(size: Size, maxSide: number = PHOTO_MAX_SIDE): Size {
  const longest = Math.max(size.width, size.height);
  if (longest <= maxSide) return size;
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

/**
 * Where to cut a tall photo into overlapping bands, top to bottom, in its own
 * pixels; null when it isn't tall. Cut from the full-size photo and shrink
 * each band afterwards (`BAND_MAX_SIDE`), so that the bands stay wide.
 */
export function bandRects({ width, height }: Size): Rect[] | null {
  if (!(width > 0) || !(height / width > TALL_RATIO)) return null;
  const count = Math.max(2, Math.ceil(height / width / BAND_RATIO));
  const step = height / count;
  const overlap = step * BAND_OVERLAP;
  return Array.from({ length: count }, (_, i) => {
    const top = Math.floor(Math.max(0, i * step - overlap));
    const bottom = Math.ceil(Math.min(height, (i + 1) * step + overlap));
    return { x: 0, y: top, width, height: bottom - top };
  });
}
