// What an expense is, by what it is called: "Pizza with Mila" → 🍕, food.
//
// Three things are asked, in this order. The user's own past: what they
// called the same way before goes where they filed it then (`remembered`).
// The words below, for what is called the way everyone calls it (`guess`),
// and those of the language in use (i18n/kinds.*.ts).
// And, where both are silent, a model on the server, which reads any
// language (the store's `kindOf`): that one takes a moment, and the screen
// shows the kind making up its mind meanwhile.

import { kinds } from "../i18n/index.ts";
import { plain } from "./find.ts";

export interface Guess { emoji: string; category: string }

/** Something that was filed before: an expense of the user's own, or a split, which has a picture of its own. */
export interface Filed { title: string; category: string; date: number; emoji?: string }

/** What a name can be looked up in: the user's own expenses, the ones that came in or the ones that went out, and with the latter what was shared. */
export function* filedBefore(
  expenses: Iterable<Filed & { income: boolean }>, splits: Iterable<Filed & { kind: string }>, income = false,
): Iterable<Filed> {
  for (const expense of expenses) if (expense.income === income) yield expense;
  if (income) return;
  // Money handed back is no expense, and is filed under nothing.
  for (const split of splits) if (split.kind === "expense") yield split;
}

/**
 * Words an expense is named with, the picture they call for and the
 * category that picture belongs to. Without one they only say a picture,
 * to whoever looks for it (lib/emoji.ts). A star at the end of a word
 * stands for whatever it goes on with: a language that bends its words, or
 * joins them, has them all in one.
 */
export type Kind = readonly [words: string, emoji: string, category?: string];

/** The words in English. Another language has its own in i18n/kinds.*.ts, and these after them: names of shops and services are the same everywhere. */
export const WORDS: readonly (readonly [words: string, emoji: string, category: string])[] = [
  ["pizza pizzeria trattoria", "🍕", "food"], ["sushi ramen", "🍣", "food"], ["burger mcdonald kfc", "🍔", "food"],
  ["coffee cafe starbucks latte cappuccino espresso", "☕️", "food"], ["beer pub", "🍺", "food"], ["wine", "🍷", "food"], ["cocktail bar drink", "🍸", "food"],
  ["breakfast brunch bakery", "🥐", "food"], ["dinner lunch restaurant food meal takeaway", "🍽️", "food"], ["ice cream gelato dessert", "🍦", "food"],
  ["bbq grill steak kebab", "🍖", "food"],
  ["groceries grocery supermarket market lidl aldi tesco carrefour", "🛒", "groceries"],
  ["taxi uber bolt cab lyft", "🚕", "transport"], ["train railway", "🚆", "transport"], ["flight plane airport airline", "✈️", "transport"],
  ["bus tram metro subway", "🚌", "transport"], ["fuel petrol gas gasoline diesel", "⛽️", "transport"], ["parking car toll", "🚗", "transport"],
  ["ferry boat", "⛴️", "transport"],
  ["hotel hostel", "🏨", "hotel"], ["airbnb villa cabin", "🏡", "hotel"], ["rent flat apartment", "🏠", "rent"],
  ["electricity water internet utilities bill heating wifi", "💡", "utilities"], ["netflix spotify subscription icloud youtube", "☁️", "subscription"],
  ["cinema movie", "🍿", "entertainment"], ["concert gig festival", "🎸", "entertainment"], ["museum theatre theater", "🎭", "entertainment"],
  ["karaoke", "🎤", "entertainment"], ["bowling", "🎳", "entertainment"], ["ski skiing snowboard", "⛷️", "entertainment"],
  ["present gift birthday flowers", "🎁", "gift"], ["party", "🎉", "entertainment"],
  ["pharmacy doctor medicine dentist hospital", "💊", "healthcare"], ["gym yoga", "🏋️", "healthcare"], ["cat dog vet", "🐾", "pet"],
  ["repair tools plumber", "🛠️", "maintenance"],
  ["clothes clothing shirt jacket dress zara", "👕", "fashion"], ["shoes sneakers", "👟", "fashion"],
  ["laptop computer headphones charger", "💻", "electronics"], ["phone iphone", "📱", "electronics"],
  ["course book tuition school university lesson", "📚", "education"],
  ["salary wage paycheck", "💰", "salary"], ["stocks etf dividend broker", "📈", "investments"],
];

/** The lines of the language in use with the English ones after them, and which of them a word belongs to: as it is, or by how it begins. */
let known: { of: readonly Kind[]; lines: readonly Kind[]; whole: ReadonlyMap<string, number>; begun: readonly (readonly [string, number])[] } | null = null;

function words() {
  if (known?.of !== kinds) {
    const lines = [...kinds, ...WORDS].filter(([, , category]) => category);
    const [whole, begun] = [new Map<string, number>(), [] as [string, number][]];
    lines.forEach(([words], line) => {
      for (const word of words.split(" ").map(plain)) {
        if (word.endsWith("*")) begun.push([word.slice(0, -1), line]);
        // What a word means in the language in use goes before what it means in English.
        else if (!whole.has(word)) whole.set(word, line);
      }
    });
    known = { of: kinds, lines, whole, begun };
  }
  return known;
}

/** The words of a title, without capitals, accents, numbers and the signs between them. */
const wordsOf = (title: string): string[] => plain(title).match(/\p{L}+/gu) ?? [];

/**
 * What a title is called by. "Lidl 12.05" and "LIDL" are the same thing
 * bought twice: the day, the number of the order and how it was typed are
 * not part of its name.
 */
export const titleKey = (title: string): string => wordsOf(title).join(" ");

/**
 * By the words everyone names such a thing with. A whole word, or more
 * than one of it: "bar" is in "Bar Luce" and in "two bars", not in
 * "barber" or "Zanzibar". Of two lines that fit, the one that stands first
 * above has it: a dinner on the train is a dinner.
 */
export function guess(title: string): Guess | null {
  const { lines, whole, begun } = words();
  let first = Infinity;
  for (const word of wordsOf(title)) {
    // "McDonald's" comes apart at its sign, and what is left of it is the name.
    const line = whole.get(word) ?? (word.endsWith("s") ? whole.get(word.slice(0, -1)) ?? (word.endsWith("es") ? whole.get(word.slice(0, -2)) : undefined) : undefined);
    first = Math.min(first, line ?? Infinity, begun.find(([beginning]) => word.startsWith(beginning))?.[1] ?? Infinity);
  }
  const [, emoji, category] = lines[first] ?? [];
  return emoji && category ? { emoji, category } : null;
}

/**
 * What the user filed something of this name under the last time, with the
 * picture it had: a split's own, or the one of its category. `pictures`
 * are the categories there are, each with its picture: what was filed
 * under one that is gone says nothing, and neither does whatever was left
 * under "general", which nobody chose.
 */
export function remembered(title: string, past: Iterable<Filed>, pictures: ReadonlyMap<string, string>): Guess | null {
  const key = titleKey(title);
  let last: Filed | null = null;
  if (key) {
    for (const filed of past) {
      if (filed.category !== "general" && pictures.has(filed.category) && (!last || filed.date > last.date) && titleKey(filed.title) === key) last = filed;
    }
  }
  return last && { category: last.category, emoji: last.emoji ?? pictures.get(last.category) ?? "" };
}

/**
 * What a name says by itself, without asking anyone: the user's past
 * first, then the words. Only a category there is counts.
 */
export function told(title: string, past: Iterable<Filed>, pictures: ReadonlyMap<string, string>): Guess | null {
  const worded = guess(title);
  return remembered(title, past, pictures) ?? (worded && pictures.has(worded.category) ? worded : null);
}
