// Repeat rules for reminders and recurring expenses. All times are local to
// the device that evaluates them: "9:00 every Monday" stays 9:00 across a
// daylight-saving change. The server never evaluates a rule, it only gets
// the moments worked out here (see `upcoming`).

/** `days` of a week: 1 = Monday … 7 = Sunday. `time` is "HH:MM". */
export type RepeatRule =
  | { every: "day"; time: string }
  | { every: "week"; days: readonly number[]; time: string }
  | { every: "month"; days: readonly number[]; time: string }
  | { every: "year"; month: number; day: number; time: string };

export function isRepeatRule(value: unknown): value is RepeatRule {
  if (typeof value !== "object" || value === null) return false;
  const rule = value as Record<string, unknown>;
  if (typeof rule.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time)) return false;
  const int = (n: unknown, min: number, max: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
  const list = (days: unknown, max: number) =>
    Array.isArray(days) && days.length > 0 && days.every((d) => int(d, 1, max));
  switch (rule.every) {
    case "day": return true;
    case "week": return list(rule.days, 7);
    case "month": return list(rule.days, 31);
    case "year": return int(rule.month, 1, 12) && int(rule.day, 1, 31);
    default: return false;
  }
}

/** The first moment of the rule strictly after `after`. */
export function nextOccurrence(rule: RepeatRule, after: Date): Date {
  // Nothing comes after a date that is none: looking for it would never end.
  if (Number.isNaN(after.getTime())) throw new RangeError("nextOccurrence: not a date");
  const [hour, minute] = rule.time.split(":").map(Number) as [number, number];
  const at = (year: number, month: number, day: number) => new Date(year, month, day, hour, minute, 0, 0);
  const y = after.getFullYear();
  const m = after.getMonth();
  const d = after.getDate();

  switch (rule.every) {
    case "day": {
      const today = at(y, m, d);
      return today > after ? today : at(y, m, d + 1);
    }
    case "week": {
      for (let offset = 0; offset <= 7; offset++) {
        const candidate = at(y, m, d + offset);
        const weekday = ((candidate.getDay() + 6) % 7) + 1;
        if (rule.days.includes(weekday) && candidate > after) return candidate;
      }
      return at(y, m, d + 7);
    }
    case "month": {
      const days = [...rule.days].sort((a, b) => a - b);
      for (let offset = 0; ; offset++) {
        for (const day of days) {
          const candidate = at(y, m + offset, Math.min(day, daysInMonth(y, m + offset)));
          if (candidate > after) return candidate;
        }
      }
    }
    case "year": {
      for (let offset = 0; ; offset++) {
        const month = rule.month - 1;
        const candidate = at(y + offset, month, Math.min(rule.day, daysInMonth(y + offset, month)));
        if (candidate > after) return candidate;
      }
    }
  }
}

/** The 31st is the last day in a shorter month, so a monthly bill never skips one. */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** The next `count` moments after `after`. */
export function upcoming(rule: RepeatRule, after: Date, count: number): Date[] {
  const out: Date[] = [];
  let cursor = after;
  while (out.length < count) {
    cursor = nextOccurrence(rule, cursor);
    out.push(cursor);
  }
  return out;
}

/** How many moments are sent ahead: enough for the gaps between two visits of the app. */
const AHEAD = { day: 45, week: 20, month: 18, year: 3 } as const;

/**
 * The moments of a rule after `after` that the server is given, in unix
 * seconds. Local times become moments here, on the user's device, because
 * the server doesn't know the time zone. The list is renewed whenever the
 * app is opened; if it never is, what the server does about them stops by
 * itself.
 */
export function ahead(rule: RepeatRule, after: Date): number[] {
  return upcoming(rule, after, AHEAD[rule.every]).map((date) => Math.floor(date.getTime() / 1000));
}

/**
 * Moments that came due since `after`, up to and including `until`: the
 * expenses to add when the app is opened after a while. At most `limit`
 * (the latest ones), so a daily rule left alone for years can't flood the
 * list.
 */
export function elapsed(rule: RepeatRule, after: Date, until: Date, limit = 400): Date[] {
  const out: Date[] = [];
  let cursor = nextOccurrence(rule, after);
  while (cursor <= until) {
    out.push(cursor);
    if (out.length > limit) out.shift();
    cursor = nextOccurrence(rule, cursor);
  }
  return out;
}
