// What has just left a list is drawn a moment longer, and what has just
// come to it is marked as new for a moment: time for either to be seen
// going or coming. Here is what is remembered for that, without a clock of
// its own.

export interface Lingering {
  id: string;
  /** `new` while it is seen coming, `leaving` while it is seen going. */
  state: "there" | "new" | "leaving";
}

/** What a list is remembered by from one drawing of it to the next. */
export interface Held {
  /** The list as it was last given. */
  seen: readonly string[];
  /** What has come since the list was first drawn, and until when it counts as new. */
  fresh: readonly { id: string; until: number }[];
  /** What has left, where it stood among what was drawn, and until when it is still drawn. */
  gone: readonly { id: string; at: number; until: number }[];
}

/** A list drawn for the first time: all of it is simply there. */
export const held = (ids: readonly string[]): Held => ({ seen: [...ids], fresh: [], gone: [] });

/**
 * The list is given again at the time `now`. What is no longer in it stays
 * drawn for `leave` ms, what was not in it before is new for `stay` ms.
 * Given as it was, the same is returned.
 */
export function moved(was: Held, ids: readonly string[], now: number, stay: number, leave: number): Held {
  if (was.seen.length === ids.length && was.seen.every((id, i) => id === ids[i])) return was;
  const before = drawn(was);
  const left = was.seen.filter((id) => !ids.includes(id)).map((id) => ({ id, at: before.findIndex((one) => one.id === id), until: now + leave }));
  const come = ids.filter((id) => !was.seen.includes(id)).map((id) => ({ id, until: now + stay }));
  return {
    seen: [...ids],
    fresh: [...was.fresh.filter(({ id }) => ids.includes(id)), ...come],
    // What comes back while it is still seen going is there again, not twice.
    gone: [...was.gone.filter(({ id }) => !ids.includes(id)), ...left],
  };
}

/** Without what has had its moment by the time `now`. With nothing to drop, the same is returned. */
export function settled(was: Held, now: number): Held {
  const fresh = was.fresh.filter(({ until }) => until > now);
  const gone = was.gone.filter(({ until }) => until > now);
  return fresh.length === was.fresh.length && gone.length === was.gone.length ? was : { seen: was.seen, fresh, gone };
}

/** When the next of them has had its moment, or null when all is at rest. */
export function nextEnd(of: Held): number | null {
  const ends = [...of.fresh, ...of.gone].map(({ until }) => until);
  return ends.length > 0 ? Math.min(...ends) : null;
}

/** What to draw: the list, with what is leaving put back where it stood. */
export function drawn(of: Held): Lingering[] {
  const all: Lingering[] = of.seen.map((id) => ({ id, state: of.fresh.some((one) => one.id === id) ? "new" : "there" }));
  for (const { id, at } of [...of.gone].sort((a, b) => a.at - b.at)) all.splice(Math.min(Math.max(at, 0), all.length), 0, { id, state: "leaving" });
  return all;
}
