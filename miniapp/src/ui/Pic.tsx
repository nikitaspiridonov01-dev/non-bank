import { memo } from "react";
import { type PixelArt, pixelArt } from "../lib/pixelart.ts";
import "./pic.css";

/** As large as the phone draws an emoji to be read from: more would only be thrown away again. */
const SIDE = 96;
const FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

const drawn = new Map<string, PixelArt | null>();
let paper: HTMLCanvasElement | null = null;

/** An emoji as the phone draws it, turned into pixel art. Once for each, and null where the phone can't draw it. */
function art(emoji: string): PixelArt | null {
  const known = drawn.get(emoji);
  if (known !== undefined) return known;
  let made: PixelArt | null = null;
  try {
    paper ??= Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
    const pen = paper.getContext("2d", { willReadFrequently: true });
    if (pen) {
      pen.clearRect(0, 0, SIDE, SIDE);
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.font = `${Math.round(SIDE * 0.72)}px ${FONT}`;
      pen.fillText(emoji, SIDE / 2, SIDE / 2);
      made = pixelArt(pen.getImageData(0, 0, SIDE, SIDE).data, SIDE);
    }
  } catch {
    // No canvas to draw on, or one that may not be read: the emoji stays as it is.
  }
  drawn.set(emoji, made);
  return made;
}

/**
 * A picture in the style of the cats, made of the emoji it stands for:
 * large squares, a few colors, a dark rim. Sizes in sixteens keep its
 * squares whole. Whoever reads the page instead of looking at it still
 * gets the emoji.
 */
export const Pic = memo(function Pic({ emoji, size = 32 }: { emoji: string; size?: number }) {
  const made = art(emoji);
  if (!made) return <span className="pic plain" style={{ width: size, height: size, fontSize: Math.round(size * 0.72) }}>{emoji}</span>;
  return (
    <span className="pic" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${made.size} ${made.size}`} shapeRendering="crispEdges" aria-hidden="true">
        {made.shapes.map(([color, path]) => <path key={color} fill={color} d={path} />)}
      </svg>
      <span className="sr">{emoji}</span>
    </span>
  );
});
