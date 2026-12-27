import type { Minor } from "@nonbank/core";
import { AnimatePresence, type MotionValue, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { type CloudArt, PERCH, cloudOf } from "../lib/cloud.ts";
import { money, plainAmount } from "../lib/format.ts";
import { type Rider, type Seated, seated, sides, tag } from "../lib/seesaw.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import "./seesaw.css";

export type { Rider };

const MAX_TILT = 8;
/** Places on a half of the beam, in percent from its end. The heaviest sits at the end. */
const PLACES = [10, 25, 40];
/** From one place to the next, as a part of the beam. */
const STEP = 0.15;
/** What is kept clear between two tags, in pixels. */
const CLEAR = 4;

const CLOUD = cloudOf(PERCH);

/**
 * Who owes whom, as a seesaw: friends who owe the user on the left, friends
 * the user owes on the right, and the user's cat holding the beam.
 *
 * Over each cat is its name: what a friend owes stands in the list right
 * under the seesaw, and is not said a second time here. The sums it does
 * say are the ones the list has not got: what each side comes to, on its
 * side of the user's cat.
 */
export function Seesaw({ riders, me, currency, onPick, onRest }: {
  riders: readonly Rider[]; me: string; currency: string; onPick: (id: string) => void;
  /** The seat of those there was no seat for: to the list, where all of them are. */
  onRest: () => void;
}) {
  const left = seated(riders.filter((r) => r.amount > 0));
  const right = seated(riders.filter((r) => r.amount < 0));
  const weight = riders.reduce((sum, r) => sum + Math.abs(r.amount), 0);
  const net = riders.reduce((sum, r) => sum + r.amount, 0);
  const tilt = weight === 0 ? 0 : -(net / weight) * MAX_TILT;
  const totals = sides(riders);

  const still = useReducedMotion();
  const angle = useSpring(still ? tilt : 0, { stiffness: 80, damping: 7, mass: 1 });
  const upright = useTransform(angle, (a) => -a);
  useEffect(() => {
    if (still) angle.jump(tilt);
    else angle.set(tilt);
  }, [angle, tilt, still]);

  // A name is not cut to its place while there is room over it: where two tags next to each other
  // would meet, the one between the others goes up a row.
  const beam = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState({ left: false, right: false });
  const seats = { left: left.map(seatKey("left")), right: right.map(seatKey("right")) };
  const order = `${seats.left.join("\n")}\n\n${seats.right.join("\n")}\n${riders.map(({ name }) => name).join("\n")}`;
  useLayoutEffect(() => {
    const measure = () => {
      const node = beam.current;
      if (!node) return;
      const step = node.offsetWidth * STEP;
      const meet = (side: "left" | "right") => {
        // By what sits there now: a cat on its way off the beam is still on the page for a moment.
        const widths = seats[side].map((key) => node.querySelector<HTMLElement>(`[data-seat="${CSS.escape(key)}"] b`)?.offsetWidth ?? 0);
        return widths.some((width, i) => i > 0 && (width + widths[i - 1]!) / 2 + CLEAR > step);
      };
      const next = { left: meet("left"), right: meet("right") };
      setLifted((was) => (was.left === next.left && was.right === next.right ? was : next));
    };
    measure();
    window.addEventListener("resize", measure);
    // The letters may come after the page: they are measured again when they do.
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
    // Who sits where and what they are called is all the tags depend on; the seats are made anew at every drawing.
  }, [order]);

  /** Lean on one side: it goes down under the finger and swings back. */
  const lean = (event: React.PointerEvent) => {
    const { left: x, width } = event.currentTarget.getBoundingClientRect();
    haptic.tap();
    angle.set(event.clientX - x < width / 2 ? -MAX_TILT - 3 : MAX_TILT + 3);
  };
  const letGo = () => angle.set(tilt);

  const seat = (side: "left" | "right") => ({ rider, rest }: Seated, i: number) => (
    <Seat
      key={seats[side][i]} id={seats[side][i]!} side={side} place={PLACES[i]!} order={i} upright={upright} up={i === 1 && lifted[side]}
      label={rider ? `${rider.name}: ${money(rider.amount, currency, "always")}` : t.home.more(rest.length)}
      onPick={rider ? () => onPick(rider.id) : onRest}
    >
      {rider ? <><b>{tag(rider.name)}</b><Cat id={rider.id} size={40} /></> : (
        <>
          <b>+{rest.length}</b>
          {/* Two of them, small and close: a crowd, however many there are. */}
          <span className="seesaw-pile">{rest.slice(0, 2).map(({ id }) => <Cat key={id} id={id} size={30} />)}</span>
        </>
      )}
    </Seat>
  );
  /** What a side comes to, set smaller when it is long: it has half of the beam less the cat to itself. */
  const sum = (amount: Minor) => {
    const text = money(amount, currency);
    return <b style={{ fontSize: text.length <= 11 ? 14 : text.length <= 14 ? 12.5 : 11 }} data-copy={plainAmount(amount, currency)}>{text}</b>;
  };
  return (
    <div className="seesaw" onPointerDown={lean} onPointerUp={letGo} onPointerCancel={letGo} onPointerLeave={letGo}>
      <Cloud parts={["light", "body", "shade"]} />
      <AnimatePresence initial={false}>
        {totals && (
          <motion.div key="sides" className="seesaw-sides" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <p className="seesaw-side owed"><span>{t.home.owedToYou}</span>{sum(totals.owed)}</p>
            <p className="seesaw-side owe"><span>{t.home.youOwe}</span>{sum(totals.owe)}</p>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div ref={beam} className="seesaw-beam" style={{ rotate: angle }}>
        <AnimatePresence>
          {left.map(seat("left"))}
          {right.map(seat("right"))}
        </AnimatePresence>
        <span className="seesaw-plank" />
      </motion.div>
      <span className="seesaw-me"><Cat id={me} size={60} asleep={weight === 0} /></span>
      <Cloud parts={["before"]} />
      {weight === 0 && <span className="seesaw-sleep" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>}
    </div>
  );
}

const Cloud = ({ parts }: { parts: readonly (keyof CloudArt)[] }) => (
  <svg className="seesaw-cloud" viewBox={`0 0 ${PERCH.wide} ${PERCH.tall}`} shapeRendering="crispEdges" aria-hidden="true">
    {parts.map((part) => <path key={part} fill={`var(--cloud-${part === "before" ? "shade" : part})`} d={CLOUD[part]} />)}
  </svg>
);

/** What a seat is told apart by: the friend in it, or the side whose rest it holds. */
const seatKey = (side: "left" | "right") => ({ rider }: Seated) => (rider ? rider.id : `rest ${side}`);

function Seat({ id, side, place, order, label, upright, up, onPick, children }: {
  id: string; side: "left" | "right"; place: number; order: number; label: string; upright: MotionValue<number>;
  /** Its tag stands a row over the others. */
  up: boolean; onPick: () => void; children: React.ReactNode;
}) {
  const away = side === "left" ? -1 : 1;
  return (
    <motion.button
      type="button" className={`seesaw-seat at-${order}${up ? " up" : ""}`} data-seat={id}
      style={{ [side]: `${place}%`, x: `${away * 50}%`, rotate: upright }}
      aria-label={label}
      initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      // Settled: it hops off its end of the beam.
      exit={{ y: [0, -70, 60], opacity: [1, 1, 0], transition: { duration: 0.7, times: [0, 0.4, 1] } }}
      transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.12 + order * 0.09 }}
      whileTap={{ y: -14 }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => { haptic.tap(); onPick(); }}
    >
      {children}
    </motion.button>
  );
}
