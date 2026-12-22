import { type Minor, minorDigits } from "@nonbank/core";
import { AnimatePresence, type MotionValue, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect } from "react";
import { t } from "../i18n/index.ts";
import { money } from "../lib/format.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import "./seesaw.css";

export interface Rider {
  id: string;
  name: string;
  /** In the main currency; positive is owed to the user. */
  amount: Minor;
}

const MAX_TILT = 8;
/** Places on a half of the beam, in percent from its end. The heaviest sits at the end. */
const PLACES = [10, 25, 40];

/**
 * Who owes whom, as a seesaw: friends who owe the user on the left, friends
 * the user owes on the right, and the user's cat holding the beam.
 */
export function Seesaw({ riders, me, currency, onPick }: {
  riders: readonly Rider[]; me: string; currency: string; onPick: (id: string) => void;
}) {
  const heaviest = (a: Rider, b: Rider) => Math.abs(b.amount) - Math.abs(a.amount);
  const left = riders.filter((r) => r.amount > 0).sort(heaviest);
  const right = riders.filter((r) => r.amount < 0).sort(heaviest);
  const weight = riders.reduce((sum, r) => sum + Math.abs(r.amount), 0);
  const net = riders.reduce((sum, r) => sum + r.amount, 0);
  const tilt = weight === 0 ? 0 : -(net / weight) * MAX_TILT;

  const still = useReducedMotion();
  const angle = useSpring(still ? tilt : 0, { stiffness: 80, damping: 7, mass: 1 });
  const upright = useTransform(angle, (a) => -a);
  useEffect(() => {
    if (still) angle.jump(tilt);
    else angle.set(tilt);
  }, [angle, tilt, still]);

  /** Lean on one side: it goes down under the finger and swings back. */
  const lean = (event: React.PointerEvent) => {
    const { left: x, width } = event.currentTarget.getBoundingClientRect();
    haptic.tap();
    angle.set(event.clientX - x < width / 2 ? -MAX_TILT - 3 : MAX_TILT + 3);
  };
  const letGo = () => angle.set(tilt);

  const seat = (side: "left" | "right") => (rider: Rider, i: number) => (
    <Seat key={rider.id} side={side} place={PLACES[i]!} order={i} rider={rider} currency={currency} upright={upright} onPick={onPick} />
  );
  return (
    <div className="seesaw" onPointerDown={lean} onPointerUp={letGo} onPointerCancel={letGo} onPointerLeave={letGo}>
      <motion.div className="seesaw-beam" style={{ rotate: angle }}>
        <AnimatePresence>
          {left.slice(0, PLACES.length).map(seat("left"))}
          {right.slice(0, PLACES.length).map(seat("right"))}
        </AnimatePresence>
        <span className="seesaw-plank" />
      </motion.div>
      <span className="seesaw-me"><Cat id={me} size={60} asleep={weight === 0} /></span>
      {weight === 0 && <span className="seesaw-sleep" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>}
    </div>
  );
}

/** Whole units, and thousands as "1.2K": three of these have to fit on half of the beam. */
function short(amount: Minor, currency: string): string {
  const unit = 10 ** minorDigits(currency);
  if (amount < 10_000 * unit) {
    const text = money(amount < 10 * unit ? amount : Math.round(amount / unit) * unit, currency);
    return text.length <= 6 ? text : text.replace(/^[A-Z]{3}\s/, "");
  }
  return new Intl.NumberFormat(t.locale, { notation: "compact", maximumFractionDigits: 1 }).format(amount / unit);
}

function Seat({ side, place, order, rider, currency, upright, onPick }: {
  side: "left" | "right"; place: number; order: number; rider: Rider; currency: string; upright: MotionValue<number>; onPick: (id: string) => void;
}) {
  const away = side === "left" ? -1 : 1;
  return (
    <motion.button
      type="button" className="seesaw-seat" style={{ [side]: `${place}%`, x: `${away * 50}%`, rotate: upright }}
      aria-label={`${rider.name}: ${money(rider.amount, currency, "always")}`}
      initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      // Settled: it hops off its end of the beam.
      exit={{ y: [0, -70, 60], opacity: [1, 1, 0], transition: { duration: 0.7, times: [0, 0.4, 1] } }}
      transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.12 + order * 0.09 }}
      whileTap={{ y: -14 }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => { haptic.tap(); onPick(rider.id); }}
    >
      <b>{short(Math.abs(rider.amount), currency)}</b>
      <Cat id={rider.id} size={40} />
    </motion.button>
  );
}
