// The ways to share an expense stand side by side at the top of its
// screen, and a finger turns from one to the next. The one in the middle is
// what the expense is: turning is choosing. Nothing is lost by it: each way
// keeps what it was set up with, and a way that was never set up starts
// with the people who are already in.

import { type SplitLine, type SplitMode, keepPeople, sharedLike } from "@nonbank/core";
import { type Draft, type Typed, type Way, draftWay, involved, isOwn, payingFor } from "./draft.ts";
import type { Weights } from "./weights.ts";

/** What stands side by side: money that came in, then the ways to share what went out. */
export type Slide = "in" | Way;
export const SLIDES: readonly Slide[] = ["in", "own", "equal", "items", "amounts", "for"];

/** Money that came in is nobody else's: it is the user's own. */
export const wayOf = (slide: Slide): Way => (slide === "in" ? "own" : slide);

/** What a way has of its own, next to what every way shares: the title, the amount, the day, the receipt. */
export interface Sharing {
  mode: SplitMode;
  people: readonly string[];
  owed: Typed;
  weights?: Weights | undefined;
  paid: string | Typed;
  /** The lines of the receipt that had owners, as they were then. */
  whose: readonly SplitLine[];
}

/** What the ways the user has set up are made of. A way that isn't here starts from the company so far. */
export type Kept = Readonly<Partial<Record<Way, Sharing>>>;

/** Who is in the expense so far, whatever the way. */
export interface Crowd { people: readonly string[]; paid: string | Typed }

/** An expense with its ways: the one in the middle is in `draft`, the others wait in `kept`. */
export interface Shared { draft: Draft; kept: Kept; crowd: Crowd | null }

export function sharingOf(draft: Draft): Sharing {
  return {
    mode: draft.mode, people: draft.people, owed: draft.owed, weights: draft.weights, paid: draft.paid,
    whose: draft.lines.filter((line) => line.assignees.length > 0),
  };
}

/**
 * The expense shared another way. A line of the receipt gets its owners
 * back only if it is still the line it was: a receipt read anew numbers its
 * lines the same way, and its third line is not the old third line.
 */
export function withSharing(draft: Draft, sharing: Sharing): Draft {
  const { whose, ...own } = sharing;
  const was = new Map(whose.map((line) => [line.id, line]));
  return {
    ...draft, ...own,
    lines: draft.lines.map((line) => {
      const before = was.get(line.id);
      const same = before !== undefined && before.name === line.name && before.amount === line.amount && before.kind === line.kind;
      return sharedLike(line, same ? keepPeople(before, own.people) : { assignees: [] });
    }),
  };
}

/** Whether a way has been told who is in it. Until then it only shows what it would be like. */
export function isSet(draft: Draft): boolean {
  return draft.people.length > 0;
}

/**
 * The company an expense has: everyone with a share and who paid. When one
 * person pays all of it for another, both are the company: shared another
 * way, both have a part. An expense of the user's own has none.
 */
export function crowdOf(draft: Draft, me: string): Crowd | null {
  if (!isSet(draft) || isOwn(draft, me)) return null;
  const pair = draft.mode !== "items" && payingFor(draft) !== null;
  return { people: pair ? involved(draft, me) : draft.people, paid: draft.paid };
}

/**
 * What a way begins with when it was never set up: the company so far,
 * shared its way. Without company it waits to be told who is in it, with
 * nobody: an expense isn't sent to friends who were only guessed.
 */
export function fresh(way: Way, me: string, crowd: Crowd | null): Sharing {
  const bare = { owed: {}, weights: undefined, whose: [] };
  if (way === "own") return { ...bare, mode: "equal", people: [me], paid: me };
  if (way === "for") {
    // One who paid, and one other: that is all it takes. Any other company doesn't say who is who.
    const payer = crowd && typeof crowd.paid === "string" ? crowd.paid : null;
    const others = crowd && payer !== null ? [...new Set([...crowd.people, payer])].filter((id) => id !== payer) : [];
    if (payer !== null && others.length === 1) return { ...bare, mode: "equal", people: others, paid: payer };
    return { ...bare, mode: "equal", people: [], paid: me };
  }
  return { ...bare, mode: way, people: crowd?.people ?? [], paid: crowd?.paid ?? me };
}

/**
 * Another way is turned to the middle. The way that leaves keeps what it
 * had, if the user has set it up; the one that comes is as it was left, or
 * begins with the company so far.
 */
export function turn(now: Shared, from: Way, to: Way, me: string): Shared {
  if (from === to) return now;
  const kept = now.kept[from] ? { ...now.kept, [from]: sharingOf(now.draft) } : now.kept;
  return { ...now, kept, draft: withSharing(now.draft, kept[to] ?? fresh(to, me, now.crowd)) };
}

/**
 * The steps of a way are done, and `draft` is what they came to. That is
 * what the expense is now, whatever way it began as: split evenly with
 * nobody but the user, it is the user's own. The way it turned out to be
 * keeps it; the way it began as, if it is another one, has nothing left.
 */
export function settle(now: Shared, from: Way, draft: Draft, me: string): Shared & { way: Way } {
  const way = draftWay(draft, me);
  const { [from]: _, ...others } = now.kept;
  return { draft, way, kept: { ...others, [way]: sharingOf(draft) }, crowd: crowdOf(draft, me) };
}

/** An expense as it is opened: the way it has is set up already, unless it is the user's own. */
export function opened(draft: Draft, me: string): Shared & { way: Way } {
  const way = draftWay(draft, me);
  return { draft, way, kept: isSet(draft) && way !== "own" ? { [way]: sharingOf(draft) } : {}, crowd: crowdOf(draft, me) };
}
