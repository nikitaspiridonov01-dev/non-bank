// A screen is pulled aside with a finger to go back. Here is what decides
// that a finger means it, and that the screen was let go far enough.

/** How far a finger goes before it is clear where it is going. */
export const SLOP = 10;
/** From the strip at the left edge less is enough: nothing else answers there. */
export const EDGE_SLOP = 4;
/** How far aside what lies under a screen waits, in percent of the width. */
export const ASIDE = 22;

export type Intent = "wait" | "back" | "other";

/**
 * What a finger that has moved by (dx, dy) since it came down is doing.
 * From the edge going right is enough. Anywhere else it has to go clearly
 * sideways, so a list under the finger still scrolls.
 */
export function intent(dx: number, dy: number, fromEdge: boolean): Intent {
  const far = Math.hypot(dx, dy);
  if (far < (fromEdge ? EDGE_SLOP : SLOP)) return "wait";
  if (dx <= 0) return "other";
  return dx > Math.abs(dy) * (fromEdge ? 1 : 1.6) ? "back" : "other";
}

/**
 * Whether a screen let go `offset` pixels aside leaves. It does when it
 * was pulled a third of the way, or flicked to the right. A finger going
 * back to the left as it lets go has changed its mind.
 */
export function leaves(offset: number, velocity: number, width: number): boolean {
  if (velocity < -150) return false;
  if (offset > Math.min(140, width * 0.36)) return true;
  return velocity > 480 && offset > 24;
}

interface Sample { x: number; t: number }
/** Of the samples kept, how long ago the oldest may be, in milliseconds. */
const RECENT = 90;

/** Where the finger was a moment ago: enough to tell how fast it is going. */
export function remember(trail: Sample[], x: number, t: number): void {
  trail.push({ x, t });
  while (trail.length > 2 && t - trail[0]!.t > RECENT) trail.shift();
}

/** Pixels a second over the last moment before the finger left, to the right where the trail is of its x, down where it is of its y. A finger that stopped first has no speed. */
export function speed(trail: readonly Sample[], now: number): number {
  const first = trail[0];
  const last = trail[trail.length - 1];
  if (!first || !last || last === first || now - last.t > RECENT) return 0;
  const time = last.t - first.t;
  return time > 0 ? ((last.x - first.x) / time) * 1000 : 0;
}

/** Where what lies under a screen stands while that screen is `shown` of the way in: 1 is all of it. */
export function aside(shown: number): string {
  return `${-ASIDE * Math.min(1, Math.max(0, shown))}%`;
}

/** How dark what lies under is, from where it stands. */
export function dim(at: string | number): number {
  const percent = typeof at === "number" ? at : parseFloat(at);
  return Number.isFinite(percent) && percent < 0 ? Math.min(1, -percent / ASIDE) * 0.12 : 0;
}

/** How far a finger goes on a row of slides before it is clear that it turns them. */
export const TURN_SLOP = 8;
/** And how far where it came down on the keys: one that types fast slips a little, and that is still a key pressed. */
export const KEY_SLOP = 18;

/** Whether a finger that has moved by (dx, dy) goes sideways enough to turn a slide. */
export function sideways(dx: number, dy: number): boolean {
  return Math.abs(dx) > Math.abs(dy) * 1.2;
}

/** Whether a finger that has moved by (dx, dy) goes down the screen. */
export function downwards(dx: number, dy: number): boolean {
  return dy > Math.abs(dx) * 1.6;
}

/**
 * Whether what is under the heading was pulled down far enough when it is
 * let go `by` pixels lower: a good inch of a thumb, or a flick. A finger on
 * its way up again has changed its mind.
 */
export function pulledDown(by: number, velocity: number): boolean {
  if (velocity < -150) return false;
  return by > DOWN_FAR || (velocity > 420 && by > 18);
}
export const DOWN_FAR = 56;

/** How far what is pulled goes along with the finger: less and less, and never further than `most`. */
export function gives(by: number, most: number): number {
  return most * (1 - Math.exp(-Math.max(0, by) / (most * 3)));
}

/**
 * By how many slides a row moves when it is let go `by` pixels aside: one
 * at most. To the left is the next one (1), to the right the one before
 * (-1). A quarter of the way is enough, or a flick; a finger that went
 * back before it let go has changed its mind.
 */
export function turns(by: number, velocity: number, pitch: number): -1 | 0 | 1 {
  if (by === 0) return 0;
  const back = Math.abs(velocity) > 150 && Math.sign(velocity) !== Math.sign(by);
  const far = Math.abs(by) > pitch * 0.25;
  const flicked = Math.abs(velocity) > 350 && Math.abs(by) > 12;
  if (back || !(far || flicked)) return 0;
  return by < 0 ? 1 : -1;
}

/** Past its first or its last slide a row gives only a little. `low` is where the last slide stands, 0 the first. */
export function held(to: number, low: number): number {
  if (to > 0) return to * 0.3;
  if (to < low) return low + (to - low) * 0.3;
  return to;
}

/** How long a finger rests on the dots of a row of slides before it holds them. One that moves along them holds them at once. */
export const HELD_MS = 220;
/** How far a finger that holds them goes from one slide to the next: as far as the dots stand apart once they have grown under it (`scenes.css`). */
export const DOT_STEP = 24;

/**
 * The slide a finger has got to along the dots: `by` pixels from where it
 * was at the slide `from`, one slide for every step, to the right for the
 * next ones. The finger may go on past either end of the row; `over` is by
 * how much it did, so that its way back begins where it turns around and
 * not where the row ended.
 */
export function along(from: number, by: number, count: number): { at: number; over: number } {
  const to = from + by / DOT_STEP;
  const within = Math.max(0, Math.min(count - 1, to));
  return { at: Math.round(within), over: (to - within) * DOT_STEP };
}
