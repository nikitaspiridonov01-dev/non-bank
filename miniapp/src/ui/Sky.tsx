import type { CSSProperties } from "react";
import "./sky.css";

export const CLOUDS = [
  "M3 0h4v1h-4zM1 1h9v1h-9zM0 2h12v1h-12z",
  "M2 0h3v1h-3zM7 0h4v1h-4zM1 1h12v1h-12zM0 2h15v1h-15z",
];

/** Pixel clouds by day, stars and a moon by night. A star is so many hundredths of the sky from its left and from its top. */
export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <svg className="cloud one" viewBox="0 0 12 3" width="84"><path d={CLOUDS[0]} /></svg>
      <svg className="cloud two" viewBox="0 0 15 3" width="75"><path d={CLOUDS[1]} /></svg>
      <svg className="cloud three" viewBox="0 0 12 3" width="48"><path d={CLOUDS[0]} /></svg>
      <svg className="moon" viewBox="0 0 8 8" width="40" shapeRendering="crispEdges">
        <path d="M2 0h4v1h-4zM1 1h6v1h-6zM0 2h8v4h-8zM1 6h6v1h-6zM2 7h4v1h-4z" />
        <path className="crater" d="M5 2h1v1h-1zM2 4h2v1h-2zM5 5h1v1h-1z" />
      </svg>
      {[[12, 18], [31, 9], [48, 30], [63, 14], [22, 44], [80, 48], [91, 26], [7, 62]].map(([x, y], i) => (
        <i key={i} style={{ "--x": x, "--y": y, animationDelay: `${i * -0.7}s` } as CSSProperties} />
      ))}
    </div>
  );
}
