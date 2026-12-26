// What the user called their expenses before, to be picked again instead
// of typed again: "Lidl" every week, "Taxi home" every Friday. A name that
// is picked comes with the kind it was filed under the last time, which is
// lib/guess.ts's doing: here it is only shown, as the picture on the name.

import { type Filed, titleKey } from "./guess.ts";

export interface Named {
  /** As it was written the last time. */
  title: string;
  /** What it is called by, however it was typed: see `titleKey`. */
  key: string;
  /** The picture of what it was filed under the last time it was filed under anything. None while it never was. */
  emoji: string;
}

/** A use of a name counts for less the longer ago it was: for a half after this long, in seconds. */
const HALF = 30 * 86400;

/**
 * The names there were, the ones used often and lately first. A name used
 * once last week stands before one used twice last year, and after one
 * used every week. `pictures` are the categories there are, each with its
 * picture, as in lib/guess.ts: what was filed under none of them, or under
 * "general", which nobody chose, has no picture to show.
 */
export function namedBefore(past: Iterable<Filed>, pictures: ReadonlyMap<string, string>, now: number, most = 40): Named[] {
  const names = new Map<string, { last: Filed; filed: Filed | null; weight: number }>();
  for (const filed of past) {
    const key = titleKey(filed.title);
    if (!key) continue;
    const weight = 1 / (1 + Math.max(0, now - filed.date) / HALF);
    const kept = filed.category !== "general" && pictures.has(filed.category);
    const name = names.get(key);
    if (!name) {
      names.set(key, { last: filed, filed: kept ? filed : null, weight });
      continue;
    }
    name.weight += weight;
    if (filed.date > name.last.date) name.last = filed;
    if (kept && (!name.filed || filed.date > name.filed.date)) name.filed = filed;
  }
  return [...names]
    .sort(([a, one], [b, other]) => other.weight - one.weight || other.last.date - one.last.date || (a < b ? -1 : 1))
    .slice(0, most)
    .map(([key, { last, filed }]) => ({ title: last.title.trim(), key, emoji: filed ? (filed.emoji ?? pictures.get(filed.category) ?? "") : "" }));
}

/**
 * Those of them that what is typed so far may be the beginning of: one of
 * the name's words starts the way the typed text does. Nothing typed yet
 * is the beginning of any of them. A name that is typed in full already is
 * not offered again, and neither is anything once what is typed has no
 * letter in it.
 */
export function namesFor(names: readonly Named[], typed: string, most = 6): Named[] {
  const key = titleKey(typed);
  if (!key) return typed.trim() ? [] : names.slice(0, most);
  return names.filter((name) => name.key !== key && ` ${name.key}`.includes(` ${key}`)).slice(0, most);
}
