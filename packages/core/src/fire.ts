// The fire a group sits around, in squares: on its page (miniapp's
// Campfire.tsx) and on the picture of a link to it (card/group.ts).

/** A letter for each color. */
export const FIRE_COLORS: Readonly<Record<string, string>> = { r: "#e2562b", o: "#ff8a2b", y: "#ffc93f", w: "#fff1ae", L: "#a5602f", D: "#6f3a1c", E: "#e6b277" };
/** Everything is as many squares wide, and as many tall with the logs under the flame, whose first two rows it burns over. */
export const FIRE_SIZE = 15;
export const LOGS_AT = 10;
/** The logs, a point for nothing. */
export const LOGS = [
  ".LL.........LL.",
  ".DLLL.....LLLD.",
  "...DLLLLLLLD...",
  ".LLLLDDDDDLLLL.",
  ".EDDD.....DDDE.",
];
/** The flame, three times: one after the other, it flickers. */
export const FLAMES = [
  [
    "...............",
    ".......r.......",
    ".......rr......",
    "......rrr......",
    ".....rror..r...",
    "...r.roorr.r...",
    "...rrrooorrr...",
    "...rroooyorr...",
    "...rooyyyoor...",
    "...rooyyyyor...",
    "...royywwyor...",
    "....roywwyr....",
  ],
  [
    "...............",
    "...............",
    "......rr.......",
    "......rrr......",
    "...r..roor.....",
    "...rr.roorr....",
    "....rrooorr.r..",
    "...rroyooorrr..",
    "...rooyyooor...",
    "...royyyyoor...",
    "...royywwyor...",
    "....rywwyor....",
  ],
  [
    "...............",
    "...............",
    "...............",
    ".......rr......",
    ".....rrrr......",
    "....rroorr.....",
    "...rroooorr....",
    "...rrooyoorr...",
    "...rooyyyoor...",
    "...rooyyyyor...",
    "...royywwyor...",
    "....roywwyr....",
  ],
] as const;
