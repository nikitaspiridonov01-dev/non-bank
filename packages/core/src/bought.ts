// When something was bought, as its receipt says: the day, and the time where
// one is printed, "2026-12-24" or "2026-12-24T19:42". A receipt names no time
// zone, and is looked at in another country as well as at home: so it is what
// the clock in the shop showed, and no moment. The date of the expense is
// another thing: that one is when it counts, and is the user's to choose.

const BOUGHT = /^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):([0-5]\d))?$/;

/** Whether it is one: the numbers have to make a day there is. */
export function isBought(value: unknown): value is string {
  const [, year, month, day] = (typeof value === "string" && BOUGHT.exec(value)) || [];
  if (!year) return false;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
}

const two = (n: number) => String(n).padStart(2, "0");
/** The day of a moment by the clock of this device, written the same way: "2026-12-24". */
export function localDay(unix: number): string {
  const date = new Date(unix * 1000);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/**
 * The date of an expense that takes it from its receipt, in unix seconds by
 * the clock of this device. A receipt without a time leaves the hour it is
 * now, so that what is added on one day keeps its order. Never later than
 * now, whatever the clock in the shop said: an expense ahead of its time is
 * one that is still to come.
 */
export function dateOfReceipt(bought: string, now: number): number {
  const [, year, month, day, hours, minutes] = BOUGHT.exec(bought)!;
  const date = new Date(now * 1000);
  date.setFullYear(Number(year), Number(month) - 1, Number(day));
  if (hours) date.setHours(Number(hours), Number(minutes), 0, 0);
  return Math.min(Math.floor(date.getTime() / 1000), now);
}
