// The field of categories, where one is picked, and the sheet one is looked
// up on by its name. Nobody picks a category in the app's first second: the
// field comes in a file of its own (lib/later.ts). Its looks don't, they are
// those of the bubble of an expense as well.

import { type Category, MAX_CATEGORY_TITLE, categoryHue } from "@nonbank/core";
import { type ReactNode, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { type Field, MANY, type Spot, WIDEST, arrange, look, nearest } from "../lib/bubbles.ts";
import { categoryTitle, nameTaken } from "../lib/categories.ts";
import { titled } from "../lib/format.ts";
import { pastWith } from "../lib/guess.ts";
import { kindsFor } from "../lib/lookup.ts";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Search, Sheet, isCalm } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { LEAVE_MS, useCategoriesByUse, useUses } from "./Bubbles.tsx";

/** How long a chosen bubble is looked at before the field closes. */
const POP_MS = 280;
/**
 * The names on the bubbles, in pixels as they are seen. A bubble has its name from `NAMED` wide on, which all of them are
 * but the ones that come and go; one smaller than that has a larger picture in the room of both. On the widest of the
 * field the letters are as large as they are set, `SET`; on the others they are smaller with the bubble, but not smaller
 * than `READ`. A name has `ROOM` of the bubble's width, between the sides of the circle: a long one is drawn smaller to
 * fit, down to `LEAST`, and is cut past that. Words are not equally long in every language, and not every alphabet is as
 * wide.
 */
const [NAMED, SET, READ, LEAST, ROOM] = [40, 12.5, 11, 8, 0.82];
/** How tall a name is as it is set, in pixels, and the room there is from under the picture down to where names stand, in parts of the bubble. A name grown taller than that makes the picture go up. */
const [TALL, UNDER] = [14.4, 0.2];
/** What a name that is there is spared before it goes: at the very size where it comes, it would come and go under the finger. */
const SPARED = 0.95;
/** How far below the upper edge the middle of a bubble is when it is gone, and when it is itself again, in parts of its radius: what is over the edge is gone, and what is cut off one that has its middle well inside is under a veil. */
const [GONE, WHOLE] = [-1.1, 0.5];
/** A bubble on the page: its name and the picture above it, how wide that name is as it is set, whether it has it on it, and where it was drawn last. */
interface Known { label: HTMLElement; pic: HTMLElement | null; text: string | null; wide: number; named: boolean; spot: Spot | undefined }
const bubbles = new WeakMap<HTMLElement, Known>();
const known = (node: HTMLElement): Known => {
  let one = bubbles.get(node);
  if (!one) bubbles.set(node, one = { label: node.querySelector(".bubble-name")!, pic: node.querySelector(".pic, .bubble-way"), text: null, wide: 0, named: true, spot: undefined });
  return one;
};
/** A finger that moved less than this, in pixels, has tapped. */
const TAP = 8;
/** How much later a bubble comes in when the field opens for every pixel it is away from the middle, and how long each takes. */
const [RING_MS, GROW_MS] = [0.8, 340];
/** How long the bubbles take to their new places when there are others among them, or their room is another one. */
const SHIFT_MS = 300;
/** As far under the line that is typed into is what was found, in pixels, however much room there is below it. */
const UNDER_LINE = 26;
/** Out a little too far and back: how a bubble arrives at its size. */
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
/** Off at once, and slower towards the end. */
const settling = (t: number) => 1 - (1 - t) ** 3;

/** A bubble that is no category and leads somewhere else. */
interface Way { key: string; title: string; label?: string; face: ReactNode; go: () => void }

/**
 * A field of pixel bubbles, each as large as it is used often: what is used
 * most is in the middle, and the others are around it, each with its
 * picture and its name. The field follows the finger, seen through a lens
 * then, the way the apps of a watch are: towards the rim they get smaller,
 * a small one that comes to the middle grows until all of its name can be
 * read, and whatever is let go of near the middle is drawn into it, with a
 * tick for every bubble that passes through. A tap on any bubble is the
 * choice: it swells, bursts into pixels, and the others make way.
 *
 * `here` says which of them there are, as they take their places: numbers
 * of `kinds`, and after them those of the `ways`, counted on from there.
 * When it is said anew the bubbles that stay glide to their new places,
 * and the others grow or are gone where they stood. `found`: they are what
 * was found for a line over them, and stay close to it when they are few.
 */
function Circles({ kinds, here, ways, value, found = false, closing = false, onChoose }: {
  kinds: readonly Category[];
  here: readonly number[];
  ways: readonly Way[];
  value: string;
  found?: boolean;
  closing?: boolean;
  onChoose: (category: Category) => void;
}) {
  const uses = useUses();
  /** What the places are worked out from: how often each that is here is used, and how many ways there are after them. */
  const those = useMemo(() => {
    const some = here.filter((i) => i < kinds.length);
    return { here, counts: some.map((i) => uses.get(kinds[i]!.id) ?? 0), ways: here.length - some.length };
  }, [here, kinds, uses]);

  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLButtonElement | null)[]>([]);
  /** Where every bubble that is here stands and how large it is, for the view as it was measured; how far from the upper edge of that the middle of the field is seen. */
  const field = useRef<Field & { top: number; here: readonly number[] }>({ wide: 104, spots: [], over: false, lens: { rx: 188, ry: 188 }, top: 188, here: [] });
  /** The point of the field that is in the middle of the view, in pixels. */
  const at = useRef({ x: 0, y: 0 });
  const middle = useRef(-1);
  const born = useRef(0);
  const frame = useRef(0);
  const glide = useRef<{ x: number; y: number } | null>(null);
  const popped = useRef<{ index: number; since: number } | null>(null);
  /** Where they were when they set out for the places they have now. */
  const shift = useRef<{ from: ReadonlyMap<HTMLElement, Spot | undefined>; since: number } | null>(null);
  /** Since when the bubbles are going: all of them when the field closes, all but the chosen one when one is chosen. */
  const leaving = useRef<number | null>(null);
  const ticked = useRef(0);
  const [chosen, setChosen] = useState<number | null>(null);

  /** Everything is drawn here, straight onto the bubbles: many times a second, and nothing else on the screen has to hear of it. */
  const draw = (now: number): boolean => {
    const { wide, top, spots, here } = field.current;
    const passed = shift.current ? Math.min(1, (now - shift.current.since) / SHIFT_MS) : 1;
    let moving = passed < 1;
    const seen: (Spot | undefined)[] = [];
    const from: number[] = [];
    look(field.current, at.current).forEach((spot, s) => { seen[here[s]!] = spot; from[here[s]!] = Math.hypot(spots[s]!.x, spots[s]!.y); });
    nodes.current.forEach((node, i) => {
      if (!node) return;
      const one = known(node);
      const [to, was] = [seen[i], shift.current?.from.get(node)];
      let spot = to;
      if (passed < 1) {
        const by = settling(passed);
        if (to && was) spot = { x: was.x + (to.x - was.x) * by, y: was.y + (to.y - was.y) * by, r: was.r + (to.r - was.r) * by };
        else if (to) spot = { ...to, r: to.r * overshoot(passed) };
        else if (was) spot = { ...was, r: was.r * (1 - by) };
      }
      one.spot = spot;
      if (!spot) { node.style.transform = "scale(0)"; return; }
      // How large it is seen, next to how wide it is on the page.
      const whole = (2 * spot.r) / WIDEST;
      let size = whole;
      const age = isCalm() ? 1 : Math.min(1, Math.max(0, (now - born.current - (from[i] ?? 0) * RING_MS) / GROW_MS));
      if (age < 1) moving = true;
      size *= age <= 0 ? 0 : overshoot(age);
      const pop = popped.current?.index === i ? Math.min(1, (now - popped.current.since) / 180) : 0;
      if (popped.current?.index === i && pop < 1) moving = true;
      size *= 1 + 0.24 * (pop === 0 ? 0 : overshoot(pop));
      if (leaving.current !== null && popped.current?.index !== i) {
        const gone = isCalm() ? 1 : Math.min(1, (now - leaving.current) / LEAVE_MS);
        if (gone < 1) moving = true;
        size *= 1 - gone * gone;
      }
      node.style.transform = `translate(${spot.x.toFixed(1)}px, ${(spot.y + top).toFixed(1)}px) scale(${size.toFixed(3)})`;
      // The field has no upper edge to be cut along. A bubble that goes over it fades as a whole, the more of it is over.
      // One that waits there while the field is at rest is pale, and says that there is more up there; the lower edge is that
      // of the screen, where everybody knows.
      const inside = size > 0 ? (spot.y + top) / ((size * WIDEST) / 2) : 1;
      node.style.opacity = inside >= WHOLE ? "" : (Math.max(0, (inside - GONE) / (WHOLE - GONE)) ** 2).toFixed(2);
      node.style.zIndex = popped.current?.index === i ? "200" : String(Math.round(spot.r));
      // A name is read only on a bubble large enough to hold it. On a small one its letters are drawn larger for the
      // bubble: to the eye they stay the size they can be read at.
      const { label, pic } = one;
      // How wide the name is as it is set is asked once, not on every frame: again only when it reads otherwise.
      // The answer is in whole pixels, and a name that is a part of one wider would lose its last letters for it.
      if (one.text !== label.textContent) { one.text = label.textContent; one.wide = label.scrollWidth + 1; }
      const set = SET * whole;
      const fit = Math.min((WIDEST * ROOM) / one.wide, Math.max(READ, (SET * 2 * spot.r) / wide) / set);
      const grown = Math.max(fit, LEAST / set);
      const named = 2 * spot.r >= NAMED * (one.named ? SPARED : 1);
      // It has its name or it hasn't: where the field comes to rest, no name is left half way.
      if (one.named !== named) { one.named = named; node.classList.toggle("bare", !named); }
      label.style.transform = `scale(${grown.toFixed(3)})`;
      label.style.maxWidth = `${((100 * ROOM) / grown).toFixed(1)}%`;
      const up = named ? Math.max(0, TALL * grown - UNDER * WIDEST) : 0;
      if (pic) pic.style.translate = up === 0 ? "" : `0 ${-up.toFixed(1)}px`;
    });
    const near = here[nearest(spots, at.current.x, at.current.y)] ?? -1;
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
        const pull = isCalm() ? 1 : 1 - Math.exp(-(now - before) / 70);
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
    const { x, y } = spots[nearest(spots, at.current.x - vx * 0.16, at.current.y - vy * 0.16)] ?? { x: 0, y: 0 };
    glide.current = { x, y };
    run();
  };

  const measured = useRef("");
  /** The view is measured, and the bubbles take their places in it. */
  const place = (): boolean => {
    const element = box.current;
    const { width = 0, height = 0 } = element?.getBoundingClientRect() ?? {};
    if (!element || width === 0 || height === 0) return false;
    // The lowest of a phone's screen is round at the corners and has a bar of the phone's own: bubbles are moved through there, but none is at rest there.
    const { paddingTop, paddingBottom } = getComputedStyle(element);
    const [above, below] = [parseFloat(paddingTop) || 0, parseFloat(paddingBottom) || 0];
    const view = { rx: width / 2, ry: (height - above - below) / 2 };
    const placed = arrange(those.counts, view, those.ways);
    const reach = Math.max(...placed.spots.map(({ y, r }) => r - y));
    field.current = { ...placed, top: above + (found ? Math.min(view.ry, reach + UNDER_LINE) : view.ry), here: those.here };
    measured.current = `${width} ${height}`;
    return true;
  };
  const placed = useRef(place);
  placed.current = place;
  /** Others are here, or the room is another one: they go to their new places from where they are seen now, with the first of them in the middle. */
  const moveOn = () => {
    const from = new Map(nodes.current.flatMap((node) => (node ? [[node, known(node).spot] as const] : [])));
    if (!placed.current()) return;
    shift.current = isCalm() ? null : { from, since: performance.now() };
    glide.current = null;
    at.current = { x: 0, y: 0 };
    middle.current = -1;
    run();
  };
  // The field begins as it always is, what is used most in the middle and everything in its place around it.
  useLayoutEffect(() => {
    placed.current();
    // Names measured in letters that were still on their way are measured again in the ones that came.
    void document.fonts?.ready.then(() => { for (const node of nodes.current) if (node) known(node).text = null; });
    born.current = performance.now();
    run();
    const watch = new ResizeObserver(([entry]) => {
      const { width = 0, height = 0 } = entry?.target.getBoundingClientRect() ?? {};
      if (`${width} ${height}` !== measured.current) moveOn();
    });
    watch.observe(box.current!);
    return () => { watch.disconnect(); cancelAnimationFrame(frame.current); };
    // Once, when the field opens: what is chosen while it is open closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // One more category, or one less, or one used more by now; or only those are left that are looked for.
  const before = useRef(those);
  useLayoutEffect(() => {
    if (before.current === those) return;
    before.current = those;
    moveOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [those]);

  // Closing, the bubbles go the way they came.
  useEffect(() => {
    if (!closing || leaving.current !== null) return;
    leaving.current = performance.now();
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const choose = (index: number) => {
    if (chosen !== null || closing || !field.current.here.includes(index)) return;
    const [kind, way] = [kinds[index], ways[index - kinds.length]];
    if (way) { haptic.tap(); return way.go(); }
    if (!kind) return;
    setChosen(index);
    popped.current = { index, since: performance.now() };
    // The others make way for it.
    leaving.current = performance.now();
    haptic.thud("pop");
    const node = nodes.current[index]?.getBoundingClientRect();
    if (node) burst(node.left + node.width / 2, node.top + node.height / 2, undefined, 18);
    run();
    setTimeout(() => onChoose(kind), POP_MS);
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
    if (hit < kinds.length) return choose(hit);
    // The other ways lead to a field that is typed into at once. A finger's tap is not over when the finger goes up: a
    // press and a click follow, sent to whatever is under the finger by then. Opened here, the sheet would be what is
    // under it, and the press would take the field out of the hands: no keyboard, and a sheet that went up for nothing.
    // So the bubble is taken on the click that ends the tap, as every button is, which is also what a phone brings a
    // keyboard for most surely. Where no click comes, the tap has to do.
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

  const bubble = (i: number, key: string, looks: string, title: string, face: ReactNode, more: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button key={key} type="button" ref={(node) => { nodes.current[i] = node; }} className={`category ${looks}${chosen === i ? " popped" : ""}`} aria-label={title} inert={!here.includes(i)} {...more}
      // A key chooses, and so does anything else that is not a finger; whatever has the focus is brought to the middle.
      onClick={(event) => { if (event.detail === 0) choose(i); }}
      onFocus={() => {
        const spot = field.current.spots[field.current.here.indexOf(i)];
        // A tap gives the focus as well, on some phones. The field stays where it is for that: whoever comes back finds it as it was.
        if (drag.current || fresh.current || popped.current || !spot) return;
        glide.current = { x: spot.x, y: spot.y };
        run();
      }}>
      <span className="bubble-ring" />
      <span className="bubble-face">
        {face}
        <span className="bubble-name">{title}</span>
      </span>
    </button>
  );
  return (
    // A finger going sideways here moves the field: the screen under it is not pulled back by it.
    <div className="bubbles" ref={box} data-holds="" role="group" aria-label={t.compose.category}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; settle(); }} onClick={clicked}>
      {kinds.map((kind, i) => bubble(i, kind.id, kind.id === value ? "on" : "", categoryTitle(kind), <Pic emoji={kind.emoji} size={48} />,
        { "aria-pressed": kind.id === value, style: { "--hue": categoryHue(i, kinds.length) } as React.CSSProperties }))}
      {ways.map((way, i) => bubble(kinds.length + i, way.key, `way ${way.key}`, way.title, way.face, way.label ? { "aria-label": way.label } : {}))}
    </div>
  );
}

/** The faces of the ways, in lines two squares thick: a plus, and a glass to look for something with. */
const drawn = (path: string) => <svg className="bubble-way" viewBox="0 0 10 10" shapeRendering="crispEdges" aria-hidden="true"><path fill="currentColor" d={path} /></svg>;
const PLUS = drawn("M4 0h2v4h4v2h-4v4h-2v-4h-4v-2h4z");
const GLASS = drawn("M2 0h4v1h-4zM1 1h2v1h-2zM5 1h2v1h-2zM0 2h2v3h-2zM6 2h2v3h-2zM1 5h2v1h-2zM5 5h2v1h-2zM2 6h5v1h-5zM6 7h2v1h-2zM7 8h2v1h-2zM8 9h2v1h-2z");

/**
 * The categories as a field of bubbles. One bubble among them is not a
 * category but the way to a new one: a plus, next to the others on the side
 * where a thumb is. Where there are many categories there is another one on
 * the other side: a glass, to look one up by its name (`KindSheet`).
 */
export function CategoryField({ value, closing = false, onChoose, onNew, onLook }: {
  value: string;
  /** The field is about to go: its bubbles get small and are gone, `LEAVE_MS` later. */
  closing?: boolean;
  onChoose: (category: Category) => void;
  onNew: () => void;
  onLook: () => void;
}) {
  const kinds = useCategoriesByUse();
  const many = kinds.length > MANY;
  const here = useMemo(() => Array.from({ length: kinds.length + (many ? 2 : 1) }, (_, i) => i), [kinds, many]);
  const add: Way = { key: "new", title: t.category.add, face: PLUS, go: onNew };
  return <Circles kinds={kinds} here={here} ways={many ? [{ key: "find", title: t.category.find, face: GLASS, go: onLook }, add] : [add]} value={value} closing={closing} onChoose={onChoose} />;
}

/**
 * A category looked up by its name, or by what it is for: the same field of
 * bubbles under a line that is typed into. With every letter those that
 * can't be meant are gone, the others get larger and come together, and
 * the likeliest is in the middle. What isn't there is made: the plus takes
 * the word that was typed along.
 */
export function KindSheet({ open, value, onChoose, onNew, onClose }: {
  open: boolean; value: string;
  onChoose: (category: Category) => void;
  /** Called with what was typed, to be the name of the new one: nothing, if nothing was. */
  onNew: (title: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label={t.category.findOne} tall typed>
      <Lookup value={value} onChoose={onChoose} onNew={onNew} />
    </Sheet>
  );
}

function Lookup({ value, onChoose, onNew }: { value: string; onChoose: (category: Category) => void; onNew: (title: string) => void }) {
  const kinds = useCategoriesByUse();
  const expenses = useApp((s) => s.expenses);
  const splits = useApp((s) => s.splits);
  const [typed, setTyped] = useState("");
  // The letter is in the field at once; the bubbles may set out a moment after it.
  const asked = useDeferredValue(typed.trim());
  const title = titled(asked);
  const here = useMemo(() => {
    const found = kindsFor(asked, kinds, pastWith(expenses, splits, kinds));
    // One that is called just so is there already.
    return nameTaken(kinds, null, asked) ? found : [...found, kinds.length];
  }, [asked, kinds, expenses, splits]);
  return (
    <>
      <Search id="find-kind" typed value={typed} hint={t.category.findOne} onChange={(text) => setTyped(text.slice(0, MAX_CATEGORY_TITLE))} />
      <Circles found kinds={kinds} here={here} value={value} onChoose={onChoose}
        ways={[{ key: "new", title: title || t.category.add, label: title ? `${t.category.new}: ${title}` : t.category.new, face: PLUS, go: () => onNew(title) }]} />
    </>
  );
}
