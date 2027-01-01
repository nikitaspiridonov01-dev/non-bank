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
  periodFirst: "From which day?",
  periodLast: "To which day?",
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
  groupTaken: (n: number) => `${n} ${n === 1 ? "split" : "splits"} removed from the group`,
  // Which splits come into a group by themselves: the rule of the group (rules.ts of core), one for everyone in it. The key under the name
  // of the group says which one, in a word or two. Between the user and one friend the two rules that take anything are one: `pair`, with
  // the name of that friend.
  ruleKey: { marked: "Auto-add: off", exact: "Auto-add: whole group", inside: "Auto-add: any members", pair: (who: string) => `Auto-add: splits with ${who}` },
  ruleTitle: "Add splits automatically",
  rules: {
    marked: { name: "Off", note: "You set the group yourself when you make a split." },
    exact: { name: "Splits of the whole group", note: "A split is added to the group when all its members are in the split, and nobody else." },
    inside: { name: "Splits of any members", note: "A split is added to the group when only its members are in the split, even if not all of them." },
  },
  rulePair: { name: (who: string) => `Splits with ${who}`, note: (who: string) => `A split is added to the group when only you and ${who} are in it.` },
  /** Under the choice: whose it is, who may set another one, and that the others hear of it. */
  ruleNote: "This setting is shared by the whole group. Any member can change it, and the bot tells the others.",
  /** With another rule, so many splits come into the group, or so many leave it. */
  ruleSave: (coming: number, going: number) => {
    const n = coming || going;
    return n === 0 ? "Save" : `Save and ${coming > 0 ? "add" : "remove"} ${n === 1 ? "1 split" : `${n} splits`}`;
  },
  ruleSaved: "Saved",
  // The debts of a group in fewer transfers (Simple.tsx): a setting of the group, one for everyone in it, and on from the start. The key
  // next to that of the rule says whether it is on.
  simpleKey: { on: "Simplify debts: on", off: "Simplify debts: off" },
  simpleTitle: "Simplify debts",
  /** By the switch: what it is now. */
  simpleIs: { on: "On", off: "Off" },
  /** By each way of the picture: how many transfers it takes. */
  simpleCount: (n: number) => (n === 1 ? "1 transfer" : `${n} transfers`),
  simpleHow: "If you owe one member and they owe another, you pay the second one directly. Everyone pays and gets the same in total, in fewer transfers.",
  /** It has nothing to do yet: three are to take part, and `who` are yet to come into the group. */
  simpleWaits: (who: string) => `Nothing to simplify yet. Not in the group yet: ${who}.`,
  // Under the members of a group: what the plan has the others pay each other.
  planTitle: "Who else pays whom",
  /** Under the name of whoever pays: whom. */
  planTo: (to: string) => `pays ${to}`,
  planMore: (n: number) => `${n} more`,
  /** Between two friends without Telegram it is the user who says that it is paid. */
  planNote: "For friends without Telegram it is you who marks a payment: tap a transfer once it is made.",
  planAsk: "Mark as paid?",
  planAskNote: (from: string, to: string, sum: string) => `${from} pays ${to} ${sum}. Neither of them has Telegram, so it is you who marks it.`,
  planYes: "It’s paid",
  planDone: "Marked as paid",
  /** On the page of a friend: the sum at its top counts what the plan of a group has changed; `more`: and those of so many other groups. */
  simpleIn: (group: string, more: number) => `Includes simplified debts in “${group}”${more > 0 ? ` and ${more} more ${more === 1 ? "group" : "groups"}` : ""}`,
  // A split that the rules of several groups take: its card asks which one it counts in.
  amongTitle: "This split fits several groups",
  amongNote: "Choose where to count it, or change auto-add in the settings of the groups.",
  /** Under each of them: how much of the group is in the split, or that a hand has put it there. */
  among: { whole: "The whole group", part: (n: number, of: number) => `${n} of ${of} members`, hand: "Chosen by you" },
  amongDone: (name: string) => `Now counts in ${name}`,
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
