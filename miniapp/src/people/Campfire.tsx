import { FIRE_COLORS, FIRE_SIZE, FLAMES, LOGS, LOGS_AT } from "@nonbank/core";
import { memo } from "react";
import "./campfire.css";

function paths(rows: readonly string[], top = 0): React.ReactNode {
  const by = new Map<string, string>();
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter !== ".") by.set(letter, `${by.get(letter) ?? ""}M${x} ${y + top}h1v1h-1z`);
  }));
  return [...by].map(([letter, d]) => <path key={letter} fill={FIRE_COLORS[letter]} d={d} />);
}
const [WOOD, FIRE] = [paths(LOGS, LOGS_AT), FLAMES.map((rows) => paths(rows))];

/** A fire to sit around. Now and then a spark goes up from it. It is as tall as it is wide; sizes in fifteens keep its squares whole. */
export const Campfire = memo(function Campfire() {
  return (
    <span className="campfire" aria-hidden="true">
      <svg viewBox={`0 0 ${FIRE_SIZE} ${FIRE_SIZE}`} shapeRendering="crispEdges">
        {WOOD}
        {FIRE.map((flame, i) => <g key={i}>{flame}</g>)}
      </svg>
      <i /><i /><i />
    </span>
  );
});
