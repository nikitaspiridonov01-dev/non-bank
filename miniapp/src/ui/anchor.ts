// What is read stays where it is while something comes in over it: a split
// a friend has added, what a wallet's network tells, a notice. Most
// browsers see to that themselves (`overflow-anchor`). An iPhone's doesn't:
// there every line jumps down under the eyes. For it this is done here.
//
// When a list has come to rest, the first thing seen in it is remembered,
// with the place it has among everything that is scrolled. Whenever that
// place turns out to be another one, the list is moved by as much, before
// anything of it is drawn.

import { RESTS_MS } from "./frame.ts";

/** Something in a list, how far from the list's beginning it stands, and where the list was scrolled to then. */
interface Mark { thing: HTMLElement; at: number; top: number }

/** How far from the beginning of what the list scrolls it stands, however it is moved on the screen meanwhile. Null when it isn't in the list any more. */
function standing(thing: HTMLElement, list: HTMLElement): number | null {
  let at = 0;
  let one: Element | null = thing;
  while (one instanceof HTMLElement && one !== list && list.contains(one)) {
    at += one.offsetTop;
    one = one.offsetParent;
  }
  if (!one || one === thing) return null;
  return one === list ? at : at - list.offsetTop;
}

/** The first thing under the upper edge of the list that moves with the others, and as small a one as there is. */
function first(list: HTMLElement): HTMLElement | null {
  const edge = list.getBoundingClientRect().top;
  const within = (parent: Element): HTMLElement | null => {
    for (const child of parent.children) {
      if (!(child instanceof HTMLElement)) continue;
      const { top, bottom } = child.getBoundingClientRect();
      if (bottom <= edge || bottom === top) continue;
      // What is held to the edge, or lies over the rest, says nothing about where the rest is.
      if (!["static", "relative"].includes(getComputedStyle(child).position)) continue;
      return top >= edge ? child : within(child) ?? child;
    }
    return null;
  };
  return within(list);
}

class Kept {
  readonly #list: HTMLElement;
  readonly #sizes = new ResizeObserver(() => this.#hold());
  #mark: Mark | null = null;
  #resting = 0;

  constructor(list: HTMLElement) {
    this.#list = list;
    // Something new in it is watched as well. One that is watched already stays so.
    const watch = () => { for (const child of list.children) this.#sizes.observe(child); };
    new MutationObserver(() => { watch(); this.#hold(); }).observe(list, { childList: true });
    watch();
  }

  moved(): void {
    // By as much as it was moved here: it is where it was.
    if (this.#mark && Math.abs(this.#list.scrollTop - this.#mark.top) < 1) return;
    this.#mark = null;
    clearTimeout(this.#resting);
    this.#resting = window.setTimeout(() => this.#look(), RESTS_MS);
  }

  #look(): void {
    const top = this.#list.scrollTop;
    // At its very top a list shows what is new: nothing is held there.
    const thing = top > 0 ? first(this.#list) : null;
    const at = thing && standing(thing, this.#list);
    this.#mark = thing && at !== null ? { thing, at, top } : null;
  }

  #hold(): void {
    if (!this.#mark) return;
    const list = this.#list;
    const { thing, at: was, top } = this.#mark;
    const at = standing(thing, list);
    if (at === null) return this.#look();
    if (at === was) return;
    const now = list.scrollTop;
    // A list that has become too short for where it was has been moved by the browser already.
    const taken = now < top && now >= list.scrollHeight - list.clientHeight - 1;
    if (now > 0) list.scrollTop = (taken ? top : now) + at - was;
    this.#mark = { thing, at, top: list.scrollTop };
  }
}

if (!CSS.supports("overflow-anchor", "auto")) {
  const lists = new WeakMap<Element, Kept>();
  window.addEventListener("scroll", ({ target }) => {
    if (!(target instanceof HTMLElement) || !target.classList.contains("scroll")) return;
    let kept = lists.get(target);
    if (!kept) lists.set(target, (kept = new Kept(target)));
    kept.moved();
  }, { passive: true, capture: true });
}
