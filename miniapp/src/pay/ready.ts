// The shortcut that is given along ready-made, for whoever pays with an iPhone.
//
// Shortcuts are made and shared on an iPhone, and nowhere else. So this is
// the link to one that was: it holds everything but the address, which the
// phone asks for as the shortcut is added. Since iOS 27 the automation that
// runs it is inside as well. Up to iOS 26 an automation can't be shared, and
// that much stays to be done by hand.
//
// How it is made, and what has to be looked at before a link goes here:
// docs/telegram-bots.md, «Готовая команда для Apple Pay».

/** "https://www.icloud.com/shortcuts/…"; null as long as nobody has made one: the steps are done by hand then. */
export const READY: string | null = null;
