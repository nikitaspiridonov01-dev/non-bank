import { type CSSProperties, useEffect, useRef } from "react";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { useWallets } from "../lib/chain.ts";
import { fullDate } from "../lib/format.ts";
import { AT_BEAM, type Arc, type Room, TALL, WIDE, arc, cloudAt, cloudWay, drop, glide, goal, leaves, spot } from "../lib/walk.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { CLOUDS } from "../ui/Sky.tsx";
import "./walk.css";

// What makes the first page more than cards under one another, in a file
// that comes once the app stands: the sky behind them that moves more
// slowly than they do, the user's cat that comes along with whoever scrolls,
// and the ground at the very end.

/** Whoever asked their phone for less movement has the page without it. */
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Clouds behind the page: where from the left and from the top, in hundredths of the screen, how wide, and which part of the page's speed they have: the farther a cloud, the smaller and the slower. */
const PUFFS: readonly [x: number, y: number, wide: number, slow: number][] = [
  [74, 58, 90, 0.3], [-6, 84, 72, 0.22], [38, 108, 48, 0.14], [8, 132, 96, 0.3], [66, 150, 60, 0.18], [30, 186, 84, 0.26],
];
/** Where the stars are, in hundredths of the screen. They are too far to move at all. */
const STARS: readonly [x: number, y: number][] = [[4, 47], [93, 52], [52, 57], [18, 66], [97, 71], [2, 78], [60, 83], [34, 91], [88, 95], [11, 97]];

/** What is behind the page over all of its height: clouds, and between them stars by night. */
export function Air() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = box.current!.parentElement!.nextElementSibling!;
    const clouds = box.current!.querySelectorAll<SVGElement>(".cloud");
    const at = (y: number) => `translateY(${y.toFixed(1)}px)`;
    const drift = () => PUFFS.forEach(([, y, , slow], i) => { clouds[i]!.style.transform = at(cloudAt(y / 100, slow, page.scrollTop, page.clientHeight)); });
    drift();
    if (calm) return;
    // Chrome sorts the whole page into layers anew for everything that a page moves on it by itself, on every frame. Told the way of
    // the clouds once, it moves them on its own. An iPhone is not that hard to please, and has only learned this with iOS 26.
    if ("ScrollTimeline" in window && !("GestureEvent" in window)) {
      const timeline = new ScrollTimeline({ source: page, axis: "block" });
      let ways: Animation[] = [];
      const lay = () => {
        const [tall, most] = [page.clientHeight, page.scrollHeight - page.clientHeight];
        for (const way of ways) way.cancel();
        ways = most <= 0 ? [] : PUFFS.map(([, y, , slow], i) => clouds[i]!.animate(cloudWay(y / 100, slow, tall, most).map(({ offset, y }) => ({ offset, transform: at(y) })), { timeline, fill: "both" }));
      };
      const sized = new ResizeObserver(lay);
      for (const one of [page, page.querySelector(".hero")!, page.querySelector(".home-page")!]) sized.observe(one);
      return () => sized.disconnect();
    }
    page.addEventListener("scroll", drift, { passive: true });
    return () => page.removeEventListener("scroll", drift);
  }, []);
  return (
    <div ref={box} className="sky air" aria-hidden="true">
      {STARS.map(([x, y], i) => <i key={i} style={{ "--x": x, "--y": y, animationDelay: `${i * -0.9}s` } as CSSProperties} />)}
      {PUFFS.map(([x, , wide], i) => (
        <svg key={i} className="cloud" viewBox={i % 2 === 0 ? "0 0 15 3" : "0 0 12 3"} width={wide} style={{ left: `${x}%` }}><path d={CLOUDS[(i + 1) % 2]} /></svg>
      ))}
    </div>
  );
}

const earliest = (all: readonly { date: number }[]) => all.reduce((least, { date }) => Math.min(least, date), Infinity);

/** The end of the page is the ground, and on it a sign with the day of the very first thing there is. */
export function End() {
  const { feed } = useWallets();
  const first = useApp(({ expenses, splits }) => earliest([...expenses, ...splits]));
  const since = Math.min(first, earliest(feed.items));
  // Nothing yet, or only what is still to come.
  if (since * 1000 > Date.now()) return null;
  return (
    <div className="home-end garden">
      <p className="home-sign"><span>{t.home.began}</span><b>{fullDate(since)}</b></p>
      <i className="hero-ground" />
    </div>
  );
}

/**
 * The user's own cat goes along as the page is scrolled: from under the
 * seesaw it hops onto the first card, and on from card to card. When the
 * page rushes by, it falls through the air beside it, or a balloon takes it
 * up. A tap on it pets it, and that is all: the page stays where it is.
 */
export function Walk({ me }: { me: string }) {
  const [cat, air] = [useRef<HTMLButtonElement>(null), useRef<HTMLDivElement>(null)];
  useEffect(() => (calm ? undefined : walk(cat.current!, air.current!)), []);
  if (calm) return null;
  return (
    <>
      <div ref={air} className="walk-air" aria-hidden="true">
        <span className="walk-flight">
          <span className="walk-wind"><i /><i /><i /><i /><i /></span>
          {/* The balloon that takes it up, on a string: the one of the icon, which the app opens with (index.html). */}
          <svg className="walk-balloon" width="48" height="84" viewBox="0 0 8 14" shapeRendering="crispEdges">
            <path fill="#f69d5f" d="M2 0h4v1h-4zM1 1h6v1h-6zM0 2h8v3h-8zM1 5h6v1h-6zM2 6h4v1h-4zM3 7h2v1h-2z" />
            <path fill="#ffc2a1" d="M2 1h1v1h-1zM1 2h1v1h-1z" />
            <path fill="var(--on-field-2)" d="M3.6 8h.7v2h-.7zM4.3 10h.7v2h-.7zM3.6 12h.7v2h-.7z" />
          </svg>
          <Cat id={me} size={WIDE} />
        </span>
      </div>
      <button ref={cat} type="button" className="walk-cat" aria-label={t.home.pet}>
        <span className="walk-lift">
          <span className="walk-dust"><i /><i /><i /><i /><i /><i /></span>
          <span className="walk-body"><span className="walk-turn"><Cat id={me} size={WIDE} /></span></span>
          <span className="seesaw-sleep" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>
        </span>
        <span className="walk-hearts" aria-hidden="true">
          {[0, 1, 2].map((heart) => (
            <svg key={heart} width="21" height="18" viewBox="0 0 7 6" shapeRendering="crispEdges">
              <path fill="#ee5c8d" d="M1 0h2v1h1v-1h2v1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-2h1z" />
              <path fill="#ffc4d6" d="M1 1h1v1h-1z" />
            </svg>
          ))}
        </span>
      </button>
    </>
  );
}

/**
 * What has an upper edge to stand on: the cards of the page, and the row of
 * groups in place of the list of friends right under it, over which there is
 * no room. Not while something is looked for: what is found is all there is
 * to see then.
 */
const BLOCKS = ".home-page > .section > :is(.group-tiles, .list:not(.group-tiles + .list), .month), .home-page .feed:not(.searching) .day-group > .list";
/** Pixels a millisecond. Scrolled faster than the first, the page is gone from under the cat: it falls, or a balloon takes it up. Slower than the second, it looks for a ledge again. */
const [FAST, SLOW] = [1.7, 0.75];
/** The speed of the page is that of about this long, however often a phone tells where the page is. */
const LATELY_MS = 33;
/** With no news of the page for this long it stands still. */
const STILL_MS = 110;
/** What has only just begun to fly goes on for a moment, whatever the page does. */
const ALOFT_MS = 260;
/** It gathers itself before it jumps, and comes to rest after it has landed. */
const [CROUCH_MS, LAND_MS] = [70, 200];
/** What stands in a card feels the landing from this far, in pixels: the farther, the less. */
const WAVE = 240;
/** It lies down at the end of the page when nothing happens for a while. */
const SLEEPY_MS = 1400;
/** Up a thing slows down, and down it gets faster, by the square of the time. */
const [RISING, FALLING] = ["cubic-bezier(0.333, 0.667, 0.667, 1)", "cubic-bezier(0.333, 0, 0.667, 0.333)"];

type State =
  /** Under the seesaw, where the page draws it itself. */
  | { is: "beam" }
  /** On the upper edge of a card, or on the ground. `x` is its left side, `y` its feet, both on the page. */
  | { is: "sits"; on: HTMLElement; x: number; y: number }
  | { is: "hops" }
  /** In the air, in one place of the screen, while the page rushes by: `y` is from the top of the screen. It leaves the screen when the page has stopped with nothing on it to stand on. */
  | { is: "flies"; way: "down" | "up"; x: number; y: number; since: number; off: boolean }
  /** Out of sight. */
  | { is: "away" };

/** Lets the cat walk the page, until what it gives back is called. */
function walk(cat: HTMLElement, air: HTMLElement): () => void {
  const page = cat.closest<HTMLElement>(".scroll")!;
  const hero = page.querySelector<HTMLElement>(".hero")!;
  const part = (name: string, of: HTMLElement = cat) => of.querySelector<HTMLElement>(`.walk-${name}`)!;
  const [lift, body, turn, dust, hearts, flight, balloon] = [part("lift"), part("body"), part("turn"), part("dust"), part("hearts"), part("flight", air), part("balloon", air)];
  let state: State = { is: "beam" };
  let [speed, before, then, pulled] = [0, page.scrollTop, 0, false];
  let [still, sleepy, frame] = [0, 0, 0];
  /** How much Telegram's buttons take at the top, and where the page draws the cat under the seesaw: at the lower edge of the hero, in the middle. */
  let [taken, beam] = [0, { x: 0, y: 0 }];

  const be = (next: State) => {
    state = next;
    cat.dataset.is = next.is;
    air.dataset.is = next.is === "flies" ? next.way : "";
    page.toggleAttribute("data-out", next.is !== "beam");
    clearTimeout(sleepy);
    sleep(false);
  };
  const sleep = (on: boolean) => {
    cat.toggleAttribute("data-asleep", on);
    turn.firstElementChild!.classList.toggle("asleep", on);
  };
  const put = (x: number, y: number) => { cat.style.left = `${x}px`; cat.style.top = `${y - TALL}px`; };

  const view = (top = page.scrollTop) => ({ top, tall: page.clientHeight, taken });
  /** The last place the page can be scrolled to. */
  const last = () => page.scrollHeight - page.clientHeight;
  const ground = () => page.querySelector<HTMLElement>(".home-end > .hero-ground");
  /** Whether the seesaw is in sight with the page there: its cat, and some room over it. */
  const holds = (top: number) => beam.y - top > taken + AT_BEAM + 40;

  // What is measured on the screen, in the page's own pixels: a page can be drawn smaller than it is laid out.
  const measure = () => {
    const box = page.getBoundingClientRect();
    const drawn = box.width / page.offsetWidth || 1;
    return { x: (px: number) => (px - box.left) / drawn, y: (px: number) => (px - box.top) / drawn + page.scrollTop };
  };
  const edge = (node: HTMLElement) => measure().y(node.getBoundingClientRect().top);
  const words = document.createRange();
  /** The room over a ledge: between its title and the button at the other end, or next to the name of a day. */
  const room = (node: HTMLElement): Room => {
    const { x } = measure();
    const box = node.getBoundingClientRect();
    const [left, wide, head] = [x(box.left), x(box.right) - x(box.left), node.previousElementSibling];
    // On the ground right next to the sign.
    if (node === ground()) {
      const from = x(head!.getBoundingClientRect().right) + 14;
      return { from, to: from + WIDE };
    }
    // Nothing stands over it: what ends there is the card before, with an amount on its right.
    if (!head) return { from: left + wide * 0.42, to: left + wide * 0.78 };
    let [from, to] = [left + 14, left + wide * 0.84];
    for (const one of head.children.length > 0 ? head.children : [head]) {
      words.selectNodeContents(one);
      const said = words.getBoundingClientRect();
      if (x(said.left) < left + wide / 2) from = Math.max(from, x(said.right) + 10);
      else to = Math.min(to, x(said.left) - 10);
    }
    return { from, to };
  };

  /** The beam gives way a little and comes back. Two such movements of one thing are more than a browser can leave to the screen: the one before is over. */
  let swings: Animation | undefined;
  const swing = (by: number) => {
    swings?.cancel();
    swings = hero.querySelector(".seesaw-beam")?.animate([0, by, -0.62 * by, 0.34 * by, -0.14 * by, 0].map((deg) => ({ rotate: `${deg}deg` })), { duration: 1100, easing: "ease-in-out" });
  };
  /**
   * Several things hop for `ms` each, one after another: `high` pixels up,
   * `wait` ms after the first. They set off and arrive all at once, and
   * only stand still in between: with every beginning and every end a
   * browser sorts the whole page into layers anew.
   */
  const hopping = (all: { one: Element; high: number; wait: number }[], ms: number) => {
    const total = ms + Math.max(0, ...all.map(({ wait }) => wait));
    for (const { one, high, wait } of all) {
      const at = (y: number, when: number, easing = "linear") => ({ ...(one instanceof SVGElement ? { transform: `translateY(${y}px)` } : { translate: `0 ${y}px` }), offset: when / total, easing });
      one.animate([at(0, 0), at(0, wait, RISING), at(-high, wait + ms / 2, FALLING), at(0, wait + ms), at(0, total)], total);
    }
  };
  /** Everyone on the seesaw hops, one after another. */
  const cheer = (high: number) => hopping([...hero.querySelectorAll(".seesaw-seat > .cat, .seesaw-me > .cat")].map((one, i) => ({ one, high, wait: i * 45 })), 320);

  /** What stands in a card near by feels it when the cat lands on it: the pictures of its rows, whoever is in a group, or the bars of the month, one after another from there. */
  const wave = (on: HTMLElement) => {
    const from = cat.getBoundingClientRect();
    hopping([...on.querySelectorAll(".avatar, .tile, .group-tile .cat, .days-bars b")].flatMap((one) => {
      const box = one.getBoundingClientRect();
      const far = Math.hypot(box.left - from.left, box.top - from.bottom);
      return far < WAVE ? [{ one, high: Number((5 * (1 - far / WAVE)).toFixed(1)), wait: far * 0.8 }] : [];
    }), 240);
  };

  const land = (on: HTMLElement | "beam", x: number) => {
    haptic.select();
    if (on === "beam") {
      be({ is: "beam" });
      swing(3.2);
      cheer(8);
      return;
    }
    // Where the edge is by now: something over it may have come or gone meanwhile.
    const y = edge(on);
    put(x, y);
    be({ is: "sits", on, x, y });
    // The card gives under it, and it with the card. A day with a great many expenses is too heavy for that.
    const dip = [{ translate: "0 0" }, { translate: "0 4px" }, { translate: "0 -1px" }, { translate: "0 0" }];
    if (on !== ground() && on.offsetHeight < page.clientHeight) {
      for (const one of [on, cat]) one.animate(dip, { duration: 260, easing: "ease-out" });
      wave(on);
    }
    [...dust.children].forEach((speck, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      speck.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${side * (16 + i * 5)}px, ${-4 - (i % 3) * 5}px)`, opacity: 0 }], { duration: 340, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" });
    });
    if (on === ground()) sleepy = window.setTimeout(() => sleep(true), SLEEPY_MS);
    look();
  };

  let pressed: Animation | undefined;
  /** From there to a card, to the ground or to its place under the seesaw. */
  const hop = (on: HTMLElement | "beam", from: { x: number; y: number }, falling = false) => {
    const end = on === "beam" ? beam : { x: spot(room(on), from.x, Math.random()), y: edge(on) };
    const way: Arc = falling && end.y > from.y ? drop(from.y, end.y) : arc(from.y, end.y);
    // Under the beam it is larger: it grows or shrinks on the way.
    const large = (yes: boolean) => (yes ? AT_BEAM / WIDE : 1);
    const [size, grown] = [large(state.is === "beam"), large(on === "beam")];
    const wait = falling ? 0 : CROUCH_MS;
    if (state.is === "beam") swing(2.6);
    be({ is: "hops" });
    const mine = state;
    put(end.x, end.y);
    turn.style.transform = end.x < from.x && on !== "beam" ? "scaleX(-1)" : "";
    lift.style.transform = `scale(${grown})`;
    const at = (y: number, scale: number) => `translateY(${y - end.y}px) scale(${scale})`;
    const how = { duration: way.ms, delay: wait, fill: "backwards" } as const;
    const goes = cat.animate([{ transform: `translateX(${from.x - end.x}px)` }, { transform: "none" }], how);
    lift.animate([
      { transform: at(from.y, size), easing: RISING },
      { transform: at(way.peak, size + (grown - size) * way.rise), offset: way.rise, easing: FALLING },
      { transform: at(end.y, grown) },
    ], how);
    // It gathers itself, stretches out on the way and is pressed flat for a moment where it lands.
    const all = wait + way.ms + LAND_MS;
    const pose = (ms: number, wide: number, tall: number) => ({ transform: `scale(${wide}, ${tall})`, offset: ms / all, easing: "ease-out" });
    pressed?.cancel();
    pressed = body.animate([
      { transform: "none" }, ...(wait > 0 ? [pose(wait, 1.16, 0.78)] : []), pose(wait + way.ms * 0.18, 0.88, 1.14), pose(wait + way.ms * 0.9, 0.93, 1.09),
      pose(wait + way.ms + 40, 1.24, 0.7), pose(wait + way.ms + 120, 0.95, 1.06), { transform: "none" },
    ], { duration: all });
    // A long way is worth turning over once.
    const round = end.x < from.x ? "-360deg" : "360deg";
    if (Math.abs(end.y - from.y) > 230) turn.animate([{ rotate: "0deg", easing: "ease-in-out" }, { rotate: round, offset: 0.86 }, { rotate: round }], how);
    goes.finished.then(() => { if (state === mine) land(on, end.x); }, () => {});
  };

  const fly = (way: "down" | "up", x: number, y: number) => {
    let was = performance.now();
    be({ is: "flies", way, x, y, since: was, off: false });
    const mine = state as State & { is: "flies" };
    const step = (now: number) => {
      // The page stands still, and has nothing more to say.
      if (speed === 0 && !mine.off) look();
      if (state !== mine) return;
      const tall = page.clientHeight;
      const to = mine.off ? (way === "down" ? tall + 160 : -100) : tall * (way === "down" ? 0.38 : 0.44);
      mine.y += (to - mine.y) * (1 - Math.exp(-Math.min(now - was, 60) / (mine.off ? 260 : 170)));
      was = now;
      const lean = way === "down" ? Math.sin(now / 95) * 9 : Math.sin(now / 330) * 7;
      flight.style.transform = `translate(${mine.x}px, ${mine.y - TALL}px) rotate(${lean.toFixed(1)}deg)`;
      if (mine.off && Math.abs(to - mine.y) < 40) return be({ is: "away" });
      frame = requestAnimationFrame(step);
    };
    cancelAnimationFrame(frame);
    step(was);
  };
  /** The balloon goes on by itself, up and out of sight. */
  const letGo = () => {
    air.dataset.is = "loose";
    balloon.animate([{ transform: "none" }, { transform: `translate(24px, ${-page.clientHeight}px)` }], { duration: 1500, easing: "cubic-bezier(0.4, 0, 0.8, 0.6)" })
      .finished.then(() => { if (air.dataset.is === "loose") air.dataset.is = ""; }, () => {});
  };

  /** What the page is like at this moment, and what the cat does about it. */
  const look = () => {
    if (state.is === "hops") return;
    const { top, tall } = view();
    /** Where the page is going to stop, not much farther than what is seen of it now. */
    const stops = Math.max(0, Math.min(last(), top + Math.max(-tall * 0.3, Math.min(tall * 0.3, glide(speed)))));
    /** The card to go for: seen when the page has stopped, or else now. */
    const next = (way: "down" | "up", besides?: HTMLElement) => {
      const all = [...page.querySelectorAll<HTMLElement>(BLOCKS)].filter((node) => node !== besides);
      const tops = all.map(edge);
      const at = goal(tops, view(stops), way);
      return all[at < 0 ? goal(tops, view(top), way) : at] ?? null;
    };
    // Nothing left to scroll: the cat goes and lies down on the ground.
    const over = !holds(top) && top > last() - 6 ? ground() : null;

    if (state.is === "beam") {
      if (beam.y - top > taken + AT_BEAM * 0.9) return;
      if (speed > FAST) return fly("down", beam.x, Math.max(0, beam.y - top));
      const to = over ?? next("down");
      if (to) hop(to, { x: beam.x, y: Math.max(beam.y, top) });
      else be({ is: "away" });
    } else if (state.is === "sits") {
      const { on, x, y } = state;
      const from = { x, y };
      const down = on === ground();
      if (!down && !on.matches(BLOCKS)) { be({ is: "away" }); return look(); }
      if (down ? top > last() - 70 : !over && !holds(top) && !leaves(y, view(top))) return;
      if (over && !down) return hop(over, from);
      const go = down || holds(top) ? "up" : leaves(y, view(top))!;
      if (Math.abs(speed) > FAST && speed > 0 === (go === "down")) return fly(go, x, y - top);
      if (holds(top)) return hop("beam", from);
      const to = next(go, on);
      if (to) hop(to, from);
      // It rides out of sight on the card it is on.
      else if (y - top < -8 || y - top > tall + TALL) be({ is: "away" });
    } else if (state.is === "flies") {
      // On its way with the page, or only just taken up.
      if ((state.way === "down" ? speed > SLOW : speed < -SLOW) || performance.now() - state.since < ALOFT_MS) return;
      const { way, x, y } = state;
      const to = holds(stops) && holds(top) ? "beam" : over ?? next("down");
      if (!to) { if (speed === 0) state.off = true; return; }
      hop(to, { x, y: top + y }, true);
      if (way === "up") letGo();
    } else {
      // Once there is something to stand on, it drops in from above.
      if (Math.abs(speed) > SLOW) return;
      const to = holds(top) ? "beam" : over ?? next("down");
      if (to) hop(to, { x: page.clientWidth * (0.4 + 0.3 * Math.random()), y: top }, true);
    }
  };

  const scrolled = () => {
    const [now, top] = [performance.now(), page.scrollTop];
    const passed = now - then;
    if (passed < 3) return;
    if (passed > STILL_MS) {
      // It has only begun to move: whoever sits on the seesaw feels it.
      if (state.is === "beam") swing(top > before ? 1.8 : -1.8);
      speed = 0;
    } else speed += ((top - before) / passed - speed) * (1 - Math.exp(-passed / LATELY_MS));
    [before, then] = [top, now];
    // Pulled down at its top, as an iPhone lets any page be.
    if (top < -36 && !pulled) { haptic.select(); cheer(14); }
    pulled = top < -36 || (pulled && top < 0);
    look();
    clearTimeout(still);
    still = window.setTimeout(() => { speed = 0; look(); }, STILL_MS);
  };
  // Something has come or gone over the card it sits on, or the card itself has; or the screen is another one.
  const moved = new ResizeObserver(() => {
    taken = parseFloat(getComputedStyle(hero).paddingTop) || 0;
    beam = { x: (page.clientWidth - WIDE) / 2, y: hero.offsetTop + hero.offsetHeight };
    if (state.is !== "sits") return;
    if (state.on.isConnected) {
      state.y = edge(state.on);
      put(state.x, state.y);
    }
    look();
  });
  /** How often it was petted. */
  let pets = 0;
  /** It hops where it sits, every third time right over, and a heart comes up from it. Asleep, it wakes up for that. */
  const petted = () => {
    if (state.is !== "sits") return;
    haptic.tap();
    clearTimeout(sleepy);
    sleep(false);
    if (state.on === ground()) sleepy = window.setTimeout(() => sleep(true), SLEEPY_MS * 2);
    const heart = hearts.children[pets % hearts.children.length]!;
    const aside = pets % 2 === 0 ? 1 : -1;
    const at = (y: number, x: number, scale: number) => `translate(${x * aside}px, ${y}px) scale(${scale})`;
    heart.animate([
      { transform: at(6, 0, 0.4), opacity: 0 }, { transform: at(-10, 5, 1), opacity: 1, offset: 0.22 }, { transform: at(-26, 1, 1), opacity: 1, offset: 0.68 }, { transform: at(-38, 6, 1), opacity: 0 },
    ], { duration: 1100, easing: "ease-out" });
    pets += 1;
    // Still in the air, or only just landed: the heart will do.
    if (pressed?.playState === "running") return;
    const ms = 560;
    pressed = body.animate([
      { transform: "none", easing: "ease-out" }, { transform: "scale(1.16, 0.78)", offset: 0.14, easing: RISING }, { transform: "translateY(-26px) scale(0.92, 1.1)", offset: 0.45, easing: FALLING },
      { transform: "scale(1.2, 0.74)", offset: 0.76, easing: "ease-out" }, { transform: "scale(0.96, 1.05)", offset: 0.9, easing: "ease-out" }, { transform: "none" },
    ], ms);
    if (pets % 3 === 0) turn.animate([{ rotate: "0deg" }, { rotate: "0deg", offset: 0.14, easing: "ease-in-out" }, { rotate: "360deg", offset: 0.74 }, { rotate: "360deg" }], ms);
  };

  be(state);
  page.addEventListener("scroll", scrolled, { passive: true });
  cat.addEventListener("click", petted);
  for (const node of [page, hero, page.querySelector(".home-page")!]) moved.observe(node);
  return () => {
    page.removeEventListener("scroll", scrolled);
    cat.removeEventListener("click", petted);
    page.removeAttribute("data-out");
    moved.disconnect();
    clearTimeout(still);
    clearTimeout(sleepy);
    cancelAnimationFrame(frame);
  };
}
