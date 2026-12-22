// Joining the bands a tall receipt was read in. They overlap, so that every
// line is whole in at least one of them, and the lines two bands share have
// to be counted once.

import { type Lines, itemsTotal, lineTotal } from "./items.ts";
import { sameLine } from "./match.ts";
import { type Seam, findSeam, skips } from "./seam.ts";
import { ROUNDING } from "./total.ts";

/**
 * The lines of all bands, top to bottom.
 *
 * The plain join takes a line next to the shared ones that the other band
 * doesn't have for the remains of a cut line, and drops it. Mostly it is.
 * But a model also misses a whole line now and then, and then the good copy
 * is dropped; missed in the middle of the overlap, it hides the overlap and
 * everything there stays twice. So when the plain join misses `total`, the
 * seams are also read by lining the bands up (`alignedJoin`), and the reading
 * that adds up to the total wins, with the fewest seams changed. If none
 * does, or there is no total, the plain join stands.
 */
export function joinBands(bands: readonly Lines[], total: number | null = null): Lines {
  const [top = [], ...rest] = bands;
  const plain = rest.reduce<Lines>(plainJoin, top);
  const addsUp = (lines: Lines) => Math.abs(itemsTotal(lines) - (total ?? 0)) <= ROUNDING;
  if (total === null || total <= 0 || bands.length < 2 || addsUp(plain)) return plain;

  let best = null as { changed: number; lines: Lines } | null;
  let readings = 0;
  const walk = (index: number, joined: Lines, changed: number): void => {
    // Three readings a seam: this only stops a receipt cut into more bands than any real one.
    if (readings >= 729 || (best && changed >= best.changed)) return;
    const next = rest[index];
    if (next === undefined) {
      readings += 1;
      if (addsUp(joined)) best = { changed, lines: joined };
      return;
    }
    const tried: Lines[] = [plainJoin(joined, next)];
    walk(index + 1, tried[0]!, changed);
    for (const dropEdgeLines of [false, true]) {
      const aligned = alignedJoin(joined, next, dropEdgeLines);
      if (aligned === null || tried.some((lines) => identical(lines, aligned))) continue;
      tried.push(aligned);
      walk(index + 1, aligned, changed + 1);
    }
  };
  walk(0, top, 0);
  return best?.lines ?? plain;
}

const identical = (a: Lines, b: Lines) => a.length === b.length && a.every((line, i) => line === b[i]);

function plainJoin(upper: Lines, lower: Lines): Lines {
  const { run, skippedAbove, skippedBelow } = bandSeam(upper, lower);
  return [...upper.slice(0, upper.length - skippedAbove), ...lower.slice(skippedBelow + run)];
}

/**
 * One shared line that is not right at the edge of both bands is a
 * coincidence: a duplicate left in can be deleted by hand, a line dropped
 * for it would go unnoticed.
 */
export function bandSeam(upper: Lines, lower: Lines): Seam {
  return findSeam(upper, lower, {
    same: sameLine,
    maxSkip: 3,
    maxRun: 12,
    convincing: (seam) => seam.run > 1 || skips(seam) === 0,
  });
}

/**
 * `lower` joined onto `upper` by lining the two up around the seam: the
 * longest run of lines they share in order, not necessarily next to each
 * other, is the overlap. A priced line in between that only one of them has
 * is kept, the other band's model missed it. Null when they share nothing
 * there, or differ by more than a missed line or two.
 *
 * Lines only one band has at either end of the overlap are where the remains
 * of cut lines are; `dropEdgeLines` leaves those out. Alone this would also
 * pair up something bought twice, so it is only used with a total to check.
 */
export function alignedJoin(upper: Lines, lower: Lines, dropEdgeLines: boolean): Lines | null {
  const window = 14;
  const maxAtEdge = 3;
  const maxBetween = 3;
  const start = Math.max(0, upper.length - window);
  const tail = upper.slice(start);
  const head = lower.slice(0, window);
  const pairs = sharedInOrder(tail, head);
  const first = pairs[0];
  const last = pairs.at(-1);
  if (first === undefined || last === undefined) return null;

  const above = head.slice(0, first.head);
  const below = tail.slice(last.tail + 1);
  if (above.length > maxAtEdge || below.length > maxAtEdge) return null;
  const between = (side: "tail" | "head") => last[side] - first[side] + 1 - pairs.length;
  if (between("tail") > maxBetween || between("head") > maxBetween) return null;

  // Without a price it is the remains of a line wherever it is.
  const priced = (lines: Lines) => lines.filter((line) => lineTotal(line) !== 0);
  const joined = [...upper.slice(0, start), ...tail.slice(0, first.tail)];
  if (!dropEdgeLines) joined.push(...priced(above));
  pairs.forEach((pair, i) => {
    const before = pairs[i - 1];
    if (before) {
      joined.push(...priced(tail.slice(before.tail + 1, pair.tail)));
      joined.push(...priced(head.slice(before.head + 1, pair.head)));
    }
    joined.push(tail[pair.tail]!);
  });
  if (!dropEdgeLines) joined.push(...priced(below));
  joined.push(...lower.slice(last.head + 1));
  return joined;
}

/** The most lines `tail` and `head` can pair up in order, starting as late in `tail` as possible. */
function sharedInOrder(tail: Lines, head: Lines): { tail: number; head: number }[] {
  // longest[i][j]: how many pairs there are from tail[i] and head[j] on.
  const longest = Array.from({ length: tail.length + 1 }, () => new Array<number>(head.length + 1).fill(0));
  const at = (i: number, j: number) => longest[i]![j]!;
  for (let i = tail.length - 1; i >= 0; i--) {
    for (let j = head.length - 1; j >= 0; j--) {
      longest[i]![j] = sameLine(tail[i]!, head[j]!) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const pairs: { tail: number; head: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < tail.length && j < head.length) {
    if (at(i + 1, j) === at(i, j)) {
      i += 1;
    } else if (sameLine(tail[i]!, head[j]!)) {
      pairs.push({ tail: i, head: j });
      i += 1;
      j += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}
