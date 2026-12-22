import { type Strings, en } from "./en.ts";

/** Languages besides English, loaded when needed: `{ ru: () => import("./ru.ts").then((m) => m.ru) }`. */
const LANGUAGES: Readonly<Record<string, () => Promise<Strings>>> = {};

/** The texts in the user's language. Set once, before the first screen. */
export let t: Strings = en;

export async function setLanguage(code: string): Promise<void> {
  const load = LANGUAGES[code.slice(0, 2).toLowerCase()];
  if (load) t = await load().catch(() => en);
  document.documentElement.lang = t.locale;
}
