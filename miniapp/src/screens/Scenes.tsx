import { pixelCat } from "@nonbank/core";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Room } from "../lib/bench.ts";
import type { Way } from "../lib/draft.ts";
import { ARM, CAT, GROUND, LEVEL, PAN, SCENES, STRINGS, type SceneCoin, TILT, WIDE, firstPlace, lean, lift } from "../lib/scenes.ts";
import { HELD_MS, KEY_SLOP, TURN_SLOP, along, downwards, held, pulledDown, remember, sideways, speed, turns } from "../lib/swipe.ts";
import { haptic } from "../telegram.ts";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { settle } from "../ui/kit.tsx";
import { take } from "../ui/pull.ts";
import { Sky } from "../ui/Sky.tsx";
import { Coin } from "./Bench.tsx";
import "./scenes.css";

/** How far a coin stands above the one under it, in squares. */
const STEP = 2;
const coinTop = (at: number) => GROUND - 3 - at * STEP;

/** Does it at the end of the touch whose pointer has just gone up. */
function atTouchEnd(act: () => void): void {
  const once = () => {
    clearTimeout(late);
    window.removeEventListener("touchend", once);
    act();
  };
  // Where no touch is told of, it isn't waited for.
  const late = setTimeout(once, 60);
  window.addEventListener("touchend", once);
}

const flight = { x: { type: "spring", stiffness: 240, damping: 24 }, y: { type: "spring", stiffness: 420, damping: 21 }, opacity: { duration: 0.18 } } as const;

/** A rectangle of squares, as a piece of a path. */
const box = (x: number, y: number, wide: number, tall: number) => `M${x} ${y}h${wide}v${tall}h${-wide}z`;

/** The beam of the scales, drawn on a strip five squares tall: level, or in five steps down to the side it leans to. */
const BEAM = 2 * ARM + 2;
const beam = (side: -1 | 0 | 1): string => {
  if (side === 0) return box(0, TILT, BEAM, 1);
  const steps = [5, 5, BEAM - 20, 5, 5];
  let from = 0;
  return steps.map((wide, step) => {
    // Leaning to the first pile, the left end is the low one.
    const piece = box(from, side < 0 ? 2 * TILT - step : step, wide, 1);
    from += wide;
    return piece;
  }).join("");
};

/** A pan and the two strings it hangs by, which meet at the end of the beam. */
const STRING = Array.from({ length: STRINGS - 1 }, (_, row) => Math.round(PAN / 2 - 1 - ((row + 1) * (PAN / 2 - 1)) / (STRINGS - 1)));
const PAN_STRINGS = [box(PAN / 2 - 1, 0, 2, 1), ...STRING.map((x, row) => box(x, row + 1, 1, 1) + box(PAN - 1 - x, row + 1, 1, 1))].join("");
const PAN_PLATE = box(0, STRINGS, PAN, 1) + box(2, STRINGS + 1, PAN - 4, 1);

/**
 * A pair of scales with a pile of coins on each pan: it leans to the heavier
 * one. The beam is a line of squares, level or in steps, and takes its new
 * place at once; the pans come down and go up the way the coins on them do.
 */
function Scales({ post, side, unit }: { post: number; side: -1 | 0 | 1; unit: number }) {
  const px = (squares: number) => squares * unit;
  /** How far down from the top of the scene the end of the beam is on the side of a pile. */
  const end = (pile: number) => GROUND - LEVEL - STRINGS - (pile === 0 ? 1 : -1) * side * TILT;
  const top = GROUND - LEVEL - STRINGS - TILT;
  return (
    <>
      <svg className="scene-scales" viewBox={`0 0 ${BEAM} ${GROUND - top}`} width={px(BEAM)} height={px(GROUND - top)} shapeRendering="crispEdges"
        style={{ left: px(post - ARM), top: px(top) }}>
        <path className="scene-post" d={box(ARM, 1, 2, GROUND - top - 3) + box(ARM - 3, GROUND - top - 2, 8, 2)} />
        <path className="scene-beam" d={beam(side)} />
      </svg>
      {[0, 1].map((pile) => (
        <motion.span key={pile} className="scene-pan" initial={false} transition={flight}
          animate={{ x: px(post + 1 + (pile === 0 ? -ARM : ARM) - PAN / 2), y: px(end(pile)) }}>
          <svg viewBox={`0 0 ${PAN} ${STRINGS + 2}`} width={px(PAN)} height={px(STRINGS + 2)} shapeRendering="crispEdges">
            <path className="scene-strings" d={PAN_STRINGS} />
            <path className="scene-plate" d={PAN_PLATE} />
          </svg>
        </motion.span>
      ))}
    </>
  );
}

/**
 * A way of sharing as a scene that plays while it is looked at: cats on a
 * plank, and coins that go where the money goes. Standing still, it shows
 * the moment that says it best.
 */
export function Stage({ way, cats, playing, unit }: {
  way: Way;
  /** The user first, then whoever else there is to show. Whoever isn't named is a grey cat: somebody. */
  cats: readonly string[];
  playing: boolean;
  /** How many pixels a square of a coin is. */
  unit: number;
}) {
  const scene = SCENES[way];
  const calm = useReducedMotion();
  const moving = playing && !calm;
  const [moment, setMoment] = useState(scene.still);
  useEffect(() => {
    if (!moving) return setMoment(scene.still);
    setMoment(0);
    const timer = setInterval(() => setMoment((now) => (now + 1) % scene.frames.length), scene.beat);
    return () => clearInterval(timer);
  }, [moving, scene]);
  const frame = scene.frames[moment]!;

  const seats = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (!moving) return;
    for (const cat of frame.hops) {
      const seat = seats.current[cat];
      if (seat) animate(seat, { y: [0, -3 * unit, 0] }, { duration: 0.3, ease: "easeOut" });
    }
  }, [moment, moving, frame, unit]);

  const who = scene.cats.map((_, i) => cats[i] ?? `p-somebody-${i}`);
  const px = (squares: number) => squares * unit;
  // A coin that lies is as high as what its pile lies on; one in the air is where it flies.
  const place = (coin: SceneCoin) => ({
    x: px(coin.over ?? scene.piles[coin.pile]!),
    y: px(coinTop(coin.at) - (coin.over === undefined ? lift(scene, frame, coin.pile) : 0)),
  });
  return (
    <span className={`scene ${way}`} style={{ width: px(WIDE), height: px(GROUND) }}>
      {scene.receipt !== undefined && (
        // No taller than a cat with its ears up: over it, in the corner of the sky, something else may hang.
        <svg className="scene-receipt" viewBox="0 0 10 10" width={px(20)} height={px(20)} shapeRendering="crispEdges" style={{ left: px(scene.receipt), top: px(GROUND - 20) }}>
          <path className="scene-paper" d="M0 0h10v9h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1z" />
          {["M2 2h6v1h-6z", "M2 4h4v1h-4z", "M2 6h5v1h-5z"].map((line, i) => {
            const taker = frame.lines?.[i] ?? null;
            // A line taken is in the colour of the cat that took it.
            return <path key={line} className="scene-line" d={line} style={taker === null ? undefined : { fill: pixelCat(who[taker]!, isGrey(who[taker]!)).fur, opacity: 1 }} />;
          })}
        </svg>
      )}
      {scene.scales !== undefined && <Scales post={scene.scales} side={lean(frame)} unit={unit} />}
      {who.map((id, i) => (
        <span key={i} ref={(seat) => { seats.current[i] = seat; }} className="scene-seat" style={{ left: px(scene.cats[i]!), top: px(GROUND - CAT * 0.9) }}>
          <Cat id={id} size={px(CAT)} />
        </span>
      ))}
      {frame.coins.map((coin, i) => {
        // One that is yet to come waits over the place it will land on, out of sight.
        const first = coin ?? firstPlace(scene, i);
        if (!first) return null;
        const at = place(first);
        return (
          <motion.span key={i} className={first.whole ? "scene-coin" : "scene-coin owed"} initial={false}
            animate={{ x: at.x, y: coin ? at.y : at.y - px(9), opacity: coin ? 1 : 0 }} transition={flight}>
            <Coin whole unit={unit} />
            <Coin whole={false} unit={unit} />
          </motion.span>
        );
      })}
    </span>
  );
}

/** Coins that come down from the sky, one after another: money that came in. They fall only while they are looked at. */
export function Rain({ falling }: { falling: boolean }) {
  return (
    <span className={falling ? "rain on" : "rain"} aria-hidden="true">
      {[0, 1, 2, 3].map((coin) => <i key={coin}><Coin whole unit={3} /></i>)}
    </span>
  );
}

export interface SceneSlide {
  key: string;
  /** What it is called, for whoever can't see it. */
  label: string;
  /** What stands on the plank, for the room there is on it. */
  node: (room: Room) => ReactNode;
}

/**
 * The top of an expense: a strip of sky with a plank across it, and on the
 * plank one scene after another, the one in the middle in sight. A finger
 * turns them like pages; so do the dots under them.
 *
 * The row is moved by the app, not scrolled by the phone: on the first
 * scene a finger going right has nothing to turn back to, and is left to
 * the screen, which goes back by it.
 *
 * The finger doesn't have to be on the scenes: anywhere on the `screen`
 * they are at the top of will do, on the keys as well. There it has to go
 * a little further before it is taken for a turn: a finger that types fast
 * slips, and a key it was on is not pressed by a finger that turns. One
 * that goes down the screen instead is the screen's: `down` follows it.
 */
export function Scenes({ screen, slides, at, onAt, down, still = false, sudden = false, children }: {
  screen: RefObject<HTMLElement | null>;
  slides: readonly SceneSlide[];
  /** Which one is in the middle. */
  at: number;
  onAt: (at: number) => void;
  /** A finger goes down the screen: by how much so far, and when it is up, whether that was far enough. Then it still is what the user does, so a keyboard may come of it. */
  down: { move: (by: number) => void; end: (far: boolean) => void };
  /** Nothing is turned now: something lies over the expense, or it is being saved. */
  still?: boolean;
  /** The scene that takes the middle now shows what the one before it did: it is there at once, and nothing is seen turning. */
  sudden?: boolean;
  /** What lies over the sky, in its corners. */
  children?: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [room, setRoom] = useState<Room>({ wide: 360, tall: 120 });
  /** How far apart the scenes are, in pixels. */
  const pitch = useRef(1);
  /** When a finger last let go of the row after turning it: what follows at once is not a tap, unless a finger has come down again for it. */
  const turnedAt = useRef(-1000);
  const latest = useRef({ at, onAt, down, count: slides.length, still });
  latest.current = { at, onAt, down, count: slides.length, still };

  const bring = (to: number) => {
    const next = Math.max(0, Math.min(latest.current.count - 1, to));
    void settle(x, -next * pitch.current);
    if (next === latest.current.at) return;
    haptic.select();
    latest.current.onAt(next);
  };
  const bringing = useRef(bring);
  bringing.current = bring;

  // The scenes stand where the one in the middle says, and their pictures are as large as the strip has room for.
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => {
      pitch.current = element.clientWidth || 1;
      const slide = element.querySelector<HTMLElement>(".scenes-slide");
      if (slide) {
        const style = getComputedStyle(slide);
        const next = { wide: slide.clientWidth, tall: Math.round(slide.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0)) };
        setRoom((now) => (now.wide === next.wide && now.tall === next.tall ? now : next));
      }
      x.jump(-latest.current.at * pitch.current);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [x]);

  // Another scene was put in the middle from outside: the row goes there. Before anything is drawn: a scene that is there at once
  // must not be seen for a moment where the row still stood.
  const first = useRef(true);
  const jumps = useRef(sudden);
  jumps.current = sudden;
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    const to = -at * pitch.current;
    if (!jumps.current) return void settle(x, to);
    x.jump(to);
    const track = row.current?.querySelector<HTMLElement>(".scenes-track");
    if (track) track.style.transform = `translateX(${to}px)`;
  }, [at, x]);

  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let touch: { id: number; x: number; y: number; keys: boolean; on: "aside" | "down" | null; from: number; trail: { x: number; t: number }[] } | null = null;

    const press = (event: PointerEvent) => {
      turnedAt.current = -1000;
      if (touch || latest.current.still || !event.isPrimary || event.button > 0 || !(event.target instanceof Element)) return;
      // The dots are gone along by a finger of their own.
      if (dots.current?.contains(event.target)) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, keys: event.target.closest(".keypad") !== null, on: null, from: 0, trail: [] };
    };
    const move = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      if (!touch.on) {
        const [dx, dy] = [event.clientX - touch.x, event.clientY - touch.y];
        if (Math.hypot(dx, dy) < (touch.keys ? KEY_SLOP : TURN_SLOP)) return;
        // On the first scene a finger going right is the screen's. Over the keys nothing pulls a screen, and a mouse doesn't from anywhere here: they only
        // find the end of the row.
        const back = dx > 0 && latest.current.at === 0 && event.pointerType !== "mouse" && !touch.keys;
        const on = sideways(dx, dy) ? (back ? null : "aside") : downwards(dx, dy) ? "down" : null;
        if (!on) { touch = null; return; }
        touch.on = on;
        [touch.x, touch.y] = [event.clientX, event.clientY];
        take(event);
        try { element.setPointerCapture(touch.id); } catch { /* The finger is already gone. */ }
        if (on === "aside") x.stop();
        touch.from = x.get();
      }
      remember(touch.trail, touch.on === "down" ? event.clientY : event.clientX, event.timeStamp);
      if (touch.on === "down") latest.current.down.move(Math.max(0, event.clientY - touch.y));
      else x.set(held(touch.from + event.clientX - touch.x, -(latest.current.count - 1) * pitch.current));
    };
    const up = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      const was = touch;
      touch = null;
      if (!was.on) return;
      turnedAt.current = event.timeStamp;
      if (was.on === "down") {
        const far = event.type === "pointerup" && pulledDown(event.clientY - was.y, speed(was.trail, event.timeStamp));
        const end = () => latest.current.down.end(far);
        // A phone brings its keyboard up for what is asked for as a touch ends, and that is a moment after the pointer is up.
        if (far && event.pointerType === "touch") atTouchEnd(end);
        else end();
        return;
      }
      // From the scene the row was going to when the finger took it, one further if the finger asked for it. Not from where the row had got to
      // by then: a second turn made before the first has come to rest is a second turn, and a row only touched on its way goes on to where it was going.
      const more = event.type === "pointerup" ? turns(event.clientX - was.x, speed(was.trail, event.timeStamp), pitch.current) : 0;
      bringing.current(latest.current.at + more);
    };
    // Two fingers on a trackpad, or a wheel that turns sideways.
    let rolled = 0;
    let rested = 0;
    const wheel = (event: WheelEvent) => {
      if (latest.current.still || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (event.timeStamp < rested) return;
      rolled += event.deltaX;
      if (Math.abs(rolled) < 40) return;
      bringing.current(latest.current.at + Math.sign(rolled));
      rolled = 0;
      rested = event.timeStamp + 450;
    };
    // The finger that has just turned the row isn't tapping what it let go of.
    const click = (event: MouseEvent) => {
      if (event.timeStamp - turnedAt.current >= 120) return;
      event.stopPropagation();
      event.preventDefault();
    };
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("click", click, true);
    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("click", click, true);
    };
  }, [x, screen]);

  // A finger held on the dots turns the scenes one after another as it goes along them, as the dots of the phone's own pages do. The dots
  // grow under it, so that it has something to go along: each next one is as far from the finger as the finger has to go for it.
  const heldAt = useRef(-1000);
  useEffect(() => {
    const element = dots.current;
    if (!element) return;
    let touch: { id: number; x: number; from: number; on: boolean; wait: number } | null = null;
    const hold = () => {
      if (!touch || touch.on) return;
      touch.on = true;
      try { element.setPointerCapture(touch.id); } catch { /* The finger is already gone. */ }
      element.style.setProperty("--finger", `${touch.x - element.getBoundingClientRect().left}px`);
      element.dataset.held = "";
      if (touch.from === latest.current.at) haptic.tap();
      bringing.current(touch.from);
    };
    const down = (event: PointerEvent) => {
      heldAt.current = -1000;
      if (touch || latest.current.still || !event.isPrimary || event.button > 0) return;
      // From the dot it came down on, or from the one that is lit if it came down next to them.
      const dot = event.target instanceof Element ? event.target.closest("[role=tab]") : null;
      const from = dot ? [...element.children].indexOf(dot) : latest.current.at;
      touch = { id: event.pointerId, x: event.clientX, from, on: false, wait: window.setTimeout(hold, HELD_MS) };
    };
    const move = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      if (!touch.on) {
        if (Math.abs(event.clientX - touch.x) < TURN_SLOP) return;
        hold();
      }
      const { at, over } = along(touch.from, event.clientX - touch.x, latest.current.count);
      touch.x += over;
      if (at !== latest.current.at) bringing.current(at);
    };
    const up = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      clearTimeout(touch.wait);
      if (touch.on) heldAt.current = event.timeStamp;
      delete element.dataset.held;
      touch = null;
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    return () => {
      clearTimeout(touch?.wait);
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <>
      {/* A browser that would scroll the row to something in it that got the focus is put back: the row moves only by the app. */}
      <div className="hero scenes" ref={row} onScroll={(event) => { event.currentTarget.scrollLeft = 0; }}>
        <Sky />
        <motion.div className="scenes-track" style={{ x }}>
          {slides.map((slide, i) => (
            <div key={slide.key} className={i === at ? "scenes-slide on" : "scenes-slide"} data-scene={slide.key} inert={i !== at}>{slide.node(room)}</div>
          ))}
        </motion.div>
        <span className="scenes-ground" />
        {children}
      </div>
      <div className="scenes-dots" role="tablist" ref={dots} data-holds=""
        // The finger that was held on them has said what it wanted: letting go is not a tap on what is under it by then.
        onClickCapture={(event) => { if (event.timeStamp - heldAt.current < 120) { event.stopPropagation(); event.preventDefault(); } }}>
        {slides.map((slide, i) => (
          <button key={slide.key} type="button" role="tab" aria-selected={i === at} aria-label={slide.label} className={i === at ? "on" : ""} disabled={still && i !== at}
            onClick={() => bring(i)} />
        ))}
      </div>
    </>
  );
}
