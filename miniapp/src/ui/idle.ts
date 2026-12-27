import { sliding } from "./slide.ts";

/** How long one go of it may take, in milliseconds: well under a frame. */
const GO_MS = 7;

/**
 * Does something long a little at a time, at moments when nothing else is
 * going on: `step` is called again and again until it says there is no
 * more. A screen that slides is something going on, although the browser
 * plays that by itself: what comes with it is to be drawn first.
 */
export function between(step: () => boolean): void {
  const go = (idle?: IdleDeadline) => {
    if (sliding()) return soon(go);
    const until = performance.now() + Math.min(idle?.timeRemaining() ?? GO_MS, GO_MS);
    let more = true;
    do more = step(); while (more && performance.now() < until);
    if (more) soon(go);
  };
  soon(go);
}

/** Some browsers have no word for "when nothing else is going on": a short wait does there. */
const soon = (go: (idle?: IdleDeadline) => void): void => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: 400 });
  else window.setTimeout(go, 24);
};
