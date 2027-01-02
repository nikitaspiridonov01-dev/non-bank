import { type Category, GENERAL, type Minor, dateOfReceipt, localDay, recentSetups, unassigned } from "@nonbank/core";
import { type PastReceipt, corrected } from "@nonbank/core/receipt/habits";
import { PresenceContext, usePresence } from "motion/react";
import { type ReactNode, startTransition, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Scanned } from "../../data/store.ts";
import { nameOf, useApp, useStore } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { useBack } from "../../lib/back.ts";
import { type Draft, type Way, draftPayers, draftTotal, paidEvenly, payingFor, withLines, withPeople } from "../../lib/draft.ts";
import { type Start, type Step as Asked, afterPeople, firstSteps, isLow, isSheet, payerSteps, standing } from "../../lib/flow.ts";
import { list } from "../../lib/format.ts";
import { type Guess, filedAs, guess, pastWith } from "../../lib/guess.ts";
import { READY_MS } from "../../lib/later.ts";
import { STEP_ASIDE, pale, thrownMs } from "../../lib/swipe.ts";
import { typedAmount, typing } from "../../lib/typed.ts";
import type { Keeping, Steps } from "../../lib/unfinished.ts";
import type { Weights } from "../../lib/weights.ts";
import { haptic } from "../../telegram.ts";
import { Avatars } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Sheet, THERE, Tap, useLetGo } from "../../ui/kit.tsx";
import { type Pulling, usePull } from "../../ui/pull.ts";
import { COMES_MS } from "../../ui/rise.ts";
import { OUT, Place, SLIDE, Strip, pulledBack, underway } from "../../ui/slide.ts";
import { toast } from "../../ui/toast.tsx";
import { byUse, holds, useGroups } from "../../lib/groups.ts";
import { AddFriend, Roster, useFriendSearch, useRanked } from "../People.tsx";
import { AmountsStep } from "./Amounts.tsx";
import { ItemsStep, ReviewStep } from "./Items.tsx";
import { LineStep } from "./Line.tsx";
import { ReceiptStep, ScanSheet } from "./Receipt.tsx";
import { Step } from "./Step.tsx";
import "./flow.css";

/**
 * A step of the run, each time it is come to one of its own: what it asks,
 * where it stands, and what has to be known of it once another one is in
 * front. The steps lie over one another like the screens of the app do (see
 * nav.tsx), and turn the way those do: a step comes from the right, and the
 * one it covers goes aside a little.
 */
interface Turned {
  /** The later it came, the higher it lies. */
  key: number;
  step: Asked;
  place: Place;
  /** Where it goes when it is no longer in front: aside, under or beside the one that comes, or out to the right. */
  aside: number;
  /** It was typed into, and had all of the screen for that. */
  raised: boolean;
  /** How far it was scrolled: it comes back as it was left, also when it was taken off the page meanwhile. */
  top: number;
  /** How many times it was begun anew. */
  times: number;
}
let keys = 0;
const turned = (step: Asked, at: number, aside = 0): Turned => ({ key: ++keys, step, place: new Place(at, pale), aside, raised: false, top: 0, times: 0 });
/**
 * Where a step waits under the one after it. When the two are not of one
 * height it is beside it: a step that takes the whole screen is followed by
 * a sheet under the plank of the expense, and over that sheet the cats show:
 * there is nothing for the whole one to lie under. Pale and half aside, its
 * heading stood across the cats and the sky ended in the middle of it. So
 * the two go side by side instead, as one strip, each as it is: where the
 * whole one ends, the plank and the sheet begin.
 */
const waits = (low: boolean, next: Asked) => (!low && isLow(next) ? -OUT : -STEP_ASIDE);
/** The steps of a run that is opened: the last of them is in front, and the ones before it lie under it. */
const laid = (steps: readonly Asked[], from: number): Turned[] => steps.map((step, i) => {
  const next = steps[i + 1];
  const at = next ? waits(isLow(step), next) : from;
  return turned(step, at, at);
});
/** The steps have turned: the one that left is out of sight, and there is time for the one that is under it now. */
const TURNED_MS = SLIDE.duration + 20;
/** So many may still be on their way when the next one comes. */
const AT_ONCE = 3;
/** How long the whole run takes to go down again, and a sheet that was in front of it. */
const LEAVES_MS = 340;
const SHEET_GOES_MS = 450;

/**
 * Who an expense is shared with, asked one step at a time. The run works on
 * a copy: leaving it halfway leaves the expense as it was. Only a receipt
 * that was read and checked stays, because reading it took a while.
 *
 * How to share it at all is not asked here: the way is the one in the
 * middle of the expense. Where a step is only people to tap, it is a sheet
 * under the plank of the expense, and the cats on the plank are the ones
 * ticked so far (`onPreview`).
 *
 * The step that asks for a receipt is a sheet over the expense itself
 * (`isSheet`): the run stands out of sight under the screen meanwhile, and
 * rises from there with what was read. `onSheet` hears which of the two it
 * is, so the expense under a sheet stays as it is.
 *
 * Should the app be closed in the middle of it, the run goes on where it
 * was the next time: `keeping` hears where it stands, and `kept` is where
 * it stood.
 */
export function Flow({ draft, way, own = false, start, photo, printed: firstPrinted, still = false, chosen = false, kept, keeping, covered = false, rules, byItems, onPreview, onSheet, onReceipt, onDone, onClose }: {
  draft: Draft;
  /** The group whose rule takes such an expense by itself, if one does. Nothing where a hand has kept the expense out of groups. */
  rules?: ((draft: Draft) => { id: string } | undefined) | undefined;
  /** The way in the middle of the expense. While nobody is in it, the draft alone doesn't tell which one it is. */
  way: Way;
  /** Something the user spent on their own, or shares evenly: under its receipt friends ask for it to be shared by its items. */
  own?: boolean;
  start: Start;
  /** With the start "photo": which one, by the id in the button under the bot's answer. */
  photo?: string | undefined;
  printed: Minor | null;
  /** Already in place when the screen under it arrives. */
  still?: boolean;
  /** What the expense is filed under is the user's own choice: a receipt doesn't file it anew. */
  chosen?: boolean;
  kept?: Steps | undefined;
  keeping: Keeping;
  /** A sheet of the expense lies over it: the keys of a computer are not for the step then. */
  covered?: boolean;
  /**
   * What the expense would be with what is picked right now, while a step leaves its cats in sight; null when there is nothing to
   * show beyond the expense itself. `asking` while that step asks who is in it: whoever is ticked next lands among the cats.
   */
  onPreview: (draft: Draft | null, asking: boolean) => void;
  /** The step in front is a sheet over the expense, which shows whole around it, or a step that covers it. */
  onSheet?: (sheet: boolean) => void;
  /** A receipt was read and checked, and the expense has it. `on`: the run goes on from there to who had what, whatever way the expense is shared so far. */
  onReceipt: (changes: Partial<Draft>, printed: Minor | null, on: boolean) => void;
  /** The expense shared by the items of its receipt, whatever its way is: with the company it has, or with nobody yet. */
  byItems: (draft: Draft) => Draft;
  /** What the steps came to. `said`: they asked who shares it and how. Otherwise they were about its receipt alone. */
  onDone: (draft: Draft, said: boolean) => void;
  onClose: () => void;
}) {
  const state = useApp((s) => s);
  const me = state.me.id;
  const [work, setWork] = useState(kept?.work ?? draft);
  const [path, setPath] = useState(() => laid(kept?.path ?? firstSteps(draft, way, draftTotal(draft), start), 0));
  /**
   * What else is on the page besides the step in front: those on their way, and then the one before it, which waits there under it.
   * A finger that turns back finds it drawn, and as it was left.
   */
  const [others, setOthers] = useState<readonly Turned[]>([]);
  const [scanned, setScanned] = useState<Scanned | null>(kept?.scanned ?? null);
  const [printed, setPrinted] = useState(kept ? kept.printed : firstPrinted);
  /** What the receipt was before a new photo or typed lines, in case the user turns back from them. */
  const beforeScan = useRef<Pick<Draft, "lines" | "currency" | "bought"> | null>(kept?.before ?? null);
  const [here, gone] = usePresence();
  /** Where the whole run stands. On its first step a finger pulls all of it: there is no step before that one to show, the expense under the run is. */
  const [stand] = useState(() => new Strip());
  /** Pulled all the way aside, the run leaves to that side: how far that is, and in how many milliseconds it is there. */
  const away = useRef<[x: number, thrown: number] | null>(null);
  /** Who is ticked on the step in front right now, before its button says so, and in which group. */
  const [ticked, setTicked] = useState<readonly string[] | null>(null);
  const tickedIn = useRef<string | null | undefined>(undefined);
  const [onTicked] = useState(() => (people: readonly string[], group: string | null | undefined) => { tickedIn.current = group; setTicked(people); });
  /** What was typed on the step in front, in the same way. */
  const typed = useRef<{ key: number; texts: Record<string, string>; weights: Weights | undefined } | null>(null);
  /** A sheet that is typed into takes the whole screen, and keeps it: its list needs the room above the keyboard. */
  const [raised, setRaised] = useState(false);
  const pulls = useRef(0);
  /** A finger has the whole run right now. */
  const held = useRef(false);
  /** The run on the page: the step in front is looked up in it. */
  const run = useRef<HTMLDivElement>(null);
  const front = path[path.length - 1]!;
  const place = front.step;
  const latest = useRef(front);
  latest.current = front;
  /** The step in front is a sheet over the expense: the run itself is out of sight meanwhile, and leaves with the step it showed last. */
  const sheeted = isSheet(place);
  /** Every time the run comes from under a sheet it is a new one on the page: it rises from the bottom, wherever the last one left to. */
  const [rise, setRise] = useState(0);
  /** A photo is being read on the sheet: a stray tap around it doesn't end that. */
  const [reading, setReading] = useState(false);
  useLayoutEffect(() => { onSheet?.(sheeted); }, [sheeted, onSheet]);
  /** A sheet under the plank of the expense, which shows the people ticked so far and who paid. Typed into, it has the whole screen. */
  const low = isLow(place) && !raised;

  /**
   * The receipts shared by their items before this one: what such items were whose, the app may hand this one out by
   * (receipt/habits.ts). Asked for once, as soon as the run is about a receipt to hand out: by the time its people are picked
   * they are known. Nothing comes of it where the server can't be reached.
   */
  const store = useStore();
  const [past, setPast] = useState<readonly PastReceipt[] | null>(null);
  const askedPast = useRef(false);
  const handsOut = work.mode === "items" && work.lines.length > 0;
  useEffect(() => {
    if (!handsOut || askedPast.current) return;
    askedPast.current = true;
    void store.pastReceipts().then(setPast);
  }, [handsOut, store]);

  /** The photo from the chat is read by itself once: leaving the step makes it a choice again. */
  const leftScan = useRef(false);
  const leave = () => { if (place.name === "scan") leftScan.current = true; };
  /**
   * A step waits right under `over` from now on, and nobody sees it get there: where that one leaves room for it, wherever it went
   * when it was in front last. Where someone was looked up it is begun anew: it comes back as the sheet it is, with everyone on it.
   */
  const lay = (one: Turned, over: Asked) => {
    if (one.raised) Object.assign(one, { raised: false, top: 0, times: one.times + 1 });
    one.aside = waits(isLow(one.step), over);
    one.place.rest(one.aside);
  };
  /**
   * Another step comes to the front, and this one goes `aside`. What was ticked on it has been said or dropped, and the next one is a
   * sheet again if it can be.
   */
  const turn = (next: Turned[], aside: number) => {
    leave(); setTicked(null); setRaised(false);
    front.aside = aside;
    front.raised = raised;
    front.top = run.current?.querySelector<HTMLElement>(".layer:not([inert]) .scroll.step")?.scrollTop ?? 0;
    // A run goes on by two steps at once when the first of them is known. The one it went on from lay under the second then, and
    // on the way back it is the first that comes to lie over it: a sheet, over which it would be seen where it was left.
    const [under, over] = [next[next.length - 2], next[next.length - 1]!];
    if (under && under !== front) {
      if (others.includes(under)) under.aside = waits(isLow(under.step) && !under.raised, over.step);
      else lay(under, over.step);
    }
    // A whole step that makes room for a sheet takes along what waits under it. Over the sheet the cats are seen again, and that one would
    // stand across them, pale and half aside, for as long as it takes to be rid of it. One that is not on the page yet is out of sight at once.
    if (isLow(over.step)) for (const one of new Set([...others, ...next])) {
      if (one === over || one === front || one.aside >= 0 || (isLow(one.step) && !one.raised)) continue;
      one.aside = -OUT;
      if (!others.includes(one)) one.place.rest(-OUT);
    }
    // The run that comes from under a sheet is a new one, with one step in it.
    setOthers((now) => (sheeted ? [] : [...now.filter((one) => one !== front).slice(-AT_ONCE), front]));
    setPath(next);
  };
  const go = (...steps: Asked[]) => {
    if (sheeted) { setRise((count) => count + 1); away.current = null; }
    turn([...path, ...laid(steps, sheeted ? 0 : OUT)], waits(low, steps[steps.length - 1]!));
  };
  const jump = (steps: Asked[]) => turn(laid(steps, OUT), waits(low, steps[steps.length - 1]!));
  const back = () => {
    pulls.current += 1;
    if (path.length === 1) return onClose();
    if (place.name === "receipt" && beforeScan.current) {
      setWork({ ...work, ...beforeScan.current });
      beforeScan.current = null;
    }
    // Off a sheet the run goes down as a whole, and the step in it stays where it is.
    turn(path.slice(0, -1), earlier ? OUT : 0);
  };
  useBack(true, back);

  /** The step before, where there is one to show under the one in front: over a sheet there isn't. */
  const before = path[path.length - 2];
  const earlier = before && !isSheet(before.step) ? before : null;
  /** What the next turn needs is made ready once this one is over, a little at a time: the step before. All that is out of sight goes. */
  useEffect(() => {
    const over = setTimeout(() => {
      const under = sheeted ? null : earlier;
      if (under?.raised) lay(under, place);
      startTransition(() => setOthers(under ? [under] : []));
    }, TURNED_MS);
    return () => clearTimeout(over);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each turn
  }, [path]);
  /** A step is pulled to the right to go back, like a screen. Over a sheet the run goes aside as a whole, off the expense. */
  const pulling: Pulling = earlier ? pulledBack(front.place, earlier.place, {
    // One that was turned back to a moment ago may have the step before it not drawn yet.
    start: () => setOthers((now) => (now.includes(earlier) ? now : [...now, earlier])),
    here: () => here && latest.current === front,
    back,
  }) : {
    start: () => { pulls.current += 1; held.current = true; run.current?.toggleAttribute("data-pulled", true); },
    move: (by) => stand.put(by),
    end: (gone, by, width, pace) => {
      const mine = pulls.current;
      held.current = false;
      const thrown = thrownMs(gone ? width - by : by, pace);
      if (!gone) return void stand.go(0, thrown).then(() => { if (!held.current) run.current?.toggleAttribute("data-pulled", false); });
      away.current = [width, thrown];
      void stand.go(width, thrown);
      // It is on its way before the expense under it is told: what that takes to be drawn would be seen as a halt.
      void underway().then(() => { if (pulls.current === mine) back(); });
    },
  };
  /**
   * The run comes from below, over the expense. Under a sheet it is out of sight there, or at the side it was pulled to; and so it
   * goes away. It leaves the page a moment after it is told to while a sheet is in front of it: that one takes so long to go.
   */
  const risen = useRef(-1);
  useLayoutEffect(() => {
    if (risen.current !== rise) {
      risen.current = rise;
      stand.hold(run.current!);
      stand.put(0, sheeted || !still || rise > 0 ? 100 : 0);
    }
    const [x, thrown] = away.current ?? [0, LEAVES_MS];
    const there = here && !sheeted ? stand.go(0, COMES_MS) : stand.go(x, thrown, away.current ? 0 : 100);
    if (!here) void (sheeted ? new Promise((end) => { setTimeout(end, SHEET_GOES_MS); }) : there).then(gone);
  }, [rise, sheeted, here]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (final: Draft, said = true) => { haptic.thud(); onDone(final, said); };

  /**
   * What a receipt from this shop is filed under. Where the user filed the
   * last one from there, if there was one, however the shop is called on
   * it: "ЛИДЛ СРБИЈА КД" is Lidl. Or what the scanner made of it:
   * it has seen what was bought, which the name of a shop doesn't always
   * say. Or, when the scanner has nothing to say, what the name says by its
   * words. Nothing at all leaves the expense as it is.
   */
  const kindFrom = (shop: string, read: Category | null): Partial<Guess> => {
    const past = pastWith(state.expenses, state.splits, state.categories);
    const before = filedAs(shop, past);
    if (before) return before;
    const worded = guess(shop);
    // Where the words agree with the scanner, theirs is the picture that says more: a pizza, not a plate.
    if (read && read.id !== GENERAL) return { category: read.id, emoji: worded?.category === read.id ? worded.emoji : read.emoji };
    return worded && past.pictures.has(worded.category) ? worded : {};
  };
  // The past it asks is put in order while the photo is taken and read, not as the screens turn.
  useEffect(() => {
    if (!sheeted || chosen) return;
    const soon = setTimeout(() => pastWith(state.expenses, state.splits, state.categories).ready(), READY_MS);
    return () => clearTimeout(soon);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each time a receipt is asked for
  }, [sheeted]);

  /**
   * The date of the receipt becomes the one of the expense, where the user
   * has asked for that. Not over a date they have picked, or one that was
   * saved: only over none, or the one the receipt before this gave it.
   */
  const dated = ({ bought }: Draft): Partial<Draft> => {
    if (!bought || !state.settings.receiptDate || (!scanned && bought === draft.bought)) return {};
    if (draft.date !== null && localDay(draft.date) !== draft.bought?.slice(0, 10)) return {};
    const now = Math.floor(Date.now() / 1000);
    const date = dateOfReceipt(bought, now);
    // Bought right now: like any other, it gets the moment it is saved at.
    return { date: date < now ? date : null };
  };

  const keepReceipt = (then: "split" | "done") => {
    // Without a receipt there is nothing to share by items.
    const receipt: Draft = work.lines.length === 0 && work.mode === "items" ? { ...work, mode: "equal" } : work;
    const shop = scanned?.store ?? "";
    // A receipt names the expense unless the user already has, and with the name says what it is: unless the user has said that too.
    const named: Partial<Draft> = {
      ...(receipt.title || !scanned ? {} : { title: shop, ...(chosen ? {} : kindFrom(shop, scanned.category)) }),
      ...dated(receipt),
    };
    const changes: Partial<Draft> = {
      lines: receipt.lines, bought: receipt.bought, currency: receipt.currency, total: receipt.total, mode: receipt.mode, ...named,
    };
    beforeScan.current = null;
    onReceipt(changes, printed, then === "split");
    if (then === "done") return done({ ...receipt, ...named }, false);
    const next = byItems({ ...receipt, ...named });
    setWork(next);
    // With the people already known the walk through them starts at once; they stay one step back.
    jump([{ name: "people" }, ...(next.people.length > 0 ? afterPeople(next, draftTotal(next)) : [])]);
  };

  // What the plank of the expense shows while a sheet lies under it: the people ticked so far, and who paid.
  const seen = useMemo((): Draft | null => {
    if (!isLow(place)) return null;
    if (place.name === "people" && ticked) return withPeople(work, ticked);
    if (place.name === "payers" && ticked && ticked.length > 0) {
      const [only, ...more] = ticked;
      return { ...work, paid: more.length === 0 ? only! : Object.fromEntries(ticked.map((id) => [id, ""])) };
    }
    // Who paid is known, for whom not yet: the one who paid stands there alone.
    if (place.name === "forOther") return { ...work, mode: "equal", people: [place.payer], owed: {}, weights: undefined, paid: place.payer };
    return work;
  }, [place, ticked, work]);
  const asking = low && place.name === "people";
  useEffect(() => { onPreview(seen, asking); }, [seen, asking, onPreview]);

  /** The expense with what is ticked and typed on the step in front: what its button would make of it. */
  const saidSoFar = (): Draft => {
    if (place.name === "people" && ticked) {
      const same = alike(ticked, work.people.length > 0 ? work.people : [me]) && tickedIn.current === work.group;
      return same ? work : { ...withPeople(work, ticked), group: tickedIn.current };
    }
    if (place.name === "payers" && ticked && ticked.length > 0) return { ...work, paid: paidBy(work, ticked) };
    const { key, texts, weights } = typed.current ?? { key: 0, texts: {}, weights: undefined };
    if (key !== front.key) return work;
    return place.name === "shares" ? { ...work, owed: texts, weights } : { ...work, paid: Object.fromEntries(draftPayers(work).map((id) => [id, texts[id] ?? ""])) };
  };
  /**
   * Where the run is to go on, should the app be closed now. A line that is
   * being shared is left for the step it was asked from. And while all there
   * is to it is the question for a receipt, there is nothing to go on with.
   */
  const soFar = (): Steps | null => {
    if (sheeted) return null;
    const now = saidSoFar();
    return {
      path: (place.name === "line" ? path.slice(0, -1) : path).map(({ step }) => step), work: now,
      scanned: scanned && { ...scanned, lines: [] }, printed, before: beforeScan.current, changed: JSON.stringify(now) !== JSON.stringify(draft),
    };
  };
  useEffect(() => {
    if (!here) return;
    keeping.steps = soFar;
    keeping.tell();
  });

  /** What a step shows of the expense as it is by then. Only the one in front is `live`: the others don't listen to the keys, or tell who is ticked on them. */
  const screen = (place: Asked, live: boolean, work: Draft) => {
    const { currency } = work;
    const total = draftTotal(work);
    const listens = here && live && !covered;
    const onTyped = live ? (texts: Record<string, string>, weights?: Weights) => {
      typed.current = { key: front.key, texts, weights };
      keeping.tell();
    } : undefined;
    switch (place.name) {
      // On a sheet of its own, see below.
      case "scan":
        return null;
      case "receipt":
        return (
          <ReceiptStep lines={work.lines} bought={work.bought} currency={currency} printed={printed} needed={place.then === "split"}
            next={place.then === "split" ? t.flow.next : t.done} onFriends={own && place.then === "done" ? () => keepReceipt("split") : undefined}
            company={work.people.filter((id) => id !== me)}
            onChange={(lines) => setWork(withLines(work, lines))} onBought={(bought) => setWork({ ...work, bought })} onNext={() => keepReceipt(place.then)} />
        );
      case "people":
        return (
          <People title={t.flow.people.title} note={t.flow.people.note[work.mode]} hint={t.flow.people.hint} recent group={work.group}
            ruled={rules && ((people) => rules(withPeople(work, people))?.id)}
            // Nobody is in it yet: the user is, unless they say otherwise.
            first={work.people.length > 0 ? work.people : [me]} onTicked={live ? onTicked : undefined}
            onNext={(people, group) => {
              const next = { ...withPeople(work, people), group };
              setWork(next);
              go(...afterPeople(next, draftTotal(next)));
            }} />
        );
      case "shares":
        return (
          <AmountsStep title={t.flow.shares.title} people={work.people} total={total} currency={currency} date={work.date} first={work.owed} weights={work.weights ?? null}
            listening={listens} onTyped={onTyped}
            onConfirm={(typed, _, weights) => {
              // Everyone gets a number, zero included: a share left open would be filled in for them.
              // With percent or parts the amounts come from those, and what was typed as amounts only waits.
              const next = { ...work, owed: weights ? typed : Object.fromEntries(work.people.map((id) => [id, typed[id] || "0"])), weights };
              setWork(next);
              go(...payerSteps(next, total));
            }} />
        );
      case "items":
        return (
          <ItemsStep lines={work.lines} people={work.people} at={place.at} currency={currency} live={live}
            // Before the walk through the people the app may hand the receipt out itself. Where that makes all of it somebody's,
            // what it came to is next: each of them still has a step of their own before it, with what they got ticked, and going
            // back leads through them, as it always does. Where something is left, the walk goes on from this first step as ever,
            // with the app's ticks on everyone's step: whose the rest is is said on the way.
            past={place.at === 0 ? past : null}
            onAuto={(lines) => {
              setWork({ ...work, lines });
              if (unassigned(lines, work.people).length > 0) return false;
              go(...work.people.slice(1).map((_, at): Asked => ({ name: "items", at: at + 1 })), { name: "review" });
              return true;
            }}
            // What the app handed out and a hand then changes is marked as put right: the next receipts learn most from that.
            onChange={(lines) => setWork({ ...work, lines: corrected(work.lines, lines) })} onShare={(line) => go({ name: "line", id: line.id })}
            onNext={() => go(place.at + 1 < work.people.length ? { name: "items", at: place.at + 1 } : { name: "review" })}
            // The rest is left to those it is shared with: each ticks their own, and until then it is saved as shared by nobody. Who paid is
            // known all the same, and asked as ever.
            ticked={work.waiting ? work.people.filter((id) => !work.waiting!.todo.includes(id)) : undefined}
            onWait={(todo) => {
              const next = { ...work, waiting: { todo } };
              setWork(next);
              go(...payerSteps(next, total));
            }} />
        );
      case "line": {
        const line = work.lines.find((one) => one.id === place.id);
        // How it is shared is said, and the step it was asked from is in front again.
        return line && (
          <LineStep line={line} lines={work.lines} people={work.people} currency={currency} listening={listens}
            onDone={(next) => {
              setWork({ ...work, lines: corrected(work.lines, work.lines.map((old) => (old.id === next.id ? next : old))) });
              back();
            }} />
        );
      }
      case "review":
        return (
          <ReviewStep lines={work.lines} bought={work.bought} people={work.people} currency={currency}
            onShare={(line) => go({ name: "line", id: line.id })}
            // Whoever confirms what everyone had has said it all: it waits for nobody's ticks, if it did.
            onConfirm={() => {
              const next = { ...work, waiting: undefined };
              setWork(next);
              go(...payerSteps(next, total));
            }} />
        );
      case "payer": {
        const payers = draftPayers(work);
        return (
          <Step title={t.flow.payer.title} note={t.flow.payer.note}>
            {/* A tap chooses one here. Where several have paid so far nobody is ticked: more than one tick doesn't belong in such a list.
                They go on being who paid, and are ticked in the list for several, until one is chosen. */}
            <Roster single ids={[...new Set([me, ...work.people, ...payers])]} picked={payers.length === 1 ? payers : []} onPick={(id) => done({ ...work, paid: id })} />
            <Tap className="link step-more" onClick={() => go({ name: "payers" })}><Icon name="people" size={18} />{t.flow.payer.more}</Tap>
          </Step>
        );
      }
      case "payers":
        return (
          <People title={t.flow.payers.title} note={t.flow.payers.note} first={draftPayers(work)} listed onTicked={live ? onTicked : undefined}
            onNext={(ids) => {
              const next = { ...work, paid: paidBy(work, ids) };
              // Without a total there is nothing to divide yet: the expense asks for it later.
              if (ids.length === 1 || total === 0) return done(next);
              setWork(next);
              go({ name: "paid" });
            }} />
        );
      case "paid":
        return (
          <AmountsStep title={t.flow.paid.title} people={draftPayers(work)} total={total} currency={currency} listening={listens} onTyped={onTyped}
            first={typeof work.paid === "string" ? {} : work.paid} evenly={typeof work.paid === "string" || paidEvenly(work)} exceed={work.lines.length === 0}
            onConfirm={(typed, sum) => {
              const paid = Object.fromEntries(Object.entries(typed).filter(([, text]) => typedAmount(text, currency) > 0));
              const [only, ...more] = Object.keys(paid);
              // Nothing typed: they paid the same, and go on doing so whatever the total comes to be.
              if (only === undefined) return done({ ...work, paid: Object.fromEntries(draftPayers(work).map((id) => [id, ""])) });
              done({ ...work, paid: only !== undefined && more.length === 0 ? only : paid, ...(sum === total ? {} : { total: typing(sum, currency) }) });
            }} />
        );
      case "forPayer":
        return <One title={t.flow.for.payer} note={t.flow.for.payerNote} picked={payingFor(work)?.payer} onPick={(payer) => go({ name: "forOther", payer })} />;
      case "forOther":
        return (
          <One title={t.flow.for.other} note={t.flow.for.otherNote} without={place.payer} picked={payingFor(work)?.other}
            onPick={(other) => done({ ...withPeople(work, [other]), mode: "equal", owed: {}, weights: undefined, paid: place.payer })} />
        );
    }
  };

  /** The steps on the page, the ones that came later over the ones before them. Those that are there already are never moved within it: they would lose where they are scrolled to. */
  const drawn = [...new Set([...others, front])].filter(({ step }) => !isSheet(step)).sort((a, b) => a.key - b.key);
  return (
    <>
    <Sheet open={here && sheeted} onClose={() => back()} title={t.scan.title} held={reading}>
      {place.name === "scan" && (
        <ScanSheet given={start === "photo" && !leftScan.current ? photo : undefined} onBusy={setReading}
          onScanned={(result) => {
            beforeScan.current = { lines: work.lines, currency: work.currency, bought: work.bought };
            setScanned(result);
            setPrinted(result.total);
            setWork({ ...work, lines: result.lines, currency: result.currency, bought: result.bought });
            go({ name: "receipt", then: place.then });
          }}
          onType={() => {
            beforeScan.current = { lines: work.lines, currency: work.currency, bought: work.bought };
            go({ name: "receipt", then: place.then });
          }} />
      )}
    </Sheet>
    <div key={rise} ref={run} className="layer clear flow" inert={!here || sheeted}
      // A field that is typed into brings the phone's keyboard: the sheet makes room for the list above it.
      onFocusCapture={(event) => { if (isLow(place) && (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) setRaised(true); }}>
      {drawn.length > 0 && (
      <>
      {/* The plank of the expense stays in sight over a sheet. A finger on it moves nothing: neither the scenes there nor the screen. */}
      <div className="flow-sky" data-holds="" />
      {/* What the steps slide over, from the plank down: where two of them meet, the expense doesn't shine through. */}
      <div className="flow-back" />
      {drawn.map((one) => (
        <Laid key={`${one.key}.${one.times}`} one={one} is={one === front ? "front" : path.includes(one) ? "under" : "leaves"} low={one === front ? low : isLow(one.step) && !one.raised}
          pulling={pulling} work={work} draw={(live, work) => screen(one.step, live, work)} />
      ))}
      </>
      )}
    </div>
    </>
  );
}

/**
 * A step where it lies, with the strip at its left edge it is pulled back
 * by. Only the one in front answers: on its way out a second tap meant for
 * it would count twice.
 *
 * What it shows is drawn anew with everything that is said on it while it is
 * in front. The one under it follows when there is time for that, so that a
 * tap doesn't wait for two of them, and one that leaves stays as it was.
 */
function Laid({ one, is, low, pulling, work, draw }: {
  one: Turned; is: "front" | "under" | "leaves";
  /** A sheet under the plank of the expense, not the whole screen. */
  low: boolean;
  pulling: Pulling; work: Draft; draw: (live: boolean, work: Draft) => ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const live = is === "front";
  const { place } = one;
  useLayoutEffect(() => {
    place.hold(sheet.current!, shade.current!);
    // Before it is first seen: it doesn't come at its top and jump from there.
    const list = sheet.current!.querySelector(".scroll.step");
    if (list && one.top > 0) list.scrollTop = one.top;
  }, [one, place]);
  const at = live ? 0 : one.aside;
  const drawn = useRef(false);
  useLayoutEffect(() => {
    // One that is only made ready stands where it is, also when a finger has it there already.
    if (drawn.current || live) void place.go(at);
    drawn.current = true;
  }, [place, at]); // eslint-disable-line react-hooks/exhaustive-deps
  usePull(sheet, pulling);
  useLetGo(sheet, !live);

  const later = useDeferredValue(work);
  const last = useRef<{ draw: typeof draw; work: Draft; shows: ReactNode } | null>(null);
  if (!last.current || (live ? last.current.draw !== draw : is === "under" && last.current.work !== later)) {
    const seen = live ? work : later;
    last.current = { draw, work: seen, shows: <PresenceContext value={THERE}>{draw(live, seen)}</PresenceContext> };
  }
  return (
    <div ref={sheet} className={low ? "layer low" : "layer"} data-pull="" inert={!live}>
      {last.current.shows}
      <div className="edge" />
      <div ref={shade} className="layer-shade" />
    </div>
  );
}

/** Paid by these people: by one alone, all of it; and of several, each keeps the amount they had. */
const paidBy = ({ paid }: Draft, ids: readonly string[]): Draft["paid"] =>
  ids.length === 1 ? ids[0]! : Object.fromEntries(ids.map((id) => [id, (typeof paid === "string" ? undefined : paid[id]) ?? ""]));

/** The same people, in whatever order. */
const alike = (some: readonly string[], others: readonly string[]) => some.length === others.length && some.every((id) => others.includes(id));

/**
 * Several people to tick: who is in, or who paid. With `recent`, the groups
 * and the companies of the last weeks are one tap each.
 *
 * A group is more than its people: what is shared with a tap on it is
 * counted in that group (`group`: what a hand has said), also with someone
 * more or someone less, as long as someone of the group is in it at all. A
 * second tap takes back what was said and leaves the people. Where nothing
 * is said, the group whose rule takes these people has it (`ruled`): its
 * key is lit by itself, and no tap puts it out, for a rule holds always.
 */
function People({ title, note, hint, first, recent = false, listed = false, group: before, ruled, onTicked, onNext }: {
  title: string; note: string; hint?: string; first: readonly string[]; recent?: boolean;
  /** The group a hand has said for it so far. */
  group?: string | null | undefined;
  /** The group whose rule takes what these people share by itself, if one does: it is the group of the expense where a hand says nothing else. */
  ruled?: ((people: readonly string[]) => string | undefined) | undefined;
  /** They stand as the list has them, whoever was ticked first: those who paid take no turns, and are asked what they paid in the order they are always seen in. */
  listed?: boolean;
  /** Who is ticked, told with every tick: the expense shows them at once. And of which group they are, as for `onNext`. */
  onTicked?: ((people: readonly string[], group: string | null | undefined) => void) | undefined;
  /** `group`: what a hand has said. Null once that was taken back, and undefined where nothing was ever said. */
  onNext: (people: string[], group: string | null | undefined) => void;
}) {
  const state = useApp((s) => s);
  const me = state.me.id;
  const friends = state.people.length;
  const [picked, setPicked] = useState<readonly string[]>(first);
  const [group, setGroup] = useState(before);
  const [added, setAdded] = useState<string[]>([]);
  const ranked = useRanked(added);
  const search = useFriendSearch(ranked, "find-friend");
  const all = ranked.every((id) => picked.includes(id));
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);
  const join = (id: string) => { setAdded((now) => [id, ...now]); setPicked((now) => [...now, id]); };
  // Whoever was in it already stands where they stood, and whoever is ticked now follows them: see `standing`.
  const chosen = listed ? ranked.filter((id) => picked.includes(id)) : standing(first, picked, ranked);
  const key = chosen.join();
  useEffect(() => { onTicked?.(chosen, group); }, [key, group, onTicked]); // eslint-disable-line react-hooks/exhaustive-deps
  // The companies the user has split with lately, whatever the way was: the way is the one in the middle of the expense now.
  const companies = useMemo(() => {
    if (!recent) return [];
    const past = state.splits.filter((split) => split.kind === "expense").map((split) => ({
      mode: split.mode, date: split.date, createdAt: split.createdAt,
      people: split.members.filter((member) => member.owed > 0 || member.paid === 0).map((member) => member.id),
    }));
    const setups = recentSetups(past, new Set([me, ...state.people.map(({ id }) => id)]), Math.floor(Date.now() / 1000));
    const seen = new Set<string>();
    return setups.map(({ people }) => people).filter((people) => {
      const same = [...people].sort().join();
      return people.some((id) => id !== me) && !seen.has(same) && Boolean(seen.add(same));
    });
  }, [recent, state.splits, state.people, me]);
  const names = (people: readonly string[]) => list(people.filter((id) => id !== me).map((id) => nameOf(state, id)));
  const same = (people: readonly string[]) => alike(people, chosen);
  // The user's groups: a tap is the user and everyone of the group. The one it is of stands first, then the ones used most. A company of lately
  // that is one of them is said once.
  const { splits } = state;
  const every = useGroups();
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const groups = useMemo(() => (recent ? byUse(every, splits, now).sort((a, b) => Number(b.id === before) - Number(a.id === before)).map((one) => ({ ...one, people: [me, ...one.people] })) : []),
    [recent, every, splits, now, before, me]);
  const lately = companies.filter((people) => !groups.some((one) => alike(one.people, people)));
  /** Nothing said by hand: taken back, if something was said, and left unsaid if nothing ever was. */
  const none = before === undefined ? undefined : null;
  /** The one that was tapped is the group of these as long as someone of it is ticked (`holds`): with none of them what was said holds no more. */
  const said = every.some((one) => one.id === group && holds(one, chosen)) ? group : undefined;
  /** The group whose rule takes these people by itself. */
  const auto = ruled?.(chosen);
  /** The group it is in as things stand: the one that was tapped, or else the one whose rule takes these people. */
  const inside = said ?? auto;
  /** A tap on the key that is lit takes back what a hand has said. What a rule has stays: it holds at every moment, and where to change it is said. */
  const out = (id: string) => {
    if (auto === id) toast(t.flow.people.ruled);
    setGroup(none);
  };
  return (
    <Step title={title} note={note}
      footer={<Button disabled={chosen.length === 0} onClick={() => onNext(chosen, group)}>{chosen.length > 0 ? `${t.flow.next} · ${t.flow.people.selected(chosen.length)}` : t.flow.next}</Button>}>
      {groups.length + lately.length > 0 && !search.typed && (
        <div className="step-recent" role="group" aria-label={t.flow.recent}>
          {groups.map(({ id, name, people }) => {
            const on = inside === id;
            return (
              <Tap key={id} className={on ? "recent-group named on" : "recent-group named"} aria-pressed={on} feel="select"
                onClick={() => { if (on) return out(id); setGroup(id); setPicked(people); }}>
                {people.length > 1 ? <Avatars ids={people.filter((id) => id !== me)} size={30} max={3} /> : <Icon name="people" />}
                <span>{name}</span>
              </Tap>
            );
          })}
          {lately.map((people) => (
            <Tap key={people.join()} className={!inside && same(people) ? "recent-group on" : "recent-group"} aria-pressed={!inside && same(people)} feel="select" onClick={() => { setGroup(none); setPicked(people); }}>
              <Avatars ids={people.filter((id) => id !== me)} size={30} max={3} />
              <span>{names(people)}</span>
            </Tap>
          ))}
        </div>
      )}
      {/* A friend made on the way is in at once. With nobody to pick yet, the way to the first one is a row of its own under the user's. */}
      {friends > 0 && (
        <div className="step-tools">
          <AddFriend onAdded={join} />
          {/* "All" means all of them, also the ones a search has put out of sight: it waits until the search is over. */}
          {ranked.length > 2 && !search.typed && <Tap className="link" feel="select" onClick={() => setPicked(all ? [] : ranked)}>{all ? t.flow.people.none : t.flow.people.all}</Tap>}
        </div>
      )}
      {search.field}
      <Roster ids={search.shown} picked={picked} onPick={toggle} />
      {friends === 0 && <AddFriend row onAdded={join} />}
      {search.typed && search.shown.length === 0 && <p className="step-hint">{t.nothingFound}</p>}
      {hint && <p className="step-hint">{hint}</p>}
    </Step>
  );
}

/** One person to tap: the tap is the answer. */
function One({ title, note, without, picked, onPick }: { title: string; note: string; without?: string; picked?: string; onPick: (id: string) => void }) {
  const [added, setAdded] = useState<string[]>([]);
  const ranked = useRanked(added).filter((id) => id !== without);
  const search = useFriendSearch(ranked, "find-friend");
  return (
    <Step title={title} note={note}>
      <div className="step-tools"><AddFriend onAdded={(id) => setAdded((now) => [id, ...now])} /></div>
      {search.field}
      <Roster single ids={search.shown} picked={picked !== undefined && picked !== without ? [picked] : []} onPick={onPick} />
      {search.typed && search.shown.length === 0 && <p className="step-hint">{t.nothingFound}</p>}
    </Step>
  );
}
