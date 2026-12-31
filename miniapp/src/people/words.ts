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

  // Groups of friends, as they are made and changed.
  group: "Group",
  groupNew: "New group",
  /** On a chip of a friend's page: the way to put them into one. */
  groupShort: "Group",
  groupName: "Flat, trip, office…",
  groupNobody: "Tick who is in it",
  groupNeedsName: "Give it a name",
  groupSave: (n: number) => (n === 0 ? "Save" : `Save · ${n} ${n === 1 ? "friend" : "friends"}`),
  groupEdit: (name: string) => `Change ${name}`,
  groupsOf: (name: string) => `Groups with ${name}`,
  groupDeleteAsk: (name: string) => `Delete ${name}?`,
  groupDeleteNote: "Only the group goes. The friends in it and everything you shared stay.",
  groupDeleted: (name: string) => `${name} deleted`,
  // Someone else sees the group as well: then it is not the user's to delete, only to leave.
  groupLeave: "Leave the group",
  groupLeaveAsk: (name: string) => `Leave ${name}?`,
  groupLeaveNote: "The others keep the group. What you shared stays with you, and so do the debts.",
  groupLeaveYes: "Leave",
  groupLeftIt: (name: string) => `You left ${name}`,

  // The page of a group.
  groupPeople: "Members",
  groupRest: (n: number) => `${n} more`,
  /** Next to the debt of someone who took part in something here, and isn't in the group, or isn't any more. */
  groupLeft: "not in the group",
  /** Under the heading of what was shared: what all of it ever came to, and the user's part of that. It isn't what is owed, which stands at the top of the page: so it says what it leaves out. */
  /** `net` where the stretch of time is chosen in a row over it, which says it already. */
  groupSpent: { about: "All time, before anything was paid back", net: "Before anything was paid back", all: "Spent together", mine: "You spent" },
  // The stretch of time to see what was shared in: the row of choices, and the days of one's own, picked in a calendar.
  period: "Period",
  periodAll: "All time",
  periodDates: "Choose dates",
  periodFirst: "Tap the first day",
  periodLast: "Now the last day",
  periodShow: "Show",
  periodNone: "Nothing was shared on these days",
  groupNone: "Nothing shared here yet",
  groupNoneNote: "What you add here counts in the group, and in your overall total too.",
  groupBring: (n: number) => (n === 1 ? "Add an earlier split" : `Add ${n} earlier splits`),
  /** The same on a button, which has room for one short line. */
  groupBringSome: (n: number) => (n === 1 ? "Add an earlier split" : "Add earlier splits"),
  groupBringTitle: (name: string) => `Add to ${name}`,
  groupBringNote: "Only people of the group took part in these. They stay as they are, and from now on count in the group too.",
  groupBringYes: (n: number) => `Add ${n} ${n === 1 ? "split" : "splits"}`,
  groupBrought: (n: number) => `${n} ${n === 1 ? "split" : "splits"} added to the group`,
  // Which splits come into a group by themselves: its rule (rules.ts of core). The link by the heading of what was shared says which one it
  // has, in a word or two. Between the user and one friend the two rules that take anything are one: `pair`, with the name of that friend.
  ruleShort: { marked: "Marked only", exact: "Whole group", inside: "Any members", pair: (who: string) => `All with ${who}` },
  ruleTitle: "What comes into the group",
  rules: {
    marked: { name: "Marked only", note: "You pick the group yourself when you make a split." },
    exact: { name: "Splits of the whole group", note: "A split comes in by itself when everyone of the group is in it, and nobody else." },
    inside: { name: "Splits of any members", note: "A split between some of the group comes in too, as long as nobody from outside is in it." },
  },
  rulePair: { name: (who: string) => `Every split with ${who}`, note: (who: string) => `A split between just you and ${who} comes in by itself.` },
  ruleNote: "The rule is the same for everyone in the group. What is in the group stays in it, and any split can be taken out by hand.",
  /** The button under them. `n`: the splits there are already that the group takes with this rule. */
  ruleSave: (n: number) => (n === 0 ? "Save" : `Save · +${n} ${n === 1 ? "split" : "splits"}`),
  ruleSaved: "Saved",
  // Others come into it by a link.
  groupInvite: "Invite",
  /** Until somebody has. */
  groupAlone: "So far only you see this group. Send it to your chat: whoever taps the button is in.",
  /** What goes to the chat with the link where there is no message of the bot's: the same as that says (packages/server's words). */
  groupInviteText: (name: string) => `“${name}” in Non Bank: what we share, and who owes whom.`,
  joinFrom: (who: string) => `${who} invites you`,
  joinAre: (who: string) => `Are you ${who}?`,
  joinOther: "I’m not in the list",
  /** The page of the group it is said on has its name. `friends`: how many people came to the user's friends with it. */
  joined: (friends: number) => (friends === 0 ? "You’re in the group" : `You’re in · ${friends} new ${friends === 1 ? "friend" : "friends"}`),
  joinFull: "This group is full",
  joinFullNote: "There is room for 50 people in one. Ask for another group.",
  joinMany: "You’re in 50 groups already",
  joinManyNote: "Leave one you no longer need, and open the link again.",
  groupGone: "This group isn’t here any more",
  groupGoneNote: "It was deleted, or you are no longer in it. Everything you shared is still in your list.",
  noteShort: "Note",
};

export type PeopleWords = Loose<typeof en>;

/** In the language in use. */
export let f: PeopleWords = partWords("people") ?? en;
onLanguage(() => { f = partWords("people") ?? en; });
