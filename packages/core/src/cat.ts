// Pixel cats. An id always gives the same cat: in the app, on the website
// and in the iPhone app, whose generator this repeats number by number.

export const CAT_SIZE = 10;

/** What a pixel belongs to, so a screen can blink the eyes and move the tail. */
export type CatPart = "body" | "eye" | "tail" | "whisker";

export interface CatPixel {
  /** "#rrggbb". */
  color: string;
  part: CatPart;
}

export interface Cat {
  /** Rows of ten, null where the background shows. */
  grid: (CatPixel | null)[][];
  background: string;
  /** Hue of the background, for screens that want it lighter. */
  hue: number;
  /** Fur color, for closed eyes. */
  fur: string;
}

interface Hsl { hue: number; s: number; l: number }

export function pixelCat(id: string, blackAndWhite = false): Cat {
  const { adj, noun, code } = parseId(id);
  const color = (hsl: Hsl) => toHex(blackAndWhite ? grey(hsl) : hsl);

  const fur = hslFrom(adj + code, 50, 92, 40, 70);
  const hue = random(`${code}H`, 360);
  const cFur = color(fur);
  const cFurDark = color({ ...fur, l: blackAndWhite ? Math.max(8, fur.l - 22) : Math.max(15, fur.l - 20) });
  const cEye = color(hslFrom(noun + code, 70, 100, 50, 80));
  const cNose = color(hslFrom(code + adj, 60, 100, 58, 78));
  const cBelly = color(hslFrom(noun + adj, 20, 55, 70, 90));
  const cAccent = color(hslFrom(code + noun + adj, 60, 100, 45, 72));

  const hasCollar = random(`${adj}collar`, 3) !== 0;
  const hasSpot = random(adj + noun + code, 2) === 0;
  const tailOnTheRight = random(`${noun}${code}tail`, 2) === 0;
  const eyeShape = random(`${noun}${code}shape`, 3);
  const longWhiskers = random(`${code}wsk`, 2) === 1;
  const earTip = random(`${adj}ear`, 3);

  const grid: (CatPixel | null)[][] = Array.from({ length: CAT_SIZE }, () => new Array<CatPixel | null>(CAT_SIZE).fill(null));
  const put = (row: number, columns: readonly number[], fill: string, part: CatPart = "body") => {
    for (const column of columns) grid[row]![column] = { color: fill, part };
  };
  const torso = [2, 3, 4, 5, 6, 7];

  // Ears, head, eyes.
  put(0, [2, 3, 6, 7], cFur);
  put(1, [3, 6], cFur);
  put(1, [2, 7], earTip === 2 ? cAccent : earTip === 1 ? cFurDark : cFur);
  for (const row of [2, 3, 4]) put(row, torso, cFur);
  put(3, [3, 6], eyeShape === 1 ? cFurDark : cEye, "eye");
  if (eyeShape === 2) put(3, [2, 7], cEye, "eye");
  if (hasSpot) put(2, [4], cFurDark);
  put(4, [4, 5], cNose);

  // Body, belly, collar, paws.
  for (const row of [5, 6, 7]) put(row, torso, cFur);
  put(6, [4, 5], cBelly);
  put(7, [3, 4, 5, 6], cBelly);
  if (hasCollar) put(5, torso, cAccent);
  put(8, [3, 4, 5, 6], cFur);

  const tail = tailOnTheRight ? [8, 8, 9, 9] : [1, 1, 0, 0];
  put(6, [tail[0]!], cFur, "tail");
  put(7, [tail[1]!, tail[2]!], cFur, "tail");
  put(8, [tail[3]!], cFur, "tail");

  put(4, longWhiskers ? [0, 1, 8, 9] : [1, 8], cFurDark, "whisker");

  const background = { hue, s: blackAndWhite ? 18 : 18 + random(`${code}S`, 18), l: 10 + random(`${code}L`, 10) };
  return { grid, background: color(background), hue, fur: cFur };
}

/** Ids of the iPhone app are "amber-lynx-7K2D"; any other id is one seed for everything. */
function parseId(id: string): { adj: string; noun: string; code: string } {
  const trimmed = id.trim();
  const parts = trimmed.split("-");
  if (parts.length < 3) return { adj: trimmed, noun: trimmed, code: trimmed };
  return { adj: parts.slice(0, -2).join("-"), noun: parts.at(-2)!, code: parts.at(-1)! };
}

/** djb2 in 32-bit arithmetic with overflow, over code points, without the sign. */
function random(seed: string, max: number): number {
  let hash = 5381;
  for (const char of seed) hash = (Math.imul(31, hash) + char.codePointAt(0)!) | 0;
  return Math.abs(hash) % max;
}

function hslFrom(seed: string, sMin: number, sMax: number, lMin: number, lMax: number): Hsl {
  return {
    hue: random(`${seed}H`, 360),
    s: sMin + random(`${seed}S`, sMax - sMin),
    l: lMin + random(`${seed}L`, lMax - lMin),
  };
}

function grey({ hue, l }: Hsl): Hsl {
  const warmth = Math.sin((hue / 360) * Math.PI * 2) * 6;
  return { hue: 0, s: 0, l: Math.round(Math.min(95, Math.max(8, l + warmth))) };
}

function toHex({ hue, s, l }: Hsl): string {
  const light = l / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * (s / 100);
  const sector = hue / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  const [r, g, b] = [
    [chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma], [chroma, 0, x],
  ][Math.floor(sector) % 6]!;
  const low = light - chroma / 2;
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v! + low)) * 255).toString(16).padStart(2, "0")).join("")}`;
}
