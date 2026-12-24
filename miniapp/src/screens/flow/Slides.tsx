import { pixelCat } from "@nonbank/core";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Way } from "../../lib/draft.ts";
import { CAT, COIN, SCENES, type SceneCoin, WIDE, firstPlace } from "../../lib/scenes.ts";
import { TURN_SLOP, held, remember, sideways, speed, turns } from "../../lib/swipe.ts";
import { haptic } from "../../telegram.ts";
import { Cat, isGrey } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { spring } from "../../ui/kit.tsx";
import { take } from "../../ui/pull.ts";
import { Sky } from "../../ui/Sky.tsx";
import { Coin } from "../Bench.tsx";

/** How high the ground of a scene lies, in squares from its top, and how far a coin stands above the one under it. */
const GROUND = 30;
const STEP = 2;
const coinTop = (at: number) => GROUND - 3 - at * STEP;

const flight = { x: { type: "spring", stiffness: 240, damping: 24 }, y: { type: "spring", stiffness: 420, damping: 21 }, opacity: { duration: 0.18 } } as const;

/**
 * A way of sharing as a scene that plays while it is looked at: cats on a
 * plank, and coins that go where the money goes. Standing still, it shows
 * the moment that says it best.
 */
function Stage({ way, cats, playing, unit }: {
  way: Way;
  /** The user first, then whoever else there is to show. */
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
  const place = (coin: SceneCoin) => ({ x: px(scene.piles[coin.pile]!), y: px(coinTop(coin.at)) });
  /** How many coins lie in a pile now. */
  const height = (pile: number) => frame.coins.filter((coin) => coin?.pile === pile).length;
  return (
    <span className={`scene ${way}`} style={{ width: px(WIDE), height: px(GROUND) }}>
      {scene.receipt !== undefined && (
        <svg className="scene-receipt" viewBox="0 0 10 12" width={px(20)} height={px(24)} shapeRendering="crispEdges" style={{ left: px(scene.receipt), top: px(GROUND - 24) }}>
          <path className="scene-paper" d="M0 0h10v11h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1z" />
          {["M2 2h6v1h-6z", "M2 5h4v1h-4z", "M2 8h5v1h-5z"].map((line, i) => {
            const taker = frame.lines?.[i] ?? null;
            // A line taken is in the colour of the cat that took it.
            return <path key={line} className="scene-line" d={line} style={taker === null ? undefined : { fill: pixelCat(who[taker]!, isGrey(who[taker]!)).fur, opacity: 1 }} />;
          })}
        </svg>
      )}
      {scene.arrow !== undefined && (
        <svg className="scene-arrow" viewBox="0 0 7 5" width={px(14)} height={px(10)} shapeRendering="crispEdges" style={{ left: px(scene.arrow), top: px(GROUND - 14) }}>
          <path d="M0 2h4v1h-4zM4 0h1v1h1v1h1v1h-1v1h-1v1h-1z" />
        </svg>
      )}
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
      {frame.says?.map((text, pile) => (
        <motion.b key={pile} className="scene-say" initial={false} animate={{ x: px(scene.piles[pile]! + COIN / 2), y: px(coinTop(height(pile) - 1) - 7) }} transition={flight.y}>
          {text}
        </motion.b>
      ))}
    </span>
  );
}

/**
 * The ways of sharing as large slides, one in the middle at a time. A
 * finger turns them like pages; the one in the middle plays its scene.
 * A tap on it is the answer, a tap on one at the side brings it over.
 *
 * The row is moved by the app, not scrolled by the phone: on the first
 * slide a finger going right has no slide to turn back to, and is left to
 * the screen, which goes back by it.
 */
export function WaySlides({ ways, texts, current, cats, playing, at, onAt, onChoose }: {
  ways: readonly Way[];
  /** The title and the note of each. */
  texts: (way: Way) => readonly [title: string, note: string];
  /** The way the expense is shared now. */
  current: Way;
  cats: readonly string[];
  /** Nothing moves while the step is only shown under another. */
  playing: boolean;
  /** Which slide is in the middle. */
  at: number;
  onAt: (at: number) => void;
  onChoose: (way: Way) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [unit, setUnit] = useState(3);
  /** How far apart the slides are, in pixels. */
  const pitch = useRef(1);
  /** When a finger last let go of the row after turning it: what follows at once is not a tap. */
  const turnedAt = useRef(-1000);
  const latest = useRef({ at, onAt, count: ways.length });
  latest.current = { at, onAt, count: ways.length };

  const bring = (to: number) => {
    const next = Math.max(0, Math.min(latest.current.count - 1, to));
    animate(x, -next * pitch.current, spring.slide);
    if (next === latest.current.at) return;
    haptic.select();
    latest.current.onAt(next);
  };
  const bringing = useRef(bring);
  bringing.current = bring;

  // The slides stand where the one in the middle says, and their pictures are as large as a slide has room for.
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => {
      const [first, second] = element.querySelectorAll<HTMLElement>(".slide");
      if (first && second) pitch.current = second.offsetLeft - first.offsetLeft;
      const scene = element.querySelector<HTMLElement>(".slide-scene");
      if (scene) setUnit(scene.clientWidth >= WIDE * 3 ? 3 : 2);
      x.jump(-latest.current.at * pitch.current);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [x]);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    let touch: { id: number; x: number; y: number; on: boolean; from: number; trail: { x: number; t: number }[] } | null = null;

    const down = (event: PointerEvent) => {
      if (touch || !event.isPrimary || event.button > 0) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, on: false, from: 0, trail: [] };
    };
    const move = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      if (!touch.on) {
        const [dx, dy] = [event.clientX - touch.x, event.clientY - touch.y];
        if (Math.hypot(dx, dy) < TURN_SLOP) return;
        // On the first slide a finger going right is the screen's. A mouse doesn't pull screens from here: it only finds the end of the row.
        const first = dx > 0 && latest.current.at === 0 && event.pointerType !== "mouse";
        if (!sideways(dx, dy) || first) { touch = null; return; }
        touch.on = true;
        touch.x = event.clientX;
        take(touch.id);
        try { element.setPointerCapture(touch.id); } catch { /* The finger is already gone. */ }
        x.stop();
        touch.from = x.get();
      }
      remember(touch.trail, event.clientX, event.timeStamp);
      x.set(held(touch.from + event.clientX - touch.x, -(latest.current.count - 1) * pitch.current));
    };
    const up = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      const was = touch;
      touch = null;
      if (!was.on) return;
      turnedAt.current = event.timeStamp;
      // From the slide the row has reached, one further if the finger asked for it.
      const reached = Math.round(-was.from / pitch.current);
      const more = event.type === "pointerup" ? turns(event.clientX - was.x, speed(was.trail, event.timeStamp), pitch.current) : 0;
      bringing.current(reached + more);
    };
    // Two fingers on a trackpad, or a wheel that turns sideways.
    let rolled = 0;
    let rested = 0;
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (event.timeStamp < rested) return;
      rolled += event.deltaX;
      if (Math.abs(rolled) < 40) return;
      bringing.current(latest.current.at + Math.sign(rolled));
      rolled = 0;
      rested = event.timeStamp + 450;
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      element.removeEventListener("wheel", wheel);
    };
  }, [x]);

  return (
    <div className="slides">
      {/* A browser that would scroll the row to a slide that got the focus is put back: the row moves only by the app. */}
      <div className="slides-row" ref={row} onScroll={(event) => { event.currentTarget.scrollLeft = 0; }}>
        <motion.div className="slides-track" style={{ x }}>
          {ways.map((way, i) => {
            const [title, note] = texts(way);
            return (
              <button key={way} type="button" className={`slide${i === at ? " on" : ""}${way === current ? " current" : ""}`} aria-current={way === current ? "true" : undefined}
                // Reached with keys, a slide at the side comes over. A finger or a mouse gives the focus too, before the tap is told: that one is the tap's to answer.
                onFocus={(event) => { if (i !== at && event.currentTarget.matches(":focus-visible")) bring(i); }}
                onClick={(event) => {
                  if (event.timeStamp - turnedAt.current < 120) return;
                  // Whoever comes to it with keys can't see that it stands at the side: for them it is the answer at once.
                  if (i === at || event.detail === 0) onChoose(way);
                  else bring(i);
                }}>
                <span className="slide-scene" aria-hidden="true">
                  <Sky />
                  <Stage way={way} cats={cats} playing={playing && i === at} unit={unit} />
                </span>
                <span className="slide-text">
                  <span className="slide-title">{title}</span>
                  <span className="slide-note">{note}</span>
                </span>
                {way === current && <span className="check on"><Icon name="check" size={16} /></span>}
              </button>
            );
          })}
        </motion.div>
      </div>
      <div className="slides-dots" aria-hidden="true">
        {ways.map((way, i) => <i key={way} className={i === at ? "on" : ""} onClick={() => bring(i)} />)}
      </div>
    </div>
  );
}
