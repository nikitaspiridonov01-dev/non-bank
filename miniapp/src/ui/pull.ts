// The library's own word, and not `instanceof SVGElement`: what the library fetches later (its dragging) needs it too,
// and unless the first file has a use for it, the builder no longer makes one file of what the app starts with (vite.config.ts).
import { isSVGElement } from "motion/react";
import { type RefObject, useEffect, useRef } from "react";
import { intent, leaves, remember, speed } from "../lib/swipe.ts";

export interface Pulling {
  /** The finger has shown that it pulls the screen aside. */
  start?: () => void;
  /** The screen is `by` pixels aside, of `width`. */
  move: (by: number, width: number) => void;
  /** The finger is up. `gone` when the screen was pulled far enough or flicked; `pace` is how fast it was going, in pixels a second to the right. */
  end: (gone: boolean, by: number, width: number, pace: number) => void;
}

/** What keeps a sideways movement for itself: a row that is swiped, a chart that is scrubbed, the keys. */
export const HOLDS = "[data-holds], .swipe-front, input, textarea, select";

/**
 * Fingers that something inside a screen has taken for itself after they
 * came down: a row of slides that is being turned. The screen lets them be,
 * and what they had pressed on their way is let go: a key doesn't stay down
 * under a finger that is after something else.
 */
const taken = new Set<number>();
export function take({ pointerId, pointerType, isPrimary }: PointerEvent): void {
  // Only the window hears of it, and that is where whoever draws a thing as pressed listens for the finger's end.
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId, pointerType, isPrimary }));
  taken.add(pointerId);
}
for (const gone of ["pointerup", "pointercancel"]) window.addEventListener(gone, (event) => taken.delete((event as PointerEvent).pointerId), true);

/** Whether what the finger is on is scrolled sideways, and not to its beginning: going right brings that back, and the screen stays where it is. */
function along(from: Element, screen: Element): boolean {
  for (let at: Element | null = from; at !== null && at !== screen; at = at.parentElement) if (at.scrollLeft > 0) return true;
  return false;
}

/** What is selected on the page now. */
export const selected = (): string => String(getSelection() ?? "");

/**
 * What a finger has begun to pull or to turn, it goes on with: `mine` says
 * that it has. A finger that goes sideways and then a little down, as a
 * thumb does, would have the phone scroll the list under it halfway, and
 * what it was pulling would jump back. There is no way to say so with the
 * pointer's own events.
 */
export function keep(element: HTMLElement, mine: () => boolean): () => void {
  const move = (event: TouchEvent) => { if (mine() && event.cancelable) event.preventDefault(); };
  element.addEventListener("touchmove", move, { passive: false });
  return () => element.removeEventListener("touchmove", move);
}

/**
 * A screen that goes back when it is pulled to the right. With a finger
 * the pull starts anywhere on it, as soon as the finger clearly goes
 * sideways; from the strip at its left edge it starts at once, also with
 * a mouse. The screen is the element with `data-pull`: what is pulled
 * inside another such element is that one's business. A finger that was
 * held on a text and selected a word of it goes on along the line to take
 * more: that one doesn't pull either.
 */
export function usePull(screen: RefObject<HTMLElement | null>, pulling: Pulling): void {
  const latest = useRef(pulling);
  latest.current = pulling;
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let touch: { id: number; x: number; y: number; edge: boolean; on: boolean; text: string; trail: { x: number; t: number }[] } | null = null;

    const down = (event: PointerEvent) => {
      if (touch || !event.isPrimary || event.button > 0 || !(event.target instanceof Element)) return;
      if (event.target.closest("[data-pull]") !== element) return;
      const edge = event.target.classList.contains("edge");
      // A mouse selects text and drags things: it pulls only by the edge.
      if (!edge && (event.pointerType === "mouse" || event.target.closest(HOLDS) || along(event.target, element))) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, edge, on: false, text: selected(), trail: [] };
    };

    const move = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      if (!touch.on) {
        if (taken.has(touch.id)) { touch = null; return; }
        const what = intent(event.clientX - touch.x, event.clientY - touch.y, touch.edge);
        if (what === "wait") return;
        if (what === "other") { touch = null; return; }
        const text = selected();
        if (text !== "" && text !== touch.text) { touch = null; return; }
        touch.on = true;
        // From here the screen follows the finger, wherever on the page it goes.
        touch.x = event.clientX;
        try { element.setPointerCapture(touch.id); } catch { /* The finger is already gone. */ }
        latest.current.start?.();
      }
      remember(touch.trail, event.clientX, event.timeStamp);
      latest.current.move(Math.max(0, event.clientX - touch.x), element.offsetWidth);
    };

    const up = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      const was = touch;
      touch = null;
      if (was.on) {
        const by = Math.max(0, event.clientX - was.x);
        const width = element.offsetWidth;
        const pace = speed(was.trail, event.timeStamp);
        latest.current.end(event.type === "pointerup" && leaves(by, pace, width), by, width, pace);
      } else if (was.edge && event.type === "pointerup") {
        // A tap on the strip was meant for what is under it. A picture can't be pressed itself: what it stands in can.
        const under = document.elementsFromPoint(event.clientX, event.clientY).find((other) => !other.classList.contains("edge"));
        const pressed = isSVGElement(under) ? under.closest<HTMLElement>("button, a, label") : under;
        if (pressed instanceof HTMLElement && element.contains(pressed)) pressed.click();
      }
    };

    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    const kept = keep(element, () => touch?.on === true);
    return () => {
      kept();
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
    };
  }, [screen]);
}
