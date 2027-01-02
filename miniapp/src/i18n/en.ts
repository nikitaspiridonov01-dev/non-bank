// Every text of the app. Another language is another file with the same
// shape: the compiler finds what is missing. Counts go through `many`, which
// knows the plural forms of the language.

import { plurals } from "./plurals.ts";

const many = plurals("en");

const peopleOf = (n: number) => many(n, { one: "# person", other: "# people" });

export const en = {
  locale: "en",
  /** The days of a week over a calendar: one letter each, or as short as the calendars of the language have them. */
  weekdays: "narrow" as "narrow" | "short",
  appName: "Non Bank",
  you: "You",
  /** In the middle of a sentence: "Mila paid for you". */
  toYou: "you",
  someone: "Someone",
  done: "Done",
  cancel: "Cancel",
  save: "Save",
  undo: "Undo",
  close: "Close",
  back: "Back",
  next: "Next",
  add: "Add",
  edit: "Edit",
  remove: "Remove",
  delete: "Delete",
  erase: "Erase",
  /** The keys that work a sum out while an amount is typed. */
  calc: {
    operators: { "+": "Plus", "-": "Minus", "*": "Times", "/": "Divided by" },
    /** Under a sum that adds or takes off, the same sum with its second number as a percent of the first, as a question: "80 − 15%?". A tap is the answer yes. */
    asPercent: (sum: string) => `${sum}?`,
    equals: "Equals",
  },
  tryAgain: "Try again",
  /** A screen whose code comes in a file of its own, when that file couldn't be fetched. */
  later: {
    title: "No connection",
    note: "This screen couldn’t be loaded. Try again, or close the app and open it again.",
  },
  today: "Today",
  yesterday: "Yesterday",
  tomorrow: "Tomorrow",
  nothingFound: "Nothing found",
  /** What was put on the clipboard after an amount was held. */
  copied: (what: string) => `Copied ${what}`,
  /** Said of a row whose expense or split came by itself. */
  repeats: "Repeats",
  /** The mark on an expense that came by itself, from a payment with the phone; and what it asks when the phone didn’t say the sum. */
  byPhone: "Paid with Apple Pay",
  howMuch: "How much?",
  /** A split made without a connection, until the server has it. */
  unsent: {
    mark: "Not sent yet",
    refusedMark: "Couldn’t be sent",
    waiting: "Saved on this phone. It goes to the server by itself when there is a connection.",
    refused: "This couldn’t be saved on the server. Change it and save it again, or delete it.",
    failing: "The server didn’t answer for it several times. It stays on this phone until it does.",
    tryNow: "Try now",
    sent: "Sent",
  },
  notCounted: (codes: string) => `${codes} not counted: no market rate`,
  /** Days, weeks and months, where the shares of a split are counted in time. */
  time: {
    units: { days: "Days", weeks: "Weeks", months: "Months" },
    count: {
      days: (n: number) => many(n, { one: "# day", other: "# days" }),
      weeks: (n: number) => many(n, { one: "# week", other: "# weeks" }),
      months: (n: number) => many(n, { one: "# month", other: "# months" }),
    },
  },
  people: peopleOf,

  create: { title: "Add" },

  home: {
    getBack: "You get back",
    owe: "You owe",
    square: "All square",
    hello: (name: string) => `Hi, ${name}!`,
    nothingYet: "No debts yet",
    squareNote: "Nobody owes anybody. Enjoy it.",
    friends: "Friends",
    /** The way to everyone, under the few friends the first page lists. */
    allFriends: "All friends",
    /** Next to the heading of the friends: the way to the page of all of them, where they are sorted into groups. */
    groups: "Groups",
    /** Under it: who the list above has no row for. "2 more debts · 7 settled up". */
    restOfFriends: (debts: number, settled: number) =>
      [debts > 0 ? many(debts, { one: "# more debt", other: "# more debts" }) : "", settled > 0 ? `${settled} settled up` : ""].filter(Boolean).join(" · "),
    findFriend: "Search friends",
    owesYou: "owes you",
    youOwe: "you owe",
    /** All of one side of the seesaw. */
    owedToYou: "owed to you",
    /** Those the seesaw had no seat for. */
    more: (n: number) => many(n, { one: "# more friend", other: "# more friends" }),
    settled: "settled up",
    offline: "No connection. Showing what this device remembers.",
    /** With something made in the meantime. */
    offlineKept: (n: number) => many(n, {
      one: "No connection. # split is saved on this phone and will be sent later.",
      other: "No connection. # splits are saved on this phone and will be sent later.",
    }),
    sending: (n: number) => many(n, { one: "# split is on its way to the server.", other: "# splits are on their way to the server." }),
    refused: (n: number) => many(n, { one: "# split couldn’t be sent. Open it to see what to do.", other: "# splits couldn’t be sent. Open them to see what to do." }),
    notLoaded: "Couldn’t load your splits",
    /** What the cat that walks along with the page is for: petted, it hops, and a heart comes up from it. */
    pet: "Pet your cat",
    /** On the sign at the very end of the page, over the day of the first expense there is. */
    began: "It all began",
  },

  /** The first screen of someone new: an example to play with, and where to start. */
  welcome: {
    question: "Who owes whom?",
    /** The friend of the example, as the tag over their cat says it. Nobody's real one, so it has nobody's name: a name there reads as someone the app knows about. */
    friend: "Friend",
    tag: "Try it",
    story: (amount: string) => `Your friend owes you ${amount} for pizza, and has just paid you back.`,
    slide: "Slide to settle",
    hide: "Hide the example",
    done: "Settled!",
    doneNote: "That is all it takes. Real debts are paid off the same way.",
    start: "Start with",
    scan: ["Scan a receipt", "Snap it, then pick who had what"],
    split: ["Split a bill", "Evenly, by amounts or by percent"],
    own: ["Track my own spending", "Private: it stays in your Telegram"],
    tip: "You can also send a photo of a receipt to the chat with the bot: it opens here, ready to split.",
  },

  split: {
    paid: (who: string) => `${who} paid`,
    /** Over a cat on the blocks of a split: what they put in. The word and the amount are also written one under the other. */
    paidWord: "paid",
    to: "owes",
    gone: "This split is gone",
    goneNote: "Someone deleted it, or took you out of it.",
    deleteAsk: "Delete this split?",
    showAll: "Show all",
    /** How much each of them put in isn't said: the coins next to the cats show it, and "evenly" is for the way it is shared. */
    severalPaid: (n: number) => `${peopleOf(n)} paid`,
    youLent: "you lent",
    youBorrowed: "you owe",
    /** Under the user's share of a split, in the list of everything. */
    lent: (sum: string) => `you lent ${sum}`,
    owe: (sum: string) => `you owe ${sum}`,
    even: "nothing owed",
    notYours: "not in it",
    /** In the list, of a split whose receipt those in it are still ticking their own items of: nobody owes anything until they have. */
    waits: "waiting for ticks",
    paidBack: (from: string, to: string) => `${from} paid ${to === "You" ? "you" : to} back`,
    /** A split of two where one paid all of it for the other: read out in full, and the words between their two cats. */
    paidFor: (from: string, to: string) => `${from} paid for ${to}`,
    paidForWord: "paid for",
    payback: "Paid back",
    shares: "Who owes what",
    stand: {
      lent: (sum: string) => `You lent ${sum}`,
      borrowed: (sum: string) => `You owe ${sum}`,
      even: "You owe nothing here",
      none: "You’re not part of this one",
      /** The same on its card, where what it comes to for the reader would stand. */
      waits: "Waiting for everyone’s ticks",
      /** Of one of its people, read out with their name: the one whose ticks it still waits for. */
      todo: "Own items not ticked yet",
    },
    /** How the bill was divided, under the shares. */
    mode: {
      equal: (n: number) => (n === 2 ? "Split 50/50" : `Split evenly between ${n}`),
      amounts: (n: number) => `Split by amounts between ${n}`,
      items: (n: number) => `Split by items between ${n}`,
      percent: (n: number) => `Split by percent between ${n}`,
      parts: (n: number) => `Split by parts between ${n}`,
      time: (n: number) => `Split by time between ${n}`,
      one: (who: string) => `All of it is for ${who}`,
      mine: "All of it is yours",
    },
    partOf: (percent: string) => `${percent} of the bill`,
    /** A share given in parts: "2 parts of 5". */
    partsOf: (parts: number, all: number) => many(parts, { one: `# part of ${all}`, other: `# parts of ${all}` }),
    /** A share given in time: "12 days of 31", and "all 31 days" for whoever was there all along. */
    timeOf: (count: string, whole: number) => `${count} of ${whole}`,
    allTime: (count: string) => `all ${count}`,
    /** Over the amount in the head of someone's part: what of the bill is theirs. */
    share: "Share",
    /** The upshot of a split for one of its people, at the foot of their part. */
    part: {
      owes: (whom: string, sum: string) => `Owes ${whom} ${sum}`,
      owesYou: (sum: string) => `Owes you ${sum}`,
      youOwe: (whom: string, sum: string) => `You owe ${whom} ${sum}`,
      /** The same of someone who is named in the line itself, where no part of theirs stands over it. */
      theyOweYou: (who: string, sum: string) => `${who} owes you ${sum}`,
      theyOwe: (who: string, whom: string, sum: string) => `${who} owes ${whom} ${sum}`,
      back: (sum: string) => `Gets ${sum} back`,
      youBack: (sum: string) => `You get ${sum} back`,
      even: "Owes nothing here",
      /** Under the share of someone who put money in: how much. The upshot is the one less the other, and neither is said twice. */
      paid: (sum: string) => `paid ${sum}`,
    },
    receipt: "Receipt",
    wholeReceipt: (n: number) => many(n, { one: "The whole receipt, # line", other: "The whole receipt, # lines" }),
    /** On the card of a split that several groups would have: a key that opens the choice between them. */
    among: (n: number) => `${n} groups`,
    /** Under the first lines of a receipt, when there are more: the way to all of it. */
    moreLines: (n: number) => many(n, { one: "# more line", other: "# more lines" }),
    history: "History",
    service: { fee: "Service", tip: "Tip", discount: "Discount", markup: "Markup" },
    /** How a line of the receipt is shared. */
    line: {
      /** One person's part of it in their own list of what they had: with how many it was shared, or how much of it was theirs. */
      sharedBy: (people: number) => `shared by ${people}`,
      part: (mine: number, whole: number) => `${mine} of ${whole} parts`,
      /** The way it was shared, said once over the people who shared it. */
      way: {
        equal: (people: number) => `Split equally between ${people}`,
        parts: "Split by parts",
        percent: "Split by percent",
        items: "Split in proportion to everyone’s items",
      },
      /** What opens how a line was shared, for whoever can't see it: "How Aperol spritz was shared". */
      open: (line: string) => `How ${line} was shared`,
      byItems: "In proportion to items",
      equally: (who: string) => `${who}, equally`,
      everyone: "Everyone, equally",
      only: (who: string) => `Only ${who}`,
      nobody: "Nobody yet",
    },
    send: "Send to friends",
    sendText: (title: string) => `“${title}” is split in Non Bank. Open it to see your share.`,
    /** Over the button that sends the split: the friends who are only names so far. */
    waiting: (names: string) => `${names} can’t see this yet`,
    sendIn: "Send in Telegram",
    /** Next to it, for a friend without Telegram: a link to the split's page in a browser. */
    webLink: "No Telegram?",
    linkCopied: "Link copied. It opens in any browser.",
    deleted: "Split deleted",
    deleteFor: "It will disappear for everyone in it.",
    cancelPayback: "This didn’t happen",
    cancelAsk: "Cancel this payback?",
    cancelNote: "The debt will be as it was before, for both of you.",
    cancelYes: "Cancel it",
    cancelNo: "Keep it",
    created: (who: string) => `${who} added it`,
    changed: (who: string) => `${who} changed it`,
    removed: (who: string) => `${who} deleted it`,
    restored: (who: string) => `${who} brought it back`,
    change: {
      title: (before: string, after: string) => `Name: ${before} → ${after}`,
      total: (before: string, after: string) => `Total: ${before} → ${after}`,
      /** In the history of what was paid back. */
      amount: (before: string, after: string) => `Amount: ${before} → ${after}`,
      currency: (before: string, after: string) => `Currency: ${before} → ${after}`,
      payer: (before: string, after: string) => `Who paid: ${before} → ${after}`,
      date: (before: string, after: string) => `Date: ${before} → ${after}`,
      owed: (who: string, before: string, after: string) => `${who}: ${before} → ${after}`,
      paid: (who: string, before: string, after: string) => `${who} paid: ${before} → ${after}`,
      joined: (who: string) => `${who} is in`,
      left: (who: string) => `${who} is out`,
      lines: "Who had what",
      /** The same split, its shares typed another way from now on. */
      weights: { percent: "Shares: by percent now", parts: "Shares: by parts now", time: "Shares: by time now", amounts: "Shares: by amounts now" },
      web: "On the web page, without Telegram",
      /** Someone ticked their own items of the receipt (it stands under who did it, the reader too: so it names nobody); and with the last of them, or by a hand, it is shared out. */
      claimed: "Own items ticked",
      counted: "Everyone has ticked: shared out",
      other: "Details",
    },
    conflict: "Someone changed this split a moment ago. Have a look and try again.",
  },

  compose: {
    new: "New split",
    expense: "Expense",
    income: "Income",
    titleHint: "What was it?",
    titleEdit: "Title and note",
    noteHint: "A note, if it needs one",
    before: "Called so before",
    who: "Who is in it",
    /** The group next to the way of sharing, said aloud: the expense is in it, or was taken out of it here. A tap is the other one. */
    scan: "Scan a receipt",
    /** The button under a receipt that is nobody else's, and under one of money that came in. */
    addOwn: "Add as my own expense",
    addIncome: "Add as income",
    split: (amount: string) => `Split ${amount}`,
    fromReceipt: "The amount comes from the receipt",
    editItems: (n: number) => many(n, { one: "# item, tap to edit", other: "# items, tap to edit" }),
    category: "What kind of thing is it?",
    /** The kind is being worked out from what the expense is called. */
    guessing: "Choosing a kind…",
    /** Said of a kind that was chosen for the user, by what the expense is called. */
    guessed: "chosen by its name",
    /** What brings the keys back while the kinds are open in their place. */
    keys: "Back to the numbers",
    paidFor: (who: string, whom: string) => `${who} paid for ${whom}`,
    /**
     * The ways side by side at the top of an expense: what each is called,
     * and what stands under the amount while nobody is in it yet. Under an
     * expense of the user's own that is a word about the ways to share it,
     * until the first of them has been turned to.
     */
    slides: {
      in: { name: "Income", line: "Money that came in" },
      own: { name: "Your own expense", line: "Track your expense or swipe to split" },
      equal: { name: "Split evenly", line: "Choose who is in it" },
      items: { name: "Split by items in receipt", line: "Choose who had what" },
      amounts: { name: "Split unevenly", line: "Choose who is in it" },
      for: { name: "Pay for someone", line: "Choose who paid, and for whom" },
    },
    /** The same with everything known already, from another way or from before: it only has to be confirmed that it is shared like this. */
    again: { equal: "Confirm who is in it", items: "Confirm who had what", amounts: "Confirm each person’s share", for: "Confirm who paid, and for whom" },
    /** By items, before there is a receipt. */
    itemsScan: "Scan a receipt to assign items",
    /** Under the name of the way, once someone is in it: the name says how it is split, this says between whom. */
    ways: {
      equal: (paid: string, people: number) => `${paid}, split evenly between ${peopleOf(people)}`,
      amounts: (paid: string, people: number) => `${paid}, split by amount between ${peopleOf(people)}`,
      percent: (paid: string, people: number) => `${paid}, split by percent between ${peopleOf(people)}`,
      parts: (paid: string, people: number) => `${paid}, split by parts between ${peopleOf(people)}`,
      time: (paid: string, people: number) => `${paid}, split by time between ${peopleOf(people)}`,
      items: (paid: string, people: number) => `${paid}, split by items between ${peopleOf(people)}`,
    },
    /** The button that saves an expense as something else than it was saved as before. */
    saveAs: {
      in: "Save as income", own: "Save as my own expense", equal: "Save as split evenly", items: "Save as split by items", amounts: "Save as split unevenly", for: "Save as paid for someone",
    },
    /** What is still missing, in place of the sentence above. */
    /** Under the amount, of a receipt whose rest is left to these people: each ticks their own items (claims/). */
    waiting: (names: string) => `They tick their own items: ${names}`,
    /** The same with everyone in it asked, the user too. */
    waitingAll: "Everyone ticks their own items",
    problems: {
      people: "Choose who is in it",
      unassigned: (n: number) => many(n, { one: "# item has no owner yet", other: "# items have no owner yet" }),
      owedUnset: "Set each person’s share",
      owed: (total: string) => `Shares don’t add up to ${total}`,
      paid: (total: string) => `Payments don’t add up to ${total}`,
    },
    leave: "Leave without saving?",
    leaveNote: "What you typed will be lost.",
    leaveYes: "Leave",
    leaveNo: "Keep editing",
    mine: "Keep it as your own expense?",
    mineNote: "The split will disappear for everyone else in it.",
    mineYes: "Make it mine",
  },

  /** The steps that say who an expense is shared with, and how. */
  flow: {
    /** The companies of the last weeks, one tap each, over the list of everyone. */
    recent: "Recently together",
    step: (n: number, of: number) => `Step ${n} of ${of}`,
    next: "Continue",
    confirm: "Confirm",
    people: {
      title: "Who to split with",
      /** What comes of it: evenly the number of people says it all; otherwise it is asked next. */
      note: {
        equal: "By the number of people we work out how much each one owes.",
        items: "Then you say who had what.",
        amounts: "Then you say how much each share is.",
      },
      add: "New friend",
      newName: "Friend’s name",
      all: "Select all",
      none: "Deselect all",
      /** Under the name of a friend who has not opened the app yet. */
      notHere: "not here yet",
      hint: "A friend doesn’t need Telegram for this: they open your link, pick their name and see their share.",
      /** A tap on the key of a group whose rule has what these people share: a hand can't take it out. */
      ruled: "This group adds such splits automatically. You can change that on the group’s page.",
      selected: (n: number) => many(n, { one: "# selected", other: "# selected" }),
    },
    shares: { title: "How much is each share?" },
    /** The ways to give the shares. */
    units: { label: "Shares as", amounts: "Amounts", percent: "Percent", parts: "Parts", time: "Time" },
    /** Shares by time: the bill is for so many days, weeks or months, and whoever was there for less of it pays less. */
    time: {
      whole: "The whole time",
      in: "Counted in",
      /** Under the name of whoever has no number of their own. */
      same: "All along. Type fewer if not.",
      back: "Back to the whole time",
      /** What one day costs one person: the number that makes time easy to read. */
      one: {
        days: (amount: string, exact: boolean) => (exact ? `1 day is ${amount} each` : `1 day is about ${amount} each`),
        weeks: (amount: string, exact: boolean) => (exact ? `1 week is ${amount} each` : `1 week is about ${amount} each`),
        months: (amount: string, exact: boolean) => (exact ? `1 month is ${amount} each` : `1 month is about ${amount} each`),
      },
      none: "Type how long it was",
    },
    parts: {
      count: (n: number) => many(n, { one: "# part", other: "# parts" }),
      /** What a single part costs: the number that makes parts easy to read. */
      one: (amount: string, exact: boolean) => (exact ? `1 part is ${amount}` : `1 part is about ${amount}`),
      none: "Give someone a part",
      more: "One part more",
      fewer: "One part fewer",
    },
    paid: { title: "How much did each pay?", label: "What they paid", evenly: "Equally" },
    amounts: {
      upTo: (total: string) => `Enter up to ${total}`,
      left: (amount: string) => `${amount} left`,
      over: (amount: string) => `${amount} too much`,
      even: "Adds up",
      reset: "Reset all",
      exceeds: "More than the expense",
      exceedsNote: (over: string, from: string, to: string) => `That is ${over} more than was spent. Change the total from ${from} to ${to}?`,
      exceedsYes: (total: string) => `Set total to ${total}`,
      exceedsNo: "Go back and edit",
    },
    items: {
      which: (who: string) => `Which items did ${who} have?`,
      whichYou: "Which items did you have?",
      note: "Tap everything they had a part of, shared items too.",
      noteYou: "Tap everything you had a part of, shared items too.",
      count: (n: number, of: number) => `${n} of ${of} selected`,
      /** Every line at once, and none: said of things, where the same two links over the people are said of people. */
      all: "Select all",
      none: "Deselect all",
      skip: "Skip this person",
      orphans: (n: number) => many(n, { one: "# item still has no owner", other: "# items still have no owner" }),
      /**
       * The way to have the app hand the receipt out by what such items were on the receipts before. Under it, what it goes by: what
       * the user has shared before. Where that is enough for a part of the receipt only, the line says so instead, and for how many
       * of its items.
       */
      magic: "Split automatically",
      magicAll: "Based on your past expenses",
      magicSome: (n: number, of: number) => `Partly: ${n} of ${of} items`,
      /** On what opens how a line is shared: who else has it stands there. */
      share: (line: string) => `How ${line} is shared`,
      /** Next to who else has a line, when it is not shared equally: one word for how. */
      byParts: "by parts",
      byPercent: "by percent",
    },
    /** One line of a receipt: who shares it, and in what proportions. */
    line: {
      note: "Who shares it, and how.",
      label: "Shared",
      items: "By items",
      even: "Equally",
      /** What "by items" means: it is how a fee, a tip or a discount is shared unless someone says otherwise. In the words the card of a split says it in (`receipt.charges`). */
      itemsNote: "Shared by everyone in proportion to their items.",
      nobody: "Tick who shares it",
      done: "Done",
    },
    review: {
      title: "Review the split",
      note: "Tap a person to see what their share is made of.",
      items: (n: number) => many(n, { one: "# item", other: "# items" }),
      /** The way to every line of the receipt with who had it, to read before it is confirmed. */
      receipt: "The whole receipt",
      receiptNote: (n: number) => many(n, { one: "# line, and who had it", other: "# lines, and who had each" }),
      /** Where the app handed the receipt out: over the items it didn't know, over the lines that are somebody's, and what the star on a line says. */
      open: "No owner yet",
      rest: "The rest",
      auto: "automatic",
    },
    payer: {
      title: "Who paid",
      note: "Select who paid for it upfront.",
      more: "Someone else, or several people",
    },
    payers: {
      title: "Who paid upfront",
      note: "Pick everyone who paid. They owe less: a part of the cost is already covered.",
    },
    for: {
      payer: "Who pays",
      payerNote: "Select who is paying for it.",
      other: "Who is it for",
      otherNote: "They owe the full amount back.",
    },
  },

  receipt: {
    title: "Receipt",
    /** At its head, when it was bought: what the paper says, and not the date of the expense. */
    bought: "Date on the receipt",
    items: (n: number) => many(n, { one: "# item", other: "# items" }),
    total: "Total",
    add: "Add a line",
    /** Next to it: a line that no receipt prints, added on top of what was bought as a percent of it or as an amount. */
    extra: "Tip or markup",
    type: "Type the items in",
    remove: "Remove the receipt",
    removed: "Receipt removed",
    charges: "Shared by everyone in proportion",
    mismatch: (lines: string, total: string) => `The lines add up to ${lines}, the receipt says ${total}. Check the prices.`,
    /**
     * What the friends ask who drop in under a receipt of the user's own, or of an expense shared evenly: a bubble of a few words, that is
     * tapped for a yes. It names the way it leads to, by items: a plain "split with friends" was taken for any way of sharing.
     * That is more than one line has room for next to them, and so it is written in two, each short enough for the narrowest
     * screen: the bubble is as wide as the longer one, not as wide as the room that is left.
     */
    friends: "Split by items\nwith friends?",
    line: {
      name: "Name", item: "Item", new: "New line",
      kind: "What the line is",
      /** In the place of a name, for what paying itself cost. */
      markupHint: "Markup: card fee, bank rate",
      unit: "Given as",
      /** What a percent comes to, or what percent an amount is: "€8.42 of €84.15", "10% of €84.15". */
      of: (part: string, whole: string) => `${part} of ${whole}`,
    },
  },

  scan: {
    title: "Scan a receipt",
    camera: "Take a photo",
    gallery: "Choose from gallery",
    sample: "Try a sample receipt",
    reading: "Reading the receipt",
    /** Under "Reading the receipt": at first, after a quarter of a minute, and when it has been most of a minute. */
    readingNotes: ["Usually about ten seconds", "A long receipt takes a little longer", "Still reading: it can take up to a minute"] as readonly string[],
    found: (n: number) => many(n, { one: "# line found", other: "# lines found" }),
    failed: "Couldn’t read this receipt",
    failedNote: "Try again with more light and the whole receipt in the picture, or type the lines in.",
    /** Why a photo could not be read, when it is not the photo's fault. */
    offline: "No connection",
    offlineNote: "The photo couldn’t be sent. Try again when you are online, or type the lines in.",
    limit: "No scans left for today",
    limitNote: (when: string) => `There are more ${when}. Until then the lines can be typed in.`,
    limitSoon: "tomorrow",
    busy: "The reader isn’t answering",
    busyNote: "It’s not your photo. Try again in a minute, or type the lines in.",
    empty: "No lines found in this photo",
    emptyNote: "Is it a receipt? Try again with the whole of it in the picture, or type the lines in.",
    /** A photo sent to the bot's chat is on its way to the app. */
    fetching: "Getting your photo from the chat",
    gone: "That photo is no longer here",
    goneNote: "The button under it works for a day. Send the photo to the bot again, or take one here.",
    note: "Up to three photos of one receipt",
  },

  friend: {
    owesYou: (who: string) => `${who} owes you`,
    youOwe: (who: string) => `You owe ${who}`,
    /** Before the second debt and each one after it, when they are in several currencies: "You owe Boris €16.15 and RSD 1,200". */
    and: "and",
    settled: "You’re all square",
    settle: "Settle up",
    remind: "Remind",
    reminded: (who: string) => `${who} gets a message from the bot`,
    remindedAlready: "You reminded them recently. Give it a couple of days.",
    invite: "Invite",
    inviteNote: (who: string) => `${who} isn’t in Non Bank yet. Send a link so they see what you share.`,
    /** For a friend without Telegram: a page in a browser with everything the two share, and the words that go with its link. */
    webLink: "No Telegram? All of it in a browser",
    linkText: "Everything we’ve split in Non Bank, and how we stand.",
    together: "What you shared",
    rename: "Rename",
    removed: (who: string) => `${who} removed`,
    inUse: "They are in a split, or in a group others see too. Take them out of it first.",
    nothing: "Nothing shared yet",
    /** A friend added by name, on a screen of their own. */
    new: "New friend",
    newNote: "A name is all it takes. Their cat stays grey until they open a link from you in Telegram.",
    /** On the block their cat stands on, before a name is typed. */
    noName: "?",
    /** Where to pay a friend, as they wrote it themselves, and the user's own note about a friend: what the row that copies either is called. */
    pay: (who: string) => `Where to pay ${who}`,
    note: "Your note",
    payCopied: "payment details",
    noteCopied: "the note",
  },

  settle: {
    title: "Settle up",
    iPay: "I pay",
    theyPay: (who: string) => `${who} pays`,
    slidePay: (who: string) => `Slide to pay ${who}`,
    slideGot: (who: string) => `Slide when ${who} has paid`,
    paid: (who: string) => `You paid ${who} back`,
    got: (who: string) => `${who} paid you back`,
    note: "It counts at once. The other side gets a message and can cancel it.",
    /** Every debt between the two, closed at once: its chip, before those of each debt, and what stands under the coin. */
    all: {
      chip: (n: number) => (n === 2 ? "Both debts" : `All ${n} debts`),
      closes: (n: number) => `Closes ${n === 2 ? "both" : `all ${n}`} debts in full`,
      rate: "Added up at the market rate",
      /** Some of it is owed one way and some the other: what is paid is the difference, by the one who owes more. `mine`: that is the user. */
      between: (mine: boolean) => `${mine ? "Your debts minus theirs" : "Their debts minus yours"}, at the market rate`,
      /** The one outweighs the other: nothing is paid. */
      even: "Slide to call it even",
      done: (who: string) => `You and ${who} are all square`,
    },
    /** What the two owe each other once a sum typed on the keys is paid, in the row of those keys. */
    after: {
      /** Nothing is owed once it is paid: two lines, the second of them one of these. */
      then: "After this",
      square: "all square",
      /** The friend is owed in other currencies as well: only this one is even. */
      squareIn: (currency: string) => `all square in ${currency}`,
      /** Something still is: these, and the sum under them. */
      theyStill: (who: string) => `${who} will still owe you`,
      they: (who: string) => `${who} will owe you`,
      iStill: (who: string) => `You’ll still owe ${who}`,
      i: (who: string) => `You’ll owe ${who}`,
    },
    /** What was paid back, put right: the sheet, its two sides, and what is said when it is saved. */
    change: "Change payback",
    iPaid: "I paid",
    theyPaid: (who: string) => `${who} paid`,
    changeNote: "The other side gets a message about the change.",
    changed: "Payback changed",
    counts: (sum: string) => `Counts as ${sum}`,
    /** The rate a payback in another currency is counted at. It is the market's, so about what a bank gives and not the same. */
    rate: (one: string, other: string) => `Market rate: ${one} ≈ ${other}`,
    /** Paying with the wallet that is part of Telegram: its form opens with the friend and the sum in it. */
    wallet: {
      pay: "Pay with Telegram wallet",
      /** What it would send: that wallet has one coin, and the sum is turned into it at the market rate. "GRAM 23.52 at the market rate". */
      atRate: (sum: string) => `${sum} at the market rate`,
      /** Under the coin once that form was opened, or once where to pay the friend was copied: the app cannot see whether the money went. */
      sent: "Sent it? Slide the coin to count it: the transfer can’t be seen from here.",
      slide: "Slide once it’s sent",
      /** In a browser there is no wallet to open. */
      outside: "Telegram opens its wallet here, with the sum filled in",
    },
  },

  expenses: {
    spent: (month: string) => `Spent in ${month}`,
    earned: (amount: string) => `${amount} came in`,
    planned: "Coming up",
    search: "Search",
    all: "All",
    emptyMonth: "Nothing that month",
    deleted: "Expense deleted",
    /** Asked before one of the user's own is deleted. */
    deleteAsk: "Delete this expense?",
    deleteIncomeAsk: "Delete this income?",
    deleteNote: "It goes from your list and from the month’s total.",
    deleteRepeatAsk: "Delete this repeating expense?",
    deleteRepeatNote: "It won’t be added any more. What it has added so far stays.",
    inDays: (n: number) => many(n, { one: "in # day", other: "in # days" }),
  },

  /** An expense or income of the user's own, on its card. */
  expense: {
    split: "Split it with friends",
    planned: (day: string) => `Planned for ${day}`,
    /** The facts of an expense, each on a line of its own. */
    kind: "Category",
    /** What an expense of one's own is called until it is given a name: after what it is filed under, or simply this where that is nothing in particular. */
    mine: { of: (category: string) => `My ${category}`, expense: "My expense", income: "My income" },
    plain: "Yours alone: nobody else sees it.",
    plainIncome: "Came in to you: nobody else sees it.",
    gone: "This expense is gone",
    goneNote: "It was deleted, here or on another device.",
  },

  repeat: {
    title: "Repeat",
    never: "Doesn’t repeat",
    day: "Every day",
    week: (day: string) => `Every ${day}`,
    month: (day: number) => `Monthly on the ${ordinal(day)}`,
    year: (date: string) => `Every year on ${date}`,
    /** How often, in a word: what stands under the day of an expense that comes back. */
    short: { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" },
    remind: "The bot will remind you that day",
  },

  /** A split that is made by itself: planned for a day ahead, or repeating. */
  plan: {
    ahead: "Added by itself that day. The bot tells everyone in it.",
    next: (day: string) => `This one now, the next by itself ${day}`,
    planned: (day: string) => `Planned: it is added ${day}`,
    repeats: (day: string) => `It repeats: the first is added ${day}`,
    changed: (day: string) => `Saved: the next is added ${day}`,
    ended: "It won’t be added any more",
    /** Asked before a split that is made by itself is deleted. */
    deleteAsk: "Delete this planned split?",
    deleteNote: "It won’t be added any more. Splits it has added so far stay.",
    split: "split",
    card: {
      repeats: (how: string) => `Repeats: ${how}`,
      title: "Added by itself",
      mine: "You set this split up to come back. Each one is added on its day, and the bot tells everyone in it.",
      theirs: (who: string) => `${who} set this split up to come back. Each one is added on its day. Anyone in it can stop that.`,
      edit: "Change what comes next",
      stop: "Stop repeating",
      stopped: "It won’t be added again",
    },
  },

  categories: {
    groceries: "Groceries", food: "Food", transport: "Transport", rent: "Rent", utilities: "Utilities", subscription: "Subscriptions",
    entertainment: "Fun", hotel: "Stay", fashion: "Clothes", healthcare: "Health", electronics: "Tech", maintenance: "Repairs",
    education: "Learning", family: "Family", pet: "Pets", gift: "Gifts", salary: "Salary", investments: "Investments", general: "Other",
  },

  category: {
    title: "Categories",
    settingsNote: "Add your own, rename, remove",
    add: "New",
    new: "New category",
    /** One looked up by its name: on its bubble in the field, and in the line it is typed into. */
    find: "Find",
    findOne: "Find a category",
    edit: "Category",
    name: "Name",
    picture: "Picture",
    ownPicture: "Search, or type any emoji",
    /** The groups every emoji there is stands in, under the pictures that are offered first. */
    groups: {
      food: "Food & drink", travel: "Travel & places", activities: "Activities", objects: "Objects", nature: "Animals & nature",
      smileys: "Smileys", people: "People", symbols: "Symbols", flags: "Flags",
    },
    taken: "There is a category with this name already",
    pictureTaken: "Another category has this picture. Pick a different one.",
    deleted: (title: string) => `“${title}” is removed`,
    note: (general: string) => `Expenses of a removed category stay, and count as “${general}”.`,
  },

  tip: {
    row: "Say thanks",
    rowNote: "With Telegram Stars, if you like Non Bank",
    title: "Like Non Bank?",
    text: "It’s free and has no ads. If it saves you some arguing over bills, you can thank its makers with Telegram Stars.",
    send: (stars: number) => `Send ${stars} Stars`,
    note: "It’s a donation, with nothing in return.",
    thanks: "Thank you!",
    came: (stars: number) => `${stars} Stars help keep Non Bank free for everyone.`,
    failed: "Telegram didn’t take the payment. Nothing was sent.",
  },

  account: {
    name: "Your name",
    nameHint: "As in Telegram",
    nameNote: "Friends see it in splits and in the bot’s messages. Leave it empty to go by your name in Telegram.",
    support: "Help and support",
    supportNote: "Questions, ideas, something broken",
    delete: "Delete account",
    deleteTitle: "Delete everything?",
    deleteOwn: "Your own expenses, categories and settings are removed from your Telegram cloud.",
    deleteSplits: "Splits that only you can see are deleted. In splits with other people your name stays, so that they still see who owed what, but it is no longer tied to your Telegram.",
    deleteFiles: "Files the bot has sent you stay in your chat with it. This can’t be undone.",
    deleteYes: "Delete",
    deleteHalf: "Your splits are deleted, but your Telegram cloud didn’t answer. Try once more to remove your own expenses too.",
    gone: "Everything is deleted",
    goneNote: "Thank you for trying Non Bank. Open the app again whenever you like: it starts from a clean page.",
  },

  settings: {
    title: "Settings",
    currency: "Main currency",
    currencies: "Currency",
    currencyNote: "Totals are shown in it",
    messages: "Messages from the bot",
    messagesNote: "New splits, changes, paybacks and reminders",
    remind: "Remind me of planned expenses",
    sounds: "Sounds",
    language: "Language",
    /** The first of the languages to pick from: whichever Telegram itself is in. */
    languageAuto: "As in Telegram",
    languageFailed: "This language couldn’t be loaded. Try again when you are online.",
    export: "Export",
    exportNote: "A file with your data, in your chat with the bot",
    exportHow: "The bot sends the file to your chat with it. On its way the file passes through our server, which doesn’t keep it.",
    exportAll: "Everything",
    exportAllNote: "One file with your expenses and splits. Import brings your own expenses back from it.",
    exportTable: "Table",
    exportTableNote: "Expenses, income and your share of splits, for Excel, Numbers or Google Sheets",
    exported: "Sent. The file is in your chat with the bot.",
    exportEmpty: "There is nothing to export yet",
    oneAtATime: "One file at a time. Try again in a few seconds.",
    copies: "Monthly copy",
    copiesNote: "Every 30 days the bot sends you a file with your own expenses",
    import: "Import",
    importNote: "A file from Export, the iPhone app or another split app",
    importing: "Importing",
    restore: "Bring this copy back?",
    restoreNote: (date: string, expenses: number, repeats: number) =>
      `${date ? `Made on ${date}: ` : ""}${many(expenses, { one: "# expense", other: "# expenses" })}${repeats > 0 ? ` and ${many(repeats, { one: "# repeating one", other: "# repeating ones" })}` : ""}.`,
    restoreHow: "What is in the file replaces the same expenses here; everything else stays as it is. Splits aren’t touched: they are kept on our server.",
    restoreOther: (name: string) => `The copy was made in another Telegram account${name ? `, ${name}’s` : ""}.`,
    restoreYes: "Bring back",
    restored: (expenses: number) => `${many(expenses, { one: "# expense is", other: "# expenses are" })} back`,
    imported: (splits: number, expenses: number) =>
      `${many(splits, { one: "# split", other: "# splits" })} and ${many(expenses, { one: "# expense", other: "# expenses" })} are here`,
    adjusted: (titles: string) => `Amounts didn’t add up in: ${titles}. Have a look at them.`,
    whoAreYou: "Which one are you?",
    whoAreYouNote: (title: string) => `A friend has already imported “${title}”`,
    storage: "Telegram cloud",
    storageNote: (percent: string) => `${percent} used by your expenses`,
    searchCurrency: "Search currencies",
    /** The two lists of the sheet: the money of countries, and coins. While something is looked for, each says how much of it it has: "Crypto · 6". */
    kinds: { label: "Kind of money", money: "Currencies", coins: "Crypto", found: (kind: string, n: number) => `${kind} · ${n}` },
    /** Under the list, one small line. What kind of rates these are, so nobody takes a total for what a bank will charge. */
    ratesNote: "Rates are approximate",
    /** And whose: CC gives the rates and asks to be named next to them. Its address is the name, and the way there. */
    ratesBy: "ccvia.app",
    /** What one currency is worth in another, at the market rate: "1 EUR ≈ 117.81 RSD". */
    oneIs: (one: string, other: string) => `${one} ≈ ${other}`,
    noRate: (codes: string) => `No market rate for ${codes}`,
  },

  invite: {
    from: (who: string) => `${who} split this with you`,
    which: "Which one are you?",
    you: (who: string) => `Here you’re ${who}`,
    yourShare: (sum: string) => `Your share is ${sum}`,
    notMe: "That’s not me",
    notYours: "Then this split isn’t yours",
    notYoursNote: (who: string) => `The link was for ${who}. The split is off your list.`,
    itsMe: (who: string) => `I’m ${who}`,
    expired: "This link no longer works",
    expiredNote: "Ask your friend to send a new one.",
    taken: "Someone else has already taken this name",
    all: "Everyone in this split already has an owner",
  },

  /** Someone opened the app's address in an ordinary browser. */
  outside: {
    title: "Non Bank lives in Telegram",
    note: "Open it from the bot there: Telegram tells the app who you are.",
    site: "About Non Bank",
  },

  errors: {
    offline: "No connection. Try again in a moment.",
    internal: "Something went wrong on our side. Try again.",
    unauthorized: "Telegram session is over. Close the app and open it again.",
    cantWrite: "The bot can’t write to you yet. Allow it to, and try again.",
    /** The user's own expenses are kept there. What didn't fit is not lost: it waits on this device. */
    full: "Your Telegram cloud is full, so this stays on this device only. Delete some of your own expenses to make room.",
  },
};

function ordinal(day: number): string {
  const suffix = many.ordinal(day, { one: "st", two: "nd", few: "rd", other: "th" });
  return `${day}${suffix}`;
}

export type Strings = typeof en;
