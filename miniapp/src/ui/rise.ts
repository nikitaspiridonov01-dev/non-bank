// How a sheet comes up, goes away again and goes along with a finger. What
// starts here is handed to the browser whole, as with the screens in
// slide.ts: a script that moves a sheet frame after frame stands still with
// it while what is on it is being drawn, and then jumps. Only under a
// finger is it put from place to place by hand.

import { TAP_SLOP, THROWN_EASING, dismissed, pulls, remember, speed, thrownMs } from "../lib/swipe.ts";
import { HOLDS, selected, take } from "./pull.ts";
import { over } from "./slide.ts";

/** How long a sheet takes to come up, and what else comes from below over the whole screen. */
export const COMES_MS = 440;
const BACK_MS = 340;
/** One that is typed into is there with its keyboard: it doesn't travel, it appears, a little under its place. */
const APPEARS_MS = 160;
const UNDER_PX = 24;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const down = (by: number | string) => `translateY(${typeof by === "number" ? `${by}px` : by})`;

export class Rise {
  #sheet: HTMLElement | null = null;
  #shade: HTMLElement | null = null;
  #moving: Animation[] = [];
  /** How far under its place it stands or goes to, in pixels. */
  #at = 0;
  #leaving: Promise<void> | null = null;

  /** Comes to its place: from under the screen, or from where it is when it was on its way out. `typed`: see `APPEARS_MS`. */
  come(sheet: HTMLElement, shade: HTMLElement, typed: boolean): void {
    const again = this.#sheet === sheet;
    // One that was fading away comes back from as much of it as there still is.
    const seen = again ? Number(getComputedStyle(sheet).opacity) : 0;
    [this.#sheet, this.#shade, this.#leaving] = [sheet, shade, null];
    if (again && seen === 1) return this.back();
    this.put(0);
    if (again || typed || calm.matches) void this.#fade(true, seen);
    else this.#move([down("100%"), "none"], [0, 1], COMES_MS);
  }

  /** Stands there from now on. */
  put(by: number): void {
    for (const one of this.#moving.splice(0)) one.cancel();
    this.#at = by;
    if (!this.#sheet || !this.#shade) return;
    this.#sheet.style.transform = by === 0 ? "" : down(by);
    this.#sheet.style.opacity = "";
    this.#shade.style.opacity = by <= 0 ? "" : String(this.#light(by));
  }

  /** A finger takes it where it is seen right now, also halfway up. */
  grab(): number {
    const at = this.#seen();
    this.put(at);
    return at;
  }

  /** Back to its place. */
  back(): void {
    const from = this.#seen();
    this.#leaving = null;
    this.put(0);
    if (Math.abs(from) >= 1 && !calm.matches) this.#move([down(from), "none"], [this.#light(from), 1], BACK_MS);
  }

  /** Goes away and says when it is out of sight: down, as fast as the finger went that let go of it, or, typed into, where it stands. */
  leave(typed: boolean, pace = 0): Promise<void> {
    if (this.#leaving) return this.#leaving;
    const [sheet, from] = [this.#sheet, this.#seen()];
    if (!sheet) return Promise.resolve();
    if ((typed && from === 0) || calm.matches) return (this.#leaving = this.#fade(false));
    // All of what is seen of it: one that stands on the keyboard has further to go.
    const place = sheet.parentElement!.getBoundingClientRect();
    const far = Math.max(sheet.offsetHeight, Math.ceil(place.bottom - sheet.getBoundingClientRect().top + from));
    const light = this.#light(from);
    this.put(far);
    this.#shade!.style.opacity = "0";
    return (this.#leaving = this.#move([down(from), down(far)], [light, 0], thrownMs(far - from, pace)));
  }

  /** `seen`: how much of it there is already, of 1. */
  #fade(shown: boolean, seen = 0): Promise<void> {
    const [out, there] = [calm.matches ? "none" : down(UNDER_PX * (1 - seen)), "none"];
    if (!shown) {
      this.#sheet!.style.transform = out;
      for (const one of [this.#sheet!, this.#shade!]) one.style.opacity = "0";
    }
    const pale: [number, number] = shown ? [seen, 1] : [1, 0];
    return this.#move(shown ? [out, there] : [there, out], pale, APPEARS_MS, pale, "ease-out");
  }

  #move(transform: [string, string], shade: [number, number], duration: number, opacity?: [number, number], easing = THROWN_EASING): Promise<void> {
    // Until it has begun it stands where it comes from: see `SLIDE`.
    const how = { duration, easing, fill: "backwards" } as const;
    const moving = [this.#sheet!.animate({ transform, ...(opacity ? { opacity } : {}) }, how), this.#shade!.animate({ opacity: shade }, how)] as const;
    this.#moving = [...moving];
    return over(moving, duration);
  }

  /** How much of its shade there is while it stands `by` pixels under its place: the page under it gets lighter as it goes. */
  #light(by: number): number {
    return Math.max(0, Math.min(1, 1 - by / Math.max(1, this.#sheet?.offsetHeight ?? 1)));
  }

  #seen(): number {
    if (!this.#sheet || this.#moving[0]?.playState !== "running") return this.#at;
    return new DOMMatrixReadOnly(getComputedStyle(this.#sheet).transform).m42;
  }
}

/** Whether all that scrolls between `from` and the sheet stands at its top: a finger going down has nothing left to scroll there. */
function atTop(from: Element, sheet: HTMLElement): boolean {
  for (let at: Element | null = from; at && at !== sheet; at = at.parentElement) if (at.scrollTop > 0.5) return false;
  return true;
}

/**
 * A finger pulls the sheet down by any place of it, as with the phone's
 * own: by its handle, and by what is on it once that stands at its top. A
 * mouse has only the handle. `gone` hears that it was pulled far enough or
 * flicked away.
 *
 * The phone is told before it takes the finger for its own: a list that
 * has begun to scroll, or to give at its top, can't be stopped any more.
 * What was only a tap that slipped is still that tap.
 */
export function pullable(sheet: HTMLElement, rise: Rise, { held, gone }: { held: () => boolean; gone: (pace: number) => void }): () => void {
  let pointer: PointerEvent | null = null;
  let hand: { id: number; x: number; y: number; on: Element; mine: boolean; from: number | null; text: string; trail: { x: number; t: number }[] } | null = null;
  let pulledAt = -Infinity;

  const begin = (id: number, x: number, y: number, on: Element) => {
    if (hand || held()) return;
    hand = { id, x, y, on, mine: false, from: null, text: selected(), trail: [] };
  };
  /** Whether this movement of the finger is the sheet's. */
  const go = (x: number, y: number, at: number, free: boolean): boolean => {
    if (!hand) return false;
    if (!hand.mine) {
      const what = pulls(x - hand.x, y - hand.y);
      if (what === "wait") return false;
      if (what === "other" || !free || !atTop(hand.on, sheet) || selected() !== hand.text) { hand = null; return false; }
      hand.mine = true;
    }
    if (hand.from === null) {
      if (y - hand.y < TAP_SLOP) return true;
      // From here the sheet is what moves: a button under the finger comes up again, and nothing jumps by what the finger has gone so far.
      if (pointer) take(pointer);
      [hand.from, hand.y] = [rise.grab(), y];
    }
    remember(hand.trail, y, at);
    rise.put(Math.max(0, hand.from + y - hand.y));
    return true;
  };
  const end = (at: number, whole: boolean): void => {
    const was = hand;
    hand = null;
    if (!was?.mine) return;
    if (was.from === null) {
      // It went too little to pull anything: a press, which the phone was told not to make of it.
      if (whole) was.on.closest<HTMLElement>("button, a, label, [role='button']")?.click();
      return;
    }
    pulledAt = performance.now();
    const last = was.trail.at(-1)!;
    const by = Math.max(0, was.from + last.x - was.y);
    const pace = speed(was.trail, at);
    if (whole && dismissed(by, pace, sheet.offsetHeight)) gone(pace);
    else rise.back();
  };

  const point = (event: PointerEvent) => {
    pointer = event;
    if (event.pointerType !== "mouse" || event.button !== 0 || !(event.target instanceof Element) || !event.target.closest(".sheet-grip")) return;
    begin(event.pointerId, event.clientX, event.clientY, event.target);
    if (hand) try { sheet.setPointerCapture(event.pointerId); } catch { /* It is up already. */ }
  };
  const drag = (event: PointerEvent) => { if (event.pointerType === "mouse" && event.pointerId === hand?.id) go(event.clientX, event.clientY, event.timeStamp, true); };
  const drop = (event: PointerEvent) => { if (event.pointerType === "mouse" && event.pointerId === hand?.id) end(event.timeStamp, event.type === "pointerup"); };

  const start = (event: TouchEvent) => {
    const [first, second] = event.touches;
    if (first && !second && event.target instanceof Element && !event.target.closest(HOLDS)) begin(first.identifier, first.clientX, first.clientY, event.target);
  };
  const move = (event: TouchEvent) => {
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === hand?.id);
    if (touch && go(touch.clientX, touch.clientY, event.timeStamp, event.cancelable) && event.cancelable) event.preventDefault();
  };
  const lift = (event: TouchEvent) => {
    if (![...event.changedTouches].some(({ identifier }) => identifier === hand?.id)) return;
    if (hand!.mine && event.cancelable) event.preventDefault();
    end(event.timeStamp, event.type === "touchend");
  };
  // What a finger pulled by is not what it meant to press.
  const click = (event: MouseEvent) => {
    if (event.isTrusted && performance.now() - pulledAt < 120) { event.preventDefault(); event.stopPropagation(); }
  };

  const heard: [string, (event: never) => void, AddEventListenerOptions?][] = [
    ["pointerdown", point], ["pointermove", drag], ["pointerup", drop], ["pointercancel", drop],
    ["touchstart", start, { passive: true }], ["touchmove", move, { passive: false }], ["touchend", lift], ["touchcancel", lift], ["click", click, { capture: true }],
  ];
  for (const [name, hear, how] of heard) sheet.addEventListener(name, hear as unknown as EventListener, how);
  return () => { for (const [name, hear, how] of heard) sheet.removeEventListener(name, hear as unknown as EventListener, how); };
}
