import type { Lines, ReceiptItem } from "./items.ts";

/** Where two lists of lines that overlap meet: the end of the upper one comes back at the start of the lower. */
export interface Seam {
  /** Lines they share. */
  readonly run: number;
  /** Lines the upper list has below the shared ones. */
  readonly skippedAbove: number;
  /** Lines the lower list has above them. */
  readonly skippedBelow: number;
}

export interface SeamRules {
  readonly same: (x: ReceiptItem, y: ReceiptItem) => boolean;
  /** Lines that may be stepped over on each side: cut by the edge of the image, or missed by the model. */
  readonly maxSkip: number;
  readonly maxRun?: number;
  /** Whether a run is long enough for the lines it had to step over. */
  readonly convincing: (seam: Seam) => boolean;
}

/** The longest run the two share; between equal ones, the one that steps over fewer lines. */
export function findSeam(
  upper: Lines,
  lower: Lines,
  { same, maxSkip, maxRun = Infinity, convincing }: SeamRules,
): Seam {
  const matches = (run: number, skippedAbove: number, skippedBelow: number) => {
    const end = upper.length - skippedAbove;
    return upper.slice(end - run, end).every((line, k) => same(line, lower[skippedBelow + k]!));
  };
  let best: Seam = { run: 0, skippedAbove: 0, skippedBelow: 0 };
  for (let skippedAbove = 0; skippedAbove <= Math.min(maxSkip, upper.length - 1); skippedAbove++) {
    for (let skippedBelow = 0; skippedBelow <= Math.min(maxSkip, lower.length - 1); skippedBelow++) {
      let run = Math.min(maxRun, upper.length - skippedAbove, lower.length - skippedBelow);
      while (run > 0 && !matches(run, skippedAbove, skippedBelow)) run -= 1;
      const seam = { run, skippedAbove, skippedBelow };
      const better = run > best.run || (run === best.run && skips(seam) < skips(best));
      if (better && convincing(seam)) best = seam;
    }
  }
  return best;
}

export const skips = (seam: Seam): number => seam.skippedAbove + seam.skippedBelow;
