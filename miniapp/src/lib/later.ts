// Parts of the app that its first screen can do without come in files of
// their own: the screen of settings, the steps of a split, the reader of
// receipts, the list of coins. A part is fetched when it is first asked for. Those that are likely
// to be needed are also fetched once the app stands and has a moment to
// spare, so that as a rule they are here before anyone asks.

import { useEffect, useState } from "react";

export interface Later<T> {
  /** The part, if it is here. */
  now: () => T | null;
  load: () => Promise<T>;
}

const soonest: Later<unknown>[] = [];

/** `soon` is for what most people get to: it is fetched right after the app has opened, see `bringTheRest`. */
export function later<T>(bring: () => Promise<T>, soon = false): Later<T> {
  let here: T | null = null;
  let coming: Promise<T> | null = null;
  const part: Later<T> = {
    now: () => here,
    load: () => (coming ??= bring().then((got) => (here = got), (error: unknown) => {
      // No luck this time, with no connection perhaps: the next one who asks tries again.
      coming = null;
      throw error;
    })),
  };
  if (soon) soonest.push(part);
  return part;
}

/**
 * How long after something has opened there is time for what it will be
 * asked next: it stands by then, the keyboard is up, and nobody has done
 * anything with it yet.
 */
export const READY_MS = 600;

/** Called once the app is on the screen. What fails now is tried again when it is needed. */
export function bringTheRest(): void {
  for (const part of soonest) void part.load().catch(() => {});
}

/**
 * The part once it is here, null until then; whether fetching it failed, and
 * a way to try once more. `wanted` false asks for nothing.
 */
export function usePart<T>(part: Later<T>, wanted = true): { here: T | null; failed: boolean; again: () => void } {
  const [got, setGot] = useState(part.now);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!wanted || got) return;
    let mounted = true;
    part.load().then((loaded) => { if (mounted) setGot(() => loaded); }, () => { if (mounted) setFailed(true); });
    return () => { mounted = false; };
  }, [part, wanted, got, tries]);
  return { here: wanted ? got : null, failed, again: () => { setFailed(false); setTries((n) => n + 1); } };
}

/** The part once it is here, null until then, for what the screen can do without. */
export const useLater = <T,>(part: Later<T>, wanted = true): T | null => usePart(part, wanted).here;

/** The app is on the screen and has come to rest: about when the parts it can start without are fetched, see App.tsx. */
const RESTED_MS = 700;

/** The same for what the first page can stand without: it isn't asked for before there is a moment to spare. */
export function useAfterwards<T>(part: Later<T>, wanted = true): T | null {
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setRested(true), RESTED_MS);
    return () => clearTimeout(timer);
  }, []);
  return useLater(part, rested && wanted);
}
