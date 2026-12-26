// How many of a thing a line of a receipt is for, as it is written. In a
// file of its own: the screens that show a line need none of the reader
// (see ../../package.json).

/** "2", "1.5", "0.25": no trailing zeros, at most six digits when there is a fraction. */
export function formatQuantity(value: number): string {
  return String(Number.isInteger(value) ? value : Number(value.toPrecision(6)));
}
