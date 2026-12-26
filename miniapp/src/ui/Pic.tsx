import { memo } from "react";
import { ownPicture } from "../lib/drawn.ts";
import { type PixelArt, pixelArt } from "../lib/pixelart.ts";
import "./pic.css";

/** As large as the phone draws an emoji to be read from: more would only be thrown away again. */
const SIDE = 96;
const FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

const drawn = new Map<string, PixelArt | null>();
let paper: HTMLCanvasElement | null = null;

/**
 * An emoji as the phone draws it, turned into pixel art. Once for each, and
 * null where the phone can't draw it. The few that come out of that as a
 * smudge are drawn by hand instead, the same on every phone.
 */
function art(emoji: string): PixelArt | null {
  const known = drawn.get(emoji);
  if (known !== undefined) return known;
  let made = ownPicture(emoji);
  if (made) {
    drawn.set(emoji, made);
    return made;
  }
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
    // No canvas to draw on, or one that may not be read: the picture is the one that stands for any.
  }
  drawn.set(emoji, made);
  return made;
}

const whole = new Map<string, boolean>();

/**
 * Whether the phone has this emoji as one picture. An emoji newer than the
 * phone comes out as letters, or as the two pictures it is put together
 * from, side by side: neither is offered where one is looked up by a word.
 */
export function drawable(emoji: string): boolean {
  if (art(emoji) === null) return false;
  let one = whole.get(emoji);
  if (one === undefined) {
    // The pen still writes as large as `art` left it.
    const pen = paper?.getContext("2d", { willReadFrequently: true });
    one = !pen || pen.measureText(emoji).width <= pen.measureText("🙂").width * 1.4;
    whole.set(emoji, one);
  }
  return one;
}

/**
 * Makes the pictures of these emoji ahead of time, a few at a moment when
 * nothing else is going on: a long list of them is then there at once when
 * it is opened, and doesn't stutter when it is first scrolled.
 */
export function warm(emojis: readonly string[]): void {
  const left = emojis.filter((emoji) => !drawn.has(emoji)).reverse();
  const some = (idle?: IdleDeadline) => {
    const until = performance.now() + Math.min(idle?.timeRemaining() ?? 8, 8);
    do {
      const next = left.pop();
      if (next !== undefined) art(next);
    } while (left.length > 0 && performance.now() < until);
    if (left.length > 0) soon(some);
  };
  if (left.length > 0) soon(some);
}
/** Some browsers have no word for "when nothing else is going on": a short wait does there. */
const soon = (run: (idle?: IdleDeadline) => void): void => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 500 });
  else window.setTimeout(run, 50);
};

/** What is drawn where the phone has no picture for an emoji, or none that could be read: a tile with a question mark, in squares like the rest. */
const UNKNOWN: PixelArt = {
  size: 14,
  shapes: [
    ["#4d4460", "M4 2h6v1h1v1h1v6h-1v1h-1v1h-6v-1h-1v-1h-1v-6h1v-1h1z"],
    ["#cfc6dc", "M4 3h6v1h1v6h-1v1h-6v-1h-1v-6h1z"],
    ["#4d4460", "M6 5h2v1h-2zM8 6h1v1h-1zM7 7h1v1h-1zM7 9h1v1h-1z"],
  ],
};

/**
 * A picture in the style of the cats, made of the emoji it stands for:
 * large squares, a few colors, a dark rim. Sizes in sixteens keep its
 * squares whole. The emoji itself is never shown as the phone draws it;
 * whoever reads the page instead of looking at it still gets it, unless
 * the picture is `bare`: one that only passes by and says nothing.
 */
export const Pic = memo(function Pic({ emoji, size = 32, bare = false }: { emoji: string; size?: number; bare?: boolean }) {
  return (
    <span className="pic" style={{ width: size, height: size }}>
      <Drawn art={art(emoji) ?? UNKNOWN} size={size} />
      {!bare && <span className="sr">{emoji}</span>}
    </span>
  );
});

/** A picture that is made of squares already, at a size that keeps them whole: what `Pic` sets once it has made one of an emoji. */
export function Drawn({ art, size = 32 }: { art: PixelArt; size?: number }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${art.size} ${art.size}`} shapeRendering="crispEdges" aria-hidden="true">
      {art.shapes.map(([color, path], i) => <path key={i} fill={color} d={path} />)}
    </svg>
  );
}
