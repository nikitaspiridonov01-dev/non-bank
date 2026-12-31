// Words of the purchases that add themselves (this folder). They are fetched
// with it, and in other languages with the rest of the language: see
// i18n/parts.ts.
//
// Between asterisks stand the names of buttons and fields in Apple's
// Shortcuts app and on the iPhone: exactly as they are there, or not at all.
// Where Apple's own word for one isn't known, the text says in plain words
// what it does.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  title: "Apple Pay",
  head: "Purchases add themselves",
  note: "Pay in a shop with your iPhone, and the shop and the sum are in your list. All that’s left is who to split it with.",
  /** What it takes, and what therefore never comes: said before anyone sets it up. */
  only: ["Works only when you hold the iPhone to a terminal", "What you pay for with Apple Pay online or inside an app doesn’t come: the iPhone doesn’t tell about it."],
  /** Over the steps. */
  once: "It’s set up once, on your iPhone, in Apple’s Shortcuts app.",
  which: "Version of iOS",
  versions: { earlier: "iOS 17–26", latest: "iOS 27" },

  /** What there is to do, and how. */
  steps: {
    copy: ["Copy your address", "It’s yours alone: whoever has it can add to your list."],
    automation: ["Start an automation", "Open Shortcuts, then *Automation*, *New Automation* and *Wallet*. On iOS 17 and 18 it’s called *Transaction*."],
    cards: ["Tick your cards", "And *Run Immediately*, so that it never asks. Then *Create New Shortcut*, on some iPhones after *Next*."],
    shortcut: ["Start a shortcut", "Open Shortcuts, then *+*, *Automation* and *Wallet*. *Any Card* is right as it is."],
    fetch: ["Add *Get Contents of URL*", "Find it by its name, and paste the address where it says *URL*."],
    open: ["Open it with the arrow", "*Show More*, at the end of its line. The method is *POST*, the request body is *JSON*."],
    names: ["Add two text fields", "At the bottom, under the request body, tap *Add new field*, pick *Text*, and call the field *shop*. Add the second one the same way: *sum*."],
    /** The hardest of them: `taps` says how, tap by tap. */
    fields: ["Put a variable into each", "With every payment, the iPhone puts the shop or the sum in its place."],
    /** The same on iOS 27, where it is chosen in another place. */
    payment: ["Put a variable into each", "With every payment, the iPhone puts the shop or the sum in its place."],
    locked: ["Let it run while locked", "Tap *ⓘ* at the bottom, then *Privacy*, and switch *Allow Running When Locked* on."],
    run: ["Press *▶* once", "The iPhone asks whether it may: *Always Allow*. Then *Done*, or the tick at the top. Here you’ll see that it got through."],
    /** The same on iOS 27, where it asks with two answers. */
    launch: ["Press *▶* once", "The iPhone asks whether it may: *Allow*. Then *Done*, or the tick at the top. Here you’ll see that it got through."],
    /** The ready shortcut, with the automation in it: these, and `locked`, instead of all the others. */
    ready: ["Add the ready shortcut", "On the page that opens, tap *Get Shortcut*, and then *Add Shortcut*."],
    /** Nothing on a shortcut opens it there: a finger held on it brings a menu, and that is the first row of it. */
    switch: ["Switch its automation on", "Touch and hold the shortcut you’ve added, and pick *Edit*. Then tap the arrow in its first block, and switch *Automation* on. If the iPhone asks whether it may, allow it."],
    /** It opens the app by itself then, with this page, and the iPhone is connected. */
    join: ["Press *▶* in it once", "The iPhone asks whether it may, usually twice: *Allow* each time. Telegram opens, and your iPhone is connected."],
  },
  /** Two of the steps tap by tap, one line for each as the picture goes through them (Show.tsx), and one more for the second field. */
  taps: {
    fields: [
      "Tap the empty place to the right of *shop*.",
      "In the row over the keys, tap *Shortcut Input*.",
      "Those words are in the field now. Tap them there.",
      "Pick *Merchant*, and close the list.",
      "The same with *sum*, only pick *Amount*.",
    ],
    payment: [
      "Tap the empty place to the right of *shop*.",
      "At the start of the row over the keys, tap *Select Variable*.",
      "The whole shortcut opens. Right under its top block, tap *Transaction*.",
      "*Transaction* is in the field now. Tap it there.",
      "Pick *Merchant*, and pull the list down.",
      "The same with *sum*, only pick *Amount*.",
    ],
  },
  /** Over the action as it is then. */
  like: "It should look like this:",
  /** The button of the ready shortcut, and the way from it to the steps by hand and back. */
  add: "Add to Shortcuts",
  byHand: "Set it up manually",
  given: "Take the ready shortcut for iOS 27",
  copy: "Copy the address",
  /** As in "Copied the address". */
  address: "the address",
  /** The action as it looks when all is filled in. */
  action: { get: "Get contents of", method: "Method", body: "Request Body", shop: "Merchant", sum: "Amount" },
  /**
   * What stands on the iPhone where it is to be tapped or looked for, in the
   * pictures of the steps (Show.tsx): word for word, or nothing where Apple's
   * own word isn't known. A grey line stands there then.
   */
  there: {
    /** The page behind the link of the ready shortcut, and the question that follows. */
    get: "Get Shortcut", add: "Add Shortcut",
    /** The block that starts the shortcut: what is over it while it is switched off, its sentence around the card, and two of the switches under it. */
    off: "Automation is turned off", before: "", card: "Any Card", after: "", on: "Automation", notify: "Notify",
    /** What opens a shortcut, in the menu that a finger held on it brings. */
    edit: "Edit",
    /** The answer when it asks whether the shortcut may; and the lowest of the three there were before iOS 27. */
    allow: "Allow", always: "Always Allow",
    privacy: "Privacy", locked: "Allow Running When Locked",
    automation: "Automation", start: "New Automation", wallet: "Wallet", now: "Run Immediately", next: "Next", make: "Create New Shortcut",
    fetch: "Get Contents of URL",
    /** The row that adds a field, and what kind of field it is to be. What stands over the keys: the way to all the variables, and the one that was there before iOS 27. What that is called since. */
    field: "Add new field", text: "Text", variable: "Select Variable", input: "Shortcut Input", payment: "Transaction",
  },

  /** What the app has heard from the phone, under the steps. */
  waiting: "Waiting for your iPhone",
  waitingNote: "It shows here as soon as it gets through.",
  works: "Your iPhone got through!",
  worksNote: "Now pay for something with it in a shop.",
  bare: "Something came, but no shop and no sum",
  bareNote: "Compare the action with the picture. If it’s the same, try a real payment in a shop.",

  /** The ready shortcut was run by hand on an iPhone and has opened the app. Not by somebody who had just gone to add it, though: so it may be anybody's. */
  joinAsk: "Connect this iPhone?",
  joinNote: "What you pay for with it in shops will add itself to your list. Say yes only if you have just pressed ▶ in the Non Bank shortcut yourself.",
  joinYes: "Connect",
  other: "This iPhone is with another account",
  otherNote: "Turn Apple Pay off there, then press ▶ once more.",

  /** It works: a purchase has come. */
  on: "It’s on",
  last: "Latest",
  tell: "Message from the bot",
  tellNote: "After each purchase",
  again: "How to set it up",
  againNote: "Same steps on another iPhone",
  off: "Turn it off",
  offTitle: "Turn off Apple Pay?",
  offNote: "New purchases won’t come any more. The ones in your list stay. Delete the automation in Shortcuts too.",
  offYes: "Turn off",
  start: "Set it up",

  /** Before iOS 27 the cards are ticked one by one in the automation, and one that comes to Wallet later is not among them. */
  card: "Added a card to *Wallet*? Tick it in the automation too: Shortcuts, *Automation*.",
  /** What to look at when nothing comes, and what becomes of what the phone sends. */
  limits: [
    "Nothing comes? In the iPhone’s settings, *Apps*, *Wallet*, mobile data has to be on.",
    "The shop and the sum pass through our server, and are erased there once the app has them.",
  ],

  /** Several have come at once. */
  many: (n: number) => `${n} new purchases`,
  split: "Split it",

  /** The same thing is in the list twice: from the phone, and added by hand. */
  twice: "The same purchase?",
  twiceNote: "One came from your iPhone, the other you added yourself. If they’re one, yours stays.",
  keepOne: "Yes, it’s one",
  keepBoth: "No, two",

  /** A button of the bot's led to one that is no more. */
  gone: "This purchase isn’t here any more",
  goneNote: "It was deleted after the message was sent.",
} as const;

export type PayWords = Loose<typeof en>;

export let p: PayWords = partWords("pay") ?? en;
onLanguage(() => { p = partWords("pay") ?? en; });
