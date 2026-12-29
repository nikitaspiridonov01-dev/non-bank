import { memo, useEffect, useState } from "react";
import { type PixelArt, ownPicture, pixelArt } from "@nonbank/core";
import { between } from "./idle.ts";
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
 *
 * Undefined when nothing at all came out. An iPhone has been seen to do that
 * just after the app was opened: it took what was to be drawn, and handed
 * back an empty sheet. That says nothing of the emoji, so it isn't
 * remembered: whoever asks next has it drawn once more.
 */
function art(emoji: string): PixelArt | null | undefined {
  let made = drawn.get(emoji);
  if (made === undefined) {
    made = ownPicture(emoji) ?? painted(emoji);
    if (made !== undefined) drawn.set(emoji, made);
  }
  return made;
}

/** When nothing came out last, and for how long nothing else is drawn then: a page has dozens of these pictures. */
let emptyAt = -Infinity;
const EMPTY_MS = 40;

function painted(emoji: string): PixelArt | null | undefined {
  if (performance.now() - emptyAt < EMPTY_MS) return undefined;
  try {
    paper ??= Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
    const pen = paper.getContext("2d", { willReadFrequently: true })!;
    pen.clearRect(0, 0, SIDE, SIDE);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.font = `${Math.round(SIDE * 0.72)}px ${FONT}`;
    pen.fillText(emoji, SIDE / 2, SIDE / 2);
    const { data } = pen.getImageData(0, 0, SIDE, SIDE);
    const made = pixelArt(data, SIDE);
    // Letters in black are the phone's way to say that it has no such picture. Something is on the sheet then.
    if (made || data.some((one) => one > 0)) return made;
  } catch {
    // No canvas to draw on, or one that may not be read.
  }
  // The next one is drawn on a new sheet, should something be wrong with this one.
  paper = null;
  emptyAt = performance.now();
  return undefined;
}

/** What came out empty is asked for again after so many milliseconds: soon at first, and from then on now and then for as long as somebody waits for it. */
const AGAIN_MS = [60, 150, 300, 600, 1200, 2400, 4800];
const waiting = new Map<(made: PixelArt | null) => void, string>();
let [timer, times] = [0, 0];

function again(): void {
  if (timer !== 0 || waiting.size === 0) return;
  const last = times >= AGAIN_MS.length - 1;
  timer = window.setTimeout(() => {
    timer = 0;
    times = last ? times : times + 1;
    for (const [tell, emoji] of [...waiting]) {
      const made = art(emoji);
      if (made !== undefined) waiting.delete(tell);
      if (made !== undefined || last) tell(made ?? null);
    }
    if (waiting.size === 0) times = 0;
    again();
  }, AGAIN_MS[times]);
}

/** The place of a picture the phone hasn't come up with yet: empty at first, and a tile with a question mark if it has none, or takes too long. */
function Awaited({ emoji, size }: { emoji: string; size: number }) {
  const [made, setMade] = useState(() => drawn.get(emoji));
  useEffect(() => {
    if (drawn.has(emoji)) return setMade(drawn.get(emoji));
    waiting.set(setMade, emoji);
    again();
    return () => { waiting.delete(setMade); };
  }, [emoji]);
  return made === undefined ? null : <Drawn art={made ?? UNKNOWN} size={size} />;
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
    if (!pen) return true;
    one = pen.measureText(emoji).width <= pen.measureText("🙂").width * 1.4;
    whole.set(emoji, one);
  }
  return one;
}

/**
 * Makes the pictures of these emoji ahead of time, a few at a moment when
 * nothing else is going on: a long list of them is then there at once when
 * it is opened, and doesn't stutter when it is first scrolled.
 */
export function warm(emojis: readonly string[], again = true): void {
  const left = emojis.filter((emoji) => !drawn.has(emoji)).reverse();
  if (left.length === 0) return;
  const empty: string[] = [];
  between(() => {
    const next = left.pop();
    if (next !== undefined && art(next) === undefined) empty.push(next);
    if (left.length > 0) return true;
    // What came out empty has one more go at a better moment. After that it is drawn when it is needed.
    if (again && empty.length > 0) setTimeout(warm, WARM_AGAIN_MS, empty, false);
    return false;
  });
}
const WARM_AGAIN_MS = 3000;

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
  const made = art(emoji);
  return (
    <span className="pic" style={{ width: size, height: size }}>
      {made ? <Drawn art={made} size={size} /> : <Awaited key={emoji} emoji={emoji} size={size} />}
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
