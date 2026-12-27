import { atRest } from "./frame.ts";
import { sliding } from "./slide.ts";

/** How long one go of it may take, in milliseconds: well under a frame. */
const GO_MS = 7;

/**
 * Does something long a little at a time, at moments when nothing else is
 * going on: `step` is called again and again until it says there is no
 * more. A screen that slides is something going on, although the browser
 * plays that by itself: what comes with it is to be drawn first. On a phone
 * that is busy all the time there is never such a moment: then it takes its
 * go now and again all the same, or there would be no end to it.
 */
export function between(step: () => boolean): void {
  const go = (idle?: IdleDeadline) => {
    if (sliding()) return soon(go);
    const until = performance.now() + (idle && !idle.didTimeout ? Math.min(idle.timeRemaining(), GO_MS) : GO_MS);
    let more = true;
    do more = step(); while (more && performance.now() < until);
    if (more) soon(go);
  };
  soon(go);
}

/** How long news wait for a finger that goes on and on. */
const PATIENCE_MS = 8000;

/**
 * Waits until nothing is being scrolled or swiped. What comes by itself,
 * and not because it was asked for, is shown then: in the middle of a
 * flick it would push what is read out of sight, and make the phone work
 * at the one moment when it has no time to.
 */
export async function rest(): Promise<void> {
  const until = performance.now() + PATIENCE_MS;
  while ((sliding() || !atRest()) && performance.now() < until) await new Promise((look) => setTimeout(look, 50));
}

/** How long a moment when nothing else is going on is waited for. */
const BUSY_MS = 120;

/** Some browsers have no word for "when nothing else is going on": a short wait does there. */
const soon = (go: (idle?: IdleDeadline) => void): void => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: BUSY_MS });
  else window.setTimeout(go, 24);
};
