// Where a screen of the pile stands, and how it gets there. A script that
// moves a screen writes its place frame after frame: while the page is
// busy drawing what comes, the screen stands still, and then it jumps.
// What starts here is handed to the browser whole and goes on evenly,
// whatever the page is doing meanwhile. Only under a finger is a screen
// put from place to place by hand.

import { dim } from "../lib/swipe.ts";

/** The spring that what a finger has let go of comes to rest with (`spring.slide`), as a curve: it is nowhere more than a sixtieth of the way off. */
const MS = 360;
const CURVE = "cubic-bezier(0.25, 0.25, 0.15, 1)";
/** A browser that never says that a movement is over: the screen is where it went to by then. */
const OVER_MS = MS + 600;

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

  /** Goes there from where it is seen now, and says when it is there. */
  go(to: number): Promise<void> {
    const [screen, shade, from] = [this.#screen, this.#shade, this.#seen()];
    this.put(to);
    if (!screen || !shade || calm.matches || Math.abs(from - to) < 0.1) return Promise.resolve();
    until = performance.now() + MS;
    const how = { duration: MS, easing: CURVE };
    const moving = screen.animate([{ transform: `translateX(${from}%)` }, { transform: `translateX(${to}%)` }], how);
    this.#moving = [moving, shade.animate([{ opacity: dim(from) }, { opacity: dim(to) }], how)];
    return new Promise((there) => {
      const late = setTimeout(there, OVER_MS);
      const over = () => { clearTimeout(late); there(); };
      moving.finished.then(over, over);
    });
  }

  /** Where the screen is right now, also halfway to somewhere. */
  #seen(): number {
    const screen = this.#screen;
    if (!screen || this.#moving[0]?.playState !== "running" || screen.offsetWidth === 0) return this.#at;
    return (new DOMMatrixReadOnly(getComputedStyle(screen).transform).m41 / screen.offsetWidth) * 100;
  }
}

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
