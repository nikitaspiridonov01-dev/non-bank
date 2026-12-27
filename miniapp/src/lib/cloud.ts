// A cloud in squares, put together from round puffs.

/** A puff: its middle, and how far it reaches to the sides and up. All in squares. */
export type Puff = readonly [x: number, y: number, wide: number, high: number];

/** Where the light falls on it, its body, what lies right behind another puff, and its foot in the shade. */
export type CloudTone = "light" | "body" | "dim" | "shade";
/** The squares of a cloud by their tone, those of a tone as one path. */
export type CloudArt = Record<CloudTone, string>;
/** What a cloud is made of: so many squares, and in them layers of puffs from the back to the front. */
export interface Puffs {
  wide: number;
  tall: number;
  layers: readonly (readonly Puff[])[];
}

/**
 * What the user's cat stands in under the seesaw: a cloud with room on it
 * for what either side comes to, and smaller puffs that roll before it. The
 * last of them is before the cat as well, which has its paws in it.
 */
export const PERCH: Puffs = {
  wide: 84,
  tall: 20,
  layers: [
    [[8, 14, 7, 5], [18, 9.7, 9, 8], [32, 8.3, 9.5, 8.2], [43, 9, 9, 8], [54, 8.6, 9, 8], [66, 10, 8.5, 7.4], [76, 14, 7, 4.8], [42, 14, 30, 4.6]],
    [[13, 16, 8.5, 4]],
    [[71, 16.2, 8.5, 3.8]],
    [[27, 16.6, 9.5, 3.6]],
    [[57.5, 16.6, 9, 3.6]],
    [[42, 16.2, 9, 3.9]],
  ],
};

/**
 * The puffs of a layer are one body, and only its outline catches the light.
 * Each layer stands before the last, with a light of its own and a little
 * shade behind it: that is what makes them roll, and the cloud round.
 *
 * The foremost layer comes as a piece of its own, for what stands in the
 * cloud to be put between the two.
 */
export function cloudOf({ wide, tall, layers }: Puffs): [behind: CloudArt, before: CloudArt] {
  const has = (layer: number, x: number, y: number) =>
    layers[layer]!.some(([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1);
  const seen = Array.from({ length: tall }, (_, y) => Array.from({ length: wide }, (_, x) => layers.findLastIndex((_, layer) => has(layer, x, y))));
  const at = (x: number, y: number) => seen[y]?.[x] ?? -1;
  const tone = (x: number, y: number): CloudTone => {
    const layer = at(x, y);
    if (y > tall / 2 && at(x, y + 2) < 0) return "shade";
    // The light comes from above, and a little from the left.
    if (!has(layer, x, y - 1) || (!has(layer, x - 1, y) && !has(layer, x - 1, y - 1))) return "light";
    return Math.max(at(x, y + 1), at(x, y + 2), at(x - 1, y), at(x + 1, y)) > layer ? "dim" : "body";
  };
  const arts = [0, 1].map((): CloudArt => ({ light: "", body: "", dim: "", shade: "" })) as [CloudArt, CloudArt];
  seen.forEach((row, y) => {
    let run = 0;
    for (let x = 0; x < wide; x += run) {
      run = 1;
      if (row[x]! < 0) continue;
      const before = row[x] === layers.length - 1;
      const one = tone(x, y);
      while (at(x + run, y) >= 0 && (at(x + run, y) === layers.length - 1) === before && tone(x + run, y) === one) run += 1;
      arts[before ? 1 : 0][one] += `M${x} ${y}h${run}v1h-${run}z`;
    }
  });
  return arts;
}
