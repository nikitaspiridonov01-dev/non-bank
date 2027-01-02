// The shortcut that is given along ready-made, for whoever pays with an iPhone.
//
// Shortcuts are made and shared on an iPhone, and nowhere else. So this is
// the link to one that was, the same one for everybody. Whose payments it
// tells of, it finds out by itself: run by hand for the first time, it is
// given something to go by, keeps it, which shortcuts can do since iOS 27, and
// opens the app with it (packages/server/src/purchases.ts, `hearShortcut`).
// Since iOS 27 the automation that runs it is inside as well. Up to iOS 26
// there is neither: it is all done by hand there.
//
// The server a shortcut tells of payments is written inside it, so each
// server has a shortcut of its own: the one made for the test bot would send
// a payment made with the real app to the test server, where nobody waits
// for it.
//
// How it is made, and what has to be looked at before a link goes here:
// docs/telegram-bots.md, «Готовая команда для Apple Pay».

/** Tells https://staging.non-bank.app/pay. */
const FOR_TESTS = "https://www.icloud.com/shortcuts/9482dedc926b45e28041bed3a29d4f5b";
/** Tells https://non-bank.app/pay. Null until it is made and looked at. */
const FOR_PEOPLE: string | null = null;

/** The shortcut for the app at that host: only on non-bank.app itself is it the people's one. */
export const readyAt = (host: string): string | null => (host === "non-bank.app" ? FOR_PEOPLE : FOR_TESTS);

/** Null as long as nobody has made one, or something is found to be wrong with it: the steps are done by hand then. */
export const READY: string | null = readyAt(globalThis.location?.hostname ?? "");
