// "Whose is this, usually?" Asked of a receipt that has just been read, and
// answered from the receipts the same people shared before: the yoghurt
// that was one person's the last three times is theirs again, the bread
// that everyone had is everyone's.
//
// Nothing here knows what a yoghurt is. An item is the name the till
// printed, and what is learned is who had the line with that name. So it
// only ever answers for what was bought before, and says how sure it is:
// the app offers to hand a receipt out by itself only where most of it is
// known well (`autoSplit`), and what it then gets wrong is what it learns
// most from (`LineBy`).

import { type LineBy, type LineUnit, type ShareWeights, type SplitLine, tidyLine, unassigned } from "../split.ts";
import { nameKey, similarKeys } from "./match.ts";

/** One line of a receipt that was shared before: what it was called and who had it. */
export interface PastLine {
  name: string;
  assignees: readonly string[];
  weights?: ShareWeights<LineUnit>;
  by?: LineBy;
}

/** A receipt that was shared by its items: when, by whom, and its items that somebody had. */
export interface PastReceipt {
  date: number;
  people: readonly string[];
  lines: readonly PastLine[];
}

/** Who an item is likely to be shared by, and how sure that is: from 0 to 1. */
export interface Habit {
  assignees: string[];
  weights?: ShareWeights<LineUnit>;
  sure: number;
}

const DAY = 86_400;

/**
 * What an earlier line counts for.
 *
 * - A hand that ticked it counts once. What the app handed out and nobody
 *   changed counts half: it was looked at, but it is the app's own guess
 *   coming back. What the app handed out and a person put right counts
 *   twice, and the ticks older than that correction a fifth of what they
 *   did: the habit has changed, or was never what it seemed. An older
 *   correction keeps its weight: an item put right this way and that is
 *   one nobody can answer for, and the app stops trying.
 * - It counts half as much for every half a year it is old.
 * - With the same people as now it counts in full. Among other people less:
 *   whoever had it then and is here now probably has it again (`owners`),
 *   and what everyone had, everyone here probably has (`everyone`). Where
 *   only some of those who had it are here, it says little (`part`).
 * - A name that is only like this one (a line cut short, a letter misread,
 *   another size of the same thing) counts for less than the very name.
 */
export const HABITS = {
  hand: 1, kept: 0.5, fixed: 2, beforeFix: 0.2,
  halfLife: 180 * DAY,
  owners: 0.65, everyone: 0.6, part: 0.3,
  similar: 0.6,
  /** What stands against every answer before anything is known: one fresh tick by the same people is enough, anything less is not. */
  doubt: 0.35,
  /** An item is known from here on. */
  sure: 2 / 3,
  /** A receipt is handed out by the app when at least so many of its open items are known, and so large a part of them. */
  least: 2, most: 0.7,
  /** The last receipts are handed out again from the ones before them: with so many answers given, so large a part must have been right. */
  tried: 8, right: 0.8, replayed: 30,
} as const;

interface Seen {
  /** The people and the proportions, as one text: two lines shared alike have the same one. */
  who: string;
  assignees: readonly string[];
  weights: ShareWeights<LineUnit> | undefined;
  weight: number;
  date: number;
  fixed: boolean;
}

/** Who shares a line and in what proportions, as a text that is the same for the same sharing. */
function sharedBy(assignees: readonly string[], weights?: ShareWeights<LineUnit>): string {
  const people = [...new Set(assignees)].sort();
  const uneven = weights && people.length > 1 && people.some((id) => weights.of[id] !== weights.of[people[0]!]);
  return uneven ? `${people.join(",")}|${weights.unit}:${people.map((id) => weights.of[id] ?? 0).join(",")}` : people.join(",");
}

/** A name without its numbers: "Mleko 1L 2,8%" and "Mleko 2L" are the same thing in two sizes. */
const wordsKey = (name: string): string => nameKey(name.replace(/[x×*]?\d+(?:[.,]\d+)?\s*(?:%|\p{L}{1,3}(?!\p{L}))?/giu, " "));

/**
 * What an earlier line says about the people who are here now: who would
 * have it, and how much that counts. Nothing when none of those who had it
 * is here.
 */
function among(
  had: readonly string[], weights: ShareWeights<LineUnit> | undefined, then: readonly string[], here: readonly string[], same: boolean,
): [assignees: readonly string[], weights: ShareWeights<LineUnit> | undefined, counts: number][] {
  if (same) return [[had, weights, 1]];
  const present = had.filter((id) => here.includes(id));
  if (present.length === 0) return [];
  if (had.length === then.length) {
    // Everyone had it. With nobody new at the table, everyone has it again.
    if (here.every((id) => then.includes(id))) return [[here, undefined, HABITS.everyone]];
    // Someone is here who wasn't: it may be everyone's, or theirs who had it. Neither is said twice as loud as the other.
    return [[here, undefined, HABITS.everyone / 2], [present, undefined, HABITS.everyone / 2]];
  }
  return present.length === had.length ? [[had, weights, HABITS.owners]] : [[present, undefined, HABITS.part]];
}

/**
 * The habits of `people`, read from what was shared before `now`: a
 * function that answers for the name of an item, or says null where nothing
 * like it was ever shared with any of them. The answer may be an unsure
 * one: whoever asks compares `sure` with `HABITS.sure`.
 */
export function habitsOf(past: readonly PastReceipt[], people: readonly string[], now: number): (name: string) => Habit | null {
  const here = [...new Set(people)];
  if (here.length < 2) return () => null;
  const byName = new Map<string, Seen[]>();
  /** Each of those names without its numbers. */
  const wordsOf = new Map<string, string>();
  for (const receipt of past) {
    const then = [...new Set(receipt.people)];
    const same = then.length === here.length && then.every((id) => here.includes(id));
    const fresh = 0.5 ** (Math.max(0, now - receipt.date) / HABITS.halfLife);
    // Two lines of one receipt that say the same are one purchase, and say it once.
    const said = new Set<string>();
    for (const line of receipt.lines) {
      const had = [...new Set(line.assignees)].filter((id) => then.includes(id));
      const name = nameKey(line.name);
      if (had.length === 0 || name === "") continue;
      if (!wordsOf.has(name)) wordsOf.set(name, wordsKey(line.name));
      const kind = line.by === "fixed" ? HABITS.fixed : line.by === "auto" ? HABITS.kept : HABITS.hand;
      for (const [assignees, weights, counts] of among(had, line.weights, then, here, same)) {
        const who = sharedBy(assignees, weights);
        if (said.has(`${name}\n${who}`)) continue;
        said.add(`${name}\n${who}`);
        const seen: Seen = { who, assignees, weights, weight: kind * fresh * counts, date: receipt.date, fixed: line.by === "fixed" };
        const known = byName.get(name);
        if (known) known.push(seen);
        else byName.set(name, [seen]);
      }
    }
  }

  /** The names that are only like a name, looked for once: a long receipt has the same line again and again. */
  const alike = new Map<string, Seen[]>();
  const likeThat = (name: string, words: string): Seen[] => {
    let found = alike.get(name);
    if (!found) {
      found = [];
      for (const [other, seen] of byName) {
        if ((words.length >= 4 && wordsOf.get(other) === words) || similarKeys(name, other)) found.push(...seen);
      }
      alike.set(name, found);
    }
    return found;
  };

  return (called) => {
    const name = nameKey(called);
    if (name === "") return null;
    const very = byName.get(name);
    const seen = very ?? likeThat(name, wordsKey(called));
    if (seen.length === 0) return null;
    const exact = very ? 1 : HABITS.similar;
    const fixedAt = seen.reduce((latest, one) => (one.fixed && one.date > latest ? one.date : latest), -Infinity);
    const sums = new Map<string, { weight: number; latest: Seen }>();
    let total = 0;
    for (const one of seen) {
      const weight = one.weight * exact * (one.date < fixedAt && !one.fixed ? HABITS.beforeFix : 1);
      total += weight;
      const sum = sums.get(one.who);
      if (!sum) sums.set(one.who, { weight, latest: one });
      else {
        sum.weight += weight;
        if (one.date > sum.latest.date) sum.latest = one;
      }
    }
    let top: { weight: number; latest: Seen } | null = null;
    for (const sum of sums.values()) {
      if (!top || sum.weight > top.weight || (sum.weight === top.weight && sum.latest.date > top.latest.date)) top = sum;
    }
    if (!top) return null;
    const set = new Set(top.latest.assignees);
    const { weights } = top.latest;
    return { assignees: here.filter((id) => set.has(id)), ...(weights ? { weights } : {}), sure: top.weight / (total + HABITS.doubt) };
  };
}

/**
 * The items of a receipt that nobody has yet and that are known well: the
 * id of each with who is to have it.
 */
export function known(past: readonly PastReceipt[], lines: readonly SplitLine[], people: readonly string[], now: number): Map<string, Habit> {
  const habit = habitsOf(past, people, now);
  const found = new Map<string, Habit>();
  for (const line of unassigned(lines, people)) {
    const answer = habit(line.name);
    if (answer && answer.sure >= HABITS.sure) found.set(line.id, answer);
  }
  return found;
}

/**
 * How the answers would have done on the receipts that are known already:
 * each of the last ones is handed out again from the ones before it, as if
 * it had just been read, and what comes out is compared with what its
 * people made of it. So the app is tried on a person's own receipts before
 * it offers them anything.
 */
export function replayed(past: readonly PastReceipt[]): { guessed: number; right: number } {
  const before = replays.get(past);
  if (before) return before;
  const inOrder = [...past].sort((a, b) => a.date - b.date);
  let [guessed, right] = [0, 0];
  for (let at = Math.max(1, inOrder.length - HABITS.replayed); at < inOrder.length; at++) {
    const receipt = inOrder[at]!;
    const habit = habitsOf(inOrder.slice(0, at), receipt.people, receipt.date);
    for (const line of receipt.lines) {
      if (line.assignees.length === 0) continue;
      const answer = habit(line.name);
      if (!answer || answer.sure < HABITS.sure) continue;
      guessed += 1;
      if (sharedBy(answer.assignees, answer.weights) === sharedBy(line.assignees, line.weights)) right += 1;
    }
  }
  replays.set(past, { guessed, right });
  return { guessed, right };
}
/** The same receipts are asked about with every tick on the one that is being handed out: they are tried once. */
const replays = new WeakMap<readonly PastReceipt[], { guessed: number; right: number }>();

/** What the app would hand out by itself, and how much of the receipt that is. */
export interface AutoSplit {
  /** The receipt with the known items handed out, each marked as the app's own doing. */
  lines: SplitLine[];
  /** How many items the app hands out, of how many that nobody has yet. */
  known: number;
  open: number;
}

/**
 * The receipt handed out by what its items were before, where that can be
 * offered: most of the items nobody has yet are known well, and on the
 * receipts before this one such answers were mostly right. Null otherwise:
 * a receipt half guessed is more work to check than to tick.
 */
export function autoSplit(past: readonly PastReceipt[], lines: readonly SplitLine[], people: readonly string[], now: number): AutoSplit | null {
  const open = unassigned(lines, people).length;
  if (open < HABITS.least || past.length === 0) return null;
  const found = known(past, lines, people, now);
  if (found.size < HABITS.least || found.size < HABITS.most * open) return null;
  const { guessed, right } = replayed(past);
  if (guessed >= HABITS.tried && right < HABITS.right * guessed) return null;
  return {
    lines: lines.map((line) => {
      const habit = found.get(line.id);
      if (!habit) return line;
      const { weights: _, ...plain } = line;
      return tidyLine({ ...plain, assignees: habit.assignees, ...(habit.weights ? { weights: habit.weights } : {}), by: "auto" });
    }),
    known: found.size, open,
  };
}

/**
 * The lines as they are after a change, with what the app had handed out
 * and a person has now shared otherwise marked as put right. A line the app
 * never touched is not marked at all: it was ticked by a hand.
 */
export function corrected(before: readonly SplitLine[], after: readonly SplitLine[]): SplitLine[] {
  const was = new Map(before.map((line) => [line.id, line]));
  return after.map((line) => {
    const old = was.get(line.id);
    return old?.by === "auto" && line.by === "auto" && sharedBy(old.assignees, old.weights) !== sharedBy(line.assignees, line.weights)
      ? { ...line, by: "fixed" } : line;
  });
}
