// Where a screen of the pile stands, and how it gets there. A script that
// moves a screen writes its place frame after frame: while the page is
// busy drawing what comes, the screen stands still, and then it jumps.
// What starts here is handed to the browser whole and goes on evenly,
// whatever the page is doing meanwhile. Only under a finger is a screen
// put from place to place by hand.

import { flushSync } from "react-dom";
import { ASIDE, THROWN_EASING, dim, thrownMs } from "../lib/swipe.ts";
import type { Pulling } from "./pull.ts";

/**
 * The spring that what a finger has let go of comes to rest with
 * (`spring.slide`), as a curve: it is nowhere more than a sixtieth of the
 * way off.
 *
 * `fill`: until it has begun, what moves stands where it comes from. A
 * browser that hands it on counts from the moment it was taken over, a
 * little after the frame it was asked for in, and for that one frame all of
 * it would be where it goes: seen there, or taken from there by a finger.
 */
export const SLIDE = { duration: 360, easing: "cubic-bezier(0.25, 0.25, 0.15, 1)", fill: "backwards" } as const;
/** The same for what a finger has let go of, with as long as it takes from there: see `thrownMs`. */
const timed = (thrown: number | undefined) => (thrown === undefined ? SLIDE : { ...SLIDE, duration: thrown, easing: THROWN_EASING });
/** A browser that never says that a movement is over, or has not even begun it: what moved is where it went to by then. */
const LATE_MS = 600;
/**
 * When what moves together is where it goes. The things themselves stand
 * there from the start, and it is only their movement that shows them
 * elsewhere: one that is this late is given up, or a screen would be seen
 * halfway aside for as long as the browser is busy.
 */
export function over(moving: readonly [Animation, ...Animation[]], ms: number): Promise<void> {
  return new Promise((there) => {
    const late = setTimeout(() => { for (const one of moving) one.cancel(); there(); }, ms + LATE_MS);
    const done = () => { clearTimeout(late); there(); };
    moving[0].finished.then(done, done);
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
  /** Where it stands under the next one: a finger that pulls that one aside brings it in from there. */
  #covered: number;
  /** How clear its `shade` is, from where it stands. */
  readonly #look: (at: number, covered: number) => number;
  /** Where it stood when a finger took it, as long as that finger has it. */
  held: number | null = null;

  constructor(at: number, look: (at: number, covered: number) => number = dim) {
    this.#at = at;
    this.#covered = at < 0 ? at : -ASIDE;
    this.#look = look;
  }

  /** The screen itself, once it is on the page, and what of it is less or more clear while it stands aside: something dark over it, or all of it. */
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
    this.#shade.style.opacity = String(this.#look(at, this.#covered));
  }

  /** Waits there from now on, under what has come over it: nobody sees it before that is pulled aside. */
  rest(at: number): void {
    this.#covered = at;
    this.put(at);
  }

  /**
   * A finger takes it where it is seen right now, also halfway to somewhere: it doesn't jump under it. Until it is let go and in place
   * again it lies higher than what is `under` it, and says so (`data-pulled`): it throws a shadow there, but none on what goes beside it.
   */
  grab(under: Place): void {
    this.held = this.#seen();
    this.put(this.held);
    this.#screen?.toggleAttribute("data-pulled", under.#covered > -OUT);
  }
  /** The finger has let go of it, and it goes back to its place. */
  async settle(thrown: number): Promise<void> {
    await this.go(0, thrown);
    if (this.held === null) this.#screen?.toggleAttribute("data-pulled", false);
  }

  /** What is over it is that far aside, of 1. */
  uncover(by: number): void {
    this.put(this.#covered * (1 - by));
  }

  /** Back under what is over it, and with nothing over it any more. */
  cover(thrown?: number): Promise<void> { return this.go(this.#covered, thrown); }

  /** Goes there from where it is seen now, and says when it is there. A finger that let go of it says in how many milliseconds: see `thrownMs`. */
  go(to: number, thrown?: number): Promise<void> {
    if (to < 0) this.#covered = to;
    // On its way there already: a screen that was let go is, before anybody has asked whether it may leave.
    if (this.#at === to && this.#moving[0]?.playState === "running") return this.#going;
    const [screen, shade, from] = [this.#screen, this.#shade, this.#seen()];
    this.put(to);
    if (!screen || !shade || calm.matches || Math.abs(from - to) < 0.1) return Promise.resolve();
    const how = timed(thrown);
    until = performance.now() + how.duration;
    const [seen, comes] = [this.#look(from, this.#covered), this.#look(to, this.#covered)];
    const moving = [
      screen.animate([{ transform: `translateX(${from}%)` }, { transform: `translateX(${to}%)` }], how),
      shade.animate([{ opacity: seen }, { opacity: comes }], how),
    ] as const;
    this.#moving = [...moving];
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
 * What a finger does that pulls a screen to the right: it goes back like in
 * the phone's own apps. The screen follows the finger, and what is under it
 * comes back into place by as much. `start` hears of it first; `here` says
 * whether the screen is still the one in front, and `back` is the way back.
 */
export const pulledBack = (screen: Place, under: Place, { start, here, back }: { start?: () => void; here: () => boolean; back: () => void }): Pulling => {
  const aside = (by: number, width: number) => Math.min(OUT, (screen.held ?? 0) + (by / width) * OUT);
  return {
    start: () => { start?.(); screen.grab(under); },
    move: (by, width) => {
      const at = aside(by, width);
      screen.put(at);
      under.uncover(at / OUT);
    },
    end: (far, by, width, pace) => {
      const at = aside(by, width);
      const thrown = thrownMs(((far ? OUT - at : at) / OUT) * width, pace);
      screen.held = null;
      const stay = () => {
        if (!here()) return;
        void screen.settle(thrown);
        void under.cover(thrown);
      };
      if (!far) return stay();
      // It goes on in the moment the finger lets go: what is asked and drawn for it takes a while.
      void screen.go(OUT, thrown);
      void under.go(0, thrown);
      void underway().then(() => {
        if (!here()) return;
        flushSync(back);
        // Back is not always the way out: an expense with something typed asks first. Then the screen stays.
        stay();
      });
    },
  };
};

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
    const how = timed(thrown);
    this.#moving = this.#one.animate([{ transform: spot(...from) }, { transform: spot(x, y) }], how);
    return (this.#going = over([this.#moving], how.duration));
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
