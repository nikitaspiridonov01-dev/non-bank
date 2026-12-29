// Words of what wasn't finished when the app was closed (this folder). They
// are fetched with it, and in other languages with the rest of the
// language: see i18n/parts.ts.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  /** On the button next to the plus, over what it is about: an amount, with the name it was given. */
  title: "Not finished",
  /** The same button, said as a whole. */
  label: (what: string) => `Not finished: ${what}`,
  /** On the sheet over it, once it is open again; and of a payback, over the sheet it is made on. */
  heads: {
    own: "You didn’t finish this expense",
    income: "You didn’t finish this income",
    split: "You didn’t finish this split",
    change: "You didn’t finish this change",
    payback: "You didn’t finish this payback",
  },
  note: "The app was closed before it was saved. Everything you entered is still here.",
  go: "Continue",
  drop: "Delete the draft",
  dropped: "Draft deleted",
  /** Somebody else has changed the split since: what was going to be changed about it is about one that is no more. */
  moved: "This split has changed in the meantime. This is how it is now.",
};

export type UnfinishedWords = Loose<typeof en>;

export let u: UnfinishedWords = partWords("unfinished") ?? en;
onLanguage(() => { u = partWords("unfinished") ?? en; });
