// A cloud in squares, put together from round puffs.

/** A puff: its middle, and how far it reaches to the sides and up. All in squares. */
export type Puff = readonly [x: number, y: number, wide: number, high: number];

/** What a cloud is made of: so many squares, and the puffs in them. Its foot is flat, where the squares end. */
export interface Puffs {
  wide: number;
  tall: number;
  body: readonly Puff[];
  /** Where the shade at its foot begins. */
  shade: readonly Puff[];
  /** The puff of that shade which rolls before whatever stands in the cloud. */
  before: Puff;
}

/** The squares of a cloud, those of a tone as one path: the light along its top, its body, the shade, and the puff before what stands in it. */
export type CloudArt = Record<"light" | "body" | "shade" | "before", string>;

/**
 * What the user's cat stands in under the seesaw. What either side comes to
 * is written on it, to be read: so the cloud is of one tone wherever words
 * can be, as far as the longest sum goes, with nothing drawn in it. It is
 * lit only along its top and in the shade only under the words.
 */
export const PERCH: Puffs = {
  wide: 84,
  tall: 18,
  body: [[18.5, 9.2, 12.5, 7.8], [32, 7.2, 11.5, 7], [44, 8, 10, 7.2], [56, 8.2, 11.5, 7.4], [66.5, 9.2, 12, 8], [8.5, 13.8, 7.5, 5], [75.5, 14, 7.5, 4.8], [42, 13, 39, 7]],
  shade: [[22, 19.4, 17, 6], [63, 19.6, 17, 6]],
  before: [42, 17.4, 10, 5.8],
};

export function cloudOf({ wide, tall, body, shade, before }: Puffs): CloudArt {
  const within = (puffs: readonly Puff[], x: number, y: number) =>
    puffs.some(([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1);
  const tone = (x: number, y: number): keyof CloudArt | null => {
    if (x === wide || !within(body, x, y)) return null;
    if (within([before], x, y)) return "before";
    if (within(shade, x, y)) return "shade";
    return within(body, x, y - 1) ? "body" : "light";
  };
  const art: CloudArt = { light: "", body: "", shade: "", before: "" };
  for (let y = 0; y < tall; y += 1) {
    let from = 0;
    for (let x = 1; x <= wide; x += 1) {
      const was = tone(from, y);
      if (tone(x, y) === was) continue;
      if (was) art[was] += `M${from} ${y}h${x - from}v1h-${x - from}z`;
      from = x;
    }
  }
  return art;
}
