// Looking an emoji up by what it is called: "pizza" → 🍕.

import { kinds, onLanguage, spoken } from "../i18n/index.ts";
import { plain } from "./find.ts";
import { WORDS } from "./guess.ts";

/**
 * An emoji with the words of its name, the other words it is known by, and
 * the words of money that mean it here: "rent" is a house, "uber" a taxi.
 */
export type Named = { emoji: string; name: string; parts: readonly string[]; words: readonly string[]; ours: readonly string[] };

/** English words of money that neither the emoji nor the names of expenses (lib/guess.ts) have. Another language has its own among its kinds. */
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
  for (const [words, emoji] of [...kinds, ...WORDS, ...MORE]) ours.set(bare(emoji), [...(ours.get(bare(emoji)) ?? []), ...words.split(" ").map(plain)]);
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

/** A form of a typed word: what counts as the same word in the list, and how much less it fits than the word as it was typed. */
interface Form { word: string; same: (one: string) => boolean; less: number }

/** The ways back from a plural to the one thing the list has. There may be several, and most come to no word at all: those fit nothing. */
const PLURALS: Readonly<Record<string, readonly (readonly [ending: RegExp, instead: string])[]>> = {
  en: [[/([^s])s$/, "$1"], [/([hosxz])es$/, "$1"], [/ies$/, "y"], [/ves$/, "f"], [/ves$/, "fe"]],
  es: [[/s$/, ""], [/([^aeiou])es$/, "$1"], [/ces$/, "z"]],
  fr: [[/[sx]$/, ""], [/aux$/, "al"]],
};

/** Where a word is bent in more ways than that, two are the same when they are without their endings. As plain() writes them: "й" is "и" there. */
const ENDINGS: Readonly<Record<string, RegExp>> = {
  de: /(en|er|e|n|s)$/,
  ru: /(ами|ями|ов|ев|еи|ои|ии|ыи|ая|яя|ое|ее|ые|ие|ам|ям|ах|ях|ом|ем|а|я|ы|и|у|ю|е|о|ь)$/,
};

/** The words that were asked for without their endings: a search asks for those of the whole list. */
const stems = new Map<string, string>();

function stem(word: string, ending: RegExp): string {
  let made = stems.get(word);
  if (made === undefined) stems.set(word, (made = word.length > 3 ? word.replace(ending, "") : word));
  return made;
}

/**
 * The forms of a typed word. As it is comes first. The list has hardly any
 * plurals, "cars" is "car" to it, so what it may be the plural of counts as
 * well: what is called just that comes before whatever is only known by the
 * very word too, as the "chiens battus" of a pleading face are no dog. A
 * word that merely begins the same, "Reise" and "Reis", stands behind both.
 */
function forms(typed: string): Form[] {
  const all: Form[] = [{ word: typed, same: (one) => one === typed, less: 0 }];
  if (typed.length < 4) return all;
  const ending = ENDINGS[spoken()];
  if (ending) {
    const left = stem(typed, ending);
    if (left !== typed) all.push({ word: left, same: (one) => stem(one, ending) === left, less: 2.2 });
    return all;
  }
  for (const [plural, instead] of PLURALS[spoken()] ?? PLURALS.en!) {
    const word = typed.replace(plural, instead);
    if (word !== typed && word.length > 2) all.push({ word, same: (one) => one === word, less: 1.95 });
  }
  return all;
}

/**
 * How well a word fits an emoji: the less the better, Infinity is not at
 * all. A whole word of its name comes first, then one of its other words
 * (ours a little before the rest: they were chosen for what money goes
 * to), then names and words that only begin like it. "car" is the railway
 * car and the automobile well before it is a carrot or a card.
 */
function fit({ word, same }: Form, { name, parts, words, ours }: Named): number {
  if (parts.some(same)) return parts.length === 1 ? 0 : 1;
  // One with a star is any word that begins so.
  if (ours.some((one) => (one.endsWith("*") ? word.startsWith(one.slice(0, -1)) : same(one)))) return 1.9;
  if (words.some(same)) return 2;
  if (name.startsWith(word)) return 3;
  if (parts.some((part) => part.startsWith(word))) return 4;
  if (words.some((other) => other.startsWith(word))) return 5;
  // Two letters begin too many of our own words to mean one of them.
  if (word.length > 2 && ours.some((other) => other.startsWith(word))) return 5.5;
  return Infinity;
}

/** `worst` is how loosely a word may fit: under 3, only whole words of the emoji count, and none that merely begin like the typed one. */
function search(all: readonly Named[], asked: readonly string[], likely: ReadonlySet<string>, worst = Infinity): string[] {
  const typed = asked.map(forms);
  const found: { emoji: string; fit: number; at: number }[] = [];
  all.forEach((one, at) => {
    let sum = 0;
    for (const word of typed) {
      let best = Infinity;
      for (const form of word) {
        const fits = fit(form, one);
        if (fits <= worst) best = Math.min(best, fits + form.less);
      }
      if (best === Infinity) return;
      sum += best;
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
  const asked = wordsIn(typed);
  if (asked.length === 0) return [];
  return search(all, asked, new Set(likely.map(bare)));
}

const wordsIn = (text: string): string[] => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The pictures a name asks for, the likeliest first: "Coffee" is a cup,
 * "Fishing trips" a rod. The whole name if it says one, or else the first
 * of its words that does. Only whole words count, so that a name being
 * typed doesn't flicker through pictures on its way: "car" in "carpet" is
 * no car. Empty when the name says nothing.
 */
export function picturesFor(all: readonly Named[], name: string, likely: readonly string[] = []): string[] {
  const asked = wordsIn(name).filter((word) => word.length > 2);
  if (asked.length === 0) return [];
  const near = new Set(likely.map(bare));
  const whole = (words: readonly string[]) => search(all, words, near, 2);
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

/** What every emoji is called in the languages the app speaks. All have the same emoji in the same order. */
const LISTS: Readonly<Record<string, () => Promise<{ NAMES: string }>>> = {
  en: () => import("./emoji-names.en.ts"),
  de: () => import("./emoji-names.de.ts"),
  es: () => import("./emoji-names.es.ts"),
  fr: () => import("./emoji-names.fr.ts"),
  ru: () => import("./emoji-names.ru.ts"),
};

let list: readonly Named[] | null = null;
let loading: Promise<readonly Named[]> | null = null;
onLanguage(() => {
  [list, loading] = [null, null];
  stems.clear();
});

/**
 * What every emoji is called in the language in use. It is a long list and
 * few need it, so it is fetched when first asked for, not with the app.
 */
export const emojiNames = {
  now: (): readonly Named[] | null => list,
  load: (): Promise<readonly Named[]> => {
    if (loading) return loading;
    const asked = (LISTS[spoken()] ?? LISTS.en!)().then(({ NAMES }) => {
      const all = named(NAMES);
      // Another language may have been picked meanwhile: that one has a list of its own to wait for.
      if (loading === asked) list = all;
      return all;
    }, (error: unknown) => {
      // No luck this time, with no connection perhaps: the next one who asks tries again.
      if (loading === asked) loading = null;
      throw error;
    });
    return (loading = asked);
  },
};
