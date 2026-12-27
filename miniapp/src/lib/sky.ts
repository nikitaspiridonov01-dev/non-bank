// The sky over the screen on top, when it is not the app's own: each way of
// sharing a new expense has a sky of its own colour, and what Telegram draws
// over the app is painted to match the one in the middle.

import { Emitter } from "./emitter.ts";

let now: string | null = null;
const changed = new Emitter();

/** Which sky is up: the key of a way of sharing, or null for the app's own. */
export const skyNow = (): string | null => now;
export const onSky = changed.on;

export function setSky(sky: string | null): void {
  if (sky === now) return;
  now = sky;
  changed.emit();
}
