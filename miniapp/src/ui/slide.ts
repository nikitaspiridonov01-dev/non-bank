// Where a screen of the pile stands, and how it gets there. A script that
// moves a screen writes its place frame after frame: while the page is
// busy drawing what comes, the screen stands still, and then it jumps.
// What starts here is handed to the browser whole and goes on evenly,
// whatever the page is doing meanwhile. Only under a finger is a screen
// put from place to place by hand.

import { THROWN_EASING, dim } from "../lib/swipe.ts";

/** The spring that what a finger has let go of comes to rest with (`spring.slide`), as a curve: it is nowhere more than a sixtieth of the way off. */
const MS = 360;
const CURVE = "cubic-bezier(0.25, 0.25, 0.15, 1)";
/** A browser that never says that a movement is over: what moved is where it went to by then. */
const LATE_MS = 600;
/** When what moves is where it goes. */
export function over(moving: Animation, ms: number): Promise<void> {
  return new Promise((there) => {
    const late = setTimeout(there, ms + LATE_MS);
    const done = () => { clearTimeout(late); there(); };
    moving.finished.then(done, done);
  });
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** All of the screen's width: out of sight to the right. */
export const OUT = 100;

/** Until when a screen is on its way, by the page's clock. */
let until = 0;
/** Whether a screen slides right now: what can wait, waits. */
export const sliding = (): boolean => performance.now() < until;

const moved = (at: number) => (at === 0 ? "none" : `translateX(${at}%)`);

export class Place {
  #screen: HTMLElement | null = null;
  #shade: HTMLElement | null = null;
  #moving: Animation[] = [];
  #going: Promise<void> = Promise.resolve();
  /** Where the screen stands or is on its way to, in percent of its width: `OUT` is out of sight, 0 in place, less than that aside under the next one. */
  #at: number;

  constructor(at: number) {
    this.#at = at;
  }

  /** The screen itself, once it is on the page, and what darkens it while it stands aside. */
  hold(screen: HTMLElement, shade: HTMLElement): void {
    this.#screen = screen;
    this.#shade = shade;
    this.put(this.#at);
  }

  /** Stands there from now on. */
  put(at: number): void {
    for (const one of this.#moving.splice(0)) one.cancel();
    this.#at = at;
    if (!this.#screen || !this.#shade) return;
    this.#screen.style.transform = moved(at);
    this.#shade.style.opacity = String(dim(at));
  }

  /** Goes there from where it is seen now, and says when it is there. A finger that let go of it says in how many milliseconds: see `thrownMs`. */
  go(to: number, thrown?: number): Promise<void> {
    // On its way there already: a screen that was let go is, before anybody has asked whether it may leave.
    if (this.#at === to && this.#moving[0]?.playState === "running") return this.#going;
    const [screen, shade, from] = [this.#screen, this.#shade, this.#seen()];
    this.put(to);
    if (!screen || !shade || calm.matches || Math.abs(from - to) < 0.1) return Promise.resolve();
    const how = { duration: thrown ?? MS, easing: thrown === undefined ? CURVE : THROWN_EASING };
    until = performance.now() + how.duration;
    const moving = screen.animate([{ transform: `translateX(${from}%)` }, { transform: `translateX(${to}%)` }], how);
    this.#moving = [moving, shade.animate([{ opacity: dim(from) }, { opacity: dim(to) }], how)];
    return (this.#going = over(moving, how.duration));
  }

  /** Where the screen is right now, also halfway to somewhere. */
  #seen(): number {
    const screen = this.#screen;
    if (!screen || this.#moving[0]?.playState !== "running" || screen.offsetWidth === 0) return this.#at;
    return (new DOMMatrixReadOnly(getComputedStyle(screen).transform).m41 / screen.offsetWidth) * 100;
  }
}

/**
 * Something moved as a whole: a row of things one beside another, or what
 * comes from below over all there is. A finger puts it from place to place,
 * and the browser takes it from there. `x` is in pixels from its place, `y`
 * in percent of its own height under it.
 */
export class Strip {
  #one: HTMLElement | null = null;
  #x = 0;
  #y = 0;
  #moving: Animation | null = null;
  #going: Promise<void> = Promise.resolve();

  hold(one: HTMLElement): void {
    this.#one = one;
    this.put(this.#x, this.#y);
  }

  put(x: number, y = 0): void {
    this.#moving?.cancel();
    this.#moving = null;
    [this.#x, this.#y] = [x, y];
    if (this.#one) this.#one.style.transform = x === 0 && y === 0 ? "none" : spot(x, y);
  }

  /** A finger takes it where it is seen right now, also halfway to somewhere, and moves it sideways from there. */
  grab(): number {
    const [x] = this.#seen();
    this.put(x);
    return x;
  }

  /** Goes there and says when it is there. `thrown`: see `Place.go`. */
  go(x: number, thrown?: number, y = 0): Promise<void> {
    if (this.#x === x && this.#y === y && this.#moving?.playState === "running") return this.#going;
    const from = this.#seen();
    this.put(x, y);
    if (!this.#one || calm.matches || Math.hypot(from[0] - x, from[1] - y) < 0.5) return Promise.resolve();
    const how = { duration: thrown ?? MS, easing: thrown === undefined ? CURVE : THROWN_EASING };
    this.#moving = this.#one.animate([{ transform: spot(...from) }, { transform: spot(x, y) }], how);
    return (this.#going = over(this.#moving, how.duration));
  }

  #seen(): [x: number, y: number] {
    if (!this.#one || this.#moving?.playState !== "running") return [this.#x, this.#y];
    const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(this.#one).transform);
    return [m41, (m42 / Math.max(1, this.#one.offsetHeight)) * 100];
  }
}
const spot = (x: number, y: number) => `translate(${x}px, ${y}%)`;

/**
 * Once what has just changed is on the screen, and what moves is on its
 * way. What takes a while to draw waits for that: it is drawn while a
 * screen slides, not before it starts.
 */
export function underway(): Promise<void> {
  return new Promise((done) => {
    // A page nobody sees draws nothing: what waits for it goes on all the same.
    const late = setTimeout(done, 120);
    requestAnimationFrame(() => setTimeout(() => { clearTimeout(late); done(); }));
  });
}
