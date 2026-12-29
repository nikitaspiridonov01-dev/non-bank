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
// How it is made, and what has to be looked at before a link goes here:
// docs/telegram-bots.md, «Готовая команда для Apple Pay».

/** "https://www.icloud.com/shortcuts/…"; null as long as nobody has made one: the steps are done by hand then. */
export const READY: string | null = null;
