// Movement the browser plays by itself. A script that moves something
// writes its place frame after frame, and each time the page puts all its
// layers together again; while the page is busy with something else, the
// movement stands still. What is started here is handed over whole and
// goes on evenly.

import { type MotionValue, type Transition, animateMotionValue } from "motion/react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Held, type Lingering, drawn, held, moved, nextEnd, settled } from "../lib/linger.ts";
import { SLIDE } from "./slide.ts";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/**
 * A list with its comings and goings: what has left stays drawn for `leave`
 * ms, and what has come is `new` for `stay` ms. Each of them is to have a
 * movement of that length in the styles.
 */
export function useLingering(ids: readonly string[], stay: number, leave: number): Lingering[] {
  const [was, setWas] = useState<Held>(() => held(ids));
  const now = moved(was, ids, performance.now(), stay, leave);
  // Kept at once, from what was drawn before: the way a list is compared with itself between two drawings.
  if (now !== was) setWas(now);
  useEffect(() => {
    const end = nextEnd(now);
    if (end === null) return;
    const timer = setTimeout(() => setWas((then) => settled(then, performance.now())), Math.max(0, end - performance.now()) + 8);
    return () => clearTimeout(timer);
  }, [now]);
  return drawn(now);
}

/** How a child of a row stood when it was last looked at: its middle, from the middle of the row. */
type Places = Map<Element, number>;
const sliding = new WeakMap<Element, Animation>();
/** A little past where it is going, and back: the way a cat lands. */
const LANDING = "cubic-bezier(0.34, 1.45, 0.64, 1)";

/**
 * Lets the children of a row that stands in the middle slide to where they
 * now are, and grow or shrink to `size`, whenever `key` says that something
 * about them has changed. A child marked `data-gone` is taken out of the
 * row and left where it stood, so that the others close up at once while it
 * is seen going.
 */
export function useSlide(row: RefObject<HTMLElement | null>, key: string, size: number, ms = 420): void {
  const before = useRef<{ places: Places; size: number } | null>(null);
  useLayoutEffect(() => {
    const within = row.current;
    const was = before.current;
    before.current = null;
    // Not on the page, or not laid out: there is nothing to tell where anything stands.
    if (!within || within.offsetWidth === 0) return;
    const children = [...within.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
    for (const child of children) {
      if (child.dataset.gone === undefined) {
        if (child.style.position) Object.assign(child.style, { position: "", left: "", bottom: "" });
        continue;
      }
      if (child.style.position) continue;
      const stood = was?.places.get(child);
      const wide = child.offsetWidth;
      Object.assign(child.style, { position: "absolute", bottom: "0", left: `calc(50% + ${Math.round((stood ?? 0) - wide / 2)}px)` });
    }
    const middle = within.offsetWidth / 2;
    const places: Places = new Map();
    for (const child of children) {
      if (child.dataset.gone === undefined) places.set(child, child.offsetLeft + child.offsetWidth / 2 - middle);
    }
    before.current = { places, size };
    if (!was || calm.matches) return;
    const grown = was.size / size;
    for (const [child, at] of places) {
      const stood = was.places.get(child);
      // Whoever has only now come has a way in of their own.
      if (stood === undefined) continue;
      // Still on its way from the last change: it goes on from where it is seen, not from where it would have come to rest.
      const running = sliding.get(child);
      const seen = running?.playState === "running" ? new DOMMatrixReadOnly(getComputedStyle(child).transform) : null;
      const by = stood - at + (seen?.m41 ?? 0);
      const scale = grown * (seen?.a ?? 1);
      running?.cancel();
      if (Math.abs(by) < 0.5 && Math.abs(scale - 1) < 0.01) continue;
      sliding.set(child, (child as HTMLElement).animate(
        [{ transform: `translateX(${by.toFixed(1)}px) scale(${scale.toFixed(3)})` }, { transform: "translateX(0) scale(1)" }],
        { duration: ms, easing: LANDING, fill: "backwards" },
      ));
    }
  }, [row, key, size, ms]);
}

/**
 * Closes the room a row takes, before it is taken off its list: what stands
 * under it comes up, and nothing jumps. Done when it is closed. What it
 * gives back undoes it, should the row stay after all.
 */
export async function shut(row: HTMLElement, ms = 200): Promise<() => void> {
  if (calm.matches) return () => {};
  const closing = row.animate(
    [{ height: `${row.offsetHeight}px`, opacity: 1, overflow: "hidden" }, { height: "0px", opacity: 0, overflow: "hidden" }],
    { duration: ms, easing: "ease-out", fill: "forwards" },
  );
  await closing.finished.catch(() => {});
  return () => closing.cancel();
}

/**
 * Takes a value to where it is to be, or to a few places one after another,
 * and says when it is there; one that is stopped on its way never does. The
 * library has a word for it, `animate`, which brings along all it takes to
 * play whole sequences: a good part of what the app starts with.
 */
export const run = (value: MotionValue<number>, to: number | number[], how: Transition): Promise<void> => value.start(animateMotionValue("", value, to, how));

/**
 * How far down something stands in the screen or the sheet that holds it,
 * as that is laid out. What only moves it for a while doesn't count: a
 * screen sliding in, a finger pulling it aside.
 */
export function standsAt(node: HTMLElement | null): number {
  const within = node?.closest(".sheet, .layer");
  let top = 0;
  for (let at = node; at && at !== within; at = at.offsetParent instanceof HTMLElement ? at.offsetParent : null) top += at.offsetTop;
  return top;
}

const coming = new WeakMap<Element, Animation>();
/**
 * What has another place than before is there at once, and is seen going
 * there from where it was, `by` pixels further down. If it is still on its
 * way from the last change, it goes on from where it is seen.
 */
export function comeFrom(element: HTMLElement | null, by: number, how: KeyframeAnimationOptions = SLIDE): void {
  if (!element || calm.matches || Math.abs(by) < 0.5) return;
  const before = coming.get(element);
  const left = before?.playState === "running" ? new DOMMatrixReadOnly(getComputedStyle(element).transform).m42 : 0;
  before?.cancel();
  coming.set(element, element.animate([{ transform: `translateY(${by + left}px)` }, { transform: "translateY(0)" }], how));
}

const lying = new WeakMap<Element, Animation>();
/**
 * Lays something over another thing in the same box, just as large. With
 * `ms` it is seen going there, from where it is seen now, perhaps halfway to
 * where it was sent before. What is measured is how the two are laid out: a
 * screen that slides in just then doesn't count.
 */
export function layOver(element: HTMLElement, mark: HTMLElement, ms = 0): void {
  const before = lying.get(element);
  const way = before?.playState === "running" ? new DOMMatrixReadOnly(getComputedStyle(element).transform) : new DOMMatrixReadOnly();
  const [wide, tall] = [element.offsetWidth * way.a, element.offsetHeight * way.d];
  const [x, y] = [element.offsetLeft + way.m41 - mark.offsetLeft, element.offsetTop + way.m42 - mark.offsetTop];
  before?.cancel();
  Object.assign(element.style, { left: `${mark.offsetLeft}px`, top: `${mark.offsetTop}px`, width: `${mark.offsetWidth}px`, height: `${mark.offsetHeight}px` });
  if (ms === 0 || calm.matches || wide === 0 || (x === 0 && y === 0)) return;
  lying.set(element, element.animate(
    [{ transform: `translate(${x}px, ${y}px) scale(${wide / mark.offsetWidth}, ${tall / mark.offsetHeight})` }, { transform: "translate(0, 0) scale(1, 1)" }],
    { duration: ms, easing: "cubic-bezier(0.3, 0.8, 0.25, 1)", fill: "backwards" },
  ));
}

/** What can't be done like this says so: it shakes its head. */
export function shakeHead(element: Element | null): void {
  if (!element || calm.matches) return;
  element.animate([0, -9, 8, -6, 4, 0].map((by) => ({ transform: `translateX(${by}px)`, easing: "ease-in-out" })), 350);
}

/** Larger for a moment: what is on it has just changed. */
export function swell(element: Element | null): void {
  if (!element || calm.matches) return;
  element.animate([1, 1.16, 1].map((scale) => ({ transform: `scale(${scale})`, easing: "ease-out" })), 260);
}

/** A short hop up and back, for a cat that has something to be glad about. */
export function hop(element: Element | null, by = 8, ms = 200): void {
  if (!element || calm.matches) return;
  element.animate([{ transform: "translateY(0)", easing: "ease-out" }, { transform: `translateY(${-by}px)`, easing: "ease-in" }, { transform: "translateY(0)" }], { duration: ms });
}
