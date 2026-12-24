import { type Minor, type Setup, recentSetups } from "@nonbank/core";
import { AnimatePresence, type MotionValue, motion, useIsPresent, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import type { Scanned } from "../../data/store.ts";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { useBack } from "../../lib/back.ts";
import { type Draft, type Way, draftPayers, draftTotal, draftWay, involved, isOwn, payingFor, withLines, withPeople } from "../../lib/draft.ts";
import { type Start, type Step as Place, afterPeople, firstSteps, payerSteps, stepKey } from "../../lib/flow.ts";
import { list, money } from "../../lib/format.ts";
import { guess } from "../../lib/guess.ts";
import { typedAmount, typing } from "../../lib/typed.ts";
import { haptic } from "../../telegram.ts";
import { Avatars } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Row, Tap, settle, spring, useLetGo } from "../../ui/kit.tsx";
import { type Pulling, usePull } from "../../ui/pull.ts";
import { AddFriend, Roster, useFriendSearch, useRanked } from "../People.tsx";
import { AmountsStep } from "./Amounts.tsx";
import { ItemsStep, ReviewStep } from "./Items.tsx";
import { ReceiptStep, ScanStep } from "./Receipt.tsx";
import { WaySlides } from "./Slides.tsx";
import { Step } from "./Step.tsx";
import "./flow.css";

/** Which way the steps turn. After a step was pulled aside by a finger, the one before it is already `from` of the way in. */
interface Turn { forward: boolean; from: number }
/** Where the step before stands while the one over it is `shown` of the way out, and how pale it is. */
const behind = (shown: number) => `${-26 * (1 - shown)}%`;
const pale = (shown: number) => 0.4 + 0.6 * shown;
/** A step comes in from the side it lies on: forward from the right, back from the left. */
const slide = {
  enter: ({ forward, from }: Turn) => ({ x: forward ? "100%" : behind(from), opacity: forward ? 1 : pale(from), zIndex: forward ? 1 : 0 }),
  rest: { x: "0%", opacity: 1, zIndex: 0 },
  exit: ({ forward }: Turn) => ({ x: forward ? "-26%" : "100%", opacity: forward ? 0.4 : 1, zIndex: forward ? 0 : 1 }),
};
const lifted = (x: number) => (x > 0 ? "0 0 40px rgb(0 0 0 / 0.25)" : "none");

/**
 * Who an expense is shared with, asked one step at a time. The run works on
 * a copy: leaving it halfway leaves the expense as it was. Only a receipt
 * that was read and checked stays, because reading it took a while.
 */
export function Flow({ draft, start, photo, friends = [], printed: firstPrinted, still = false, onReceipt, onDone, onClose }: {
  draft: Draft; start: Start;
  /** With the start "photo": which one, by the id in the button under the bot's answer. */
  photo?: string | undefined;
  /** Who is in from the beginning: the split was started on their page. */
  friends?: readonly string[];
  printed: Minor | null;
  /** Already in place when the screen under it arrives. */
  still?: boolean;
  onReceipt: (changes: Partial<Draft>, printed: Minor | null) => void;
  onDone: (draft: Draft) => void;
  onClose: () => void;
}) {
  const state = useApp((s) => s);
  const me = state.me.id;
  const [work, setWork] = useState(draft);
  const [path, setPath] = useState(() => firstSteps(draft, me, draftTotal(draft), start));
  const [scanned, setScanned] = useState<Scanned | null>(null);
  const [printed, setPrinted] = useState(firstPrinted);
  /** What the receipt was before a new photo or typed lines, in case the user turns back from them. */
  const beforeScan = useRef<Pick<Draft, "lines" | "currency"> | null>(null);
  const turn = useRef<Turn>({ forward: true, from: 0 });
  const here = useIsPresent();
  /** The whole run under the finger. On its first step there is no step before it to show: the expense under the run is. */
  const runX = useMotionValue(0);
  const runShadow = useTransform(runX, lifted);
  /** Pulled all the way aside, the run leaves to that side. */
  const [away, setAway] = useState<number | null>(null);
  /** How far the step on top has been pulled aside, of 1. The step before it shows under it, and comes closer by as much. */
  const pulled = useMotionValue(0);
  const peekX = useTransform(pulled, behind);
  const peekPale = useTransform(pulled, pale);
  /** The step under whose finger the one before it is drawn. */
  const [peeked, setPeeked] = useState<string | null>(null);
  /** The slide of the ways that was last in the middle: on the way back the first step opens on it again. */
  const [middle, setMiddle] = useState<number | null>(null);
  const pulls = useRef(0);
  /** The run was opened to put one thing right: it ends as soon as that is done, who paid isn't asked again. */
  const fixing = start !== "ways" && start !== "focus" && start !== "scan" && start !== "photo" && start !== "receipt";
  const place = path[path.length - 1]!;
  const total = draftTotal(work);
  const { currency } = work;

  /** The photo from the chat is read by itself once: leaving the step makes it a choice again. */
  const leftScan = useRef(false);
  const leave = () => { if (place.name === "scan") leftScan.current = true; };
  const go = (...steps: Place[]) => { leave(); turn.current = { forward: true, from: 0 }; setPath((now) => [...now, ...steps]); };
  const jump = (steps: Place[]) => { leave(); turn.current = { forward: true, from: 0 }; setPath(steps); };
  const back = (from = 0) => {
    if (path.length === 1) return onClose();
    leave();
    if (place.name === "receipt" && beforeScan.current) {
      setWork({ ...work, ...beforeScan.current });
      beforeScan.current = null;
    }
    turn.current = { forward: false, from };
    setPath((now) => now.slice(0, -1));
  };
  useBack(true, () => back());

  const before = path.length > 1 ? path[path.length - 2]! : null;
  /** A step is pulled to the right to go back, like a screen. */
  const pulling = (x: MotionValue<number>): Pulling => (before ? {
    start: () => { pulls.current += 1; setPeeked(stepKey(place)); },
    move: (by, width) => { x.set(by); pulled.set(by / width); },
    end: (gone, by, width) => {
      if (gone) {
        // The step leaves from where the finger left it, and the one before goes on from where it showed.
        pulled.set(0);
        setPeeked(null);
        return back(by / width);
      }
      const mine = pulls.current;
      void settle(x, 0);
      void settle(pulled, 0).then(() => { if (pulls.current === mine) setPeeked(null); });
    },
  } : {
    move: (by) => runX.set(by),
    end: (gone, _, width) => {
      if (!gone) return void settle(runX, 0);
      setAway(width);
      back();
    },
  });
  const done = (final: Draft) => { haptic.thud(); onDone(final); };

  /** A split starts with the user and whoever it was begun with. */
  const asSplit = (from: Draft, mode: Draft["mode"]): Draft => {
    const way = draftWay(from, me);
    const people = way === "own" ? [me, ...friends] : way === "for" ? involved(from, me) : from.people;
    return withPeople({ ...from, mode, paid: way === "own" ? me : from.paid }, people);
  };
  const choose = (way: Way) => {
    if (way === "own") return done({ ...work, mode: "equal", people: [me], owed: {}, weights: undefined, paid: me, lines: work.lines.map((line) => ({ ...line, assignees: [] })) });
    if (way === "for") return go({ name: "forPayer" });
    // By items there is nothing to hand out before there is a receipt.
    if (way === "items" && work.lines.length === 0) return go({ name: "scan", then: "split" });
    setWork(asSplit(work, way));
    go({ name: "people" });
  };
  const reuse = ({ mode, people }: Setup) => {
    const next = withPeople({ ...work, mode: mode === "items" && work.lines.length === 0 ? work.mode : mode, paid: isOwn(work, me) ? me : work.paid }, people);
    setWork(next);
    if (mode === "items" && work.lines.length === 0) return go({ name: "scan", then: "split" });
    jump([{ name: "ways" }, { name: "people" }, ...afterPeople(next, draftTotal(next))]);
  };

  const keepReceipt = (then: "split" | "done") => {
    // Without a receipt there is nothing to share by items.
    const receipt: Draft = work.lines.length === 0 && work.mode === "items" ? { ...work, mode: "equal" } : work;
    const shop = scanned?.store ?? "";
    // A receipt names the expense unless the user already has.
    const named: Partial<Draft> = receipt.title || !scanned ? {}
      : { title: shop, ...(guess(shop) ?? { emoji: scanned.category?.emoji ?? receipt.emoji, category: scanned.category?.id ?? receipt.category }) };
    const changes: Partial<Draft> = { lines: receipt.lines, currency: receipt.currency, total: receipt.total, mode: receipt.mode, ...named };
    beforeScan.current = null;
    onReceipt(changes, printed);
    const next = { ...receipt, ...named };
    if (then === "done") return done(next);
    const chosen = !isOwn(next, me);
    const split = asSplit(next, "items");
    setWork(split);
    // With the people already known the walk through them starts at once; they stay one step back.
    jump([{ name: "ways" }, { name: "people" }, ...(chosen ? afterPeople(split, draftTotal(split)) : [])]);
  };

  /** What a step shows. One that only shows under a finger isn't `live`: it doesn't read a photo or listen to the keys. */
  const screen = (place: Place, live: boolean) => {
    switch (place.name) {
      case "ways":
        return <Ways work={work} total={total} playing={live && here} slide={middle} onSlide={setMiddle} onChoose={choose} onReuse={reuse} />;
      case "scan":
        return (
          <ScanStep given={live && start === "photo" && !leftScan.current ? photo : undefined}
            onScanned={(result) => {
              beforeScan.current = { lines: work.lines, currency };
              setScanned(result);
              setPrinted(result.total);
              setWork({ ...work, lines: result.lines, currency: result.currency });
              go({ name: "receipt", then: place.then });
            }}
            onType={() => {
              beforeScan.current = { lines: work.lines, currency };
              go({ name: "receipt", then: place.then });
            }} />
        );
      case "receipt":
        return (
          <ReceiptStep lines={work.lines} currency={currency} printed={printed} needed={place.then === "split"} byItems={place.then === "split" || work.mode === "items"}
            next={place.then === "split" ? t.flow.next : t.done}
            onChange={(lines) => setWork(withLines(work, lines))} onNext={() => keepReceipt(place.then)} />
        );
      case "people":
        return (
          <People title={t.flow.people.title} note={t.flow.people.note} hint={t.flow.people.hint} first={work.people}
            onNext={(people) => {
              const next = withPeople(work, people);
              setWork(next);
              go(...afterPeople(next, draftTotal(next)));
            }} />
        );
      case "shares":
        return (
          <AmountsStep title={t.flow.shares.title} people={work.people} total={total} currency={currency} first={work.owed} weights={work.weights ?? null}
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
            onChange={(lines) => setWork({ ...work, lines })}
            onNext={() => go(place.at + 1 < work.people.length ? { name: "items", at: place.at + 1 } : { name: "review" })} />
        );
      case "review":
        return <ReviewStep lines={work.lines} people={work.people} currency={currency} onConfirm={() => (fixing ? done(work) : go(...payerSteps(work, total)))} />;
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
          <People title={t.flow.payers.title} note={t.flow.payers.note} first={draftPayers(work)}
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
            first={typeof work.paid === "string" ? {} : work.paid} exceed={work.lines.length === 0}
            onConfirm={(typed, sum) => {
              const paid = Object.fromEntries(Object.entries(typed).filter(([, text]) => typedAmount(text, currency) > 0));
              const [only, ...more] = Object.keys(paid);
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

  return (
    <motion.div className="layer flow" inert={!here} style={{ x: runX, boxShadow: runShadow }} initial={still ? false : { y: "100%" }} animate={{ y: "0%" }}
      exit={away === null ? { y: "100%" } : { x: away }} transition={spring.soft}>
      {before && peeked === stepKey(place) && (
        <motion.div className="layer" inert style={{ x: peekX, opacity: peekPale }}>{screen(before, false)}</motion.div>
      )}
      <AnimatePresence initial={false} custom={turn.current}>
        {/* The frame of a step is clear: pulled aside, the step shows the one before it. */}
        <motion.div key={stepKey(place)} className="layer clear" custom={turn.current} variants={slide} initial="enter" animate="rest" exit="exit"
          transition={{ ...spring.slide, zIndex: { duration: 0 } }}>
          <Front pulling={pulling}>{screen(place, true)}</Front>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * A step, with the strip at its left edge it is pulled back by. On its way
 * out it no longer answers: a second tap meant for it would count twice.
 */
function Front({ pulling, children }: { pulling: (x: MotionValue<number>) => Pulling; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const shadow = useTransform(x, lifted);
  usePull(sheet, pulling(x));
  const present = useIsPresent();
  useLetGo(sheet, !present);
  return (
    <motion.div ref={sheet} className="layer" data-pull="" style={{ x, boxShadow: shadow }} inert={!present}>
      {children}
      <div className="edge" />
    </motion.div>
  );
}

const WAYS: readonly Way[] = ["own", "equal", "items", "amounts", "for"];
/**
 * The first question: is it the user's own, or shared, and how. Each way is
 * a large slide with a scene of its own; the button under them names the
 * one in the middle, and a tap on that slide answers as well.
 */
function Ways({ work, total, playing, slide, onSlide, onChoose, onReuse }: {
  work: Draft; total: Minor;
  /** The scenes move only while the step is the one in front. */
  playing: boolean;
  /** The slide in the middle, once one has been: before that it is the way in use. */
  slide: number | null; onSlide: (slide: number) => void;
  onChoose: (way: Way) => void; onReuse: (setup: Setup) => void;
}) {
  const state = useApp((s) => s);
  const me = state.me.id;
  const current = draftWay(work, me);
  const at = slide ?? Math.max(0, WAYS.indexOf(current));
  const recent = useMemo(() => {
    const past = state.splits.filter((split) => split.kind === "expense").map((split) => ({
      mode: split.mode, date: split.date, createdAt: split.createdAt,
      people: split.members.filter((member) => member.owed > 0 || member.paid === 0).map((member) => member.id),
    }));
    return recentSetups(past, new Set([me, ...state.people.map(({ id }) => id)]), Math.floor(Date.now() / 1000));
  }, [state.splits, state.people, me]);
  const names = (people: readonly string[]) => list([...people].sort((a, b) => Number(b === me) - Number(a === me)).map((id) => (id === me ? t.toYou : nameOf(state, id))));
  // The scenes are played by the user's own cat and those of the friends they split with most.
  const ranked = useRanked();
  const first = (people: readonly string[]) => [me, ...people.filter((id) => id !== me)];
  const texts = (way: Way) => {
    const [title = "", note = ""] = t.flow.ways[way];
    // By items there is nothing to hand out before there is a receipt: the slide says what comes first.
    return [title, way === "items" && work.lines.length === 0 ? t.flow.itemsScan : note] as const;
  };
  const shown = WAYS[at] ?? current;
  return (
    <Step className="ways" title={total > 0 ? t.flow.howMuch(money(total, work.currency)) : t.flow.how}
      footer={<Button onClick={() => onChoose(shown)}>{texts(shown)[0]}</Button>}>
      <WaySlides ways={WAYS} texts={texts} current={current} cats={ranked} playing={playing} at={at} onAt={onSlide} onChoose={onChoose} />
      {recent.length > 0 && (
        <>
          <h2 className="step-label">{t.flow.recent}</h2>
          <div className="list ways-recent">
            {recent.map((setup) => (
              <Row key={`${setup.mode}${setup.people.join()}`} left={<Avatars ids={first(setup.people)} size={34} max={3} />}
                title={t.flow.ways[setup.mode][0]} note={t.flow.between(names(setup.people))} right={<Icon name="next" size={18} />} onClick={() => onReuse(setup)} />
            ))}
          </div>
        </>
      )}
    </Step>
  );
}

/** Several people to tick: who is in, or who paid. */
function People({ title, note, hint, first, onNext }: { title: string; note: string; hint?: string; first: readonly string[]; onNext: (people: string[]) => void }) {
  const friends = useApp((s) => s.people.length);
  const [picked, setPicked] = useState<readonly string[]>(first);
  const [added, setAdded] = useState<string[]>([]);
  const ranked = useRanked(added);
  const search = useFriendSearch(ranked, "find-friend");
  const all = ranked.every((id) => picked.includes(id));
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);
  const join = (id: string) => { setAdded((now) => [id, ...now]); setPicked((now) => [...now, id]); };
  // In the order of the list, so the same people always share the odd cent the same way.
  const chosen = ranked.filter((id) => picked.includes(id));
  return (
    <Step title={title} note={note}
      footer={<Button disabled={chosen.length === 0} onClick={() => onNext(chosen)}>{chosen.length > 0 ? `${t.flow.next} · ${t.flow.people.selected(chosen.length)}` : t.flow.next}</Button>}>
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
