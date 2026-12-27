// What the pages of people say: where to pay someone, the note a user keeps
// about a friend, the groups friends are sorted into. In English; it is
// here and not with the other texts (i18n/en.ts) because those come with
// the app's first script, and these pages come after it (lib/later.ts).
// What the sheet that settles a debt says as well is there, and only there.
// Another language has these in its own file (i18n/ru.ts).

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  /** Under it: when they last said that it is right. `day` is a day as the app names one: "Today", "Sun, Dec 20". */
  checked: (name: string, day: string) => `${day} · confirmed by ${name}`,
  copy: "Copy",

  // The user's own note about a friend.
  noteAdd: "Add a note",
  noteOnly: "Only you see it",
  noteTitle: (name: string) => `Note about ${name}`,
  noteHint: "Their card or account, a phone number, anything to remember",

  // Where to pay the user.
  mine: "Where to pay you",
  mineHint: "A phone number, a card, an account, the currency: whatever works for you",
  mineSeen: "Everyone you split with sees it next to your name.",
  mineNone: "Not added",
  remove: "Remove",
  saved: "Saved. Friends see it now.",
  removed: "Removed",

  // On a split: the hint to add them, and the question whether they are still right.
  tip: "Where can friends pay you?",
  tipAdd: "Add",
  tipLater: "Not now",
  /** Under the first line of what they wrote: the friend who made the split sees it. */
  ask: (name: string) => `${name} sees this. Still right?`,
  yes: "Yes",
  change: "Change",

  // Groups of friends.
  groups: "Groups",
  group: "Group",
  groupNew: "New group",
  /** On a chip next to other groups, and on the chip of a friend's page. */
  groupNewShort: "New",
  groupShort: "Group",
  groupAll: "All",
  groupName: "Flat, trip, office…",
  groupNobody: "Tick who is in it",
  groupNeedsName: "Give it a name",
  groupNeedsPeople: "Tick who is in it",
  groupSave: (n: number) => `Save · ${n} ${n === 1 ? "friend" : "friends"}`,
  groupEdit: (name: string) => `Change ${name}`,
  groupsOf: (name: string) => `Groups with ${name}`,
  groupDeleteAsk: (name: string) => `Delete ${name}?`,
  groupDeleteNote: "Only the group goes. The friends in it and everything you shared stay.",
  groupDeleted: (name: string) => `${name} deleted`,
  /** A group as its chip is read out. */
  groupChip: (name: string, n: number) => `${name}, ${n} ${n === 1 ? "friend" : "friends"}`,
  /** Under the chips: what the people listed come to, together. */
  groupTogether: "Together",
  groupOwed: (sum: string) => `you get back ${sum}`,
  groupOwes: (sum: string) => `you owe ${sum}`,
  /** Nobody of a group is in the list as it is narrowed now. */
  groupEmpty: "Nobody of this group here",
  noteShort: "Note",
};

export type PeopleWords = Loose<typeof en>;

/** In the language in use. */
export let f: PeopleWords = partWords("people") ?? en;
onLanguage(() => { f = partWords("people") ?? en; });
