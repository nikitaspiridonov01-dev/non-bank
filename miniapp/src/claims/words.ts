// Words of a receipt that everyone ticks their own items of (this folder,
// and the step of the walk through the people that leaves the rest to
// them). They are fetched with those, and in other languages with the rest
// of the language: see i18n/parts.ts.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  /**
   * Under the button of a step that asks whose items are whose: the rest is left to the people it is shared with, each on their own
   * phone. It names what the tap does, asking them: "Friends tick their own" read as a fact, and nobody knew that it was a way on.
   */
  hand: {
    one: (name: string) => `Ask ${name} to tick their own`,
    friends: "Ask friends to tick their own",
    rest: "Ask the others to tick their own",
  },
  /** The screen one person ticks their own on. */
  mark: {
    /** Its button, with so many items ticked, and with none. */
    done: (n: number) => `Done, ${n} ticked`,
    none: "Nothing here is mine",
    /** Said once it is sent: the receipt waits for others still, or this was the last word and it is shared out. */
    saved: "Your items are ticked",
    counted: "Everyone has ticked: the split is worked out",
    /** Opened too late: somebody shared it out meanwhile. */
    late: "This receipt is shared out already",
  },
  /** On the card of a split that waits for ticks. */
  card: {
    /** What it waits for: the reader alone, the reader and others, others only. */
    you: "Tick which items were yours. Everyone else has, so the split is worked out right after.",
    youAnd: (names: string) => `Tick which items were yours. Still to tick theirs: ${names}.`,
    them: (names: string) => `Still to tick their items: ${names}. Until then nobody owes anything.`,
    /** Nobody is left to ask, and the receipt isn't shared out all the same. */
    loose: (n: number) => (n === 1
      ? "Everyone has ticked, but 1 item is still nobody’s. Share it out to finish the split."
      : `Everyone has ticked, but ${n} items are still nobody’s. Share them out to finish the split.`),
    unclear: "Everyone has ticked, but the shares don’t add up. Share the receipt out by hand to finish.",
    mark: "Tick my items",
    /** Next to the heading of the receipt, once the reader has ticked. */
    again: "Change my ticks",
    /**
     * Under the words about who is still to tick. Not waiting any longer: whoever taps it says whose every item is, as they always could.
     * It says both, what it ends and what there is to do: "Share it out by hand" alone, at the bottom of the card, told nobody what it was for.
     */
    finish: "Don’t wait: tick for the others",
    rest: "Share out the rest",
  },
  /**
   * The ways to a split that waits which need no Telegram, in a line under the button that sends it there: what they have in common, the
   * link to its page in a browser, and that page as a code on the screen for the people at the table. Then what the picture of the code
   * is, and the sheet it is on.
   */
  code: {
    without: "Without Telegram:",
    link: "Link",
    show: "QR code",
    label: "QR code",
    title: "Show this code to friends",
    note: "They point a phone camera at it and tick their own items. No Telegram needed.",
  },
};

export type ClaimsWords = Loose<typeof en>;

export let c: ClaimsWords = partWords("claims") ?? en;
onLanguage(() => { c = partWords("claims") ?? en; });
