import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { draftTotal } from "../lib/draft.ts";
import { money } from "../lib/format.ts";
import { peoplePart } from "../lib/people.ts";
import type { HalfPayback, Resumed } from "../lib/unfinished.ts";
import { useNav } from "../nav.tsx";
import { Cat } from "../ui/Cat.tsx";
import { atRest } from "../ui/frame.ts";
import { Tap, isCalm, spring } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { sliding } from "../ui/slide.ts";
import { uncovered } from "../ui/splash.tsx";
import { toast } from "../ui/toast.tsx";
import { type Unfinished, draftOf, isOver, isThere, onItsDay, pictureOf, renewed } from "./half.ts";
import { keeperOf } from "./keeper.ts";
import { u } from "./words.ts";
import "./unfinished.css";

const wait = (ms: number) => new Promise((over) => setTimeout(over, ms));
/** How often it is looked whether the first page is in sight. */
const LOOK_MS = 250;
/** It has come out from behind the plus: now it says what it is, for so long, or until the page is scrolled. */
const OUT_MS = 380;
const SAYS_MS = 5200;
/** How often its dots go on, in milliseconds. */
const DOTS_MS = 4500;

/**
 * What wasn't finished when the app was closed waits next to the plus of
 * the first page, one at a time, the latest first. A tap opens it where it
 * was left. While it is open, or once it is over, nothing waits there.
 */
export function Waiting() {
  const store = useStore();
  const nav = useNav();
  const keeper = keeperOf(store);
  const kept = useSyncExternalStore(keeper.changed.on, () => keeper.waiting);
  // Without anything waiting it has nothing to hear.
  const state = useApp((now) => (kept.length > 0 ? now : null));
  const waiting = useMemo(() => kept.map((one) => ({ ...one, half: renewed(one.half, state?.people ?? []) })), [kept, state?.people]);
  const over = state ? waiting.filter(({ half }) => isOver(half, state)) : [];
  useEffect(() => { for (const { run } of over) keeper.end(run); });
  const next = (state && waiting.find((one) => !over.includes(one) && isThere(one.half, state))) ?? null;

  /** It comes once the first page is seen: the picture the app opens with is gone, and so is the screen it may have been opened on. */
  const place = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    let here = true;
    void (async () => {
      await uncovered();
      while (here && place.current?.closest("[inert]")) await wait(LOOK_MS);
      if (here) setSeen(true);
    })();
    return () => { here = false; };
  }, []);

  /** The payback that is open: its sheet lies over this very page, as it does when it is asked for here. */
  const [paying, setPaying] = useState<Resumed<HalfPayback> | null>(null);
  const people = peoplePart.now();

  const asked = useRef(false);
  const open = async ({ run, at, half }: Unfinished) => {
    if (asked.current) return;
    asked.current = true;
    try {
      if (half.kind === "payback") {
        await peoplePart.load();
        return setPaying({ run, half });
      }
      const { split, version, expense, repeat, plan, card } = half.of;
      const resume = { run, half: onItsDay(half, at, Math.floor(Date.now() / 1000)) };
      if (split === undefined) {
        const { expenses, repeats, plans } = store.state;
        if (card && expense !== undefined) nav.open({ name: "expense", id: expense });
        const its = <T extends { id: string }>(list: readonly T[], id: string | undefined) => list.find((one) => one.id === id);
        return nav.open({ name: "compose", expense: its(expenses, expense), card, repeat: its(repeats, repeat), plan: its(plans, plan), resume });
      }
      const now = await store.details(split);
      // One that was only waiting to be sent has its first version from the server, and is what it was.
      const same = now.version === version || (version === 0 && now.version === 1);
      nav.open({ name: "split", id: split });
      nav.open({ name: "compose", split, ...(same ? { resume } : {}) });
      if (same) return;
      keeper.end(run);
      toast(u.moved);
    } catch (error) {
      toast(half.kind === "payback" ? t.later.title : explain(error));
    } finally {
      asked.current = false;
    }
  };

  const shows = (half: Unfinished["half"]): [face: ReactNode, words: string] => {
    if (half.kind === "payback") return [<Cat id={half.person} size={40} />, `${money(...half.sum)} · ${nameOf(state!, half.person)}`];
    const draft = draftOf(half);
    const total = draftTotal(draft);
    const name = draft.title.trim() || (total > 0 ? "" : t.compose.slides[half.book.is ?? half.book.slide].name);
    const sum = total > 0 ? money(total, draft.currency, half.book.slide === "in" ? "always" : "auto") : "";
    return [<Pic emoji={pictureOf(half, state!)} size={34} bare />, [sum, name].filter(Boolean).join(" · ")];
  };
  const [face, words] = next ? shows(next.half) : [null, ""];
  const group = paying?.half.group;
  return (
    <div ref={place}>
      <AnimatePresence>
        {seen && next && (
          <motion.div key={next.run} className="unfinished" initial={{ transform: "translateX(76px) scale(0.6)" }} animate={{ transform: "translateX(0px) scale(1)" }}
            exit={{ transform: "translateX(76px) scale(0.6)", transition: { duration: 0.18 } }} transition={spring.soft}>
            <Key face={face} words={words} onClick={() => void open(next)} />
          </motion.div>
        )}
      </AnimatePresence>
      {people && (
        <people.SettleSheet person={paying?.half.person ?? null} group={group === undefined ? undefined : store.state.groups.find(({ id }) => id === group)} resume={paying ?? undefined}
          title={paying ? u.heads.payback : undefined} onClose={() => setPaying(null)} />
      )}
    </div>
  );
}

/**
 * The picture of what it is about, and under it three dots, as after a
 * sentence that breaks off. As it comes it says in words what it is; then
 * it folds up to the picture, and is as large as the plus next to it: the
 * list under it is what the page is for.
 */
function Key({ face, words, onClick }: { face: ReactNode; words: string; onClick: () => void }) {
  const key = useRef<HTMLButtonElement>(null);
  const said = useRef<HTMLSpanElement>(null);
  const dots = useRef<HTMLSpanElement>(null);
  const [says, setSays] = useState(false);
  /** How wide the words are, or how wide they may be. */
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const [text, page] = [said.current!, key.current!.closest<HTMLElement>(".layer")!];
    const was = text.style.width;
    text.style.width = "max-content";
    // As it is laid out: on its way in it is drawn smaller. The plus and the picture are on the same line, each with its room.
    setWide(Math.min(text.offsetWidth + 1, page.clientWidth - 162));
    text.style.width = was;
  }, [words]);
  useEffect(() => {
    const fold = () => setSays(false);
    const [comes, goes] = [setTimeout(() => setSays(true), OUT_MS), setTimeout(fold, OUT_MS + SAYS_MS)];
    window.addEventListener("scroll", fold, { capture: true, passive: true });
    const go = () => {
      if (isCalm() || document.hidden || sliding() || !atRest() || key.current?.closest("[inert]")) return;
      [...dots.current!.children].forEach((dot, i) => dot.animate(
        [{ transform: "translateY(0)" }, { transform: "translateY(-5px)", offset: 0.4 }, { transform: "translateY(0)" }],
        { duration: 420, delay: i * 130, easing: "steps(5)" },
      ));
    };
    const first = setTimeout(go, OUT_MS + 300);
    const again = setInterval(go, DOTS_MS);
    return () => {
      for (const timer of [comes, goes, first]) clearTimeout(timer);
      clearInterval(again);
      window.removeEventListener("scroll", fold, { capture: true });
    };
  }, []);
  return (
    <Tap ref={key} className="unfinished-key" feel="thud" aria-label={u.label(words)} onClick={onClick}>
      <span className="unfinished-face">{face}<span ref={dots} className="unfinished-dots"><i /><i /><i /></span></span>
      <span className="unfinished-says" style={{ width: says ? wide : 0 }}><span ref={said} style={{ width: wide }}><small>{u.title}</small><b>{words}</b></span></span>
    </Tap>
  );
}
