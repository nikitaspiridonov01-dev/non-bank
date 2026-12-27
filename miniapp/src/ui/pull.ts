import { type RefObject, useEffect, useRef } from "react";
import { intent, leaves, remember, speed } from "../lib/swipe.ts";

export interface Pulling {
  /** The finger has shown that it pulls the screen aside. */
  start?: () => void;
  /** The screen is `by` pixels aside, of `width`. */
  move: (by: number, width: number) => void;
  /** The finger is up. `gone` when the screen was pulled far enough or flicked. */
  end: (gone: boolean, by: number, width: number) => void;
}

/** What keeps a sideways movement for itself: a row that is swiped, a chart that is scrubbed, the keys. */
const HOLDS = "[data-holds], .swipe-front, input, textarea, select";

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

/** What is selected on the page now. */
const selected = () => String(getSelection() ?? "");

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
      if (!edge && (event.pointerType === "mouse" || event.target.closest(HOLDS))) return;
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
        latest.current.end(event.type === "pointerup" && leaves(by, speed(was.trail, event.timeStamp), width), by, width);
      } else if (was.edge && event.type === "pointerup") {
        // A tap on the strip was meant for what is under it.
        const under = document.elementsFromPoint(event.clientX, event.clientY).find((other) => !other.classList.contains("edge"));
        if (under instanceof HTMLElement && element.contains(under)) under.click();
      }
    };

    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
    };
  }, [screen]);
}
