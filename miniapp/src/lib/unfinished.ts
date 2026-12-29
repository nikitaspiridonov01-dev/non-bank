// What was being put together when the app was closed isn't lost. For as
// long as an expense, a split or a payback is on the screen, the part this
// is the way to (unfinished/) keeps it on the phone as it stands, and the
// next time the app is opened it waits next to the plus. It is over once it
// is saved, or once the user has left it in so many words.

import type { Minor, RepeatRule } from "@nonbank/core";
import { useEffect, useRef, useState } from "react";
import type { Scanned } from "../data/store.ts";
import { useStore } from "../data/view.ts";
import type { Draft, Way } from "./draft.ts";
import type { Step } from "./flow.ts";
import { later } from "./later.ts";
import type { Book } from "./ways.ts";

/** Until it is here nothing is kept: the app has only just been opened then. */
export const unfinishedPart = later(() => import("../unfinished/index.ts"), true);

/** Where the steps of a split stand: the pile of them, and what they have made of the expense by now. */
export interface Steps {
  path: readonly Step[];
  /** With what is ticked and typed on the step in front, as if its button had been pressed. */
  work: Draft;
  /** What was read from a receipt in this run, without its lines: those are in the expense. */
  scanned: Scanned | null;
  printed: Minor | null;
  /** The receipt it had before that one, for whoever turns back. */
  before: Pick<Draft, "lines" | "currency" | "bought"> | null;
  /** They were told something the expense doesn't have yet. */
  changed: boolean;
}

/** An expense that isn't saved yet, a new one or one that is being changed, with all that was said about it. */
export interface HalfExpense {
  kind: "expense";
  /** What is being changed, by its id, and which version of it, where it has those. A new one is none of these. */
  of: {
    split?: string | undefined; expense?: string | undefined; repeat?: string | undefined; plan?: string | undefined; version?: number | undefined;
    /** It was opened from its card, which lies under it. */
    card?: boolean | undefined;
  };
  book: Book;
  rule: RepeatRule | null;
  /** Something was said on its own screen, not only in its steps. */
  touched: boolean;
  /** Its kind is the user's choice; and it is what its receipt was read to be of. */
  picked: boolean;
  read: boolean;
  /** What it was filed under before it was turned into money that came in. */
  spent: { category: string; emoji: string } | null;
  printed: Minor | null;
  /** What it will be saved under: the same for every try, so that no try makes a second one. */
  ids: { own: string; split: string; plan: string; at: number };
  /** Its button was pressed, and it was on its way to be saved. */
  saving: boolean;
  /** `as`: they ask for another way than the one in the middle of the expense. */
  steps: (Steps & { as?: Way | undefined }) | null;
}

/** A payback that hasn't landed yet: the sheet it is made on, as it was left (screens/Settle.tsx). */
export interface HalfPayback {
  kind: "payback";
  person: string;
  group?: string | undefined;
  /** What stood between the two. Should that be something else by now, this payback is about nothing any more. */
  debts: readonly (readonly [currency: string, amount: Minor])[];
  /** What is paid, as it is said: never less than something. */
  sum: readonly [amount: Minor, currency: string];
  currency: string;
  paidIn: string | null;
  turned: { paid: Minor; counts: Minor } | null;
  all: boolean;
  text: string;
  ahead: "me" | "them";
  sentFor: string | null;
}

export type Half = HalfExpense | HalfPayback;

/** Something that is opened again where it was left. `run`: which one of those that are kept. */
export interface Resumed<T extends Half = Half> { run: string; half: T }

export interface Keeping {
  /** It may have changed. It is asked about a moment later, once for all that happens until then. */
  tell: () => void;
  /**
   * It is on its way to be saved, and may be off the screen before that is
   * over. Then it is for whoever saves it to say how that ended: `end`, or
   * `left`. With false it goes on where it was.
   */
  saves: (on: boolean) => void;
  readonly saving: boolean;
  /** It is finished, or the user is done with it. What this gives back takes that back. */
  end: () => () => void;
  /** It is off the screen, and waits to be opened again from now on, if there is anything left of it. */
  left: () => void;
  /** Where its steps stand, for as long as they are open: they say so themselves (screens/flow/Flow.tsx). */
  steps: (() => Steps | null) | null;
}

/**
 * Keeps what a screen is putting together, for as long as that is on it.
 * `half` says what there is of it by now: null when that is nothing worth
 * keeping. With `closes` it is only ever the user who takes it off the
 * screen, and is done with it by that.
 */
export function useKeeping(run: string, half: () => Half | null, closes = false): Keeping {
  const store = useStore();
  const latest = useRef(half);
  latest.current = half;
  const [keeping] = useState(() => {
    const keeper = () => unfinishedPart.now()?.keeperOf(store);
    const told = () => keeper()?.tell(run, () => latest.current());
    const made = {
      saving: false,
      steps: null,
      tell: () => { if (!made.saving) told(); },
      saves: (on: boolean) => {
        made.saving = on;
        told();
        if (on) keeper()?.flush();
      },
      end: () => keeper()?.end(run) ?? (() => {}),
      left: () => keeper()?.left(run),
    };
    return made as Keeping;
  });
  useEffect(keeping.tell);
  useEffect(() => () => {
    if (keeping.saving) return;
    if (closes) keeping.end();
    else keeping.left();
  }, [keeping, closes]);
  return keeping;
}
