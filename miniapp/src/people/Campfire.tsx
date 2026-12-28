import { memo } from "react";
import "./campfire.css";

/** What it is drawn with: a letter for each colour, a point for nothing. The logs lie under the flame. */
const COLORS: Readonly<Record<string, string>> = { r: "#e2562b", o: "#ff8a2b", y: "#ffc93f", w: "#fff1ae", L: "#a5602f", D: "#6f3a1c", E: "#e6b277" };
const WOOD = [
  ".LL.........LL.",
  ".DLLL.....LLLD.",
  "...DLLLLLLLD...",
  ".LLLLDDDDDLLLL.",
  ".EDDD.....DDDE.",
];
/** The flame, three times: one after the other, it flickers. */
const FLAMES = [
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
];

function paths(rows: readonly string[], top = 0): React.ReactNode {
  const by = new Map<string, string>();
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter !== ".") by.set(letter, `${by.get(letter) ?? ""}M${x} ${y + top}h1v1h-1z`);
  }));
  return [...by].map(([letter, d]) => <path key={letter} fill={COLORS[letter]} d={d} />);
}
const [LOGS, FIRE] = [paths(WOOD, 10), FLAMES.map((rows) => paths(rows))];

/** A fire to sit around. Now and then a spark goes up from it. It is as tall as it is wide; sizes in fifteens keep its squares whole. */
export const Campfire = memo(function Campfire() {
  return (
    <span className="campfire" aria-hidden="true">
      <svg viewBox="0 0 15 15" shapeRendering="crispEdges">
        {LOGS}
        {FIRE.map((flame, i) => <g key={i}>{flame}</g>)}
      </svg>
      <i /><i /><i />
    </span>
  );
});
