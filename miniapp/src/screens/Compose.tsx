import {
  type Category, type Expense, type ExpenseLine, type ExpenseTemplate, type Repeat, type RepeatRule, GENERAL, ahead, categoryOf, minorDigits, nextOccurrence, unassigned,
} from "@nonbank/core";
import { AnimatePresence, motion, useIsPresent, useMotionValue } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { type Plan, type SplitDetails, newId } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { goBack, useBack } from "../lib/back.ts";
import { type Room, piles } from "../lib/bench.ts";
import { OPERATOR_SIGN, type Operator, type Sum, leftAmount, operate, percentTyped, pressSum, sumOf, sumTyped } from "../lib/calc.ts";
import { paidByPhone } from "../lib/feed.ts";
import { type Draft, type Problem, type Way, draftPaid, draftProblem, draftShares, draftTotal, fromSplit, inCurrency, involved, payersOf, payingFor, toSplit } from "../lib/draft.ts";
import type { Start } from "../lib/flow.ts";
import { bareMoney, day, money } from "../lib/format.ts";
import { holds, ruling } from "../lib/groups.ts";
import type { Guess } from "../lib/guess.ts";
import { type Later, READY_MS, later } from "../lib/later.ts";
import { type Named, filedBefore, namedBefore, namesFor } from "../lib/names.ts";
import { sceneUnit } from "../lib/scenes.ts";
import { isAhead, onDay, planFor, planNext } from "../lib/plan.ts";
import { DOWN_FAR, gives } from "../lib/swipe.ts";
import { type Key, press, typedParts, typedPercent, typing } from "../lib/typed.ts";
import { type HalfExpense, type Keeping, type Resumed, type Steps, unfinishedPart, useKeeping } from "../lib/unfinished.ts";
import { shareWay } from "../lib/weights.ts";
import { type Book, SLIDES, type Slide, isSet, opened, told, turn, wayOf } from "../lib/ways.ts";
import { endedTitle, MAX_NOTE, erasedIntoTitle, typedTitle } from "../lib/words.ts";
import { Header, useNav } from "../nav.tsx";
import { confirmClosing, framed, haptic, requestWriteAccess } from "../telegram.ts";
import { restKeys } from "../ui/frame.ts";
import { Icon, Pad, Scanning, Slip, Tick } from "../ui/Icon.tsx";
import { Button, Confirm, Erase, IconButton, Keypad, Sheet, Tap, TypedAmount, isCalm, spring, useShake } from "../ui/kit.tsx";
import { comeFrom, run, standsAt } from "../ui/moves.ts";
import { SLIDE } from "../ui/slide.ts";
import { Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { KindBubble, LEAVE_MS, useKindHue } from "./Bubbles.tsx";
import { categoryTitle, unnamedTitle } from "../lib/categories.ts";
import { CurrencySheet } from "./Currencies.tsx";
import { DateSheet, DayLeaf, leafWord } from "./DateSheet.tsx";
import { Bench } from "./Bench.tsx";
import "./flow/looks.ts";
import { Rain, Scenes, Stage } from "./Scenes.tsx";
import "./compose.css";

/** The steps of a split. Nobody gets to them in the app's first second, and they are a good part of it: they come in a file of their own (lib/later.ts), without their looks. */
const stepsPart = later(() => import("./flow/Flow.tsx"), true);
/** What an expense is by what it is called: needed once the first of them has been given a name. */
const guessing = later(() => import("../lib/guess.ts"), true);
/** The field a kind is picked from, or looked up in. */
const fieldPart = later(() => import("./Field.tsx"), true);

type Open = "words" | "currency" | "date" | "leave" | "mine" | "delete" | "unfinished" | null;

/**
 * How long the bubble of the kind is seen making up its mind when the
 * answer was there at once: long enough to be seen, and to say that the
 * kind was chosen for the user, not by them.
 */
const REVEAL_MS = 900;

export interface Composing {
  /** A split to change. */
  split?: string;
  /** One of the user's own expenses to change, or one that repeats. */
  expense?: Expense;
  /** The expense was opened from its card, which lies under this screen: when the expense is no more, the card goes too. */
  card?: boolean;
  repeat?: Repeat;
  /** A split that is made by itself, planned or repeating, to change. */
  plan?: Plan;
  /** Friends a new split is started with. */
  people?: readonly string[];
  /** The group it is made in: once it is shared, it is one of that group. */
  group?: string;
  /** The user came to split something: it opens on a way to share it, not as their own. */
  flow?: boolean;
  /** A photo of a receipt the user sent to the bot's chat: it is read at once, to be split. */
  photo?: string;
  /** Starts at the photo of a receipt, to be taken or picked: the user came to split one. */
  scan?: boolean;
  /** The app was closed in the middle of it: it goes on where it was left. */
  resume?: Resumed<HalfExpense>;
}

/**
 * A new expense, or changes to one. It is the user's own until someone
 * else is in it: the same screen for both. The ways to share it stand side
 * by side at its top, and a finger turns from one to the next.
 */
export function Compose({ split, expense, card = false, repeat, plan, people, group, flow = false, photo, scan = false, resume }: Composing) {
  const store = useStore();
  const me = useApp((s) => s.me.id);
  const currency = useApp((s) => s.settings.currency);
  const categories = useApp((s) => s.categories);
  const [details, setDetails] = useState<SplitDetails | null>(null);
  useEffect(() => {
    if (split) store.details(split).then(setDetails, (error) => toast(explain(error)));
  }, [store, split]);
  if (split && !details) return <div className="layer"><Header /></div>;
  if (details) return <Composer key={details.version} draft={fromSplit(details, details.lines)} saved={details} resume={resume} />;
  // Like an expense that repeats, it is shown on the day it comes next.
  if (plan) return <Composer draft={fromSplit({ ...plan.split, date: planNext(plan, Math.floor(Date.now() / 1000)) }, plan.lines)} plan={plan} resume={resume} />;
  // An expense that repeats is shown on the day it comes next: its rule is about that day.
  const date = repeat ? Math.floor(nextOccurrence(repeat.rule, new Date()).getTime() / 1000) : expense?.date;
  const from = repeat?.template ?? expense;
  // Should it become a split, its picture is the one of its category: turning from one way to the next doesn't change what it is.
  const emoji = categoryOf(categories, from?.category ?? GENERAL)?.emoji ?? "🧾";
  // What repeats has no receipt: it is the same amount every time.
  return <Composer draft={{ ...own(me, currency, from, date, repeat ? undefined : expense), emoji, ...(group === undefined ? {} : { group }) }} expense={expense} card={card} repeat={repeat} friends={people} asking={flow} photo={photo} scanning={scan} resume={resume} />;
}

/** An expense of the user's own as a draft: nobody else in it, paid by them. With the receipt it was read from, if it has one. */
function own(me: string, currency: string, from?: ExpenseTemplate, date: number | null = null, receipt?: Expense): Draft {
  return {
    title: from?.title ?? "", emoji: "🧾", category: from?.category ?? GENERAL, note: from?.note ?? "", currency: from?.currency ?? currency, date,
    mode: "equal", total: typing(from?.amount ?? 0, from?.currency ?? currency), people: [me], owed: {}, paid: me,
    // Nobody's yet: should it become a split by items, each line gets its people then.
    lines: (receipt?.lines ?? []).map((line, i) => ({ ...line, id: `l${i}`, assignees: [] })), bought: receipt?.bought,
  };
}

const short = (name: string) => (name.length > 12 ? `${name.slice(0, 11)}…` : name);

/** How small the words on the plate may be set to stay on one line, in pixels: where there is room for two, and where there isn't. */
const [READABLE, SMALLEST] = [12, 10];
/**
 * What the plate under the amount says. It is one line, a little smaller
 * where the words are longer than their room; so long that they would be
 * hard to read then, they take a second line, but on a short phone, where
 * that has no room.
 */
function Words({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const words = ref.current!;
    const fit = () => {
      words.style.cssText = "display: block; white-space: nowrap";
      const size = Math.floor((10 * parseFloat(getComputedStyle(words).fontSize) * words.clientWidth) / words.scrollWidth) / 10;
      if (words.scrollWidth <= words.clientWidth) return;
      if (size >= READABLE || document.documentElement.dataset.short !== undefined) words.style.fontSize = `${Math.max(SMALLEST, size)}px`;
      else words.style.cssText = "";
    };
    fit();
    // The phone is turned, or Telegram makes the app taller.
    const watch = new ResizeObserver(fit);
    watch.observe(words.closest(".compose-amount")!);
    return () => watch.disconnect();
  }, [children]);
  return <span ref={ref}>{children}</span>;
}

/** What money that comes in is filed under until the user says otherwise. */
const SALARY = "salary";

function Composer({ draft: first, saved, expense, card = false, repeat, plan, friends, asking = false, photo, scanning = false, resume }: {
  draft: Draft; saved?: SplitDetails; expense?: Expense; card?: boolean; repeat?: Repeat; plan?: Plan; friends?: readonly string[]; asking?: boolean; photo?: string | undefined;
  scanning?: boolean; resume: Resumed<HalfExpense> | undefined;
}) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const me = state.me.id;
  const before = repeat?.template ?? expense;
  /** What was left of it when the app was closed: all of it goes on from there. */
  const half = resume?.half;
  /** The expense as it is opened, before anything is said about it here. */
  const [from] = useState<Book>(() => {
    const { way, ...open } = opened(first, me);
    if (before?.income) return { ...open, slide: "in", is: "in" };
    if (way !== "own") return { ...open, slide: way, is: way };
    // Begun on a friend's page: evenly with them, paid by the user, until something else is said.
    if (friends && friends.length > 0) {
      const { way: together, ...withThem } = opened({ ...first, people: [me, ...friends] }, me);
      return { ...withThem, slide: together, is: together };
    }
    // The user came to split something: a receipt by its items, anything else evenly. Who is in it is asked next.
    const to = photo || scanning || (asking && first.lines.length > 0) ? "items" : asking ? "equal" : "own";
    return { ...turn(open, "own", to, me), slide: to, is: before || saved || plan ? "own" : null };
  });
  const [book, setBook] = useState(half?.book ?? from);
  const [rule, setRule] = useState<RepeatRule | null>(half ? half.rule : repeat?.rule ?? plan?.rule ?? null);
  /** It came by itself when it was paid for (pay/), and nobody has said yet what it is. */
  const unfiled = expense !== undefined && paidByPhone(expense.id) && expense.category === GENERAL;
  /** The category is the user's choice: the title no longer guesses it. */
  const [picked, setPicked] = useState(half?.picked ?? (!unfiled && (saved !== undefined || before !== undefined || plan !== undefined)));
  const [printed, setPrinted] = useState<number | null>(half?.printed ?? null);
  /**
   * The steps that are open. `as` is the way they ask for when it is not the
   * one in the middle: opened from the free place next to the user's cat,
   * they ask who to share with, and the expense stays the user's own until
   * someone is in it. So it does when a receipt was read for it, and is to
   * be shared by its items. `kept` is where they stood when the app was
   * closed.
   */
  const [flow, setFlow] = useState<{ start: Start; run: number; still: boolean; as?: Way | undefined; kept?: Steps } | null>(() =>
    !stepsPart.now() ? null
      : half?.steps ? { start: "focus", run: 0, still: true, as: half.steps.as, kept: half.steps }
      // With a photo from the chat or without one, a receipt to split opens on the step that reads it.
      : photo || scanning ? { start: "photo", run: 0, still: true } : null);
  /** The step in front is a sheet over the expense (it asks for a receipt): the expense under it is whole, with all that stands in its sky. */
  const [sheet, setSheet] = useState(false);
  /** What the steps would make of the expense with what is ticked in them right now: the plank shows it while they are open. */
  const [preview, setPreview] = useState<Draft | null>(null);
  /** The step in front asks who is in it: there is a place on the plank for whoever is ticked next. */
  const [seat, setSeat] = useState(false);
  const onPreview = useCallback((next: Draft | null, asking: boolean) => { setPreview(next); setSeat(asking); }, []);
  /** The way in the middle is another one, and its scene shows what the one before it did: it is there at once, nothing is seen turning. */
  const sudden = useRef(false);
  useEffect(() => { sudden.current = false; });
  const [open, setOpen] = useState<Open>(null);
  /** The kinds stand where the keys were, to pick one: what was over the keys has moved up to make room for them. */
  const [kinds, setKinds] = useState(false);
  /** They are going: the keys come back once they are gone. */
  const [closing, setClosing] = useState(false);
  /** One of them is looked up by its name: they have all the room there is under the heading then. */
  const [looking, setLooking] = useState(false);
  /** The kind is being worked out from what the expense is called. */
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  /**
   * A sum that is being worked out on the keys, "80 − 15%", and the amount
   * it has come to. The amount of the expense is that one all along, so
   * everything that shows it goes on showing something true; once it is
   * anything else (another currency, a receipt), the sum is no longer about it.
   */
  const [working, setWorking] = useState<{ sum: Sum; total: string } | null>(null);
  const [shaking, shake] = useShake();
  /** Every key that changed the amount: the cat that pays hops to it. */
  const [beat, setBeat] = useState(0);
  const touched = useRef(half?.touched ?? false);
  const runs = useRef(0);
  const saving = useRef(false);
  /**
   * The same for every try at saving: a second try must not make a second split or a second plan. A split of what was paid for with the
   * phone keeps the end of its id: what the bot wrote about it leads to it still.
   */
  const fresh = useRef(half ? { ...half.ids } : { own: newId(8), split: expense && paidByPhone(expense.id) ? expense.id.slice(4) : newId(), plan: newId(12), at: 0 });
  /** What the expense was filed under before it was turned into money that came in. */
  const spent = useRef(half?.spent ?? null);

  /** Its steps go on where they stood once their file is here. It is, by the time anything is opened again, but for the odd slow connection. */
  const waits = useRef(half?.steps && flow === null ? half.steps : null);
  const [id] = useState(() => resume?.run ?? newId(8));
  // Should the app be closed now, all of this is there the next time. Not before something was said: what is only looked at is no loss.
  const keeping: Keeping = useKeeping(id, (): HalfExpense | null => {
    const stand = flow && keeping.steps?.();
    const steps = flow === null ? waits.current : stand ? { ...stand, as: flow.as } : null;
    if (!touched.current && !steps?.changed) return null;
    return {
      kind: "expense", of: { split: saved?.id, expense: expense?.id, repeat: repeat?.id, plan: plan?.id, version: (saved ?? plan)?.version, card },
      book, rule, touched: touched.current, picked, read: printedKind.current, spent: spent.current, printed, ids: fresh.current, saving: keeping.saving, steps,
    };
  });

  const { draft, slide } = book;
  const change = (changes: Partial<Draft>) => {
    touched.current = true;
    setBook((now) => ({ ...now, draft: { ...now.draft, ...changes } }));
  };
  const dirty = touched.current;
  useEffect(() => {
    confirmClosing(dirty);
    return () => confirmClosing(false);
  }, [dirty]);
  useBack(dirty && flow === null, () => setOpen("leave"));

  // The kinds in place of the keys

  const screen = useRef<HTMLDivElement>(null);
  const about = useRef<HTMLDivElement>(null);
  const sum = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  /** Where the row over the keys and the amount stood before the kinds came or went, or before one began to be looked up. */
  const stood = useRef<{ about: number; sum: number; looking?: boolean } | null>(null);
  const stands = () => ({ about: standsAt(about.current), sum: standsAt(sum.current) });
  const going = useRef(0);
  useEffect(() => () => clearTimeout(going.current), []);
  /** Which run of working out the kind is the last one: an answer to an earlier one is not waited for any more. */
  const thought = useRef(0);
  const stopThinking = () => {
    thought.current += 1;
    setThinking(false);
  };
  const awaited = useRef(false);
  /** Opens what a part of the screen shows that comes in a file of its own. It is here long before anyone asks. If not, the app has only just been opened, or had no connection when it fetched it. */
  const withPart = (part: Later<unknown>, open: () => void) => {
    if (part.now()) return open();
    if (awaited.current) return;
    awaited.current = true;
    void part.load()
      .then(open, () => toast(t.later.title, { label: t.tryAgain, run: () => withPart(part, open) }))
      .finally(() => { awaited.current = false; });
  };
  /** The kinds come in place of the keys, or go for them. */
  const toKinds = (on: boolean) => {
    clearTimeout(going.current);
    stood.current = stands();
    setClosing(false);
    setLooking(false);
    setKinds(on);
    // Choosing by hand ends what was being worked out.
    if (on) stopThinking();
  };
  const toLook = (on: boolean) => {
    stood.current = { ...stands(), looking: true };
    setLooking(on);
  };
  // They take more room than the keys did. What stood over the keys is in its new place at once, and is seen going
  // there from where it was: only it is moved, nothing on the screen is laid out a second time on the way. The browser
  // does it by itself, and doesn't wait for a phone that is busy bringing its keyboard.
  useLayoutEffect(() => {
    const was = stood.current;
    stood.current = null;
    if (!was) return;
    const now = stands();
    comeFrom(about.current, was.about - now.about);
    comeFrom(sum.current, was.sum - now.sum);
    // The field comes under the row as it opens. Where one is looked up in it, it goes by itself: the line that is typed into stands still.
    if (!was.looking) comeFrom(holder.current, was.about - now.about);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kinds, looking]);
  /** The bubbles go first, the way they came; then the keys are back. */
  const closeKinds = () => {
    if (!kinds || closing) return;
    if (isCalm()) return toKinds(false);
    setClosing(true);
    going.current = window.setTimeout(() => toKinds(false), LEAVE_MS);
  };
  useBack(kinds, closeKinds);
  const chooseKind = ({ id, emoji: picture }: Category) => {
    change({ category: id, emoji: picture });
    printedKind.current = false;
    setPicked(true);
    toKinds(false);
  };
  // A new kind is made on a screen of its own, and chosen when it comes back: by the expense as it is then, not as it was when that screen opened.
  const chosenKind = useRef(chooseKind);
  chosenKind.current = chooseKind;

  // The kind by what the expense is called

  /** The kind the expense has now is the one its receipt was read to be of. */
  const printedKind = useRef(half?.read ?? false);
  useEffect(() => () => { thought.current = -1; }, []);
  /**
   * The bubble of the kind makes up its mind until `answer` is there. The
   * words of a title answer at once (lib/guess.ts): then the bubble only
   * shows for a moment that the kind was chosen for the user, which under
   * the sheet the title is typed on nobody saw. An answer that is asked for
   * elsewhere, and takes its time, is waited for in the same way: this is
   * where it comes in.
   */
  const think = (answer: Promise<unknown> = Promise.resolve()): number => {
    const run = ++thought.current;
    setThinking(true);
    void Promise.allSettled([answer, new Promise((seen) => setTimeout(seen, REVEAL_MS))]).then(() => { if (thought.current === run) setThinking(false); });
    return run;
  };
  /** What the expense was called when its title was opened to be typed. */
  const asked = useRef<string | null>(null);

  const { currency } = draft;
  const total = draftTotal(draft);
  const income = slide === "in";
  const way = wayOf(slide);
  const mine = way === "own";
  /** Someone is in it. Until then a way only shows what it would be like, and asks who. */
  const set = isSet(draft);
  const locked = draft.lines.length > 0;
  /** The user's own, with a receipt: shared, it is by what everyone had. */
  const sharable = mine && locked && !income;
  const problem: Problem | null = total <= 0 ? "amount" : mine ? null : draftProblem(draft);
  const trouble = problem !== null && problem !== "amount" ? problem : null;
  /** By items there is nothing to hand out before there is a receipt. */
  const unread = way === "items" && !locked;
  /** The lines of the receipt that are nobody's yet. */
  const orphans = way === "items" ? unassigned(draft.lines, draft.people).length : 0;
  /** What this way asks hasn't been said at all: who is in it, what each of them had, or how large a share each has. */
  const untold = !set || unread || trouble === "owed_unset" || (trouble === "unassigned" && orphans === draft.lines.filter((line) => line.kind === "item").length);
  /**
   * The way in the middle asks for its steps before the expense can be saved
   * as that: because they were never answered, or because the expense is
   * another way so far. Then all of it may be known already, and it is asked
   * for all the same: nobody has said yet that it is to be shared like this.
   */
  const asks = !mine && (slide !== book.is || untold);
  /**
   * What the button says for an expense that is saved already: what it
   * becomes. It is a plain "Save" only while the expense is what it was
   * when it was opened, and the way in the middle is that as well. Shared
   * since, and turned back, it says what it goes back to: there are two
   * then that could be meant.
   */
  const opening = from.is;
  const saves = !(before || saved || plan) ? null : slide === opening && slide === book.is ? t.save : t.compose.saveAs[slide];
  // A category that is gone, or a friend's own one, reads as "General".
  const kind = categoryOf(state.categories, draft.category);
  const now = () => Math.floor(Date.now() / 1000);
  // A split that is saved already stays on its day. Anything else may be for a day ahead, or come back.
  const planning = mine || !saved;
  /**
   * The group that takes such a split by itself, by its rule: asked here as
   * the server asks it when the split is saved (`ruling`). None for a split
   * that a hand has kept out of groups.
   */
  const apart = saved?.apart === true;
  const maker = saved?.createdBy ?? me;
  const { groups } = state;
  const rules = useCallback((of: Draft) => ruling(groups, [...of.people, ...payersOf(of), maker], me), [groups, maker, me]);
  /**
   * A group holds what is shared with someone of it (`holds`). The one that
   * was said for this is no longer its group once everyone of it is out of
   * the expense: its key goes, and the expense is saved as one of no group.
   */
  const everyone = [...draft.people, ...payersOf(draft), maker];
  const among = (id: string | null | undefined) => { const group = groups.find((one) => one.id === id); return group && holds(group, everyone) ? group : undefined; };
  const lost = groups.some(({ id }) => id === draft.group) && !among(draft.group);
  /** Nothing is said of a group for it, or what was said holds no more: the rule of one may have it. */
  const ruled = mine || apart || (draft.group !== undefined && !lost) ? undefined : rules(draft);
  /** The group it is one of, as long as it is shared: what is the user's own is of none. */
  const inside = mine ? undefined : ruled ?? among(draft.group);
  /** The one it was taken out of here. It is offered again in the same place, and so is the one whose rule would have it but for a hand. */
  const [left, setLeft] = useState<string>();
  const offered = mine || inside ? undefined : among(left) ?? (apart || draft.group === null ? rules(draft) : undefined);
  const coming = mine ? null : planFor(draft.date, rule, now());
  const name = (id: string) => short(nameOf(state, id));

  /**
   * Another way comes to the middle. Money that comes in is most often a
   * salary; turned back into something spent, it is filed where it was.
   */
  const turnTo = (next: Slide) => setBook((old) => {
    if (next === old.slide) return old;
    const turned = turn(old, wayOf(old.slide), wayOf(next), me);
    let { category, emoji } = turned.draft;
    if (!picked && next === "in") {
      spent.current = { category, emoji };
      category = SALARY;
    } else if (!picked && old.slide === "in" && category === SALARY && spent.current) {
      // Unless a title typed since then has said what it is.
      ({ category, emoji } = spent.current);
    }
    return { ...turned, draft: { ...turned.draft, category, emoji }, slide: next };
  });

  const begin = (start: Start, as?: Way) => withPart(stepsPart, () => {
    setSeat(as !== undefined);
    // Each run is a new one, also while the last one is still sliding away.
    setFlow({ start, run: ++runs.current, still: false, as });
  });
  // A link from the chat with the bot leads right here, sooner than the steps: they open as soon as they have come. So they do for what is
  // opened again.
  useEffect(() => {
    if (waits.current) {
      return withPart(stepsPart, () => {
        const { as, ...kept } = waits.current!;
        waits.current = null;
        setFlow({ start: "focus", run: ++runs.current, still: true, as, kept });
      });
    }
    if ((photo || scanning) && flow === null) begin("photo");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as the expense opens
  }, []);
  // What is opened again says so, once the screen stands.
  useEffect(() => {
    if (!resume) return;
    const comes = setTimeout(() => setOpen("unfinished"), SLIDE.duration);
    return () => clearTimeout(comes);
  }, [resume]);
  /** While there is no amount, a receipt can say it. By items the receipt is where the split begins: who had what comes right after it. */
  const scannable = total === 0 && !locked && !income;
  const scan = () => begin(way === "items" ? "focus" : "scan");
  /** The scene in the middle was tapped, or the line under it: on to who is in it, or to what else the way asks, and through to who paid. */
  const share = () => {
    // With the kinds open a tap on anything else puts them away.
    if (kinds) return closeKinds();
    if (income || flow !== null) return;
    // The free place on the plank is for company. Evenly is how most share, and a receipt by what each one had; any other way is a turn
    // further. Nothing is turned yet: the expense is the user's own until someone is in it, and who that is, is asked right under its plank.
    if (mine) return begin("focus", sharable ? "items" : "equal");
    begin("focus");
  };

  // An amount that comes from a receipt is not typed, and nothing is worked out on it.
  const calc = !locked && working && working.total === draft.total ? working.sum : null;
  /** The sum goes on, or there is none any more: the amount is what it comes to, or what was typed before it. */
  const work = (next: Sum | null, without = "") => {
    const total = next ? sumTyped(next, currency) : without;
    setWorking(next && { sum: next, total });
    if (total !== draft.total) {
      change({ total });
      setBeat((n) => n + 1);
    }
  };
  const onKey = (key: Key) => {
    if (calc) {
      const next = pressSum(calc, key, currency);
      if (next === calc) return shake();
      // Its sign taken back, the first number is the amount again, as it was typed.
      return work(next, calc.left);
    }
    const next = press(draft.total, key, currency);
    if (next === draft.total) return key === "back" ? undefined : shake();
    change({ total: next });
    setBeat((n) => n + 1);
  };
  const onOperator = (op: Operator) => {
    const next = operate(draft.total, calc, op, currency);
    // Nothing to work with: no amount yet, or a sum that comes to none.
    if (!next) return shake();
    haptic.select();
    work(next);
  };
  /** What the sum comes to with its second number as a percent of the first, where that is on offer: something is added or taken off. */
  const asPercent = calc ? percentTyped(calc, currency) : null;
  // The offer is taken: the amount is what that comes to, at once, and the sum is over.
  const onPercent = () => {
    if (!calc) return;
    if (asPercent === null) return shake();
    haptic.select();
    work(null, asPercent);
  };

  // Saving

  const saveOwn = async () => {
    // The screen is on its way out; a second tap on its way must not save it twice.
    if (saving.current) return;
    saving.current = true;
    const template = { income, amount: total, currency, category: draft.category, title: draft.title.trim(), note: draft.note.trim() };
    // Planned for a day ahead, it comes in the morning of that day, like what repeats: the bot writes then, not at the hour it was typed in.
    const date = draft.date !== null && isAhead(draft.date, now()) ? onDay(draft.date) : draft.date ?? now();
    keeping.saves(true);
    haptic.success();
    nav.close();
    // The split it was is gone: its screen under this one has nothing to show.
    if (saved) nav.close();
    // So is an expense that becomes a rule: the rule adds its own from now on.
    if (card && rule) nav.close();
    try {
      if (saved) await store.deleteSplit(saved.id);
      // What it was going to make for others, it no longer does.
      if (plan) await store.deletePlan(plan.id);
      // From here on it is among the user's own, also when their cloud can't be reached: it goes there later.
      keeping.end();
      if (rule) {
        // From the chosen day on, that day included.
        const when = new Date(date * 1000);
        const start = Math.floor(new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime() / 1000) - 60;
        const same = repeat !== undefined && JSON.stringify(rule) === JSON.stringify(repeat.rule);
        await store.saveRepeat({ id: repeat?.id ?? fresh.current.own, rule, template, done: same ? repeat.done : start });
        if (expense) await store.deleteExpense(expense.id);
      } else {
        // The receipt stays with it: what was bought can be looked up later, and it can still be split by items.
        const lines = draft.lines.map(({ name, amount, kind, quantity, percent }): ExpenseLine => ({
          name, amount, kind, ...(quantity === undefined ? {} : { quantity }), ...(percent === undefined ? {} : { percent }),
        }));
        await store.saveExpense({
          ...template, id: expense?.id ?? fresh.current.own, date, ...(lines.length > 0 ? { lines, ...(draft.bought ? { bought: draft.bought } : {}) } : {}),
        });
        if (repeat) await store.deleteRepeat(repeat.id);
      }
      if ((rule !== null || date > now()) && state.settings.remind && !state.me.canWrite) await store.setCanWrite(await requestWriteAccess());
    } catch (error) {
      // What it was couldn't be taken back, and so it isn't what it was to become either: its screen is gone, and it waits next to the plus.
      keeping.left();
      toast(explain(error));
    }
  };
  const saveSplit = async () => {
    setBusy(true);
    fresh.current.at ||= now();
    keeping.saves(true);
    // The group that stands next to the way is the one it is saved in, also where the rule of the group has put it there. One that has lost its
    // people is no group of it: a split that was saved in it is taken out, and a new one says nothing of a group.
    const group = ruled ? { group: ruled.id } : lost ? { group: saved?.group ? null : undefined } : {};
    const { data, lines } = toSplit({ ...draft, title: draft.title.trim() || categoryTitle(kind), ...group }, fresh.current.at);
    // Now, or by itself on its day, or both: this one now and the next ones by themselves.
    const { first, at } = saved ? { first: true, at: [] } : planFor(draft.date, rule, fresh.current.at);
    const planId = plan?.id ?? fresh.current.plan;
    // A split that begins a plan is named after it, like the ones the plan makes: its card says that it comes back.
    const id = saved?.id ?? (at.length > 0 ? `${planId}-${Math.floor(data.date / 60).toString(36)}` : fresh.current.split);
    try {
      // Without a connection a new split waits on the phone. One that begins a plan doesn't: the plan can't be set up then.
      if (first) await store.saveSplit(id, saved?.version ?? 0, data, lines, { wait: at.length === 0 && !plan });
      if (at.length > 0) {
        const { date: _, bought: __, ...template } = data;
        await store.savePlan(planId, plan?.version ?? 0, rule, template, lines, at);
      } else if (plan) {
        await store.deletePlan(plan.id);
      }
      // What was the user's own expense is the split now.
      if (expense) await store.deleteExpense(expense.id);
      if (repeat) await store.deleteRepeat(repeat.id);
      keeping.end();
      haptic.success();
      if (first) {
        if (saved) nav.close();
        else {
          // The card of the expense it was has nothing to show any more: the split takes its place.
          if (card) nav.close();
          nav.replace({ name: "split", id, fresh: true });
        }
      } else {
        // Nothing to look at yet: it waits among what is coming up.
        nav.close();
        if (card) nav.close();
        toast(plan ? t.plan.changed(day(at[0]!)) : rule ? t.plan.repeats(day(at[0]!)) : t.plan.planned(day(at[0]!)));
      }
      // On its day the bot tells everyone in it, the user included.
      if (at.length > 0 && !state.me.canWrite) await store.setCanWrite(await requestWriteAccess());
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
      keeping.saves(false);
    }
  };
  const save = () => {
    if (busy) return;
    // A sum is said first: the amount stands there as what will be saved, and the next tap saves it.
    if (calc) {
      if (sumOf(calc, currency) === null || total <= 0) return shake();
      haptic.select();
      return setWorking(null);
    }
    if (problem === "amount") return shake();
    // What is missing is one of the steps: straight to them.
    if (trouble || asks) {
      haptic.warning();
      return begin("focus");
    }
    if (!mine) return void saveSplit();
    if (saved) return setOpen("mine");
    void saveOwn();
  };
  const remove = () => {
    haptic.warning("drop");
    keeping.end();
    nav.close();
    if (card) nav.close();
    if (repeat) void store.deleteRepeat(repeat.id);
    if (expense) void store.deleteExpense(expense.id);
    if (plan) {
      store.deletePlan(plan.id).then(() => toast(t.plan.ended, {
        label: t.undo,
        // Set up anew, from now on.
        run: () => void store.savePlan(plan.id, 0, plan.rule, plan.split, plan.lines, plan.rule ? ahead(plan.rule, new Date()) : [plan.next]).catch((error) => toast(explain(error))),
      }), (error) => toast(explain(error)));
      return;
    }
    toast(t.expenses.deleted, {
      label: t.undo,
      run: () => { if (repeat) void store.saveRepeat(repeat); if (expense) void store.saveExpense(expense); },
    });
  };

  // What the screen says

  const payers = payersOf(draft);
  const paidBy = payers.length === 1 ? t.split.paid(name(payers[0]!)) : t.split.severalPaid(payers.length);
  const pair = payingFor(draft);
  /**
   * How a way to share stands. It asks for its steps, as a button does;
   * something in it doesn't add up; or the expense is shared like this,
   * which has a tick.
   */
  const stand = asks ? "call" : trouble ? "warn" : "set";
  /** What stands under the amount: what the way is waiting for, what is missing, or how the amount is shared. */
  const sentence = (): string => {
    if (way === "own") return t.compose.slides[slide].line;
    if (unread) return t.compose.itemsScan;
    if (untold) return set && way === "amounts" ? t.compose.problems.owedUnset : t.compose.slides[slide].line;
    if (asks) return t.compose.again[way];
    switch (trouble) {
      case "unassigned": return t.compose.problems.unassigned(orphans);
      case "owed_left": case "owed_over": return t.compose.problems.owed(draft.weights?.unit === "percent" ? typedPercent("100", t.locale) : money(total, currency));
      case "paid_left": case "paid_over": return t.compose.problems.paid(money(total, currency));
    }
    if (way === "for") return pair ? t.compose.paidFor(name(pair.payer), pair.other === me ? t.toYou : name(pair.other)) : t.compose.slides.for.line;
    // Shares given as percent or as parts are named that way until the split is saved with its amounts.
    return t.compose.ways[way === "amounts" ? shareWay(draft.weights?.unit ?? way) : way](paidBy, draft.people.length);
  };
  /** A way to share it has been in the middle since the expense was opened. Until then a word under the amount tells that there are some: later it is known. */
  const looked = useRef(false);
  if (!mine) looked.current = true;
  /** What the chosen day and the way it repeats come to, under the choice itself. */
  const dateNote = (): string | null => {
    const later = isAhead(draft.date, now());
    if (mine) return state.settings.remind && (rule !== null || later) ? t.repeat.remind : null;
    if (later) return t.plan.ahead;
    return coming && coming.at.length > 0 ? t.plan.next(day(coming.at[0]!)) : null;
  };
  // While a sum stands, the line is the sum: its first number as an amount, the sign, and the second number as it is typed.
  const parts = typedParts(locked ? typing(total, currency) : calc ? calc.right : draft.total, currency, t.locale);
  const lead = calc ? `${bareMoney(leftAmount(calc, currency), currency)} ${OPERATOR_SIGN[calc.op]} ` : undefined;
  const emoji = mine ? (kind?.emoji ?? draft.emoji) : draft.emoji;
  /** What it is called and its note are typed where the heading stands, beginning at the one that was tapped. What the title makes of the kind is looked at when that is over. */
  const wordsAt = useRef<"head" | "body">("head");
  const openWords = (at: "head" | "body" = "head") => {
    wordsAt.current = at;
    asked.current = draft.title.trim();
    // What was being worked out was about the title as it stood.
    stopThinking();
    setOpen("words");
  };
  /**
   * The expense is called something else now, and its kind was nobody's
   * choice: it follows the name. What the user called so before, or nearly
   * so, goes where they filed it then, and what is called the way everyone
   * calls it is known by its words: both answer at once. A name neither of
   * them knows is read by a model on the server, in whatever language it
   * is, and the bubble makes up its mind until that has answered. Until
   * then it is nothing in particular, and it stays that when no answer
   * comes and nothing the user filed before comes near it either.
   *
   * A kind that came with a receipt is of what was bought, not of what the
   * expense is called: another name takes it away only by saying a kind itself.
   */
  const kindBy = (called: string) => {
    const here = guessing.now();
    if (!here) {
      // The app has only just been opened: the bubble makes up its mind until the words are here to be asked.
      const run = think(guessing.load());
      return void guessing.load().then(() => { if (thought.current === run) kindAgain.current(called); }, () => {});
    }
    const { nearest, pastWith, told } = here;
    const past = pastWith(state.expenses, state.splits, state.categories, income);
    const { pictures } = past;
    const local = told(called, past);
    if (!local && printedKind.current) return;
    printedKind.current = false;
    const none = income ? SALARY : GENERAL;
    const to = local ?? { category: none, emoji: pictures.get(none) ?? draft.emoji };
    // The picture of an expense of the user's own is the one of its kind: another one for the same kind changes nothing that is seen.
    const seen = to.category !== draft.category || (!mine && to.emoji !== draft.emoji);
    if (to.category !== draft.category || to.emoji !== draft.emoji) change(to);
    // A name without a word in it says nothing to anyone.
    if (local || !/\p{L}{2}/u.test(called)) return void (seen && think());
    const kinds = state.categories.filter(({ id }) => id !== GENERAL).map((category) => ({ id: category.id, name: categoryTitle(category) }));
    const answer = store.kindOf(called, kinds, income);
    const run = think(answer);
    void answer.then((id) => {
      const emoji = id === null ? undefined : pictures.get(id);
      const read: Guess | null = emoji === undefined ? nearest(called, past) : { category: id!, emoji };
      // Chosen by hand since, called something else again, or the screen is gone: the answer is to a question nobody asks any more.
      if (thought.current !== run || !read) return;
      setBook((now) => (now.draft.title.trim() === called ? { ...now, draft: { ...now.draft, ...read } } : now));
    });
  };
  const kindAgain = useRef(kindBy);
  kindAgain.current = kindBy;
  // The shop is being asked about already, or nobody could say: what is known by now is known at once.
  useEffect(() => {
    if (unfiled) kindBy(draft.title.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as the expense opens
  }, []);
  // A finger going down the screen pulls at the heading, which gives a little, like a thing on a string. Let go far enough down, it is typed
  // into, as by a tap on it: the finger is where the keys are, and the heading is not.
  const tug = useMotionValue(0);
  const enough = useRef(false);
  const down = {
    move: (by: number) => {
      tug.set(gives(by, 10));
      if (enough.current === by > DOWN_FAR) return;
      // From here on it is enough, or not any more: that is felt under the finger.
      enough.current = !enough.current;
      haptic.select();
    },
    end: (far: boolean) => {
      enough.current = false;
      if (!far) return void run(tug, 0, spring.quick);
      // What is typed into stands still from the start: a caret on something that moves shakes.
      tug.jump(0);
      openWords();
    },
  };
  /** The typing is over, and the keyboard goes. `named`: what the expense was called in this very moment, by a name that was picked. */
  const closeWords = (named?: string) => {
    restKeys();
    setOpen(null);
    const was = asked.current;
    asked.current = null;
    const called = (named ?? draft.title).trim();
    if (!picked && was !== null && was !== called) kindBy(called);
  };
  const wording = open === "words";
  useBack(wording, () => closeWords());
  // What was filed before is put in order as the first letters are typed: when the typing ends, the screen moves, and there is no time for it.
  useEffect(() => {
    if (!wording || picked) return;
    const soon = setTimeout(() => guessing.now()?.pastWith(state.expenses, state.splits, state.categories, income).ready(), READY_MS);
    return () => clearTimeout(soon);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each time a name is typed
  }, [wording]);
  const words = useWords({
    on: wording, start: wordsAt.current, title: draft.title, note: draft.note,
    onTitle: (text) => change({ title: text }), onNote: (text) => change({ note: text }), onDone: () => closeWords(),
  });
  /** What the user called things before: looked up once, when the typing begins. */
  const named = useMemo(
    () => (wording ? namedBefore(filedBefore(state.expenses, state.splits, income), new Map(state.categories.map((category) => [category.id, category.emoji])), now()) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wording],
  );
  /** A name that was used before is taken as it is, and that is all there was to type. */
  const pickName = (name: Named) => {
    change({ title: name.title });
    closeWords(name.title);
  };
  /** The leaf of the day, and the word next to it. While something is typed, a tap anywhere but into it only ends the typing. */
  const toDay = () => (wording ? closeWords() : setOpen("date"));
  /** The kind was chosen for the user, by the title or by what the money is: until they choose one themselves. */
  const guessed = !picked && draft.category !== GENERAL;
  const title = draft.title.trim();
  /** What it is called until it is given a name: after its kind. It stands where the name will, in the colour of what is not there yet, and follows the kind while nothing is typed. */
  const unnamed = unnamedTitle(kind, income);
  const note = draft.note.trim().split("\n")[0] ?? "";
  const hue = useKindHue(draft.category);
  const when = draft.date ?? now();

  // The scenes

  /** Nothing lies over the expense: what plays, plays. */
  const quiet = flow === null && open === null && !kinds;
  const typed = locked ? String(total) : draft.total;
  /**
   * What stands on the plank for a way: the people who are in it, with
   * their coins; or, while nobody is, a scene that shows what the way is
   * like, played by the user's cat and grey ones that are nobody yet.
   */
  const scene = (of: Slide, room: Room) => {
    const middle = of === slide;
    const as = wayOf(of);
    // In the middle while the steps are open: with who is ticked in them so far.
    const ticked = middle && flow !== null ? preview : null;
    const asking = middle && flow !== null && seat;
    if (as === "own") {
      // What comes in is nobody else's: the user's cat stands there alone, and the plank leads nowhere. The steps opened from the free
      // place next to it are still this scene: who is ticked in them lands right here.
      const company = flow?.as && ticked && isSet(ticked) ? ticked : null;
      const sum = new Map([[me, total]]);
      const put = company ? draftPaid(company) : sum;
      const shares = !company ? sum : total > 0 && draftProblem(company) === null ? draftShares(company) : null;
      return (
        <>
          {of === "in" && <Rain falling={middle && quiet} />}
          <Bench people={company ? involved(company, me) : [me]} piles={piles(total, typed, shares, put)} payers={[...put.keys()]} beat={middle ? beat : 0}
            free={of !== "own" ? false : middle && flow?.as ? asking && "seat" : true} nod={middle ? flow?.run ?? 0 : 0}
            label={of === "own" ? t.compose.who : t.compose.income} room={room} onClick={of === "own" ? share : undefined} />
        </>
      );
    }
    const shown = middle ? (ticked ?? draft) : turn(book, way, as, me).draft;
    if (!isSet(shown)) {
      return (
        <Tap className="scene-tap who" aria-label={t.compose.who} feel={null} whileTap={{ scale: 0.97 }} onClick={share}>
          <Stage way={as} cats={[me]} playing={middle && quiet} unit={sceneUnit(room.wide, room.tall)} />
        </Tap>
      );
    }
    // Everyone's share in coins, whole where they paid for it themselves, an outline where they owe it.
    const sums = draftPaid(shown);
    const settled = total > 0 && draftProblem(shown) === null;
    // The receipt on the plank has its lines in the colours of those who had them, as far as that is said: the thing is about this very receipt.
    const whose = as === "items" ? shown.lines.filter((line) => line.kind === "item").slice(0, 3).map((line) => line.assignees[0] ?? null) : [];
    return (
      <Bench way={as} plays={middle && quiet} whose={whose} people={involved(shown, me)} piles={piles(total, typed, settled ? draftShares(shown) : null, sums)} payers={[...sums.keys()]} beat={middle ? beat : 0}
        free={asking && "seat"} label={t.compose.who} room={room} onClick={share} />
    );
  };
  const slides = SLIDES.map((of) => ({ key: of, label: t.compose.slides[of].name, is: of === book.is, node: (room: Room) => scene(of, room) }));
  const Flow = stepsPart.now()?.Flow;
  const Unfinished = resume && unfinishedPart.now()?.Asks;
  const field = fieldPart.now();
  /** A kind that isn't there is made on a screen of its own, on the spot: named after what was looked for, if anything was. */
  const newKind = (title = "") => nav.open({ name: "category", title, onSaved: (made) => chosenKind.current(made) });

  return (
    <div ref={screen} className={`layer compose${income ? " income" : ""}${kinds ? " kinds" : ""}${looking ? " looking" : ""}${wording ? " wording" : ""}`}>
      <Scenes screen={screen} down={down} slides={slides} at={SLIDES.indexOf(slide)} onAt={(at) => turnTo(SLIDES[at] ?? "own")} still={flow !== null || busy || kinds || wording} sudden={sudden.current}>
        {/* What a header would hold lies in the corners of the sky. While the steps are open they have their own way back. */}
        {(flow === null || sheet) && (
          <div className="compose-tools">
            <span className="compose-head">
              {!framed && <IconButton icon="back" label={t.back} onClick={() => goBack()} />}
              <motion.span className="compose-what" style={{ y: tug }}>
                {/* The day it was: a leaf of a calendar pinned up in the sky, out of the way of everything that is typed. */}
                <DayLeaf className="compose-date" date={when} rule={planning ? rule : null} onClick={toDay} />
                {/* What it was: the heading of the screen, written in the sky at the leaf of its day and over the name of that day. A tap makes
                    a field of it where it stands, in the same writing: it is typed right there, and nothing moves for it. */}
                {wording ? (
                  <textarea id="expense-title" ref={words.head} className="compose-title" rows={1} wrap="off" value={draft.title} placeholder={unnamed} aria-label={t.compose.titleHint}
                    autoComplete="off" enterKeyHint="done" onFocus={() => words.setAt("head")} onChange={(event) => words.typeTitle(event.target.value)} onKeyDown={words.endTitle} />
                ) : (
                  <Tap className={title ? "compose-title" : "compose-title unnamed"} feel={null} whileTap={{ scale: 0.98 }} onClick={() => openWords()}>
                    <span>{title || unnamed}</span>{!title && <Icon name="edit" size={14} />}
                  </Tap>
                )}
                {/* Under the heading, at the foot of the leaf: what the day is called, which is the leaf's, and after it the note, folded
                    to its first line. A tap on the note unfolds it into the paper it is written on. Without a note nothing stands there. */}
                <span className="compose-under">
                  <span className="compose-day" aria-hidden="true" onClick={toDay}>{leafWord(when, planning ? rule : null)}</span>
                  {note && !wording && (
                    <Tap className="compose-note" feel={null} whileTap={{ scale: 0.97 }} onClick={() => openWords("body")}><span><Slip /><b>{note}</b></span></Tap>
                  )}
                </span>
              </motion.span>
            </span>
            <span>
              {/* While it is typed, the way to say that this is all stands in the corner. */}
              {wording ? <Button feel={null} onClick={() => closeWords()}>{t.done}</Button> : (
                <>
                  {(expense || repeat || plan) && <IconButton icon="trash" label={t.delete} onClick={() => setOpen("delete")} />}
                  {scannable && <IconButton icon="scan" label={t.compose.scan} onClick={scan} />}
                </>
              )}
            </span>
          </div>
        )}
      </Scenes>

      <div className={calc && asPercent !== null && !kinds ? "compose-top offering" : "compose-top"}>
        {/* Which way is in the middle. Its name leads where a tap on the scene does, and so does the plate under the amount. Money that came in
            is nobody else's: there it leads nowhere. The group the expense is of stands next to it: it is picked where the people are, or it
            is the one whose rule takes what these people share. A tap takes the expense out of it, and one more puts it back: the key is as
            wide either way, and nothing next to it moves. */}
        <div className="way-head">
          <Tap className="way-name" aria-disabled={income || undefined} feel={income ? null : "tap"} whileTap={income ? {} : { scale: 0.97 }} onClick={share}>
            <span>{t.compose.slides[slide].name}</span>
          </Tap>
          {inside && (
            <Tap className="in-group way-group" feel="select" aria-pressed aria-label={t.compose.groupOn(inside.name)}
              onClick={() => { setLeft(inside.id); change({ group: null }); }}>
              <Icon name="people" size={14} /><span>{inside.name}</span><Icon name="close" size={11} />
            </Tap>
          )}
          {offered && (
            <Tap className="in-group way-group off" feel="select" aria-pressed={false} aria-label={t.compose.groupOff(offered.name)}
              onClick={() => change({ group: offered.id })}>
              <Icon name="people" size={14} /><span>{offered.name}</span><Icon name="plus" size={11} />
            </Tap>
          )}
        </div>

        {/* What it came to stands in the middle of the room between the ways and the keys, and right under it how that is shared: a finger that has
            typed it has not far to go. With the kinds open, a tap on it brings the keys back. */}
        <div className="compose-middle" onClick={kinds ? (event) => { if (!(event.target as Element).closest("button")) closeKinds(); } : undefined}>
          <div ref={sum} className="compose-amount">
            <div className="compose-sum">
            {/* After the sign of a sum nothing stands until a digit is typed: a nought there would read as one. */}
            <TypedAmount parts={calc ? { ...parts, typed: calc.right === "" ? "" : parts.typed } : parts} currency={currency} onCurrency={() => setOpen("currency")} shaking={shaking} plus={income} lead={lead} />
            {/* Something is added or taken off: the second number may be meant as a percent of the first. That is asked under the sum, in a bubble that says the
                whole of it, "80 − 15%?"; a tap is the answer, and the amount is what that comes to. It hangs under the line: nothing moves for it. */}
            <AnimatePresence initial={false}>
              {calc && asPercent !== null && !kinds && (
                <motion.span key="percent" className="percent-offer" initial={{ opacity: 0, y: -6, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.1 } }} transition={spring.quick}>
                  <Tap feel={null} whileTap={{ scale: 0.94 }} onClick={onPercent}>
                    {t.calc.asPercent(`${bareMoney(leftAmount(calc, currency), currency)} ${OPERATOR_SIGN[calc.op]} ${typedPercent(calc.right.replace(/\.$/, ""), t.locale)}`)}
                  </Tap>
                </motion.span>
              )}
            </AnimatePresence>
            </div>
            {/* An expense of the user's own has nothing to set: words that say so, and no key. With a way to share in the middle it is a key, and says how that stands. */}
            {!mine ? (
              <Tap key={slide} className={`way-line ${stand}`} whileTap={{ scale: 0.97 }} onClick={share}>
                {/* Shares and items are shares of something: without an amount, only an even split is all said. */}
                {stand === "set" && (total > 0 || draft.mode === "equal") && <Tick />}
                <Words>{sentence()}</Words><Icon name="next" size={14} />
              </Tap>
            ) : !looked.current && <span key={slide} className="way-line plain"><Words>{sentence()}</Words></span>}
          </div>
        </div>
      </div>

      <div className="compose-bottom">
        {/* Of what kind it was, and at the end what takes a digit back: one row over the keys, out of the way of the amount. What it is called is the heading in the sky. */}
        <div ref={about} className="compose-about">
          {/* Its kind: the bubble it is in the field of kinds, and its name on a tag of the bubble's colour next to it. A tap on
              either opens the field right here, where the keys are, and puts it away again. */}
          <Tap className="compose-kind" aria-label={`${t.expense.kind}: ${thinking ? t.compose.guessing : categoryTitle(kind)}${guessed && !thinking ? `, ${t.compose.guessed}` : ""}`}
            aria-expanded={kinds} aria-busy={thinking || undefined} onClick={() => (kinds ? closeKinds() : withPart(fieldPart, () => toKinds(true)))}>
            <KindBubble emoji={emoji} category={draft.category} on={kinds} thinking={thinking && !kinds} guessed={guessed} />
            {/* Its name, on a tag tied to the bubble. Around the tag the key reaches a little further than it is drawn: a finger is not that fine. */}
            <span className="kind-tag">
              <span key={draft.category} className={thinking && !kinds ? "kind-name thinking" : "kind-name"} style={{ "--hue": hue } as React.CSSProperties}>{categoryTitle(kind)}</span>
            </span>
          </Tap>
          {/* Where the key that takes a digit back is, the way back to the keys is while the kinds stand in their place. */}
          {kinds ? (
            <Tap className="erase keys-back" aria-label={t.compose.keys} onClick={closeKinds}><span>{locked ? <Icon name="down" size={20} /> : <Pad />}</span></Tap>
          ) : !locked && <Erase disabled={draft.total === "" && !calc} onClick={() => onKey("back")} />}
        </div>
        {kinds && field && (
          <div ref={holder} className="compose-kinds">
            {/* A kind that isn't among them is made on the spot: the plus among the bubbles leads there. The glass looks one up by its name, right here: the row over the field makes way for the line that is typed into. */}
            <field.CategoryField value={draft.category} closing={closing} looking={looking} onChoose={chooseKind} onNew={newKind} onLook={toLook} />
          </div>
        )}
        {/* The keys stay where they are under the kinds, out of sight and out of reach: they are back at once. */}
        <motion.div className="compose-keys" inert={kinds} initial={false} animate={kinds ? { opacity: 0, transform: "translateY(24px)" } : { opacity: 1, transform: "translateY(0px)" }} transition={{ duration: 0.18, ease: "easeOut" }}>
          {locked ? (
            <>
              <Tap className="compose-receipt" whileTap={{ scale: 0.985 }} onClick={() => begin("receipt")}>
                <span className="tile"><Icon name="receipt" /></span>
                <span className="row-text">
                  <span className="row-title">{t.compose.fromReceipt}</span>
                  <span className="row-note">{t.compose.editItems(draft.lines.filter((line) => line.kind === "item").length)}</span>
                </span>
                <Icon name="next" size={18} />
              </Tap>
              {/* What it is saved as. The amount stands in the middle of the screen; it is said again only where it is what gets divided. While
                  something is missing it is not what comes next: the plate under the amount is, and this leads to the same. */}
              <Button kind={trouble || asks ? "quiet" : "main"} busy={busy} feel={null} onClick={save}>
                {saves ?? (income ? t.compose.addIncome : mine ? t.compose.addOwn : t.compose.split(money(total, currency)))}
              </Button>
            </>
          ) : (
            <Keypad onKey={onKey} decimals={minorDigits(currency) > 0} onDone={save} done={saves ?? t.save} active={flow === null && open === null && !kinds}
              ready={calc ? sumOf(calc, currency) !== null && total > 0 : problem === null && !asks && !busy} onOperator={onOperator} onPercent={onPercent} equals={calc !== null}
              // With nothing typed there is nothing to save yet: the way to a receipt is on the last key as well, where the finger is.
              first={scannable && draft.total === "" && calc === null ? { face: <Scanning />, label: t.compose.scan, onClick: scan } : undefined} />
          )}
        </motion.div>
      </div>

      <AnimatePresence>
        {flow && Flow && (
          <Flow key={flow.run} draft={flow.as ? turn(book, way, flow.as, me).draft : draft} way={flow.as ?? way} own={mine && !income} start={flow.start} photo={photo} printed={printed} still={flow.still} chosen={picked}
            kept={flow.kept} keeping={keeping} covered={open !== null} rules={apart ? undefined : rules}
            onPreview={onPreview} onSheet={setSheet} byItems={(read) => turn({ ...book, draft: read }, way, "items", me).draft}
            onReceipt={(changes, read, on) => {
              if (changes.category !== undefined) printedKind.current = true;
              change(changes);
              setPrinted(read);
              // On to who had what, while the expense stands at another way: it stays there until the steps have said it.
              if (on && way !== "items") setFlow((now) => now && { ...now, as: "items" });
            }}
            onDone={(next, said) => {
              touched.current = true;
              // The plank already shows who is in it: the way that this makes of the expense takes the middle without a turn.
              sudden.current = flow.as !== undefined;
              setBook((old) => told(old, next, said, me));
              setFlow(null);
              setPreview(null);
            }}
            onClose={() => {
              setFlow(null);
              setPreview(null);
            }} />
        )}
      </AnimatePresence>

      {/* The paper of the note, while the heading is typed, and the shade everything else stands under meanwhile. */}
      <AnimatePresence>
        {wording && (
          <Paper key="paper" note={draft.note} field={words.body} names={words.at === "head" ? namesFor(named, draft.title) : []}
            onNote={(text) => change({ note: text })} onKeyDown={words.eraseIntoTitle} onAt={() => words.setAt("body")} onPick={pickName} onDone={() => closeWords()} />
        )}
      </AnimatePresence>
      <CurrencySheet open={open === "currency"} value={currency} onChoose={(code) => change(inCurrency(draft, code))} onClose={() => setOpen(null)} />
      <DateSheet open={open === "date"} value={draft.date} future={planning} onChoose={(date) => change({ date })} onClose={() => setOpen(null)}
        repeat={planning ? { rule, onRule: (next) => { touched.current = true; setRule(next); }, note: dateNote() } : undefined} />
      <Sheet open={open === "leave"} onClose={() => setOpen(null)} title={t.compose.leave}>
        <p className="leave-note">{t.compose.leaveNote}</p>
        <div className="leave-buttons">
          <Button kind="danger" onClick={() => { keeping.end(); setOpen(null); nav.close(); }}>{t.compose.leaveYes}</Button>
          <Button onClick={() => setOpen(null)}>{t.compose.leaveNo}</Button>
        </div>
      </Sheet>
      {Unfinished && <Unfinished of={resume} open={open === "unfinished"} onClose={() => setOpen(null)} />}
      {/* What goes is said as what it is: one expense, a rule that keeps adding them, or a split that makes itself. */}
      <Confirm open={open === "delete"} onClose={() => setOpen(null)} onYes={remove} yes={t.delete}
        title={plan ? t.plan.deleteAsk : repeat ? t.expenses.deleteRepeatAsk : income ? t.expenses.deleteIncomeAsk : t.expenses.deleteAsk}
        note={plan ? t.plan.deleteNote : repeat ? t.expenses.deleteRepeatNote : t.expenses.deleteNote} />
      <Sheet open={open === "mine"} onClose={() => setOpen(null)} title={t.compose.mine}>
        <p className="leave-note">{t.compose.mineNote}</p>
        <div className="leave-buttons">
          <Button kind="danger" onClick={() => { setOpen(null); void saveOwn(); }}>{t.compose.mineYes}</Button>
          <Button onClick={() => setOpen(null)}>{t.compose.leaveNo}</Button>
        </div>
      </Sheet>
    </div>
  );
}

/**
 * What an expense is called and its note are one text, typed in two
 * places: the first line is the title, in the heading of the screen, and
 * what comes under it is the note, on the paper that hangs under the
 * heading meanwhile. A new line in the title is where the note begins;
 * from the start of the note, erasing leads back into the title. `on`:
 * they are typed now, beginning at `start`.
 */
function useWords({ on, start, title, note, onTitle, onNote, onDone }: {
  on: boolean; start: "head" | "body"; title: string; note: string; onTitle: (title: string) => void; onNote: (note: string) => void; onDone: () => void;
}) {
  const head = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  /** Which of the two is typed into. */
  const [at, setAt] = useState<"head" | "body">(start);
  // The one that was tapped is typed into at once, from its end, where it stands: nothing on the screen is moved to it.
  useLayoutEffect(() => {
    if (!on) return;
    const field = (start === "body" ? body : head).current;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  /** Where the caret goes once the text that moved has been drawn. */
  const caret = useRef<{ field: "head" | "body"; at: number } | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    // The note is as tall as its lines, while there is room for them: its paper ends under the last one.
    const field = body.current;
    if (field) {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    }
    const to = caret.current;
    if (!to) return;
    caret.current = null;
    const next = to.field === "head" ? head.current : body.current;
    next?.focus();
    next?.setSelectionRange(to.at, to.at);
  }, [on, title, note]);

  /** Text goes from one part to the other, and the caret with it. */
  const move = (nextTitle: string, nextNote: string, field: "head" | "body", to: number) => {
    if (nextTitle === title && nextNote === note) {
      // Nothing to draw anew: the caret goes at once.
      const next = field === "head" ? head.current : body.current;
      next?.focus();
      next?.setSelectionRange(to, to);
      return;
    }
    caret.current = { field, at: to };
    onTitle(nextTitle);
    onNote(nextNote);
  };
  const typeTitle = (text: string) => {
    // The key that ends a line, on a keyboard that was not heard pressing it: the name is done, and is what it was.
    if (endedTitle(text, title)) return onDone();
    const next = typedTitle(text, note);
    if (next.broke) move(next.title, next.note, "body", 0);
    else onTitle(next.title);
  };
  const eraseIntoTitle = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const field = event.currentTarget;
    if (event.key !== "Backspace" || field.selectionStart !== 0 || field.selectionEnd !== 0) return;
    event.preventDefault();
    const next = erasedIntoTitle(title, note);
    move(next.title, next.note, "head", title.length);
  };
  /**
   * In the title the key that ends a line ends the typing: the name is done,
   * as by the button that says so. In the note it begins a new line, as in
   * any text. While a word is still being put together on the keyboard,
   * the key belongs to that.
   */
  const endTitle = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onDone();
  };
  return { head, body, at, setAt, typeTitle, eraseIntoTitle, endTitle };
}

/**
 * The paper the note is written on. It hangs under the heading while the
 * heading is typed, and everything else on the screen steps back under a
 * shade: a tap there is the end of the typing. Under the note, while it is
 * the title that is typed, stand the names the user gave before that begin
 * the same way, each with the picture of what it was filed under: one of
 * them is picked instead of typed again.
 */
function Paper({ note, field, names, onNote, onKeyDown, onAt, onPick, onDone }: {
  note: string; field: React.RefObject<HTMLTextAreaElement | null>; names: readonly Named[];
  onNote: (note: string) => void; onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void; onAt: () => void; onPick: (name: Named) => void; onDone: () => void;
}) {
  const present = useIsPresent();
  return (
    <>
      {/* Neither of them is something to pull the screen aside by. On their way out they are in nobody's way. */}
      <motion.div className="compose-hush" data-holds="" inert={!present} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} onClick={onDone} />
      <motion.div className={framed ? "compose-paper" : "compose-paper unframed"} data-holds="" inert={!present} role="group" aria-label={t.compose.titleEdit}
        initial={{ opacity: 0, transform: "translateY(-8px)" }} animate={{ opacity: 1, transform: "translateY(0px)" }} exit={{ opacity: 0, transform: "translateY(-8px)" }} transition={{ duration: 0.16, ease: "easeOut" }}
        // A tap on the paper next to the text is a tap into the note.
        onClick={(event) => { if (event.target === event.currentTarget) field.current?.focus(); }}>
        <textarea id="expense-note" ref={field} value={note} maxLength={MAX_NOTE} placeholder={t.compose.noteHint} onFocus={onAt}
          onChange={(event) => onNote(event.target.value)} onKeyDown={onKeyDown} />
        {names.length > 0 && (
          <div className="before-names" role="group" aria-label={t.compose.before}>
            {names.map((name) => (
              <Tap key={name.key} className="before-name" onClick={() => onPick(name)}>
                <span>{name.emoji && <Pic emoji={name.emoji} size={16} bare />}<b>{name.title}</b></span>
              </Tap>
            ))}
          </div>
        )}
      </motion.div>
    </>
  );
}
