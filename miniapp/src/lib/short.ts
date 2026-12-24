// A short phone gets everything a little smaller: `data-short` on the page
// says it is one, and the styles for it hang on that.
//
// How tall the phone is isn't asked while its keyboard is up. Telegram
// gives the app only the room above the keys then, and a tall phone would
// turn into a short one, with every screen set anew, for as long as
// something is typed.

/** Under Telegram's header about 590 pixels are left on a small phone. */
export const SHORT = 720;

/**
 * The height that counts, after the window changed to `now`. It stays what
 * it was when the window only got lower while something is typed: that is
 * the keyboard. A turned phone is measured anew.
 */
export function standing(before: { width: number; height: number }, now: { width: number; height: number }, typing: boolean): { width: number; height: number } {
  if (typing && now.width === before.width && now.height < before.height) return before;
  return now;
}
