import { type Category, GENERAL, type Minor, dateOfReceipt, localDay, recentSetups } from "@nonbank/core";
import { AnimatePresence, type MotionValue, motion, useIsPresent, useMotionValue, usePresence, useTransform } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Scanned } from "../../data/store.ts";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { useBack } from "../../lib/back.ts";
import { type Draft, type Way, draftPayers, draftTotal, paidEvenly, payingFor, withLines, withPeople } from "../../lib/draft.ts";
import { type Start, type Step as Place, afterPeople, endsEarly, firstSteps, isLow, isSheet, payerSteps, standing, stepKey } from "../../lib/flow.ts";
import { list } from "../../lib/format.ts";
import { type Guess, filedAs, guess, pastWith } from "../../lib/guess.ts";
import { READY_MS } from "../../lib/later.ts";
import { thrownMs } from "../../lib/swipe.ts";
import { typedAmount, typing } from "../../lib/typed.ts";
import { haptic } from "../../telegram.ts";
import { Avatars } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Sheet, Tap, settle, spring, useLetGo } from "../../ui/kit.tsx";
import { type Pulling, usePull } from "../../ui/pull.ts";
import { COMES_MS } from "../../ui/rise.ts";
import { Strip, underway } from "../../ui/slide.ts";
import { byUse, useGroups } from "../../lib/groups.ts";
import { AddFriend, Roster, useFriendSearch, useRanked } from "../People.tsx";
import { AmountsStep } from "./Amounts.tsx";
import { ItemsStep, ReviewStep } from "./Items.tsx";
import { LineStep } from "./Line.tsx";
import { ReceiptStep, ScanSheet } from "./Receipt.tsx";
import { Step } from "./Step.tsx";
import "./flow.css";

/**
 * Which way the steps turn. After a step was pulled aside by a finger, the one before it is already `from` of the way in.
 *
 * `beside`: the two are not of one height. A step that takes the whole
 * screen is followed by a sheet under the plank of the expense, and over
 * that sheet the cats show: there is nothing for the whole one to lie under.
 * Pale and half aside, its heading stood across the cats and the sky ended
 * in the middle of it. So the two go side by side instead, as one strip,
 * each as it is: where the whole one ends, the plank and the sheet begin.
 */
interface Turn { forward: boolean; from: number; beside: boolean }
/** Where the step before stands while the one over it is `shown` of the way out, and how pale it is. */
const behind = (shown: number) => `${-26 * (1 - shown)}%`;
const pale = (shown: number) => 0.4 + 0.6 * shown;
/** The same for a step that goes beside the one after it: it is all aside until that one moves, and never pale. */
const before = (shown: number) => `${-100 * (1 - shown)}%`;
/**
 * A step comes in from the side it lies on: forward from the right, back
 * from the left. Its place is given as a whole `transform`, not as an `x`:
 * that way the browser plays the slide by itself, and it goes on evenly
 * while the page is busy drawing the step that comes.
 */
const aside = (by: string) => `translateX(${by})`;
const slide = {
  enter: ({ forward, from, beside }: Turn) => ({
    transform: aside(forward ? "100%" : beside ? before(from) : behind(from)), opacity: forward || beside ? 1 : pale(from), zIndex: forward ? 1 : 0,
  }),
  rest: { transform: aside("0%"), opacity: 1, zIndex: 0 },
  exit: ({ forward, beside }: Turn) => ({ transform: aside(forward ? (beside ? "-100%" : "-26%") : "100%"), opacity: forward && !beside ? 0.4 : 1, zIndex: forward ? 0 : 1 }),
};
const lifted = (x: number) => (x > 0 ? "0 0 40px rgb(0 0 0 / 0.25)" : "none");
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
 */
export function Flow({ draft, way, own = false, start, photo, printed: firstPrinted, still = false, chosen = false, byItems, onPreview, onSheet, onReceipt, onDone, onClose }: {
  draft: Draft;
  /** The way in the middle of the expense. While nobody is in it, the draft alone doesn't tell which one it is. */
  way: Way;
  /** Something the user spent on their own: under its receipt friends ask to be let in. */
  own?: boolean;
  start: Start;
  /** With the start "photo": which one, by the id in the button under the bot's answer. */
  photo?: string | undefined;
  printed: Minor | null;
  /** Already in place when the screen under it arrives. */
  still?: boolean;
  /** What the expense is filed under is the user's own choice: a receipt doesn't file it anew. */
  chosen?: boolean;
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
  const [work, setWork] = useState(draft);
  const [path, setPath] = useState(() => firstSteps(draft, way, draftTotal(draft), start));
  const [scanned, setScanned] = useState<Scanned | null>(null);
  const [printed, setPrinted] = useState(firstPrinted);
  /** What the receipt was before a new photo or typed lines, in case the user turns back from them. */
  const beforeScan = useRef<Pick<Draft, "lines" | "currency" | "bought"> | null>(null);
  const turn = useRef<Turn>({ forward: true, from: 0, beside: false });
  const [here, gone] = usePresence();
  /** Where the whole run stands. On its first step a finger pulls all of it: there is no step before that one to show, the expense under the run is. */
  const [stand] = useState(() => new Strip());
  /** Pulled all the way aside, the run leaves to that side: how far that is, and in how many milliseconds it is there. */
  const away = useRef<[x: number, thrown: number] | null>(null);
  /** How far the step on top has been pulled aside, of 1. The step before it shows under it, and comes closer by as much. */
  const pulled = useMotionValue(0);
  const peekX = useTransform(pulled, behind);
  const peekPale = useTransform(pulled, pale);
  const besideX = useTransform(pulled, before);
  /** The step under whose finger the one before it is drawn. */
  const [peeked, setPeeked] = useState<string | null>(null);
  /** Who is ticked on the step in front right now, before its button says so. */
  const [ticked, setTicked] = useState<readonly string[] | null>(null);
  /** A sheet that is typed into takes the whole screen, and keeps it: its list needs the room above the keyboard. */
  const [raised, setRaised] = useState(false);
  const pulls = useRef(0);
  /** The run on the page: the step in front is looked up in it. */
  const run = useRef<HTMLDivElement>(null);
  /**
   * How far a step was scrolled when another came in front of it. Coming back, it is found as it was left: a line of a long
   * receipt is looked into, and the list still stands at that line, not at its top. A step that is come to anew begins at its top.
   */
  const scrolls = useRef(new Map<string, number>());
  /** The run was opened to put right what the way asks: it ends as soon as that is done, who paid isn't asked again. */
  const fixing = endsEarly(start);
  const place = path[path.length - 1]!;
  /** The step in front is a sheet over the expense: the run itself is out of sight meanwhile. */
  const sheeted = isSheet(place);
  /** The last step that had the screen: the run goes on showing it while it leaves for a sheet. */
  const kept = useRef<Place | null>(null);
  if (!sheeted) kept.current = place;
  const shown = sheeted ? kept.current : place;
  /** Every time the run comes from under a sheet it is a new one on the page: it rises from the bottom, wherever the last one left to. */
  const [rise, setRise] = useState(0);
  /** A photo is being read on the sheet: a stray tap around it doesn't end that. */
  const [reading, setReading] = useState(false);
  useLayoutEffect(() => { onSheet?.(sheeted); }, [sheeted, onSheet]);
  const total = draftTotal(work);
  const { currency } = work;
  /** A sheet under the plank of the expense, which shows the people ticked so far and who paid. Typed into, it has the whole screen. */
  const low = isLow(place) && !raised;

  /** The photo from the chat is read by itself once: leaving the step makes it a choice again. */
  const leftScan = useRef(false);
  const leave = () => { if (place.name === "scan") leftScan.current = true; };
  /** Another step comes to the front: what was ticked on this one has been said or dropped, and the next one is a sheet again if it can be. */
  const fresh = () => { leave(); setTicked(null); setRaised(false); };
  /** The step in front takes the whole screen, and the one that comes is a sheet: see `Turn`. */
  const sheetAfter = (steps: readonly Place[]) => !low && isLow(steps[steps.length - 1]!);
  const go = (...steps: Place[]) => {
    const list = run.current?.querySelector<HTMLElement>("[data-pull]:not([inert]) .scroll.step");
    if (list) scrolls.current.set(stepKey(place), list.scrollTop);
    for (const step of steps) scrolls.current.delete(stepKey(step));
    if (sheeted) { setRise((count) => count + 1); away.current = null; }
    fresh(); turn.current = { forward: true, from: 0, beside: sheetAfter(steps) }; setPath((now) => [...now, ...steps]);
  };
  const jump = (steps: Place[]) => { scrolls.current.clear(); fresh(); turn.current = { forward: true, from: 0, beside: sheetAfter(steps) }; setPath(steps); };
  const back = (from = 0) => {
    pulls.current += 1;
    if (path.length === 1) return onClose();
    scrolls.current.delete(stepKey(place));
    fresh();
    if (place.name === "receipt" && beforeScan.current) {
      setWork({ ...work, ...beforeScan.current });
      beforeScan.current = null;
    }
    turn.current = { forward: false, from, beside: wholeBefore };
    setPath((now) => now.slice(0, -1));
  };
  useBack(true, () => back());

  const earlier = path.length > 1 ? path[path.length - 2]! : null;
  /** The step in front is a sheet, and the one before it takes the whole screen: see `Turn`. */
  const wholeBefore = low && earlier !== null && !isLow(earlier);
  /** A step is pulled to the right to go back, like a screen. Over a sheet there is no step to show under it: the run goes aside as a whole, off the expense. */
  const pulling = (x: MotionValue<number>): Pulling => (earlier && !isSheet(earlier) ? {
    start: () => { pulls.current += 1; setPeeked(stepKey(place)); },
    move: (by, width) => { x.set(by); pulled.set(by / width); },
    end: (gone, by, width, pace) => {
      const mine = pulls.current;
      const thrown = thrownMs(gone ? width - by : by, pace);
      void settle(x, gone ? width : 0, thrown);
      // The step before is there under it, drawn already: only when that one has all of the screen does it take over, and nothing is seen of that.
      void settle(pulled, gone ? 1 : 0, thrown).then(() => {
        if (pulls.current !== mine) return;
        setPeeked(null);
        if (!gone) return;
        pulled.set(0);
        back(1);
      });
    },
  } : {
    start: () => { pulls.current += 1; run.current?.toggleAttribute("data-pulled", true); },
    move: (by) => stand.put(by),
    end: (gone, by, width, pace) => {
      const mine = pulls.current;
      const thrown = thrownMs(gone ? width - by : by, pace);
      if (!gone) return void stand.go(0, thrown).then(() => { if (pulls.current === mine) run.current?.toggleAttribute("data-pulled", false); });
      away.current = [width, thrown];
      void stand.go(width, thrown);
      // It is on its way before the expense under it is told: what that takes to be drawn would be seen as a halt.
      void underway().then(() => { if (pulls.current === mine) back(); });
    },
  });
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

  /** What a step shows. One that only shows under a finger isn't `live`: it doesn't read a photo or listen to the keys. */
  const screen = (place: Place, live: boolean) => {
    switch (place.name) {
      // On a sheet of its own, see below.
      case "scan":
        return null;
      case "receipt":
        return (
          <ReceiptStep lines={work.lines} bought={work.bought} currency={currency} printed={printed} needed={place.then === "split"} byItems={place.then === "split" || work.mode === "items"}
            next={place.then === "split" ? t.flow.next : t.done} onFriends={own && place.then === "done" ? () => keepReceipt("split") : undefined}
            onChange={(lines) => setWork(withLines(work, lines))} onBought={(bought) => setWork({ ...work, bought })} onNext={() => keepReceipt(place.then)} />
        );
      case "people": {
        // Only to be confirmed, with the people it was shared between so far that is all, where the way asks no more of them. With anybody else, who paid is asked again as well.
        const sure = start === "confirm" && afterPeople(work, total)[0]?.name === "payer" ? draft.people : undefined;
        return (
          <People title={t.flow.people.title} note={t.flow.people.note[work.mode]} hint={t.flow.people.hint} recent sure={sure} group={work.group}
            // Nobody is in it yet: the user is, unless they say otherwise.
            first={work.people.length > 0 ? work.people : [me]} onTicked={live ? setTicked : undefined}
            onNext={(people, group) => {
              const next = { ...withPeople(work, people), group };
              if (sure && alike(people, sure)) return done(next);
              setWork(next);
              go(...afterPeople(next, draftTotal(next)));
            }} />
        );
      }
      case "shares":
        return (
          <AmountsStep title={t.flow.shares.title} people={work.people} total={total} currency={currency} date={work.date} first={work.owed} weights={work.weights ?? null}
            listening={here && live}
            onConfirm={(typed, _, weights) => {
              // Everyone gets a number, zero included: a share left open would be filled in for them.
              // With percent or parts the amounts come from those, and what was typed as amounts only waits.
              const next = { ...work, owed: weights ? typed : Object.fromEntries(work.people.map((id) => [id, typed[id] || "0"])), weights };
              if (fixing) return done(next);
              setWork(next);
              go(...payerSteps(next, total));
            }} />
        );
      case "items":
        return (
          <ItemsStep lines={work.lines} people={work.people} at={place.at} currency={currency}
            onChange={(lines) => setWork({ ...work, lines })} onShare={(line) => go({ name: "line", id: line.id })}
            onNext={() => go(place.at + 1 < work.people.length ? { name: "items", at: place.at + 1 } : { name: "review" })} />
        );
      case "line": {
        const line = work.lines.find((one) => one.id === place.id);
        // How it is shared is said, and the step it was asked from is in front again.
        return line && (
          <LineStep line={line} lines={work.lines} people={work.people} currency={currency} listening={here && live}
            onDone={(next) => {
              setWork({ ...work, lines: work.lines.map((old) => (old.id === next.id ? next : old)) });
              back();
            }} />
        );
      }
      case "review":
        return (
          <ReviewStep lines={work.lines} bought={work.bought} people={work.people} currency={currency}
            onConfirm={() => (fixing ? done(work) : go(...payerSteps(work, total)))} />
        );
      case "payer":
        return (
          <Step title={t.flow.payer.title} note={t.flow.payer.note}>
            <Roster single ids={[...new Set([me, ...work.people, ...(typeof work.paid === "string" ? [work.paid] : [])])]}
              picked={typeof work.paid === "string" ? [work.paid] : []} onPick={(id) => done({ ...work, paid: id })} />
            <Tap className="link step-more" onClick={() => go({ name: "payers" })}><Icon name="people" size={18} />{t.flow.payer.more}</Tap>
          </Step>
        );
      case "payers":
        return (
          <People title={t.flow.payers.title} note={t.flow.payers.note} first={draftPayers(work)} listed onTicked={live ? setTicked : undefined}
            onNext={(ids) => {
              if (ids.length === 1) return done({ ...work, paid: ids[0]! });
              const before = typeof work.paid === "string" ? {} : work.paid;
              const next = { ...work, paid: Object.fromEntries(ids.map((id) => [id, before[id] ?? ""])) };
              // Without a total there is nothing to divide yet: the expense asks for it later.
              if (total === 0) return done(next);
              setWork(next);
              go({ name: "paid" });
            }} />
        );
      case "paid":
        return (
          <AmountsStep title={t.flow.paid.title} people={draftPayers(work)} total={total} currency={currency} listening={here && live}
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

  // The step before shows under a finger: if that one is a sheet, so is what lies behind the two.
  const peeking = earlier !== null && peeked === stepKey(place);
  const whole = !low && !(peeking && isLow(earlier));
  return (
    <>
    <Sheet open={here && sheeted} onClose={() => back()} title={t.scan.title} held={reading}>
      {place.name === "scan" && (
        <ScanSheet given={start === "photo" && !leftScan.current ? photo : undefined} onBusy={setReading}
          onScanned={(result) => {
            beforeScan.current = { lines: work.lines, currency, bought: work.bought };
            setScanned(result);
            setPrinted(result.total);
            setWork({ ...work, lines: result.lines, currency: result.currency, bought: result.bought });
            go({ name: "receipt", then: place.then });
          }}
          onType={() => {
            beforeScan.current = { lines: work.lines, currency, bought: work.bought };
            go({ name: "receipt", then: place.then });
          }} />
      )}
    </Sheet>
    <div key={rise} ref={run} className={whole ? "layer clear flow whole" : "layer clear flow"} inert={!here || sheeted}
      // A field that is typed into brings the phone's keyboard: the sheet makes room for the list above it.
      onFocusCapture={(event) => { if (isLow(place) && (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) setRaised(true); }}>
      {shown && (
      <>
      {/* The plank of the expense stays in sight over a sheet. A finger on it moves nothing: neither the scenes there nor the screen. */}
      <div className="flow-sky" data-holds="" />
      {/* What the steps slide over: the page from the plank down, or all of it. */}
      <div className="flow-back" />
      {peeking && (
        <motion.div ref={(layer: HTMLDivElement | null) => scrollTo(layer, scrolls.current.get(stepKey(earlier)))} className={isLow(earlier) ? "layer low" : "layer"} inert
          style={wholeBefore ? { x: besideX } : { x: peekX, opacity: peekPale }}>{screen(earlier, false)}</motion.div>
      )}
      <AnimatePresence initial={false} custom={turn.current}>
        {/* The frame of a step is clear: pulled aside, the step shows the one before it. */}
        <motion.div key={stepKey(shown)} className="layer clear" custom={turn.current} variants={slide} initial="enter" animate="rest" exit="exit"
          transition={{ ...spring.slide, zIndex: { duration: 0 } }}>
          <Front pulling={pulling} low={low} level={wholeBefore} scrolled={scrolls.current.get(stepKey(shown))}>{screen(shown, !sheeted)}</Front>
        </motion.div>
      </AnimatePresence>
      </>
      )}
    </div>
    </>
  );
}

/** Puts what a step scrolls where it was left. */
function scrollTo(layer: HTMLElement | null, top: number | undefined): void {
  const list = layer?.querySelector<HTMLElement>(".scroll.step");
  if (list && top) list.scrollTop = top;
}

/**
 * A step, with the strip at its left edge it is pulled back by. On its way
 * out it no longer answers: a second tap meant for it would count twice.
 */
function Front({ pulling, low, level = false, scrolled, children }: {
  pulling: (x: MotionValue<number>) => Pulling;
  /** A sheet under the plank of the expense, not the whole screen. */
  low: boolean;
  /** The step before goes beside this one, not under it: it casts no shadow on that one. */
  level?: boolean;
  /** How far it was scrolled when it was left for a step in front of it: it comes back as it was. */
  scrolled?: number | undefined;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  // Before it is first drawn: it doesn't come at its top and jump from there.
  useLayoutEffect(() => scrollTo(sheet.current, scrolled), []); // eslint-disable-line react-hooks/exhaustive-deps
  const x = useMotionValue(0);
  const shadow = useTransform(x, (by) => (level ? "none" : lifted(by)));
  usePull(sheet, pulling(x));
  const present = useIsPresent();
  useLetGo(sheet, !present);
  return (
    <motion.div ref={sheet} className={low ? "layer low" : "layer"} data-pull="" style={{ x, boxShadow: shadow }} inert={!present}>
      {children}
      <div className="edge" />
    </motion.div>
  );
}

/** The same people, in whatever order. */
const alike = (some: readonly string[], others: readonly string[]) => some.length === others.length && some.every((id) => others.includes(id));

/**
 * Several people to tick: who is in, or who paid. With `recent`, the groups
 * and the companies of the last weeks are one tap each.
 *
 * A group is more than its people: what is shared with a tap on it is
 * counted in that group (`group`), also with someone more or someone less.
 * A second tap takes it out of the group and leaves the people.
 */
function People({ title, note, hint, first, recent = false, listed = false, sure, group: before, onTicked, onNext }: {
  title: string; note: string; hint?: string; first: readonly string[]; recent?: boolean;
  /** The group it is of so far. */
  group?: string | null | undefined;
  /** With these people ticked nothing more is asked: the button says so. */
  sure?: readonly string[] | undefined;
  /** They stand as the list has them, whoever was ticked first: those who paid take no turns, and are asked what they paid in the order they are always seen in. */
  listed?: boolean;
  /** Who is ticked, told with every tick: the expense shows them at once. */
  onTicked?: ((people: readonly string[]) => void) | undefined;
  /** `group`: null once it was taken out of one, and undefined where there has never been any. */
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
  useEffect(() => { onTicked?.(chosen); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const next = sure && same(sure) ? t.flow.confirm : t.flow.next;
  // The user's groups: a tap is the user and everyone of the group. The one it is of stands first, then the ones in use. A company of lately
  // that is one of them is said once.
  const { splits } = state;
  const every = useGroups();
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const groups = useMemo(() => (recent ? byUse(every, splits, now).sort((a, b) => Number(b.id === before) - Number(a.id === before)).map((one) => ({ ...one, people: [me, ...one.people] })) : []),
    [recent, every, splits, now, before, me]);
  const lately = companies.filter((people) => !groups.some((one) => alike(one.people, people)));
  /** Of no group: said, if it was of one, and left unsaid if it never was. */
  const none = before === undefined ? undefined : null;
  return (
    <Step title={title} note={note}
      footer={<Button disabled={chosen.length === 0} onClick={() => onNext(chosen, group)}>{chosen.length > 0 ? `${next} · ${t.flow.people.selected(chosen.length)}` : next}</Button>}>
      {groups.length + lately.length > 0 && !search.typed && (
        <div className="step-recent" role="group" aria-label={t.flow.recent}>
          {groups.map(({ id, name, people }) => {
            const on = group === id;
            return (
              <Tap key={id} className={on ? "recent-group named on" : "recent-group named"} aria-pressed={on} feel="select"
                onClick={() => { setGroup(on ? none : id); if (!on) setPicked(people); }}>
                {people.length > 1 ? <Avatars ids={people.filter((id) => id !== me)} size={30} max={3} /> : <Icon name="people" />}
                <span>{name}</span>
              </Tap>
            );
          })}
          {lately.map((people) => (
            <Tap key={people.join()} className={!group && same(people) ? "recent-group on" : "recent-group"} aria-pressed={!group && same(people)} feel="select" onClick={() => { setGroup(none); setPicked(people); }}>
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
