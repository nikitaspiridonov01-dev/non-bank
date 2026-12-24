import { type Category, GENERAL } from "@nonbank/core";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { bubbleSize, byUse, fisheye, honeycomb, nearest } from "../lib/bubbles.ts";
import { bubbleHue, categoryTitle } from "../lib/categories.ts";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Icon } from "../ui/Icon.tsx";
import { Pic } from "../ui/Pic.tsx";

/** The categories in the order of the field: what is used most first, which is the middle; "Other" is last among what was never used. */
export function useCategoriesByUse(): Category[] {
  const categories = useApp((s) => s.categories);
  const expenses = useApp((s) => s.expenses);
  const splits = useApp((s) => s.splits);
  return useMemo(() => {
    const used = new Map<string, number>();
    const count = (id: string) => used.set(id, (used.get(id) ?? 0) + 1);
    expenses.forEach(({ category }) => count(category));
    splits.forEach(({ kind, category }) => { if (kind === "expense") count(category); });
    const known = [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
    return byUse(known, used);
  }, [categories, expenses, splits]);
}

/** The colour a category's bubble has in the field, wherever else that bubble is shown. */
export function useBubbleHue(id: string): number {
  const ordered = useCategoriesByUse();
  return bubbleHue(Math.max(0, ordered.findIndex((category) => category.id === id)), ordered.length);
}

/** How long a chosen bubble is looked at before the field closes. */
const POP_MS = 280;
/** A finger that moved less than this, in pixels, has tapped. */
const TAP = 8;
/** How much later a bubble of the next ring comes in when the field opens, and how long each takes. */
const [RING_MS, GROW_MS] = [70, 340];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Out a little too far and back: how a bubble arrives at its size. */
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/**
 * The categories as a field of pixel bubbles seen through a lens, the way
 * the apps of a watch are: the one in the middle is large, the others get
 * smaller towards the rim and crowd together, so all of them are in sight
 * at once. The field follows the finger, and whatever it lets go of near
 * the middle is drawn into it, with a tick for every bubble that passes
 * through. What is used most starts in the middle. A tap on any bubble is
 * the choice: it swells, bursts into pixels, and the field closes.
 */
export function CategoryField({ value, onChoose, onNew }: { value: string; onChoose: (category: Category) => void; onNew: () => void }) {
  const ordered = useCategoriesByUse();
  // After them the way to a new one, which closes the field.
  const items = useMemo<(Category | null)[]>(() => [...ordered, null], [ordered]);
  const places = useMemo(() => honeycomb(items.length), [items.length]);

  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLButtonElement | null)[]>([]);
  /** The view: half its width and height, how wide a bubble is at its full size, and how far neighbours are apart. */
  const view = useRef({ rx: 188, ry: 254, wide: 104, step: 120 });
  /** The point of the field that is in the middle of the view, in pixels. */
  const at = useRef({ x: 0, y: 0 });
  const middle = useRef(-1);
  const born = useRef(0);
  const frame = useRef(0);
  const glide = useRef<{ x: number; y: number } | null>(null);
  const popped = useRef<{ index: number; since: number } | null>(null);
  const ticked = useRef(0);
  const [chosen, setChosen] = useState<number | null>(null);

  /** Everything is drawn here, straight onto the bubbles: many times a second, and nothing else on the screen has to hear of it. */
  const draw = (now: number): boolean => {
    const { rx, ry, step } = view.current;
    // A view much taller than wide would leave the bubbles above and below as large as the one in the middle.
    const lens = { rx, ry: Math.min(ry, rx * 1.5) };
    let moving = false;
    places.forEach((place, i) => {
      const node = nodes.current[i];
      if (!node) return;
      const drawn = fisheye(place.x * step - at.current.x, place.y * step - at.current.y, lens);
      // What is used less is a little smaller even in the middle.
      let size = drawn.scale * (1 - (0.1 * i) / Math.max(places.length - 1, 1));
      const age = still() ? 1 : Math.min(1, Math.max(0, (now - born.current - place.ring * RING_MS) / GROW_MS));
      if (age < 1) moving = true;
      size *= age <= 0 ? 0 : overshoot(age);
      const pop = popped.current?.index === i ? Math.min(1, (now - popped.current.since) / 180) : 0;
      if (popped.current?.index === i && pop < 1) moving = true;
      size *= 1 + 0.24 * (pop === 0 ? 0 : overshoot(pop));
      node.style.transform = `translate(${drawn.x.toFixed(1)}px, ${drawn.y.toFixed(1)}px) scale(${size.toFixed(3)})`;
      node.style.zIndex = popped.current?.index === i ? "200" : String(Math.round(drawn.scale * 100));
      // A name is read only on a bubble large enough to hold it.
      const label = node.querySelector<HTMLElement>(".bubble-name");
      if (label) label.style.opacity = String(Math.min(1, Math.max(0, (drawn.scale - 0.58) / 0.16)).toFixed(2));
    });
    const near = nearest(places, at.current.x / step, at.current.y / step);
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
    const { step } = view.current;
    const to = places[nearest(places, (at.current.x - vx * 0.16) / step, (at.current.y - vy * 0.16) / step)]!;
    glide.current = { x: to.x * step, y: to.y * step };
    run();
  };

  // The view is measured, and the field begins on the category in use, or in its middle while none is.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width === 0 || height === 0) return;
      const { wide, step } = bubbleSize(width);
      view.current = { rx: width / 2, ry: height / 2, wide, step };
      element.style.setProperty("--d", `${wide}px`);
    };
    measure();
    const first = value === GENERAL ? 0 : Math.max(0, items.findIndex((item) => item?.id === value));
    at.current = { x: places[first]!.x * view.current.step, y: places[first]!.y * view.current.step };
    born.current = performance.now();
    run();
    const watch = new ResizeObserver(() => { measure(); settle(); });
    watch.observe(element);
    return () => { watch.disconnect(); cancelAnimationFrame(frame.current); };
    // Once, when the field opens: what is chosen while it is open closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (index: number) => {
    const item = items[index];
    if (chosen !== null || item === undefined) return;
    if (item === null) { haptic.tap(); return onNew(); }
    setChosen(index);
    popped.current = { index, since: performance.now() };
    haptic.thud();
    const node = nodes.current[index]?.getBoundingClientRect();
    if (node) burst(node.left + node.width / 2, node.top + node.height / 2, undefined, 18);
    run();
    setTimeout(() => onChoose(item), POP_MS);
  };

  // The finger: the field follows it; a finger that hardly moved has tapped whatever was under it.
  const drag = useRef<{ id: number; x: number; y: number; moved: number; vx: number; vy: number; time: number } | null>(null);
  const down = (event: React.PointerEvent) => {
    if (chosen !== null || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    cancelAnimationFrame(frame.current);
    glide.current = null;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, vx: 0, vy: 0, time: performance.now() };
  };
  const move = (event: React.PointerEvent) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    const [dx, dy, now] = [event.clientX - held.x, event.clientY - held.y, performance.now()];
    const { step } = view.current;
    // Past the last bubble the field gives less and less.
    const edge = (places[places.length - 1]!.ring + 0.5) * step;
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
    <div className="bubbles" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; settle(); }} onClick={clicked}>
      {items.map((category, i) => {
        const on = category?.id === value;
        const title = category ? categoryTitle(category) : t.category.add;
        return (
          <button key={category?.id ?? "new"} type="button" ref={(node) => { nodes.current[i] = node; }}
            className={`category${category ? "" : " new"}${on ? " on" : ""}${chosen === i ? " popped" : ""}`} aria-pressed={category ? on : undefined} aria-label={title}
            style={category ? { "--hue": bubbleHue(i, items.length - 1) } as React.CSSProperties : undefined}
            // A key chooses, and so does anything else that is not a finger; whatever has the focus is brought to the middle.
            onClick={(event) => { if (event.detail === 0) choose(i); }}
            onFocus={() => { if (!drag.current) { glide.current = { x: places[i]!.x * view.current.step, y: places[i]!.y * view.current.step }; run(); } }}>
            <span className="bubble-ring" />
            <span className="bubble-face">
              {category ? <Pic emoji={category.emoji} size={48} /> : <i><Icon name="plus" size={28} /></i>}
              <span className={title.length > 11 ? "bubble-name long" : "bubble-name"}>{title}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
