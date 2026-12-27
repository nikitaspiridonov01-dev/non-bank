import type { Kind } from "../lib/guess.ts";
import { type Strings, en } from "./en.ts";
import type { PartWords } from "./parts.ts";

/** A language as its file gives it: the words of the app, those of the parts that come after its start, and those an expense is named with (lib/guess.ts). */
export interface Language { words: Strings; parts: PartWords; kinds: readonly Kind[] }

/**
 * The languages the app speaks, each under its own name, in the order they
 * are offered in. English is the app's own and is always here; another one
 * is a file with the same shape (see en.ts), fetched when it is asked for.
 */
export const LANGUAGES: Readonly<Record<string, { name: string; load?: () => Promise<Language> }>> = {
  en: { name: "English" },
  de: { name: "Deutsch", load: () => import("./de.ts").then((file) => file.language) },
  es: { name: "Español", load: () => import("./es.ts").then((file) => file.language) },
  fr: { name: "Français", load: () => import("./fr.ts").then((file) => file.language) },
  ru: { name: "Русский", load: () => import("./ru.ts").then((file) => file.language) },
};

/** The texts in the user's language. */
export let t: Strings = en;

/** What an expense is by the words of the user's language; none in English, whose words are always known (lib/guess.ts). */
export let kinds: readonly Kind[] = [];

let code = "en";
let parts: Partial<PartWords> = {};
let asked = 0;
const listeners = new Set<() => void>();

/** The language in use, by its code: "en", "ru". */
export const spoken = (): string => code;

/** The language the app has for a tag like "ru-RU" or "pt-br": that of its first letters, or English. */
export function languageFor(tag: string): string {
  const short = tag.trim().slice(0, 2).toLowerCase();
  return Object.hasOwn(LANGUAGES, short) ? short : "en";
}

/** The words of a part of the app in the language in use; none in English, which each part has of its own. */
export const partWords = <K extends keyof PartWords>(part: K): PartWords[K] | undefined => parts[part];

/** Told after every change of language. A part keeps its words up to date this way. */
export function onLanguage(listener: () => void): void {
  listeners.add(listener);
}

/**
 * Changes the language: once before the first screen, and whenever the user
 * picks another one. False when its words couldn't be fetched: what was
 * spoken before stays.
 */
export async function setLanguage(tag: string): Promise<boolean> {
  const next = languageFor(tag);
  const turn = ++asked;
  let language: Language | null = null;
  const load = LANGUAGES[next]!.load;
  if (load) {
    try {
      language = await load();
    } catch {
      return false;
    }
    // Another one was asked for meanwhile.
    if (turn !== asked) return false;
  }
  code = next;
  t = language?.words ?? en;
  parts = language?.parts ?? {};
  kinds = language?.kinds ?? [];
  document.documentElement.lang = t.locale;
  for (const listener of listeners) listener();
  return true;
}

const KEPT = "nb.language";

/** The language picked on this device before, known before anything else is: "" when it follows Telegram. */
export function remembered(): string {
  try {
    return localStorage.getItem(KEPT) ?? "";
  } catch {
    return "";
  }
}

export function remember(chosen: string): void {
  try {
    if (chosen) localStorage.setItem(KEPT, chosen);
    else localStorage.removeItem(KEPT);
  } catch {
    // Nowhere to keep it: the next start follows Telegram until the settings have come.
  }
}
