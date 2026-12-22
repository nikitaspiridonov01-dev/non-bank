import type { SplitMode } from "./split.ts";
import { compareIds } from "./split.ts";

const DAY = 86_400;
const WINDOW = 30 * DAY;
const FRESH = 7 * DAY;
const EXPIRY = 60 * DAY;

/** What the shortcuts need to know about a past split. Times in unix seconds. */
export interface PastSplit {
  mode: SplitMode;
  /** Everyone with a share, in the order they were picked. */
  people: readonly string[];
  date: number;
  /** When it was saved: a split planned ahead counts from then, not from its date. */
  createdAt: number;
}

export interface Setup {
  mode: SplitMode;
  people: readonly string[];
}

/**
 * Shortcuts for a new split: the setups (mode and people) used most in the
 * last 30 days, at most two. The second one stays only while it is in use:
 * twice in 30 days or once in the last week. With nothing in 30 days the
 * latest setup of the last 60 days is offered; older ones are gone.
 *
 * `splits` are the user's own expenses, without paybacks and repeats.
 * `known` is everyone who can still be picked, the user included; setups
 * naming anyone else are skipped first, so they can't take a place that
 * would then stay empty.
 */
export function recentSetups(
  splits: Iterable<PastSplit>,
  known: ReadonlySet<string>,
  now: number,
): Setup[] {
  const tallies = new Map<string, { setup: Setup; uses: number; last: number; key: string }>();
  for (const split of splits) {
    const used = split.date <= now ? split.date : Math.min(split.createdAt, now);
    const age = now - used;
    if (age > EXPIRY || split.people.length < 2 || !split.people.every((id) => known.has(id))) continue;
    const key = `${split.mode}|${[...split.people].sort(compareIds).join(",")}`;
    const tally = tallies.get(key) ?? { setup: split, uses: 0, last: used, key };
    if (age <= WINDOW) tally.uses += 1;
    if (used >= tally.last) {
      tally.last = used;
      tally.setup = split;
    }
    tallies.set(key, tally);
  }
  return [...tallies.values()]
    .sort((a, b) => b.uses - a.uses || b.last - a.last || compareIds(a.key, b.key))
    .slice(0, 2)
    .filter((tally, rank) => rank === 0 || tally.uses >= 2 || now - tally.last <= FRESH)
    .map(({ setup }) => ({ mode: setup.mode, people: [...setup.people] }));
}

/**
 * People for a picker: those you split with most often first, the more
 * recent one on a tie, then everyone else in the order given. `added` are
 * people created a moment ago in the same flow, newest first: they lead.
 */
export function rankPeople<T extends { id: string }>(
  people: readonly T[],
  splits: Iterable<{ people: readonly string[]; date: number }>,
  added: readonly string[] = [],
): T[] {
  const usage = new Map<string, { count: number; last: number }>();
  for (const split of splits) {
    for (const id of new Set(split.people)) {
      const known = usage.get(id);
      usage.set(id, {
        count: (known?.count ?? 0) + 1,
        last: Math.max(known?.last ?? -Infinity, split.date),
      });
    }
  }
  const place = new Map(added.map((id, i) => [id, i] as const));
  return people
    .map((person, index) => ({ person, index }))
    .sort((a, b) => {
      const pa = place.get(a.person.id) ?? Infinity;
      const pb = place.get(b.person.id) ?? Infinity;
      if (pa !== pb) return pa - pb;
      const ua = usage.get(a.person.id);
      const ub = usage.get(b.person.id);
      return (ub?.count ?? 0) - (ua?.count ?? 0) || (ub?.last ?? 0) - (ua?.last ?? 0) || a.index - b.index;
    })
    .map(({ person }) => person);
}
