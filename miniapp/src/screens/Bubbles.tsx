import { type Category, GENERAL, categoryHue } from "@nonbank/core";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { type Field, arrange, byUse, look, nearest } from "../lib/bubbles.ts";
import { categoryTitle } from "../lib/categories.ts";
import "./bubbles.css";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Pic } from "../ui/Pic.tsx";

/** How many things each category was given to. Counted once for all who ask, until something is added or taken away: the field, the bubble of an expense, every tag. */
let counted: { expenses: unknown; splits: unknown; uses: ReadonlyMap<string, number> } | null = null;
function useUses(): ReadonlyMap<string, number> {
  const expenses = useApp((s) => s.expenses);
  const splits = useApp((s) => s.splits);
  if (counted?.expenses !== expenses || counted.splits !== splits) {
    const uses = new Map<string, number>();
    const count = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);
    expenses.forEach(({ category }) => count(category));
    splits.forEach(({ kind, category }) => { if (kind === "expense") count(category); });
    counted = { expenses, splits, uses };
  }
  return counted.uses;
}

/** The categories in the order of the field: what is used most first, which is the middle; "Other" is last among what was never used. */
export function useCategoriesByUse(coming?: Category): Category[] {
  const saved = useApp((s) => s.categories);
  const uses = useUses();
  return useMemo(() => {
    // One that is about to be saved stands where it will once it is: after the rest, and before the one for everything else.
    const categories = coming ? [...saved, coming] : saved;
    const known = [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
    return byUse(known, uses);
  }, [saved, coming, uses]);
}

/** A category nobody has saved yet, for the colour its bubble is going to have. */
const COMING: Category = { id: "", emoji: "", title: "" };

/** The colour a category's bubble has in the field, wherever else that bubble or its name is shown. With no id it is the colour a new one will have. */
export function useKindHue(id?: string): number {
  const ordered = useCategoriesByUse(id === undefined ? COMING : undefined);
  if (id === undefined) return categoryHue(ordered.indexOf(COMING), ordered.length);
  return categoryHue(Math.max(0, ordered.findIndex((category) => category.id === id)), ordered.length);
}

/** The name of a category on a tag of its bubble's colour: the same where an expense is typed and on the card it becomes. */
export function KindTag({ id, title }: { id: string; title: string }) {
  const hue = useKindHue(id);
  return <span className="kind-name" style={{ "--hue": hue } as React.CSSProperties}>{title}</span>;
}

/** Pixels of light: what flies off a bubble that has made up its mind. On a light page they are darker, to be seen. */
const sparks = () => (document.documentElement.dataset.shade === "dark" ? ["#ffd166", "#fff3c4", "#cfbdf5", "#ffffff"] : ["#f0a202", "#f18a4d", "#8f6be0", "#6e46b4"]);
/** How long each picture is shown while a bubble makes up its mind. */
const SHUFFLE_MS = 110;

/**
 * The kind of an expense as the bubble it is in the field of categories.
 * It is as large as this on every phone, and its picture is drawn on whole
 * squares; when another kind takes its place it comes in larger than it
 * is and settles, never smaller: a picture caught half way is one that
 * looks too small.
 *
 * `thinking`: the kind is being worked out from what the expense is
 * called. The bubble then goes through the pictures there are, one colour
 * after another, with sparks around it, until the answer is there; it
 * lands on it with a few pixels of light. `guessed` marks a kind that was
 * chosen for the user this way, until they choose one themselves. `on`:
 * the field it belongs to is open under it.
 */
export function KindBubble({ emoji, category, on = false, thinking = false, guessed = false }: {
  emoji: string; category: string; on?: boolean; thinking?: boolean; guessed?: boolean;
}) {
  const ordered = useCategoriesByUse();
  const hueOf = (index: number) => categoryHue(Math.max(0, index), ordered.length);
  const box = useRef<HTMLSpanElement>(null);
  // A bubble that is there when its screen arrives is there as it is; one that comes later pops in.
  const arrived = useRef(false);
  useEffect(() => { arrived.current = true; }, []);

  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!thinking || still()) return;
    const timer = setInterval(() => setTurn((n) => n + 1), SHUFFLE_MS);
    return () => clearInterval(timer);
  }, [thinking]);
  // It has made up its mind: a few sparks, and a tick to feel. Not when its field was opened instead, to choose by hand.
  const thought = useRef(thinking);
  useEffect(() => {
    if (thought.current && !thinking && !on) {
      const at = box.current?.getBoundingClientRect();
      if (at) burst(at.left + at.width / 2, at.top + at.height / 2, sparks(), 14);
      haptic.select();
    }
    thought.current = thinking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thinking]);

  const passing = thinking && ordered.length > 0 && !still() ? ordered[turn % ordered.length] : undefined;
  const hue = passing ? hueOf(turn % ordered.length) : hueOf(ordered.findIndex(({ id }) => id === category));
  return (
    <span ref={box} className={`kind-bubble${on ? " on" : ""}${thinking ? " thinking" : ""}`} style={{ "--hue": hue } as React.CSSProperties}>
      <motion.span key={`${emoji}${thinking ? " ?" : ""}`} className="kind-pop" initial={arrived.current && !thinking ? { scale: 1.32 } : false} animate={{ scale: 1 }} transition={LAND}>
        <span className="bubble-ring" />
        <span className="bubble-face">
          <Pic emoji={emoji} size={32} />
          {/* What passes by while it thinks is nothing to read: the kind it is stays the one named. */}
          {passing && <span className="kind-passing" aria-hidden="true"><Pic emoji={passing.emoji} size={32} bare /></span>}
        </span>
      </motion.span>
      {thinking && <span className="kind-sparks" aria-hidden="true"><i /><i /><i /></span>}
      {guessed && !thinking && <i className="kind-guessed" aria-hidden="true" />}
    </span>
  );
}
/** Larger than it is, and down to its size without going under it: a spring that doesn't swing back. */
const LAND = { type: "spring", stiffness: 460, damping: 43 } as const;

/** How long a chosen bubble is looked at before the field closes. */
const POP_MS = 280;
/** How long the bubbles take to go when the field closes. */
export const LEAVE_MS = 150;
/**
 * The names on the bubbles, in pixels as they are seen. A bubble has its name from `NAMED` wide on, which all of them are
 * but on the smallest phones; one that is pushed out to the rim gets smaller than that, and then its picture says it,
 * larger, in the room of both. The letters are set at `SET`; on a bubble that is drawn small they are drawn larger for it,
 * so that they stay at `READ`. A name has `ROOM` of the bubble's width, between the sides of the circle: a long one is
 * drawn smaller to fit, down to `LEAST`, and is cut past that. Words are not equally long in every language, and not every
 * alphabet is as wide.
 */
const [NAMED, SET, READ, LEAST, ROOM] = [40, 12.5, 11, 9, 0.82];
/** How tall a name is as it is set, in pixels, and the room there is from under the picture down to where names stand, in parts of the bubble. A name grown taller than that makes the picture go up. */
const [TALL, UNDER] = [14.4, 0.2];
/** What a name that is there is spared before it goes: at the very size where it comes, it would come and go under the finger. */
const SPARED = 0.95;
/** How much of its radius a bubble at the upper edge has inside when it is gone, and when it is whole all the same: what is cut off it there is its rim, under a veil. */
const [GONE, WHOLE] = [0.3, 0.7];
/** The name on a bubble and the picture above it: found once for each. */
const parts = new WeakMap<HTMLElement, { label: HTMLElement; pic: HTMLElement | null }>();
const partsOf = (node: HTMLElement) => {
  const known = parts.get(node);
  if (known) return known;
  const label = node.querySelector<HTMLElement>(".bubble-name");
  if (!label) return null;
  const found = { label, pic: node.querySelector<HTMLElement>(".pic, .bubble-plus") };
  parts.set(node, found);
  return found;
};
/** A finger that moved less than this, in pixels, has tapped. */
const TAP = 8;
/** How much later a bubble comes in when the field opens for every pixel it is away from the middle, and how long each takes. */
const [RING_MS, GROW_MS] = [0.8, 340];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Out a little too far and back: how a bubble arrives at its size. */
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/**
 * The categories as a field of pixel bubbles, each as large as it is used
 * often: what is used most is in the middle, and the others fill the view
 * around it, each with its picture and its name. The field follows the
 * finger, seen through a lens then, the way the apps of a watch are:
 * towards the rim they get smaller, a small one that comes to the middle
 * grows until all of its name can be read, and whatever is let go of near
 * the middle is drawn into it, with a tick for every bubble that passes
 * through. A tap on any bubble is the choice: it swells, bursts into
 * pixels, and the others make way.
 *
 * One bubble among them is not a category but the way to a new one: a
 * plus, next to the others on the side where a thumb is.
 */
export function CategoryField({ value, closing = false, onChoose, onNew }: {
  value: string;
  /** The field is about to go: its bubbles get small and are gone, `LEAVE_MS` later. */
  closing?: boolean;
  onChoose: (category: Category) => void;
  onNew: () => void;
}) {
  const ordered = useCategoriesByUse();
  const uses = useUses();
  // After them the way to a new one.
  const items = useMemo<(Category | null)[]>(() => [...ordered, null], [ordered]);
  const counts = useMemo(() => ordered.map(({ id }) => uses.get(id) ?? 0), [ordered, uses]);

  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLButtonElement | null)[]>([]);
  /** Where every bubble stands and how large it is, for the view as it was measured; and half of the view's height. */
  const field = useRef<Field & { ry: number }>({ wide: 104, spots: [], over: false, lens: { rx: 188, ry: 188 }, ry: 188 });
  /** The point of the field that is in the middle of the view, in pixels. */
  const at = useRef({ x: 0, y: 0 });
  const middle = useRef(-1);
  const born = useRef(0);
  const frame = useRef(0);
  const glide = useRef<{ x: number; y: number } | null>(null);
  const popped = useRef<{ index: number; since: number } | null>(null);
  /** Since when the bubbles are going: all of them when the field closes, all but the chosen one when one is chosen. */
  const leaving = useRef<number | null>(null);
  const ticked = useRef(0);
  /** Each bubble's name and how wide it is at the size it is set in. */
  const names = useRef<({ text: string; wide: number } | undefined)[]>([]);
  /** Which of them have their name on them. */
  const said = useRef<boolean[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);

  /** Everything is drawn here, straight onto the bubbles: many times a second, and nothing else on the screen has to hear of it. */
  const draw = (now: number): boolean => {
    const { wide, ry, spots } = field.current;
    let moving = false;
    look(field.current, at.current).forEach((drawn, i) => {
      const node = nodes.current[i];
      if (!node) return;
      // How large it is seen, next to the widest.
      const whole = (2 * drawn.r) / wide;
      let size = whole;
      const age = still() ? 1 : Math.min(1, Math.max(0, (now - born.current - Math.hypot(spots[i]!.x, spots[i]!.y) * RING_MS) / GROW_MS));
      if (age < 1) moving = true;
      size *= age <= 0 ? 0 : overshoot(age);
      const pop = popped.current?.index === i ? Math.min(1, (now - popped.current.since) / 180) : 0;
      if (popped.current?.index === i && pop < 1) moving = true;
      size *= 1 + 0.24 * (pop === 0 ? 0 : overshoot(pop));
      if (leaving.current !== null && popped.current?.index !== i) {
        const gone = still() ? 1 : Math.min(1, (now - leaving.current) / LEAVE_MS);
        if (gone < 1) moving = true;
        size *= 1 - gone * gone;
      }
      node.style.transform = `translate(${drawn.x.toFixed(1)}px, ${drawn.y.toFixed(1)}px) scale(${size.toFixed(3)})`;
      // The field has no upper edge to be cut along. A bubble that goes over it fades as a whole, the more of it is over:
      // it is itself while no more than its rim is, which the field at rest may well leave there, and gone before half of it
      // would be cut off.
      const inside = size > 0 ? (drawn.y + ry) / ((size * wide) / 2) : 1;
      node.style.opacity = inside >= WHOLE ? "" : (Math.max(0, (inside - GONE) / (WHOLE - GONE)) ** 2).toFixed(2);
      node.style.zIndex = popped.current?.index === i ? "200" : String(Math.round(drawn.r));
      // A name is read only on a bubble large enough to hold it. On a small one its letters are drawn larger for the
      // bubble: to the eye they stay the size they can be read at.
      const part = partsOf(node);
      if (!part) return;
      const { label, pic } = part;
      // How wide the name is as it is set is asked once, not on every frame: again only when it reads otherwise.
      // The answer is in whole pixels, and a name that is a part of one wider would lose its last letters for it.
      const text = label.textContent ?? "";
      let name = names.current[i];
      if (name?.text !== text) names.current[i] = name = { text, wide: label.scrollWidth + 1 };
      const fits = name.wide > 0 ? (wide * ROOM) / name.wide : Infinity;
      const set = SET * whole;
      const fit = Math.min(fits, Math.max(1, READ / set));
      const grown = Math.max(fit, LEAST / set);
      const named = 2 * drawn.r >= NAMED * (said.current[i] ? SPARED : 1);
      // It has its name or it hasn't: where the field comes to rest, no name is left half way.
      if (said.current[i] !== named) { said.current[i] = named; node.classList.toggle("bare", !named); }
      label.style.transform = grown === 1 ? "" : `scale(${grown.toFixed(3)})`;
      label.style.maxWidth = `${((100 * ROOM) / grown).toFixed(1)}%`;
      const up = named ? Math.max(0, TALL * grown - UNDER * wide) : 0;
      if (pic) pic.style.translate = up === 0 ? "" : `0 ${-up.toFixed(1)}px`;
    });
    const near = nearest(spots, at.current.x, at.current.y);
    if (near !== middle.current) {
      // Another bubble is in the middle: a tick, as on a dial. Not while the field opens, and not faster than a finger can feel.
      if (middle.current >= 0 && now - ticked.current > 45) { haptic.select(); ticked.current = now; }
      middle.current = near;
    }
    return moving;
  };
  /** Draws while anything is still moving: bubbles coming in, the field gliding to rest, one of them swelling. */
  const run = () => {
    cancelAnimationFrame(frame.current);
    let before = performance.now();
    const step = (now: number) => {
      const to = glide.current;
      let moving = false;
      if (to) {
        const pull = still() ? 1 : 1 - Math.exp(-(now - before) / 70);
        at.current = { x: at.current.x + (to.x - at.current.x) * pull, y: at.current.y + (to.y - at.current.y) * pull };
        if (Math.hypot(to.x - at.current.x, to.y - at.current.y) < 0.4) { at.current = to; glide.current = null; } else moving = true;
      }
      before = now;
      if (draw(now) || moving) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  /** The bubble nearest to where the field was let go, or to where it was thrown, comes to rest in the middle. */
  const settle = (vx = 0, vy = 0) => {
    const { spots } = field.current;
    const { x, y } = spots[nearest(spots, at.current.x - vx * 0.16, at.current.y - vy * 0.16)]!;
    glide.current = { x, y };
    run();
  };

  /** The view is measured, and the bubbles take their places in it. */
  const place = (): boolean => {
    const element = box.current;
    const { width = 0, height = 0 } = element?.getBoundingClientRect() ?? {};
    if (!element || width === 0 || height === 0) return false;
    // The lowest of a phone's screen is round at the corners and has a bar of the phone's own: bubbles are moved through there, but none is at rest there.
    const view = { rx: width / 2, ry: (height - (parseFloat(getComputedStyle(element).paddingBottom) || 0)) / 2 };
    field.current = { ...arrange(counts, view), ry: view.ry };
    element.style.setProperty("--d", `${field.current.wide.toFixed(1)}px`);
    return true;
  };
  const placed = useRef(place);
  placed.current = place;
  // The field begins as it always is, what is used most in the middle and everything in its place around it. Only where the
  // category in use is out of sight then does it begin on that one.
  useLayoutEffect(() => {
    placed.current();
    // Names measured in letters that were still on their way are measured again in the ones that came.
    void document.fonts?.ready.then(() => { names.current = []; });
    const { spots, lens, ry } = field.current;
    const chosen = items.findIndex((item) => item?.id === value);
    const seen = value === GENERAL ? undefined : look(field.current, { x: 0, y: 0 })[chosen];
    at.current = !seen || (Math.abs(seen.x) + seen.r <= lens.rx && Math.abs(seen.y) + seen.r <= ry) ? { x: 0, y: 0 } : { x: spots[chosen]!.x, y: spots[chosen]!.y };
    born.current = performance.now();
    run();
    const watch = new ResizeObserver(() => { if (placed.current()) settle(); });
    watch.observe(box.current!);
    return () => { watch.disconnect(); cancelAnimationFrame(frame.current); };
    // Once, when the field opens: what is chosen while it is open closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // One more category, or one less, or one used more by now: they take their places anew.
  const before = useRef(counts);
  useLayoutEffect(() => {
    if (before.current === counts) return;
    before.current = counts;
    if (placed.current()) settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts]);

  // Closing, the bubbles go the way they came.
  useEffect(() => {
    if (!closing || leaving.current !== null) return;
    leaving.current = performance.now();
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const choose = (index: number) => {
    const item = items[index];
    if (chosen !== null || closing || item === undefined) return;
    if (item === null) { haptic.tap(); return onNew(); }
    setChosen(index);
    popped.current = { index, since: performance.now() };
    // The others make way for it.
    leaving.current = performance.now();
    haptic.thud("pop");
    const node = nodes.current[index]?.getBoundingClientRect();
    if (node) burst(node.left + node.width / 2, node.top + node.height / 2, undefined, 18);
    run();
    setTimeout(() => onChoose(item), POP_MS);
  };

  // The finger: the field follows it; a finger that hardly moved has tapped whatever was under it.
  const drag = useRef<{ id: number; x: number; y: number; moved: number; vx: number; vy: number; time: number } | null>(null);
  const down = (event: React.PointerEvent) => {
    if (chosen !== null || closing || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    cancelAnimationFrame(frame.current);
    glide.current = null;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, vx: 0, vy: 0, time: performance.now() };
  };
  const move = (event: React.PointerEvent) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    const [dx, dy, now] = [event.clientX - held.x, event.clientY - held.y, performance.now()];
    const { spots, wide } = field.current;
    // Past the last bubble the field gives less and less.
    const edge = Math.max(...spots.map(({ x, y }) => Math.hypot(x, y))) + wide / 2;
    const far = Math.hypot(at.current.x - dx, at.current.y - dy);
    const give = far > edge ? 0.3 : 1;
    at.current = { x: at.current.x - dx * give, y: at.current.y - dy * give };
    const dt = Math.max(1, now - held.time) / 1000;
    Object.assign(held, { x: event.clientX, y: event.clientY, moved: held.moved + Math.abs(dx) + Math.abs(dy), vx: 0.6 * held.vx + 0.4 * (dx / dt), vy: 0.6 * held.vy + 0.4 * (dy / dt), time: now });
    draw(now);
  };
  const up = (event: React.PointerEvent) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    drag.current = null;
    if (held.moved >= TAP) return settle(performance.now() - held.time > 90 ? 0 : held.vx, performance.now() - held.time > 90 ? 0 : held.vy);
    // A tap: which bubble is under it? They are drawn round, and so they are asked.
    const hit = nodes.current.findIndex((node) => {
      const round = node?.getBoundingClientRect();
      return round !== undefined && Math.hypot(event.clientX - round.left - round.width / 2, event.clientY - round.top - round.height / 2) <= round.width / 2;
    });
    if (hit < 0) return settle();
    if (items[hit] !== null) return choose(hit);
    // The way to a new category leads to a sheet with a field that is typed into at once. A finger's tap is not over
    // when the finger goes up: a press and a click follow, sent to whatever is under the finger by then. Opened here,
    // the sheet would be what is under it, and the press would take the field out of the hands: no keyboard, and a
    // sheet that went up for nothing. So the bubble is taken on the click that ends the tap, as every button is, which
    // is also what a phone brings a keyboard for most surely. Where no click comes, the tap has to do.
    clearTimeout(fresh.current?.timer);
    fresh.current = { index: hit, timer: window.setTimeout(() => { fresh.current = null; choose(hit); }, 350) };
  };
  const fresh = useRef<{ index: number; timer: number } | null>(null);
  useEffect(() => () => clearTimeout(fresh.current?.timer), []);
  const clicked = (event: React.MouseEvent) => {
    const waiting = fresh.current;
    // A key pressed on a bubble is the bubble's own business.
    if (!waiting || event.detail === 0) return;
    clearTimeout(waiting.timer);
    fresh.current = null;
    choose(waiting.index);
  };
  // A wheel or two fingers on a trackpad move the field as well.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let rest = 0;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimationFrame(frame.current);
      glide.current = null;
      at.current = { x: at.current.x + event.deltaX, y: at.current.y + event.deltaY };
      draw(performance.now());
      clearTimeout(rest);
      rest = window.setTimeout(() => settle(), 140);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => { element.removeEventListener("wheel", wheel); clearTimeout(rest); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // A finger going sideways here moves the field: the screen under it is not pulled back by it.
    <div className="bubbles" ref={box} data-holds="" role="group" aria-label={t.compose.category}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; settle(); }} onClick={clicked}>
      {items.map((category, i) => {
        const on = category?.id === value;
        const title = category ? categoryTitle(category) : t.category.add;
        return (
          <button key={category?.id ?? "+"} type="button" ref={(node) => { nodes.current[i] = node; }}
            className={`category${category ? "" : " new"}${on ? " on" : ""}${chosen === i ? " popped" : ""}`} aria-pressed={category ? on : undefined} aria-label={title}
            style={category ? { "--hue": categoryHue(i, ordered.length) } as React.CSSProperties : undefined}
            // A key chooses, and so does anything else that is not a finger; whatever has the focus is brought to the middle.
            onClick={(event) => { if (event.detail === 0) choose(i); }}
            onFocus={() => {
              const spot = field.current.spots[i];
              if (!drag.current && spot) { glide.current = { x: spot.x, y: spot.y }; run(); }
            }}>
            <span className="bubble-ring" />
            <span className="bubble-face">
              {category ? <Pic emoji={category.emoji} size={48} /> : <i className="bubble-plus" />}
              <span className="bubble-name">{title}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
