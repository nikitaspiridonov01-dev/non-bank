// What is felt under a finger can also be heard: a few moments have a sound
// of their own. The sounds are made on the spot, not kept in files, and the
// part that makes them comes once the app has opened.

import { later } from "./later.ts";

/**
 * - done: something was saved or sent
 * - coin: money changed hands
 * - pop: a category was picked
 * - magic: a receipt was read
 * - drop: something was deleted
 * - tick: something was copied
 */
export type Sound = "done" | "coin" | "pop" | "magic" | "drop" | "tick";

const synth = later(() => import("../sound/synth.ts"), true);
let on = true;

/** The user's switch in Settings. */
export function setSounds(wanted: boolean): void {
  on = wanted;
}

export const sounding = (): boolean => on;

/** Before the part is here there is silence: it comes long before the first thing worth a sound. */
export function sound(name: Sound): void {
  if (on) synth.now()?.play(name);
}
