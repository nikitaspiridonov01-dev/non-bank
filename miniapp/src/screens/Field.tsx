// The field of categories, where one is picked, and the line in it that one
// is looked up with, by its name. Nobody picks a category in the app's first
// second: the field comes in a file of its own (lib/later.ts). Its looks
// don't, they are those of the bubble of an expense as well.

import { type Category, MAX_CATEGORY_TITLE, categoryHue } from "@nonbank/core";
import { type ReactNode, type RefObject, useCallback, useDeferredValue, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { useBack } from "../lib/back.ts";
import { type Field, MANY, type Spot, WIDEST, arrange, look, nearest } from "../lib/bubbles.ts";
import { categoryTitle, nameTaken } from "../lib/categories.ts";
import { titled } from "../lib/format.ts";
import { pastWith } from "../lib/guess.ts";
import { kindsFor } from "../lib/lookup.ts";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { restKeys, restKeysNow } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { Tap, isCalm, typedInto } from "../ui/kit.tsx";
import { comeFrom, standsAt } from "../ui/moves.ts";
import { Pic } from "../ui/Pic.tsx";
import { SLIDE } from "../ui/slide.ts";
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
/** A bubble on the page: its name and the picture above it, how wide that name is as it is set, how much larger it is written, whether it has it on it, and where it was drawn last, counted from the middle of the upper edge of the field. */
interface Known { label: HTMLElement; pic: HTMLElement | null; text: string | null; wide: number; grown: number; named: boolean; spot: Spot | undefined }
const bubbles = new WeakMap<HTMLElement, Known>();
const known = (node: HTMLElement): Known => {
  let one = bubbles.get(node);
  if (!one) bubbles.set(node, one = { label: node.querySelector(".bubble-name")!, pic: node.querySelector(".pic, .bubble-way"), text: null, wide: 0, grown: 1, named: true, spot: undefined });
  return one;
};
/** How a bubble is put there and that large, next to how wide it is on the page. */
const put = ({ x, y }: Spot, size: number) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${size.toFixed(3)})`;
/** A bubble as it is seen at this moment, whoever moves it: where, how pale, and how much larger its name is written. */
const seen = (node: HTMLElement) => {
  const [{ transform, opacity }, name] = [getComputedStyle(node), getComputedStyle(known(node).label).transform];
  const { m41: x, m42: y, a } = new DOMMatrixReadOnly(transform);
  return { spot: a > 0 ? { x, y, r: (a * WIDEST) / 2 } : undefined, opacity, grown: new DOMMatrixReadOnly(name).a };
};
/** A finger that moved less than this, in pixels, has tapped. */
const TAP = 8;
/** How much later a bubble comes in when the field opens for every pixel it is away from the middle, and how long each takes. */
const [RING_MS, GROW_MS] = [0.8, 340];
/** How long the bubbles take to their new places when there are others among them, or their room is another one, and a finger is on them meanwhile. */
const SHIFT_MS = 300;
/** As far under the line that is typed into is what was found, in pixels, however much room there is below it. */
const UNDER_LINE = 26;
/** So much air there is between the plus and the keys that came up under it, in pixels. */
const OVER_KEYS = 5;
/** Out a little too far and back: how a bubble arrives at its size. */
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
/** With every letter that is typed the browser takes the bubbles to their new places: off at once, and slower and slower after that, so that the next letter finds them on an even way. One that wasn't there comes the way `overshoot` says. */
const [SETTLING, COMING] = [{ ...SLIDE, duration: 320, easing: "cubic-bezier(0.25, 0.9, 0.3, 1)" }, { ...SLIDE, duration: 320, easing: "cubic-bezier(0.333, 1.4, 0.667, 1)" }];
/** The chosen one swells, by `SWELL`, a little too far and back; the others go where they stand, faster and faster. */
const [SWELLING, LEAVING, SWELL] = [{ ...COMING, duration: 180, fill: "forwards" }, { duration: LEAVE_MS, easing: "cubic-bezier(0.333, 0, 0.667, 0.333)", fill: "forwards" }, 1.24] as const;
/** Off at once, and slower towards the end. */
const settling = (t: number) => 1 - (1 - t) ** 3;
/** How much of its time something has had that began then and takes that long. A frame is of the moment when it was begun, which may be a little before that. */
const part = (now: number, since: number, ms: number) => Math.min(1, Math.max(0, (now - since) / ms));

/** A bubble that is no category and leads somewhere else: `go` is told which one was tapped. */
interface Way { key: string; title: string; label?: string; face: ReactNode; go: (from: HTMLElement) => void }
/** A bubble as it is seen on the screen: its middle, and how far it reaches from there. */
interface Round { x: number; y: number; r: number }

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
 * When it is said anew the bubbles that stay go to their new places, and
 * the others grow or are gone where they stood. `under`: there is a
 * line over them that is typed into, and they are what was found for it:
 * they stay close to it when they are few. Until something is asked,
 * `asked`, they keep the places they have without the line, also when less
 * of the field is seen under it. `away`: that one is drawn by somebody
 * else for now.
 */
function Circles({ kinds, here, ways, value, under = false, asked = false, away = null, closing = false, places, onPick, onChoose }: {
  kinds: readonly Category[];
  here: readonly number[];
  ways: readonly Way[];
  value: string;
  under?: boolean;
  asked?: boolean;
  away?: number | null;
  closing?: boolean;
  /** Tells where one of them comes to rest on the screen, and how large it is there. */
  places?: RefObject<((index: number) => Round | null) | null>;
  /** One is chosen: said at once, and `onChoose` once it has been seen. */
  onPick?: () => void;
  onChoose: (category: Category) => void;
}) {
  const uses = useUses();
  /** What the places are worked out from: who has one, how often each of them is used, and how many ways there are after them. */
  const those = useMemo(() => {
    const seats = asked ? here : Array.from({ length: kinds.length + ways.length }, (_, i) => i);
    const some = seats.filter((i) => i < kinds.length);
    return { here, seats, counts: some.map((i) => uses.get(kinds[i]!.id) ?? 0), ways: seats.length - some.length };
  }, [here, asked, kinds, uses, ways.length]);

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
  /** The browser takes them to the places they have now, by these. */
  const going = useRef<Animation[]>([]);
  /** A finger came in between: where they were then, and since when they go on from there. */
  const shift = useRef<{ from: ReadonlyMap<HTMLElement, Spot | undefined>; since: number } | null>(null);
  /** The bubbles are going: all of them when the field closes, all but the chosen one when one is chosen. */
  const leaving = useRef(false);
  const ticked = useRef(0);
  const [chosen, setChosen] = useState<number | null>(null);

  const gone = useRef(away);
  gone.current = away;
  /** Everything is drawn here, straight onto the bubbles: many times a second, and nothing else on the screen has to hear of it. */
  const draw = (now: number): boolean => {
    const { wide, top, spots, here } = field.current;
    const passed = shift.current ? part(now, shift.current.since, SHIFT_MS) : 1;
    let moving = passed < 1;
    const places: (Spot | undefined)[] = [];
    const from: number[] = [];
    look(field.current, at.current).forEach((spot, s) => { places[here[s]!] = { ...spot, y: spot.y + top }; from[here[s]!] = Math.hypot(spots[s]!.x, spots[s]!.y); });
    nodes.current.forEach((node, i) => {
      if (!node) return;
      const one = known(node);
      if (i === gone.current) { one.spot = undefined; node.style.transform = "scale(0)"; return; }
      const [to, was] = [places[i], shift.current?.from.get(node)];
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
      const age = isCalm() ? 1 : part(now, born.current + (from[i] ?? 0) * RING_MS, GROW_MS);
      if (age < 1) moving = true;
      size *= age <= 0 ? 0 : overshoot(age);
      node.style.transform = put(spot, size);
      // The field has no upper edge to be cut along. A bubble that goes over it fades as a whole, the more of it is over.
      // One that waits there while the field is at rest is pale, and says that there is more up there; the lower edge is that
      // of the screen, where everybody knows.
      const inside = size > 0 ? spot.y / ((size * WIDEST) / 2) : 1;
      node.style.opacity = inside >= WHOLE ? "" : (Math.max(0, (inside - GONE) / (WHOLE - GONE)) ** 2).toFixed(2);
      node.style.zIndex = String(Math.round(spot.r));
      // A name is read only on a bubble large enough to hold it. On a small one its letters are drawn larger for the
      // bubble: to the eye they stay the size they can be read at.
      const { label, pic } = one;
      // How wide the name is as it is set is asked once, not on every frame: again only when it reads otherwise.
      // The answer is in whole pixels, and a name that is a part of one wider would lose its last letters for it.
      if (one.text !== label.textContent) { one.text = label.textContent; one.wide = label.scrollWidth + 1; }
      const set = SET * whole;
      const fit = Math.min((WIDEST * ROOM) / one.wide, Math.max(READ, (SET * 2 * spot.r) / wide) / set);
      const grown = one.grown = Math.max(fit, LEAST / set);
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
  /** What the browser was moving is drawn from here on, and goes on from where it is seen. */
  const takeOver = () => {
    if (!going.current.some(({ playState }) => playState === "running")) return;
    shift.current = { from: new Map(nodes.current.flatMap((node) => (node ? [[node, seen(node).spot] as const] : []))), since: performance.now() };
    for (const one of going.current) one.cancel();
    draw(shift.current.since);
  };
  /**
   * They go, all but the chosen one, and that one swells. The browser does it by itself, whatever else the page has to do meanwhile:
   * a lot, for what was chosen is seen all over it, and what stood where the field is comes back.
   */
  const makeWay = (chosen = -1) => {
    leaving.current = true;
    takeOver();
    cancelAnimationFrame(frame.current);
    glide.current = null;
    nodes.current.forEach((node, i) => {
      const spot = node && known(node).spot;
      if (!node || !spot) return;
      const to = put(spot, i === chosen ? (SWELL * 2 * spot.r) / WIDEST : 0);
      if (i === chosen) node.style.zIndex = "200";
      if (isCalm()) node.style.transform = to;
      else node.animate([{ transform: node.style.transform }, { transform: to }], i === chosen ? SWELLING : LEAVING);
    });
  };
  /** Draws while anything is still moving: bubbles coming in, the field gliding to rest. */
  const run = () => {
    takeOver();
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

  /** How large the field is, and how far down in what it stands in. */
  const measured = useRef({ width: 0, height: 0, above: 0, below: 0, edge: 0 });
  const measure = () => {
    const element = box.current;
    const { width = 0, height = 0 } = element?.getBoundingClientRect() ?? {};
    if (!element || width === 0 || height === 0) return null;
    // The lowest of a phone's screen is round at the corners and has a bar of the phone's own, and a keyboard may lie over it: bubbles are moved through there, but none is at rest there.
    const { paddingTop, paddingBottom } = getComputedStyle(element);
    return { width, height, above: parseFloat(paddingTop) || 0, below: parseFloat(paddingBottom) || 0, edge: standsAt(element) };
  };
  /** What was seen of the field when there was no line over it. */
  const open = useRef<{ rx: number; ry: number } | null>(null);
  /** The view is measured, and the bubbles take their places in it. */
  const place = (): boolean => {
    const now = measure();
    if (!now) return false;
    const view = { rx: now.width / 2, ry: (now.height - now.above - now.below) / 2 };
    if (!under) open.current = view;
    const { spots, ...placed } = arrange(those.counts, (!asked && open.current) || view, those.ways, view);
    const next = { ...placed, spots: spots.filter((_, s) => those.here.includes(those.seats[s]!)), top: view.ry, here: those.here };
    if (under) {
      const seen = look(next, { x: 0, y: 0 });
      const [first, last] = [seen[0]!, seen[seen.length - 1]!];
      // What was found keeps close to the line. The field as it was is seen from as far up as it takes to have the plus whole over
      // the keys, unless the one in the middle would have to leave for that.
      const up = asked ? Math.max(...seen.map(({ y, r }) => r - y)) + UNDER_LINE : 2 * view.ry - (last.y + last.r + OVER_KEYS);
      if (up >= first.r) next.top = Math.min(view.ry, up);
    }
    field.current = { ...next, top: now.above + next.top };
    measured.current = now;
    return true;
  };
  const placed = useRef(place);
  placed.current = place;
  /**
   * Others are here, or the room is another one: they go to their new places from where they are seen now, with the first of them in
   * the middle. The browser takes them there, and the field with them if it has moved as a whole. While a keyboard is coming or going
   * the phone has other things to do than to draw them here, and they would halt on the way. Where the line comes or goes, they move
   * as all of the screen does that makes room for it.
   */
  const lined = useRef(under);
  const moveOn = () => {
    if (leaving.current) return;
    const [{ edge }, was] = [measured.current, nodes.current.map((node) => node && seen(node))];
    if (!placed.current()) return;
    // What was still coming in, or gliding to rest, goes there as well.
    cancelAnimationFrame(frame.current);
    for (const one of going.current) one.cancel();
    going.current = [];
    shift.current = glide.current = null;
    at.current = { x: 0, y: 0 };
    middle.current = -1;
    born.current = -Infinity;
    draw(performance.now());
    const go = lined.current === under ? SETTLING : SLIDE;
    lined.current = under;
    comeFrom(box.current, edge - measured.current.edge, go);
    if (isCalm()) return;
    nodes.current.forEach((node, i) => {
      const [then, now] = [was[i], node && known(node)];
      if (!node || !then || !now || i === gone.current) return;
      const [from, to] = [then.spot, now.spot];
      if (!from && !to) return;
      const [pale, clear] = [then.opacity, to ? node.style.opacity || "1" : then.opacity];
      going.current.push(node.animate([
        { transform: from ? put(from, (2 * from.r) / WIDEST) : put(to!, 0), ...(pale !== clear && { opacity: pale }) },
        { transform: to ? node.style.transform : put(from!, 0), ...(pale !== clear && { opacity: clear }) },
      ], from ? go : COMING));
      // The letters of its name keep the size they can be read at, however large it gets.
      if (from && to && Math.abs(then.grown / now.grown - 1) > 0.01) {
        going.current.push(now.label.animate([{ transform: `scale(${then.grown})` }, { transform: `scale(${now.grown})` }], go));
      }
    });
  };
  // The field begins as it always is, what is used most in the middle and everything in its place around it.
  useLayoutEffect(() => {
    placed.current();
    // Names measured in letters that were still on their way are measured again in the ones that came.
    void document.fonts?.ready.then(() => { for (const node of nodes.current) if (node) known(node).text = null; });
    born.current = performance.now();
    run();
    const watch = new ResizeObserver(() => {
      const [now, then] = [measure(), measured.current];
      if (now && (["width", "height", "above", "below"] as const).some((side) => now[side] !== then[side])) moveOn();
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
  // The one that was away is back, and is drawn where it belongs.
  useLayoutEffect(() => {
    draw(performance.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);
  useImperativeHandle(places, () => (index) => {
    const [element, spot] = [box.current, look(field.current, at.current)[field.current.here.indexOf(index)]];
    const within = element?.offsetParent?.getBoundingClientRect();
    return element && within && spot ? { x: within.left + element.offsetLeft + element.offsetWidth / 2 + spot.x, y: within.top + element.offsetTop + field.current.top + spot.y, r: spot.r } : null;
  });

  // Closing, the bubbles go the way they came.
  useEffect(() => {
    if (closing && !leaving.current) makeWay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const choose = (index: number) => {
    if (chosen !== null || closing || !field.current.here.includes(index)) return;
    const [kind, way] = [kinds[index], ways[index - kinds.length]];
    if (way) { haptic.tap(); return way.go(nodes.current[index]!); }
    if (!kind) return;
    const node = nodes.current[index]?.getBoundingClientRect();
    makeWay(index);
    if (node) burst(node.left + node.width / 2, node.top + node.height / 2, undefined, 18);
    haptic.thud("pop");
    setChosen(index);
    onPick?.();
    setTimeout(() => onChoose(kind), POP_MS);
  };

  // The finger: the field follows it; a finger that hardly moved has tapped whatever was under it.
  const drag = useRef<{ id: number; x: number; y: number; moved: number; vx: number; vy: number; time: number } | null>(null);
  const down = (event: React.PointerEvent) => {
    if (chosen !== null || closing || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    takeOver();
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
    // press and a click follow, sent to whatever is under the finger by then. Opened here, the field would be what is
    // under it no more, and the press would take it out of the hands: no keyboard, and a line that came for nothing.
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
      takeOver();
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
        if (drag.current || fresh.current || leaving.current || !spot) return;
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
    // A finger going sideways here moves the field: the screen under it is not pulled back by it. What is typed into the
    // line over it stays typed into: a press on a bubble takes the keyboard away only once the bubble is chosen.
    <div className={under ? "bubbles under" : "bubbles"} ref={box} data-holds="" role="group" aria-label={t.compose.category}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; settle(); }} onClick={clicked}
      onMouseDown={under ? (event) => event.preventDefault() : undefined}>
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

/** The left end of the line is a circle that wide, in pixels, with the glass in the middle of it: as the bubble of the glass is. */
const CAP = 48;
/** How long the line takes to roll out of the glass that has flown up, to roll up into it, and how long the name of the bubble is seen on it as it leaves and as it is back. */
const [ROLL_MS, CURL_MS, NAME_MS] = [230, 150, 110];
/** The ground of the line on its way: how it is moved, and how much of it is there. Drawn at `at`, it is seen as the whole line there, or as the bubble of the glass. */
const rolled = (at: DOMRect, line: DOMRect) => ({ transform: `translate(${line.left - at.left}px, ${line.top - at.top}px) scale(1)`, clipPath: "inset(0px 0px 0px 0px round 16px)" });
const rounded = (at: DOMRect, { x, y, r }: Round) => ({
  transform: `translate(${x - at.left - CAP / 2}px, ${y - at.top - CAP / 2}px) scale(${(2 * r) / CAP})`,
  clipPath: `inset(0px ${at.width - CAP}px 0px 0px round ${CAP / 2}px)`,
});

/**
 * The categories as a field of bubbles. One bubble among them is not a
 * category but the way to a new one: a plus, next to the others on the side
 * where a thumb is. Where there are many categories there is another one on
 * the other side: a glass, to look one up by its name.
 *
 * It is looked up right here. The glass flies up and is rolled out into a
 * line that is typed into, in place of what stood over the field; the
 * bubbles stay the ones they were. With every letter those that can't be
 * meant are gone, the others get larger and come together under the line,
 * and the likeliest is in the middle. What isn't there is made: the plus
 * takes the word that was typed along, and with nothing else left so does
 * the enter key. The way back is the same backwards.
 */
export function CategoryField({ value, closing = false, looking, onChoose, onNew, onLook }: {
  value: string;
  /** The field is about to go: its bubbles get small and are gone, `LEAVE_MS` later. */
  closing?: boolean;
  /** One is looked up by its name. The one that shows the field says so, for it may have to make room. */
  looking: boolean;
  onChoose: (category: Category) => void;
  /** Called with what was typed, to be the name of the new one: nothing, if nothing was. */
  onNew: (title: string) => void;
  onLook: (on: boolean) => void;
}) {
  const kinds = useCategoriesByUse();
  const expenses = useApp((s) => s.expenses);
  const splits = useApp((s) => s.splits);
  const many = kinds.length > MANY;
  const glass = many ? kinds.length : null;
  const [typed, setTyped] = useState("");
  // The letter is in the line at once; the bubbles may set out a moment after it.
  const later = useDeferredValue(typed.trim());
  const asked = looking ? later : "";
  const title = titled(asked);
  const plus = kinds.length + (many ? 1 : 0);
  /** What is left with that word looked up: those it may mean, the likeliest first, and the way to a new one. One that is called just so is there already. */
  const left = useCallback((word: string) => {
    const found = kindsFor(word, kinds, pastWith(expenses, splits, kinds));
    return nameTaken(kinds, null, word) ? found : [...found, plus];
  }, [kinds, plus, expenses, splits]);
  const here = useMemo(() => (looking && asked !== "" ? left(asked) : Array.from({ length: plus + 1 }, (_, i) => i).filter((i) => !looking || i !== glass)), [looking, asked, left, plus, glass]);

  const line = useRef<HTMLLabelElement>(null);
  const ground = useRef<HTMLSpanElement>(null);
  const places = useRef<((index: number) => Round | null) | null>(null);
  /** The bubble the line is rolled out of, as it was seen when it was tapped, and how far over the middle of it the glass is: under it is its name. */
  const tapped = useRef<Round & { up: number } | null>(null);
  /** Where the line stood that is on its way back to the bubbles, and whether it is there: then the bubble is back, and what flew fades over it. */
  const [landing, setLanding] = useState<{ from: DOMRect; there: boolean } | null>(null);
  /** One was chosen: the line is gone with the bubbles that make way for it. */
  const [chosen, setChosen] = useState(false);
  const lookUp = (from: HTMLElement) => {
    const [{ left, top, width }, glass] = [from.getBoundingClientRect(), from.querySelector("svg")!.getBoundingClientRect()];
    tapped.current = { x: left + width / 2, y: top + width / 2, r: width / 2, up: top + width / 2 - glass.top - glass.height / 2 };
    setLanding(null);
    onLook(true);
  };
  const leave = () => {
    const stood = line.current?.getBoundingClientRect() ?? null;
    setLanding(isCalm() || !stood ? null : { from: stood, there: false });
    setTyped("");
    onLook(false);
    // The keys go before any of it is drawn: the bubbles take their places in the room there is without them.
    restKeysNow();
  };
  useBack(looking, leave);
  // Only the ground of the line flies, with the glass on it. What is typed into is there from the start and doesn't move: a
  // phone would bring it into view, and all of the page with it, from wherever it is seen when it is taken. What it is cut
  // out to is drawn anew on every frame, and is a thing of its own for that: where it flies is not held up by it.
  useLayoutEffect(() => {
    const [flying, from] = [ground.current, tapped.current];
    if (!flying || !from || isCalm()) return;
    const [at, [roll, picture, name]] = [flying.getBoundingClientRect(), flying.children as unknown as [Element, Element, Element]];
    /** The glass over the middle, as it is in the bubble: in the pixels of the line. */
    const over = { transform: `translateY(${((-from.up * CAP) / (2 * from.r)).toFixed(1)}px)` };
    if (looking) {
      const [bubble, whole] = [rounded(at, from), rolled(at, at)];
      flying.animate([{ transform: bubble.transform }, { transform: whole.transform }], SLIDE);
      picture.animate([over, { transform: "none" }], SLIDE);
      name.animate([{ opacity: 1 }, { opacity: 0 }], NAME_MS);
      roll.animate([{ clipPath: bubble.clipPath }, { clipPath: whole.clipPath }], { duration: ROLL_MS, delay: SLIDE.duration - ROLL_MS, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)", fill: "backwards" });
      return;
    }
    const to = landing && glass !== null ? places.current?.(glass) : null;
    if (!landing || !to) return setLanding(null);
    const [whole, bubble] = [rolled(at, landing.from), rounded(at, to)];
    roll.animate([{ clipPath: whole.clipPath }, { clipPath: bubble.clipPath }], { duration: CURL_MS, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)", fill: "both" });
    picture.animate([{ transform: "none" }, over], { ...SLIDE, fill: "both" });
    name.animate([{ opacity: 0 }, { opacity: 1 }], { duration: NAME_MS, delay: SLIDE.duration - NAME_MS, fill: "forwards" });
    const flight = flying.animate([{ transform: whole.transform }, { transform: bubble.transform }], { ...SLIDE, fill: "both" });
    flight.onfinish = () => setLanding((now) => now && { ...now, there: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once as the line comes, and once as it goes
  }, [looking]);

  /**
   * With nothing found the key that ends the typing does what a tap on the
   * plus does, the one bubble there is. The bubbles may be a moment behind
   * the letters: what counts is what the line says. With something found it
   * only puts the keyboard away, as in every line that finds (ui/frame.ts).
   */
  const enter = (event: React.KeyboardEvent) => {
    const word = typed.trim();
    if (event.key !== "Enter" || event.nativeEvent.isComposing || word === "" || left(word)[0] !== plus) return;
    event.preventDefault();
    // The keyboard stays: the new one's name is typed on.
    event.stopPropagation();
    haptic.tap();
    onNew(titled(word));
  };

  /** What flies: the ground that is rolled out, and on it what the bubble shows. */
  const ROLLED = <><i />{GLASS}<small>{t.category.find}</small></>;
  const ways: Way[] = [{ key: "new", title: title || t.category.add, ...(looking && { label: title ? `${t.category.new}: ${title}` : t.category.new }), face: PLUS, go: () => onNew(title) }];
  if (many) ways.unshift({ key: "find", title: t.category.find, face: GLASS, go: lookUp });
  return (
    <>
      {looking && (
        <>
          {/* A tap on what is over the field puts the line away, as one beside a sheet does a sheet. */}
          <div className="look-out" aria-hidden="true" onClick={leave} />
          <label ref={line} className={chosen ? "look gone" : "look"}>
            <span ref={ground} className="look-ground" aria-hidden="true">{ROLLED}</span>
            <input id="find-kind" ref={typedInto} type="search" enterKeyHint="search" value={typed} placeholder={t.category.findOne} autoComplete="off" autoCorrect="off" data-finds=""
              onChange={(event) => setTyped(event.target.value.slice(0, MAX_CATEGORY_TITLE))} onKeyDown={enter} />
            {/* It takes away what is typed, and with nothing typed the line. */}
            <Tap className="search-clear" aria-label={typed ? t.erase : t.close} feel={typed ? null : "tap"} onClick={() => (typed ? setTyped("") : leave())}><Icon name="close" size={18} /></Tap>
          </label>
        </>
      )}
      {landing && !looking && <span ref={ground} className={landing.there ? "look-ground landing there" : "look-ground landing"} aria-hidden="true" onTransitionEnd={() => setLanding(null)}>{ROLLED}</span>}
      <Circles kinds={kinds} here={here} ways={ways} value={value} under={looking || chosen} asked={asked !== ""} away={looking || landing?.there === false ? glass : null} closing={closing} places={places}
        // The keyboard goes while the bubble bursts, and is out of the way by the time the page takes its place again.
        onPick={() => { setChosen(true); if (looking) restKeys(); }} onChoose={(kind) => { onChoose(kind); if (looking) restKeysNow(); }} />
    </>
  );
}
