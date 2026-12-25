// A picture turned into pixel art: a few large squares in a few colors,
// with a dark rim. It is how an emoji, which every phone draws in its own
// glossy way, becomes a picture in the style of the cats.

export interface PixelArt {
  /** Squares along a side, the rim included. */
  size: number;
  /** One path for each color, in squares. */
  shapes: [color: string, path: string][];
}

type Color = [red: number, green: number, blue: number];

/** Squares along a side of the picture itself; the rim adds one on each side. */
export const CELLS = 14;
/** A square is in the picture when this much of it is covered. */
const COVERED = 0.42;
const far = (a: Color, b: Color) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * `rgba` is a square picture of `side` pixels, four bytes a pixel, on
 * nothing: where it is see-through, there is no picture. Whatever is in it
 * is fitted into the squares, however much room it left around itself.
 * Null when there is nothing in it, or only black: a phone that cannot
 * draw an emoji writes its letters instead, and letters make no picture.
 */
export function pixelArt(rgba: ArrayLike<number>, side: number, cells = CELLS, colors = 6): PixelArt | null {
  // What the picture takes up.
  let [left, top, right, bottom] = [side, side, -1, -1];
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      if (rgba[(y * side + x) * 4 + 3]! <= 24) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  const [wide, high] = [right - left + 1, bottom - top + 1];
  const span = Math.max(wide, high);
  const [fromX, fromY, step] = [left - (span - wide) / 2, top - (span - high) / 2, span / cells];

  // Each square has the color of what it covers, if that is enough of it.
  const grid: (Color | null)[][] = [];
  let colorful = false;
  for (let row = 0; row < cells; row += 1) {
    const line: (Color | null)[] = [];
    for (let column = 0; column < cells; column += 1) {
      let [red, green, blue, solid, count] = [0, 0, 0, 0, 0];
      const [x0, x1, y0, y1] = [Math.floor(fromX + column * step), Math.ceil(fromX + (column + 1) * step), Math.floor(fromY + row * step), Math.ceil(fromY + (row + 1) * step)];
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          count += 1;
          if (x < 0 || y < 0 || x >= side || y >= side) continue;
          const at = (y * side + x) * 4;
          const alpha = rgba[at + 3]! / 255;
          red += rgba[at]! * alpha;
          green += rgba[at + 1]! * alpha;
          blue += rgba[at + 2]! * alpha;
          solid += alpha;
        }
      }
      if (count === 0 || solid / count < COVERED) { line.push(null); continue; }
      const color: Color = [red / solid, green / solid, blue / solid];
      if (Math.max(...color) > 70) colorful = true;
      // A little more color than the picture had: few squares must say a lot.
      const grey = (color[0] + color[1] + color[2]) / 3;
      line.push(color.map((part) => Math.max(0, Math.min(255, grey + (part - grey) * 1.15))) as Color);
    }
    grid.push(line);
  }
  const filled = grid.flat().filter((color): color is Color => color !== null);
  if (filled.length === 0 || !colorful) return null;

  // A handful of colors for all of it: the ones furthest apart to begin with, then each the middle of the squares nearest to it.
  let palette: Color[] = [filled[0]!];
  while (palette.length < Math.min(colors, filled.length)) {
    let [next, most] = [filled[0]!, -1];
    for (const color of filled) {
      const near = Math.min(...palette.map((known) => far(known, color)));
      if (near > most) { most = near; next = color; }
    }
    if (most <= 0) break;
    palette.push(next);
  }
  const nearestOf = (color: Color) => palette.reduce((best, known, i) => (far(known, color) < far(palette[best]!, color) ? i : best), 0);
  for (let round = 0; round < 6; round += 1) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    for (const color of filled) {
      const sum = sums[nearestOf(color)]!;
      sum[0]! += color[0]; sum[1]! += color[1]; sum[2]! += color[2]; sum[3]! += 1;
    }
    palette = palette.map((known, i) => (sums[i]![3]! > 0 ? [sums[i]![0]! / sums[i]![3]!, sums[i]![1]! / sums[i]![3]!, sums[i]![2]! / sums[i]![3]!] : known));
  }
  return rimmed(grid.map((line) => line.map((color) => (color ? palette[nearestOf(color)]! : null))));
}

/**
 * A picture drawn by hand, a letter a square: rows of letters, a dot where
 * there is nothing, and the color of each letter as `#rrggbb`. It gets the
 * same dark rim as a picture made of an emoji, so in a list the two are of
 * one kind. For the few emoji whose thin lines don't survive being made
 * into squares.
 */
export function handDrawn(rows: readonly string[], colors: Readonly<Record<string, string>>): PixelArt {
  const color = (letter: string): Color | null => {
    const hex = colors[letter];
    return hex ? [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] : null;
  };
  const cells = Math.max(rows.length, ...rows.map((row) => row.length));
  return rimmed(Array.from({ length: cells }, (_, row) => Array.from({ length: cells }, (_, column) => color(rows[row]?.[column] ?? "."))));
}

/** The squares of a picture, each of its final color, with a rim around them: one square in from every edge, and the rim in the dark of whatever it lies against. */
function rimmed(grid: readonly (readonly (Color | null)[])[]): PixelArt {
  const cells = grid.length;
  const paint = (color: Color, dark = 1) => `rgb(${color.map((part) => Math.round(part * dark)).join(",")})`;
  const size = cells + 2;
  const squares: (string | null)[][] = Array.from({ length: size }, () => new Array<string | null>(size).fill(null));
  grid.forEach((line, row) => line.forEach((color, column) => { if (color) squares[row + 1]![column + 1] = paint(color); }));
  const at = (row: number, column: number) => (row < 0 || column < 0 || row >= cells || column >= cells ? null : grid[row]![column]!);
  for (let row = -1; row <= cells; row += 1) {
    for (let column = -1; column <= cells; column += 1) {
      if (at(row, column)) continue;
      const beside = at(row, column - 1) ?? at(row, column + 1) ?? at(row - 1, column) ?? at(row + 1, column);
      if (beside) squares[row + 1]![column + 1] = paint(beside, 0.42);
    }
  }

  // Squares of one color next to each other in a row are one stroke.
  const paths = new Map<string, string>();
  squares.forEach((line, row) => {
    for (let column = 0; column < size; column += 1) {
      const color = line[column];
      if (!color) continue;
      let run = 1;
      while (column + run < size && line[column + run] === color) run += 1;
      paths.set(color, `${paths.get(color) ?? ""}M${column} ${row}h${run}v1h-${run}z`);
      column += run - 1;
    }
  });
  return { size, shapes: [...paths] };
}
