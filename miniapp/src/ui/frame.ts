// Keeps the frame of the app: how tall the app stands, how much of its
// bottom the keyboard covers and who is told about it, and the room the
// phone keeps for itself at the bottom. Why the app doesn't follow its
// window while something is typed is said in lib/frame.ts.

import { BAR, DWELL_MS, type Frame, LATE_MS, SETTLES_MS, SHORT, type Seen, blurred, focused, frameOf, kept, late, likelyKeys, reveal, rise, shorter, sized } from "../lib/frame.ts";
import { hideKeys, inTelegram, phone, room } from "../telegram.ts";

const root = document.documentElement;

/** The app on the page, once it is there. */
let place: HTMLElement | null = null;
/** The sheet or the screen that holds the field typed into. It alone is told about the keyboard: nothing else on the page is worked out anew for it. */
let host: HTMLElement | null = null;
let frame: Frame = frameOf({ wide: innerWidth, tall: innerHeight, told: room.tall() });
const listeners = new Set<() => void>();
const heard = (all: Set<() => void>) => (changed: () => void) => {
  all.add(changed);
  return () => { all.delete(changed); };
};
const listen = heard(listeners);

/**
 * The sheet that is typed into, or was until a moment ago, with its keyboard
 * still on its way out. Telegram paints with one colour all that the window
 * doesn't reach then: the place of the keyboard, seen at its round corners
 * and as it goes. That is to be of what stands right above it.
 */
let sheeted: Element | null = null;
const watching = new Set<() => void>();
function above(next: Element | null): void {
  if (next === sheeted) return;
  sheeted = next;
  for (const changed of watching) changed();
}
/**
 * While a keyboard goes the window is still low for a moment, and nothing is
 * typed that the phone would move the page for. The app is drawn whole then,
 * past the end of the window: a web view that has grown again shows it at
 * once, not only when the page has heard of its new size. See #root in
 * styles/base.css.
 */
const whole = (is: boolean) => void place?.parentElement?.toggleAttribute("data-whole", is);

/** The place of the app as it is right now. */
function look(): Seen {
  const box = place?.parentElement;
  if (!box) return { wide: innerWidth, tall: innerHeight, told: room.tall() };
  // Browsers that keep the window whole under a keyboard say it another way: the part of the page that is seen gets lower.
  // Telegram says it in its own words and makes the window itself lower; what its web view tells of the part that is seen is not asked.
  const view = inTelegram ? null : window.visualViewport;
  const hidden = view ? Math.max(0, Math.round(box.getBoundingClientRect().bottom - view.offsetTop - view.height)) : 0;
  return { wide: box.clientWidth, tall: box.clientHeight - hidden, told: room.tall() };
}

/** Whether the app is laid out for a short phone, and how wide the window was when that was last looked at. */
let low = frame.tall <= SHORT;
let lowWide = frame.wide;
let doubting = 0;
root.toggleAttribute("data-short", low);
/**
 * Lays the app out for a short phone or a tall one, by how tall it stands.
 * `first`: its place is seen for the first time, and is taken as it is.
 * See `shorter` for what waits.
 */
function judge(first = false): void {
  clearTimeout(doubting);
  const change = shorter(low, frame.tall, first || frame.wide !== lowWide);
  lowWide = frame.wide;
  if (change === "same") return;
  const lay = () => {
    low = frame.tall <= SHORT;
    root.toggleAttribute("data-short", low);
  };
  if (change === "now") return lay();
  doubting = window.setTimeout(() => {
    lay();
    for (const changed of listeners) changed();
  }, DWELL_MS);
}

/** The app stands as tall as its place is with no keyboard, whatever the window does while something is typed. */
function stand(first = false): void {
  judge(first);
  if (!place) return;
  place.style.height = `${frame.tall}px`;
  place.style.setProperty("--tall", `${frame.tall}px`);
}
stand();

function set(next: Frame): void {
  const before = frame;
  if ((Object.keys(next) as (keyof Frame)[]).every((key) => next[key] === before[key])) return;
  frame = next;
  if (next.tall !== before.tall || next.wide !== before.wide) stand();
  if (next.keys !== before.keys) {
    remember();
    raise();
  }
  for (const changed of listeners) changed();
}

function measure(): void {
  set(sized(frame, look(), performance.now()));
  inset();
}

// How tall the keyboard is: remembered from the last time it was seen, for a window of this width. An iPhone has two of them: with a bar of
// suggestions over the keys, and a lower one without it, for a field whose spelling isn't checked. Each is remembered by itself: a sheet that
// expected the other one stood in the wrong place until the keys were there.

const bare = (field: Element | null): boolean => phone === "ios" && field?.getAttribute("spellcheck") === "false";
const memory = (bare: boolean) => `nb.keys.${frame.wide}${bare ? ".bare" : ""}`;
/** The ones seen since the app was opened: a browser may keep nothing for the page. */
const met = new Map<string, number>();
function known(bare: boolean): number | null {
  try {
    const keys = met.get(memory(bare)) ?? Number(localStorage.getItem(memory(bare)));
    return keys >= 120 && keys <= 700 ? keys : null;
  } catch {
    return null;
  }
}
function remember(): void {
  if (!frame.typing || frame.guessed || frame.keys < 120) return;
  expected = true;
  const key = memory(bare(document.activeElement));
  met.set(key, frame.keys);
  try {
    localStorage.setItem(key, String(frame.keys));
  } catch { /* guessed again the next time */ }
}

/** The demo can be given a keyboard to expect, `?keys=300`: a browser on a computer has none. */
const asked = __DEMO__ ? Number(new URLSearchParams(location.search).get("keys")) || 0 : 0;
/** A phone is expected to bring its keyboard, until one fails to come: then it has keys of its own. */
let expected = true;
/**
 * A page inside another one, as the demo is where it is shown to somebody,
 * is told nothing of the keyboard: its own window stays as it is under it.
 * There the one that is expected counts as seen while something is typed.
 */
const untold = __DEMO__ && window.parent !== window;
function guess(field: HTMLElement): number {
  if (!expected) return 0;
  if (asked > 0) return asked;
  if (!phone) return 0;
  const low = bare(field);
  const seen = known(low);
  if (seen !== null) return seen;
  // Only the other of the two was seen: this one is as much lower, or taller, as the bar.
  const other = phone === "ios" ? known(!low) : null;
  if (other !== null) return other + (low ? -BAR : BAR);
  return Math.min(likelyKeys(Math.max(screen.width, screen.height), phone, low), Math.round(frame.tall * 0.6));
}

// The one that holds the field.

/** How much of the top Telegram's own buttons take: it says so on the page. */
function topInset(): number {
  const px = (name: string) => parseFloat(root.style.getPropertyValue(name)) || 0;
  return px("--tg-safe-area-inset-top") + px("--tg-content-safe-area-inset-top");
}

/**
 * Tells the one that holds the field how much the keyboard covers
 * (`--keyboard`), and has the field stand clear of it: a sheet rises
 * (`--lift`), a screen moves its list.
 */
function raise(): void {
  if (!host || still(host)) return;
  const { keys, tall } = frame;
  host.style.setProperty("--keyboard", `${keys}px`);
  const active = document.activeElement;
  const field = active instanceof HTMLElement && host.contains(active) ? active : null;
  if (host.classList.contains("sheet")) {
    // A tall one hangs from the top and makes room inside itself.
    if (host.classList.contains("tall")) return;
    // The sheet and its fields are counted as they are drawn, so whatever moves the sheet moves them alike.
    const from = host.getBoundingClientRect().top;
    const at = (one: HTMLElement) => ({ top: one.getBoundingClientRect().top - from, tall: one.offsetHeight });
    const fields = [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].filter((one) => isField(one) && !one.disabled);
    const pad = Math.max(0, (parseFloat(getComputedStyle(host).paddingBottom) || 0) - 14);
    host.style.setProperty("--lift", `${rise({ keys, tall, top: topInset(), sheet: host.offsetHeight, pad, field: field && at(field), fields: fields.map(at) })}px`);
    return;
  }
  const list = field?.closest<HTMLElement>(".scroll");
  // A field that finds things has been led to the top of its screen already, see `lead`.
  if (!field || !list || !place || finds(field)) return;
  const by = reveal({ keys, tall, field: { top: field.getBoundingClientRect().top - place.getBoundingClientRect().top, tall: field.offsetHeight } });
  if (by > 0) list.scrollTop += by;
}

/**
 * Brings a field that finds things to the top of its screen: what is found
 * is listed under it, and needs the room between it and the keyboard. The
 * list is there in a fifth of a second, well before Telegram looks where
 * the field is.
 */
function lead(field: HTMLElement): void {
  const list = field.closest<HTMLElement>(".scroll");
  if (!list || !place) return;
  const row = field.closest<HTMLElement>(".search, .filters") ?? field;
  const ceiling = Math.max(list.getBoundingClientRect().top, place.getBoundingClientRect().top + topInset());
  const by = Math.round(row.getBoundingClientRect().top - ceiling - 8);
  cancelAnimationFrame(gliding);
  if (Math.abs(by) <= 1) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    list.scrollTop += by;
    return;
  }
  const [from, started] = [list.scrollTop, performance.now()];
  const step = (now: number) => {
    const done = Math.min(1, (now - started) / 200);
    list.scrollTop = from + by * (1 - (1 - done) ** 3);
    if (done < 1) gliding = requestAnimationFrame(step);
  };
  gliding = requestAnimationFrame(step);
}
let gliding = 0;

function drop(from: HTMLElement): void {
  from.style.removeProperty("--keyboard");
  from.style.removeProperty("--lift");
}

/**
 * A screen on its way out or under another one, and a sheet that fades
 * where it stands, aren't moved any more, whatever the keyboard does
 * meanwhile: it leaves together with them.
 */
function still(holder: HTMLElement): boolean {
  return holder.closest("[inert]") !== null && (holder.classList.contains("typed-into") || !holder.classList.contains("sheet"));
}

/** The field in it is left: it comes down with the keyboard, or, if it isn't moved any more, forgets the keyboard once it is out of sight. */
function leave(from: HTMLElement): void {
  sizes.unobserve(from);
  if (!still(from)) return drop(from);
  window.setTimeout(() => { if (from !== host) drop(from); }, 700);
}

/** A sheet that gets taller or lower while something is typed into it finds its place anew. */
const sizes = new ResizeObserver(() => raise());

const TYPED = new Set(["text", "search", "email", "url", "tel", "password", "number"]);
function isField(node: unknown): node is HTMLElement {
  return node instanceof HTMLTextAreaElement || (node instanceof HTMLInputElement && TYPED.has(node.type))
    || (node instanceof HTMLElement && node.isContentEditable);
}

let waiting = 0;
let resting = 0;
let settling = 0;

// The page hears of a field before the phone asks where it is: what is done here is in place by then.
document.addEventListener("focusin", (event) => {
  const field = event.target;
  if (!isField(field)) return;
  clearTimeout(resting);
  const to = field.closest<HTMLElement>(".sheet, .layer");
  if (host && host !== to) leave(host);
  host = to;
  if (host) sizes.observe(host);
  above(to?.classList.contains("sheet") ? to : null);
  whole(false);
  if (!frame.typing) {
    clearTimeout(waiting);
    set(focused(frame, look(), guess(field)));
    if (frame.guessed && !untold) {
      waiting = window.setTimeout(() => {
        if (!frame.guessed) return;
        expected = false;
        set(late(frame));
      }, LATE_MS);
    }
  }
  raise();
  if (finds(field) && host && !host.classList.contains("sheet")) lead(field);
});

document.addEventListener("focusout", (event) => {
  if (isField(event.target)) rest();
});

/**
 * A field that is tapped is taken by the app, a moment before the phone
 * would do it. An iPhone moves the whole page to bring a field it takes
 * into the middle of what its keyboard leaves, one that is in sight as
 * well, and the app has to put the page back: from one field to the next
 * everything went up and came down again. Taken with the word that nothing
 * is to be moved, it stays where it stands. The rest of the tap is still
 * the phone's: it puts the caret where the finger is.
 */
function take(field: unknown): void {
  if (isField(field) && field !== document.activeElement) field.focus({ preventScroll: true });
}
document.addEventListener("mousedown", (event) => { if (event.button === 0) take(event.target); }, true);
// What stands beside a field, its picture and its words, is its label: a tap there takes the field too, but only once the finger is up.
document.addEventListener("click", (event) => {
  const at = event.target instanceof Element ? event.target.closest("label, button, a") : null;
  if (at instanceof HTMLLabelElement) take(at.control);
}, true);

/** Lets go of the field that is typed into, if `within` holds it, or, with `outside`, if it doesn't. The keyboard goes with it. */
export function letGo(within: HTMLElement | null, outside = false): void {
  const field = document.activeElement;
  if (within && isField(field) && within.contains(field) !== outside) field.blur();
  // A sheet is on its way out, and is gone well before the window has grown again: where its keyboard was the page is seen, unless it stood on another sheet.
  if (!outside && within?.contains(sheeted) && !document.querySelector(".sheet-frame:not([inert])")) above(null);
}

// A field taken off the page while it is typed into may leave without a word: whatever was tapped or pressed, a look
// right after it tells whether a field is still held.
for (const done of ["click", "keyup"]) {
  document.addEventListener(done, () => window.setTimeout(() => { if (frame.typing && !typing()) rest(); }, 0), true);
}

/** A moment after a field is left: unless another one is typed into by then, the keyboard is going. */
function rest(tries = 0): void {
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    // A finger that is still down comes first: what it presses must not move from under it. It isn't waited for longer than a second.
    if (pressing && tries < 20) return rest(tries + 1);
    if (isField(document.activeElement) || !frame.typing) return;
    gone();
  }, 50);
}

/** No field is typed into any more: what stood on the keyboard comes down with it. */
function gone(): void {
  clearTimeout(waiting);
  const from = host;
  host = null;
  if (from) leave(from);
  set(blurred(frame, performance.now()));
  inset();
  whole(true);
  clearTimeout(settling);
  // The window is whole again by now. If it isn't, it is the window itself that got lower.
  settling = window.setTimeout(() => {
    measure();
    home();
    if (frame.typing) return;
    whole(false);
    above(null);
  }, SETTLES_MS + 30);
}

/** Whether something is typed into right now. */
export const typing = (): boolean => isField(document.activeElement);

/** Puts the keyboard away. */
export function restKeys(): void {
  const field = document.activeElement;
  if (!isField(field)) return;
  field.blur();
  hideKeys();
}

/**
 * Puts the keyboard away and has what stood on it down in this very moment,
 * not a moment later: for what takes the keyboard's place itself and has to
 * be drawn there in the same frame.
 */
export function restKeysNow(): void {
  restKeys();
  clearTimeout(resting);
  if (frame.typing && !typing()) gone();
}

/**
 * While `change` is made and drawn, the sheet that holds `within` is at its
 * new place at once instead of sliding there. What changes how tall a sheet
 * is and where it stands in one go would be seen jumping otherwise: the
 * height is there at once, the place a moment later.
 */
export function atOnce(within: Element | null, change: () => void): void {
  const sheet = within?.closest<HTMLElement>(".sheet") ?? null;
  sheet?.setAttribute("data-swap", "");
  change();
  if (sheet) window.setTimeout(() => sheet.removeAttribute("data-swap"), 120);
}

// The window.

window.addEventListener("resize", measure);
window.visualViewport?.addEventListener("resize", measure);
room.listen(measure);

/** The app is on the page: from here on it stands as tall as its place is with no keyboard. */
export function stands(app: HTMLElement): () => void {
  place = app;
  const box = new ResizeObserver(measure);
  box.observe(app.parentElement!);
  if (!frame.typing) frame = { ...frame, ...look() };
  stand(true);
  for (const changed of listeners) changed();
  return () => {
    box.disconnect();
    if (place === app) place = null;
  };
}

// The room at the bottom that the phone keeps for itself. Telegram says there is none while the keyboard is up:
// taken at its word, every button at the bottom of every screen would move down and up again for each keyboard.

let bottom: number | null = null;
function inset(): void {
  const seen = room.bottom();
  if (seen === null) return;
  const busy = frame.typing || frame.keys > 0 || performance.now() - frame.left < SETTLES_MS;
  const next = kept(bottom ?? 0, seen, busy);
  if (next === bottom) return;
  bottom = next;
  root.style.setProperty("--safe-bottom", `${next}px`);
}
inset();

// Fingers.

let pressing = false;
let releasing = 0;
/** A finger is down and has moved: a list that scrolls now is scrolled by it. */
let dragged = false;
document.addEventListener("pointerdown", () => {
  clearTimeout(releasing);
  pressing = true;
  // A list on its way somewhere is the finger's from here on.
  cancelAnimationFrame(gliding);
}, true);
for (const up of ["pointerup", "pointercancel"]) {
  document.addEventListener(up, () => {
    clearTimeout(releasing);
    // What the finger pressed hears of it a moment after the finger is up.
    releasing = window.setTimeout(() => { pressing = false; }, 80);
  }, true);
}
/** A finger is on the screen, when the last one left it, and whether that one went anywhere: a tap doesn't. */
let touching = false;
let lifted = -Infinity;
let went = false;
let down = { x: 0, y: 0 };
/** How far a finger goes in a tap. */
const TAP_PX = 8;
/** The finger that is down moves a list whose keys are to go: they do once it is gone, see `scroll` below. */
let through = false;
document.addEventListener("touchstart", ({ touches: [first, second] }) => {
  touching = true;
  if (!first || second) return;
  down = { x: first.clientX, y: first.clientY };
  went = false;
}, { passive: true, capture: true });
document.addEventListener("touchmove", ({ touches: [first] }) => {
  dragged = true;
  if (first && Math.hypot(first.clientX - down.x, first.clientY - down.y) > TAP_PX) went = true;
}, { passive: true, capture: true });
for (const up of ["touchend", "touchcancel"]) {
  document.addEventListener(up, (event) => {
    dragged = false;
    if ((event as TouchEvent).touches.length > 0) return;
    touching = false;
    lifted = performance.now();
    if (through) restKeys();
    through = false;
  }, true);
}

/** How long after a finger is gone the page may still be on its way back by itself. */
const BOUNCE_MS = 1000;
let homing = 0;
/**
 * Neither the page nor the place of the app is ever scrolled by the app.
 * If the phone has left one of them moved, to bring a field into view, it
 * goes back. Never under a finger, and not while the phone itself is still
 * bringing the page to rest after one: pulled, the page of an iPhone gives
 * a little and springs back, and putting it back meanwhile is a fight with
 * the finger that shakes the whole screen. After a tap there is nothing to
 * wait for: what moved the page then was the phone, for a field.
 */
function home(): void {
  clearTimeout(homing);
  const wait = touching ? BOUNCE_MS : went ? lifted + BOUNCE_MS - performance.now() : 0;
  if (wait > 0) {
    homing = window.setTimeout(home, wait + 20);
    return;
  }
  if (scrollX !== 0 || scrollY !== 0) scrollTo(0, 0);
  const box = place?.parentElement;
  if (box && (box.scrollTop !== 0 || box.scrollLeft !== 0)) box.scrollTo(0, 0);
}

/** A field that looks things up in the list under it: `data-finds`. */
const finds = (node: unknown): boolean => node instanceof HTMLElement && node.matches("[data-finds]");

/** So long after it last moved, a list is at rest. */
export const RESTS_MS = 140;
let rolled = -Infinity;
/** No finger is on the screen, and no list is on its way: nothing would move under someone's eyes if something came in now. */
export const atRest = (): boolean => !touching && performance.now() - rolled > RESTS_MS;

/** A flick is over before the list has moved: for so long after it the list is still the finger's. */
const FLICK_MS = 150;
document.addEventListener("scroll", (event) => {
  if (event.target === document || event.target === place?.parentElement) return home();
  rolled = performance.now();
  // A list moved by a finger puts the keyboard of its search away, as the phone's own lists do. So does one that asks for it
  // (`data-rests-keys`), whatever is typed over it: it goes on under the keys, and is looked through with all of the screen.
  // But not under the finger: as the keys went the phone moved the page, and the list jerked in the hand. They go when it is up.
  const field = document.activeElement;
  if (event.target === field || !isField(field)) return;
  if (!finds(field) && !(event.target instanceof HTMLElement && event.target.closest("[data-rests-keys]"))) return;
  if (dragged) through = true;
  else if (went && performance.now() - lifted < FLICK_MS) restKeys();
}, true);

document.addEventListener("keydown", (event) => {
  // What was looked up is on the screen already: the key that ends the typing has only the keyboard to put away.
  if (event.key !== "Enter" || !finds(event.target)) return;
  event.preventDefault();
  restKeys();
});

/** Whether it is a sheet that stands on the keyboard. */
export const onSheet = { now: () => sheeted !== null, listen: heard(watching) };
/** How much of the bottom of the app the keyboard covers, and a way to hear when that changes. */
export const keyboard = { now: () => frame.keys, listen };
/** Whether the app is laid out for a short phone. */
export const short = { now: () => low, listen };
/** How tall the app stands, in pixels. */
export const standing = { now: () => frame.tall, listen };
