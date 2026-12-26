// Looking an emoji up by what it is called: "pizza" → 🍕.

import { plain } from "./find.ts";
import { WORDS } from "./guess.ts";

/**
 * An emoji with the words of its name, the other words it is known by, and
 * the words of money that mean it here: "rent" is a house, "uber" a taxi.
 */
export type Named = { emoji: string; name: string; parts: readonly string[]; words: readonly string[]; ours: readonly string[] };

/** Words of money that neither the emoji nor the names of expenses (lib/guess.ts) have. */
const MORE: readonly [words: string, emoji: string][] = [
  ["trip vacation holiday", "🧳"], ["insurance", "🛡️"], ["crypto bitcoin", "🪙"], ["income", "💰"], ["charity donation", "🎗️"],
  ["taxes fee fees fine", "🧾"], ["kids children", "🧸"], ["loan debt credit", "💳"], ["savings invest investment", "📈"],
  ["laundry cleaning", "🧺"], ["haircut barber", "💇"], ["cosmetics", "🧴"], ["furniture", "🛋️"],
  ["mobile", "📱"], ["education courses", "🎓"],
];

/** The list as it is kept (emoji-names.*.ts): an emoji a line, a tab, its name, a bar, its other words. */
export function named(list: string): Named[] {
  // What an expense is named with says which picture it gets: the same words find that picture here.
  const ours = new Map<string, string[]>();
  for (const [words, emoji] of [...WORDS, ...MORE]) ours.set(bare(emoji), [...(ours.get(bare(emoji)) ?? []), ...words.split(" ").map(plain)]);
  return list.split("\n").map((line) => {
    const [tab, bar] = [line.indexOf("\t"), line.indexOf("|")];
    const [emoji, name] = [line.slice(0, tab), line.slice(tab + 1, bar)];
    return { emoji, name, parts: name.split(" "), words: line.slice(bar + 1).split(" ").filter(Boolean), ours: ours.get(bare(emoji)) ?? [] };
  });
}

/** One emoji is written two ways, with a mark that asks for a picture and without: they are one here. */
function bare(emoji: string): string {
  return emoji.replaceAll("\uFE0F", "");
}

/**
 * How well a typed word fits an emoji: the less the better, null is not at
 * all. A whole word of its name comes first, then one of its other words
 * (ours a little before the rest: they were chosen for what money goes
 * to), then names and words that only begin like it. "car" is the railway
 * car and the automobile well before it is a carrot or a card.
 */
function fit(word: string, { name, parts, words, ours }: Named): number | null {
  if (parts.includes(word)) return parts.length === 1 ? 0 : 1;
  if (ours.includes(word)) return 1.9;
  if (words.includes(word)) return 2;
  if (name.startsWith(word)) return 3;
  if (parts.some((part) => part.startsWith(word))) return 4;
  if (words.some((other) => other.startsWith(word))) return 5;
  // Two letters begin too many of our own words to mean one of them.
  if (word.length > 2 && ours.some((other) => other.startsWith(word))) return 5.5;
  return null;
}

/** `worst` is how loosely a word may fit: under 3, only whole words of the emoji count, and none that merely begin like the typed one. */
function search(all: readonly Named[], asked: readonly string[], likely: ReadonlySet<string>, worst = Infinity): string[] {
  const found: { emoji: string; fit: number; at: number }[] = [];
  all.forEach((one, at) => {
    let sum = 0;
    for (const word of asked) {
      const fits = fit(word, one);
      if (fits === null || fits > worst) return;
      sum += fits;
    }
    // Between two that fit about as well, the one that suits what money goes to comes first.
    found.push({ emoji: one.emoji, fit: sum - (likely.has(bare(one.emoji)) ? 1.5 : 0), at });
  });
  return found.sort((a, b) => a.fit - b.fit || a.at - b.at).map(({ emoji }) => emoji);
}

/**
 * The emoji that what was typed may mean, the likeliest first: every typed
 * word has to be in the name of one or among its other words, or begin one
 * of them. `likely` are the pictures offered without asking.
 */
export function lookUp(all: readonly Named[], typed: string, likely: readonly string[] = []): string[] {
  const asked = plain(typed).split(/[^a-z0-9]+/).filter(Boolean);
  if (asked.length === 0) return [];
  const near = new Set(likely.map(bare));
  let found = search(all, asked, near);
  // The list has no plurals: "cars" is "car" to it.
  if (found.length === 0) {
    const one = asked.map(single);
    if (one.some((word, i) => word !== asked[i])) found = search(all, one, near);
  }
  return found;
}

/** A word as the list has it: without the plural the list doesn't know. */
const single = (word: string): string => (word.length > 3 ? word.replace(/(ies|es|s)$/, (end) => (end === "ies" ? "y" : "")) : word);

/**
 * The pictures a name asks for, the likeliest first: "Coffee" is a cup,
 * "Fishing trips" a rod. The whole name if it says one, or else the first
 * of its words that does. Only whole words count, so that a name being
 * typed doesn't flicker through pictures on its way: "car" in "carpet" is
 * no car. Empty when the name says nothing.
 */
export function picturesFor(all: readonly Named[], name: string, likely: readonly string[] = []): string[] {
  const asked = plain(name).split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  if (asked.length === 0) return [];
  const near = new Set(likely.map(bare));
  const whole = (words: readonly string[]) => {
    const found = search(all, words, near, 2);
    return found.length > 0 ? found : search(all, words.map(single), near, 2);
  };
  const together = asked.length > 1 ? whole(asked) : [];
  if (together.length > 0) return together;
  for (const word of asked) {
    const found = whole([word]);
    if (found.length > 0) return found;
  }
  return [];
}

/** The groups the emoji chart has them in, by the emoji each begins with, in the order of the chart. */
const GROUPS = [["smileys", "😀"], ["people", "👋"], ["nature", "🐵"], ["food", "🍇"], ["travel", "🌍"], ["activities", "🎃"], ["objects", "👓"], ["symbols", "🏧"], ["flags", "🏁"]] as const;
export type EmojiGroup = (typeof GROUPS)[number][0];
/** The order they are offered in for what money goes to: things before faces, and flags last. */
const OFFERED: readonly EmojiGroup[] = ["food", "travel", "activities", "objects", "nature", "smileys", "people", "symbols", "flags"];

/** Every emoji of the list by its group, the groups in the order they are offered in. */
export function grouped(all: readonly Named[]): { group: EmojiGroup; emojis: string[] }[] {
  const groups = new Map<EmojiGroup, string[]>(GROUPS.map(([group]) => [group, []]));
  let next = 0;
  let into: string[] | undefined;
  for (const { emoji } of all) {
    if (next < GROUPS.length && bare(emoji) === bare(GROUPS[next]![1])) into = groups.get(GROUPS[next++]![0]);
    into?.push(emoji);
  }
  return OFFERED.map((group) => ({ group, emojis: groups.get(group) ?? [] })).filter(({ emojis }) => emojis.length > 0);
}

let list: readonly Named[] | null = null;
let loading: Promise<readonly Named[]> | null = null;

/**
 * What every emoji is called. It is a long list and few need it, so it is
 * fetched when first asked for, not with the app. English only so far:
 * another language is another list of the same shape.
 */
export const emojiNames = {
  now: (): readonly Named[] | null => list,
  load: (): Promise<readonly Named[]> => (loading ??= import("./emoji-names.en.ts").then(({ NAMES }) => (list = named(NAMES)), (error: unknown) => {
    // No luck this time, with no connection perhaps: the next one who asks tries again.
    loading = null;
    throw error;
  })),
};
