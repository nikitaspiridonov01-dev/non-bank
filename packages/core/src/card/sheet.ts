// What a picture is drawn on: a byte for each pixel, the number of its
// color. A picture for a link has a few dozen colors, and this way it takes
// little time to draw and to pack (png.ts): the server has ten milliseconds
// for a request.

/** 0xRRGGBB. */
export type Ink = number;

/** The most colors one picture can have. */
const ROOM = 256;
/** So many pixels side by side are looked at together: two to the power of it. */
export const STRETCH = 5;

export class Sheet {
  readonly pixels: Uint8Array;
  /**
   * By a row and a stretch of it, whether it can differ from the row above.
   * Most of a picture is the same as what is above it, and it is known
   * here where: whoever packs it would have to compare all of it (png.ts).
   */
  readonly differs: Uint8Array;
  /** How many stretches a row has. */
  readonly stretches: number;
  /** By the number of a color, what it is. */
  readonly colors: Ink[] = [];
  readonly wide: number;
  readonly high: number;
  readonly #numbers = new Map<Ink, number>();
  /** By an ink: for a color under it, and how much of that is covered, the number of what comes out. */
  readonly #shades = new Map<Ink, number[]>();

  constructor(wide: number, high: number, ground: Ink) {
    this.wide = wide;
    this.high = high;
    this.pixels = new Uint8Array(wide * high);
    this.stretches = Math.ceil(wide / (1 << STRETCH));
    this.differs = new Uint8Array(this.stretches * high);
    // The first row has none above it.
    this.differs.fill(1, 0, this.stretches);
    this.number(ground);
  }

  /** Between these rows and the ones above them something changed, from one side of these pixels to the other. */
  #differ(first: number, last: number, left: number, right: number): void {
    const from = left >> STRETCH;
    const to = ((right - 1) >> STRETCH) + 1;
    for (let row = first; row <= last && row < this.high; row += 1) this.differs.fill(1, row * this.stretches + from, row * this.stretches + to);
  }

  /** Whether a row is known to be the same as the one above it, from one of these pixels to the other. */
  #same(row: number, left: number, right: number): boolean {
    const last = row * this.stretches + ((right - 1) >> STRETCH);
    for (let at = row * this.stretches + (left >> STRETCH); at <= last; at += 1) if (this.differs[at] !== 0) return false;
    return true;
  }

  /** The number of a color. Once there are as many as a picture can have, the nearest of those there are. */
  number(ink: Ink): number {
    const known = this.#numbers.get(ink);
    if (known !== undefined) return known;
    let number = this.colors.length;
    if (number < ROOM) this.colors.push(ink);
    else {
      let least = Number.POSITIVE_INFINITY;
      this.colors.forEach((color, at) => {
        const far = apart(color, ink);
        if (far < least) [least, number] = [far, at];
      });
    }
    this.#numbers.set(ink, number);
    return number;
  }

  /** The whole pixels of a box that are on the sheet, or null when none are. */
  #within(x: number, y: number, wide: number, high: number): { left: number; right: number; top: number; foot: number } | null {
    const left = Math.max(0, Math.round(x));
    const right = Math.min(this.wide, Math.round(x + wide));
    const top = Math.max(0, Math.round(y));
    const foot = Math.min(this.high, Math.round(y + high));
    return left < right && top < foot ? { left, right, top, foot } : null;
  }

  box(x: number, y: number, wide: number, high: number, ink: Ink): void {
    const place = this.#within(x, y, wide, high);
    if (!place) return;
    const { left, right, top, foot } = place;
    const number = this.number(ink);
    for (let row = top; row < foot; row += 1) this.pixels.fill(number, row * this.wide + left, row * this.wide + right);
    // Inside of it a row was made the same as the one above, or as it was before next to it.
    this.#differ(top, top, left, right);
    this.#differ(foot, foot, left, right);
  }

  /**
   * A box whose corners go in steps, as everything pixelled in the app has
   * them: by a row of squares from its top and from its foot, how many
   * squares it stands back from its sides there.
   */
  plate(x: number, y: number, wide: number, high: number, ink: Ink, step: number, corner: readonly number[] = [1]): void {
    corner.forEach((back, i) => {
      this.box(x + back * step, y + i * step, wide - 2 * back * step, step, ink);
      this.box(x + back * step, y + high - (i + 1) * step, wide - 2 * back * step, step, ink);
    });
    this.box(x, y + corner.length * step, wide, high - 2 * corner.length * step, ink);
  }

  /** A sky: from one color down to another, in steps too small to be seen. */
  sky(y: number, high: number, from: Ink, to: Ink): void {
    let first = 0;
    for (let row = 1; row <= high; row += 1) {
      const shade = blend(from, to, first / Math.max(1, high - 1));
      if (row < high && blend(from, to, row / Math.max(1, high - 1)) === shade) continue;
      this.box(0, y + first, this.wide, row - first, shade);
      first = row;
    }
  }

  /** What is there, a little on its way to another color: a cloud on a sky. */
  veil(x: number, y: number, wide: number, high: number, ink: Ink, part: number): void {
    const { pixels } = this;
    const place = this.#within(x, y, wide, high);
    if (!place) return;
    const { left, right, top, foot } = place;
    for (let row = top; row < foot; row += 1) {
      const end = row * this.wide + right;
      if (row > top && this.#same(row, left, right)) {
        pixels.copyWithin(end - (right - left), end - (right - left) - this.wide, end - this.wide);
        continue;
      }
      for (let from = row * this.wide + left; from < end;) {
        const under = pixels[from]!;
        let to = from + 1;
        while (to < end && pixels[to] === under) to += 1;
        pixels.fill(this.number(blend(this.colors[under]!, ink, part)), from, to);
        from = to;
      }
    }
    // Inside of it rows that were the same still are.
    this.#differ(top, top, left, right);
    this.#differ(foot, foot, left, right);
  }

  /** Squares of `size` pixels, row by row: a cat, a picture. */
  squares(rows: readonly (readonly (Ink | null)[])[], x: number, y: number, size: number): void {
    rows.forEach((row, down) => {
      for (let from = 0; from < row.length;) {
        const ink = row[from]!;
        let to = from + 1;
        while (to < row.length && row[to] === ink) to += 1;
        if (ink !== null) this.box(x + from * size, y + down * size, (to - from) * size, size, ink);
        from = to;
      }
    });
  }

  /**
   * Puts ink over what is there. `cover` has for each pixel of a box by how
   * much the ink to the right of it changes there (see letters.ts). Where
   * a pixel is covered in part, whatever is under it shows through.
   *
   * It is written out plainly, as all that runs for every pixel: see
   * letters.ts.
   */
  stain(cover: Float32Array, x: number, y: number, wide: number, high: number, ink: Ink): void {
    const { pixels } = this;
    const full = this.number(ink);
    let shades = this.#shades.get(ink);
    if (!shades) this.#shades.set(ink, shades = []);
    const from = x < 0 ? -x : 0;
    const to = x + wide > this.wide ? this.wide - x : wide;
    const end = y + high > this.high ? this.high - y : high;
    if (from >= to || end <= 0) return;
    this.#differ(Math.max(0, y), y + end, x + from, x + to);
    for (let row = y < 0 ? -y : 0; row < end; row += 1) {
      const line = row * wide;
      const place = (y + row) * this.wide + x;
      let sum = 0;
      for (let column = 0; column < to; column += 1) {
        const change = cover[line + column]!;
        // Inside a letter and outside of it nothing changes for a while.
        if (change !== 0) sum += change;
        else if (sum < 0.001 && sum > -0.001) continue;
        const part = sum < 0 ? -sum : sum;
        const level = part >= 1 ? LEVELS : (part * LEVELS + 0.5) | 0;
        if (level === 0 || column < from) continue;
        if (level === LEVELS) { pixels[place + column] = full; continue; }
        const key = pixels[place + column]! * LEVELS + level;
        let shade = shades[key];
        if (shade === undefined) shade = shades[key] = this.number(blend(this.colors[pixels[place + column]!]!, ink, level / LEVELS));
        pixels[place + column] = shade;
      }
    }
  }
}

/** How finely the edge of a letter is shaded. */
const LEVELS = 7;

/** A color on its way to another. */
export function blend(from: Ink, to: Ink, part: number): Ink {
  const mix = (shift: number) => Math.round(((from >> shift) & 255) + (((to >> shift) & 255) - ((from >> shift) & 255)) * part) << shift;
  return mix(16) | mix(8) | mix(0);
}

/** "#rrggbb". */
export const ink = (hex: string): Ink => Number.parseInt(hex.slice(1), 16);

const apart = (a: Ink, b: Ink): number => [16, 8, 0].reduce((sum, shift) => sum + (((a >> shift) & 255) - ((b >> shift) & 255)) ** 2, 0);
