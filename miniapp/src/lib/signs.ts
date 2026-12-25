// Amounts are set in the app's own typeface, Rubik, and of the signs of
// money it has only a few. A sign it lacks is set by the phone from another
// font: thinner, of another height, in the middle of an amount. Such a
// currency is written by its code instead, as the ones without a sign are.
//
// What the typeface has is read off its files in test/signs.test.ts, which
// fails when this list and the files disagree.

/** The signs of money that Rubik, as the page loads it, has a shape for. */
const SIGNS = "€₪₮₴₸₹₽";

/** The letters it has: all of Latin up to the end of Latin Extended-A, but for Ţ and ţ. */
const lettered = (code: number) => code >= 0x20 && code < 0x180 && code !== 0x7f && !(code >= 0x80 && code < 0xa0) && code !== 0x162 && code !== 0x163;

/** Whether every letter of a currency's sign is one the typeface draws: "€", "zł", "CA$", but not "₫". */
export function drawn(sign: string): boolean {
  return [...sign].every((letter) => SIGNS.includes(letter) || lettered(letter.codePointAt(0)!));
}
