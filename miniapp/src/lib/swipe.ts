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

/** How dark what lies under is, from where it stands. */
export function dim(at: number): number {
  return at < 0 ? Math.min(1, -at / ASIDE) * 0.12 : 0;
}

/**
 * The same for a step under the next one of a run: how far aside it waits,
 * and how much of the page's own colour lies over it. It gets pale, not
 * dark. One that waits all aside, next to the step after it and not under
 * it, stays as it is.
 */
export const STEP_ASIDE = 26;
export function pale(at: number, covered: number): number {
  return at < 0 && covered >= -STEP_ASIDE ? Math.min(1, -at / STEP_ASIDE) * 0.6 : 0;
}

/** How far a finger goes on a sheet before it is clear where to: short of the ten pixels after which the phone would scroll what is under it. */
export const PULL_SLOP = 4;
/** And how far it may slip on a button and still press it. */
export const TAP_SLOP = 10;

/** Whether a finger that has moved by (dx, dy) pulls a sheet down. */
export function pulls(dx: number, dy: number): "wait" | "pull" | "other" {
  if (Math.hypot(dx, dy) < PULL_SLOP) return "wait";
  return dy > Math.abs(dx) ? "pull" : "other";
}

/**
 * Whether a sheet of that height goes away when it is let go `by` pixels
 * lower: it does when it would come to rest a third of it down, going on by
 * itself from there. So a slow finger has to pull it far, and a quick one
 * hardly at all. A finger on its way up again has changed its mind.
 */
export function dismissed(by: number, velocity: number, tall: number): boolean {
  if (velocity < -150 || by < 12) return false;
  return by + velocity * 0.2 > Math.min(120, tall / 3);
}

/** The way what a finger has thrown goes on: off at once, and slower and slower to its place. The way a sheet of the phone itself moves. */
export const THROWN_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/**
 * In how many milliseconds what was let go at `velocity` is where it goes,
 * `far` pixels on: it goes on as fast as the finger did, and doesn't slow
 * down in the moment it is let go. The curve it goes by sets off two and a
 * quarter times as fast as it goes on the whole.
 */
export function thrownMs(far: number, velocity: number): number {
  return Math.round(Math.max(200, Math.min(340, (2250 * Math.abs(far)) / Math.max(1, Math.abs(velocity)))));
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
