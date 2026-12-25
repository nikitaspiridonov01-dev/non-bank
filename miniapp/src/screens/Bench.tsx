import { motion } from "motion/react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { t } from "../i18n/index.ts";
import { LOW, MOST, type Pile, type Room, catSize, catSizeIn, coinUnit } from "../lib/bench.ts";
import { short as shortPhone } from "../ui/frame.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { spring } from "../ui/kit.tsx";
import { hop, useLingering, useSlide } from "../ui/moves.ts";
import "./bench.css";

/** How long a cat or a free place takes to land on the plank, and to leave it; and a coin to drop on its pile, and to fly off. As long as their movements in the styles. */
const SEAT_IN = 520;
const SEAT_OFF = 170;
const COIN_IN = 440;
const COIN_OFF = 150;
/** Not anybody's seat: the place that is free, and the number of those who don't fit. */
const FREE = "+free";
const MORE = "+more";

/**
 * Who is in an expense, large: their cats on a plank like the one of the
 * first screen. Next to each lies their share in coins: whole ones where
 * they paid for it themselves, outlines where they owe it to whoever paid.
 * While the user is alone on the plank, a free place at its end asks for
 * company. While the steps ask who is in it, that place is a seat: the
 * shape of a cat that isn't there yet, where whoever is ticked next lands.
 */
export function Bench({ people, piles, payers, beat, free, nod = 0, label, room, onClick }: {
  people: readonly string[];
  /** The coins next to each, see `piles` of the bench. */
  piles: ReadonlyMap<string, Pile>;
  /** Who put money in: among others they are marked, and they hop to the keys. */
  payers: readonly string[];
  /** Goes up with every key that changed the amount. */
  beat: number;
  /** There is a place for someone else: one to tap, or as a "seat" the place where whoever is ticked next will stand. */
  free: boolean | "seat";
  /** Goes up when the plank is asked for company: everyone on it hops once, as if they had heard. */
  nod?: number;
  label: string;
  /** Under the sky of an expense: how much room there is on the plank, which is drawn there for all who stand on it. */
  room?: Room | undefined;
  /** Without it the plank is only to look at. */
  onClick?: (() => void) | undefined;
}) {
  const shown = people.length > MOST ? people.slice(0, MOST - 1) : people;
  const more = people.length - shown.length;
  // A seat is as wide as a cat: it is there while the row has room for one more.
  const seat = free === "seat" && people.length < MOST;
  // What the free place was when it was last there: it leaves as that.
  const freeAs = useRef(free);
  if (free) freeAs.current = free;
  // A short screen has no room to give: the cats there are as small as they were before they had a plank.
  const shortScreen = useSyncExternalStore(shortPhone.listen, shortPhone.now);
  const short = room ? room.tall < LOW : shortScreen;
  // The size goes to each cat itself, not down to it as a style: a cat that has hopped would keep the size it had when it did.
  const count = shown.length + (more > 0 ? 1 : 0) + (seat ? 1 : 0);
  const cat = room ? catSizeIn(count, room) : catSize(count, short);
  const unit = coinUnit(cat);
  // Who has left is seen going, and who has come is seen landing. Nothing here is moved by a script frame by frame: see `moves`.
  const places = useLingering([...shown, ...(more > 0 ? [MORE] : []), ...(free === true || seat ? [FREE] : [])], SEAT_IN, SEAT_OFF);
  const row = useRef<HTMLSpanElement>(null);
  // Whatever makes a seat wider or narrower moves the others: who is there, a pile where there was none, a word over a cat.
  const widths = places.map(({ id, state }) => `${id}${state === "leaving" ? "-" : ""}${(piles.get(id)?.coins ?? 0) > 0 ? "c" : ""}${payers.includes(id) ? "p" : ""}`).join();
  useSlide(row, `${widths}|${people.length}|${short}|${free}`, cat);
  const scene = (
    <>
      <span ref={row} className="bench-row">
        {places.map(({ id, state }) => {
          const gone = state === "leaving" ? "" : undefined;
          const coming = state === "new" ? " new" : state === "leaving" ? " off" : "";
          if (id === MORE) return <span key={id} data-gone={gone} className="bench-more">+{more}</span>;
          if (id === FREE) {
            const side = Math.round(cat * 0.66);
            return (
              <span key={id} data-gone={gone} className="bench-free-place">
                {freeAs.current === "seat"
                  // Nobody's cat, in one color: only its shape says what the place is for.
                  ? <span className={`bench-free seat${coming}`}><Cat id="p-seat" size={cat} /></span>
                  : <span className={`bench-free${coming}`} style={{ width: side, height: side }}><Icon name="plus" size={20} /></span>}
              </span>
            );
          }
          return (
            <span key={id} data-gone={gone} className="bench-seat">
              <span className={`bench-in${coming}`}>
                <Hopping beat={(payers.includes(id) ? beat : 0) + nod}>
                  {/* Alone, it goes without saying who paid; and a short screen has no room to say it. */}
                  {payers.includes(id) && people.length > 1 && !short && <i className="bench-paid paid-tag">{t.split.paidShort}</i>}
                  <Cat id={id} size={cat} />
                </Hopping>
                <Coins pile={piles.get(id) ?? NONE} unit={unit} />
              </span>
            </span>
          );
        })}
      </span>
      {!room && <span className={short ? "bench-plank thin" : "bench-plank"} />}
    </>
  );
  const kind = "bench";
  if (!onClick) return <div className={kind} aria-label={label} role="img">{scene}</div>;
  return <motion.button type="button" className={`${kind} who`} aria-label={label} whileTap={{ scale: 0.97 }} transition={spring.quick} onClick={onClick}>{scene}</motion.button>;
}

/** A cat that hops once whenever the beat goes on. */
function Hopping({ beat, children }: { beat: number; children: React.ReactNode }) {
  const cat = useRef<HTMLSpanElement>(null);
  const last = useRef(beat);
  useEffect(() => {
    if (beat > last.current) hop(cat.current);
    last.current = beat;
  }, [beat]);
  return <span ref={cat} className="bench-cat">{children}</span>;
}

const NONE: Pile = { coins: 0, whole: 0 };

/**
 * Coins seen from the side, one on another: the whole ones below, the
 * outlines of what is owed on them. A new one drops onto the pile; one taken
 * away flies off.
 */
function Coins({ pile, unit }: { pile: Pile; unit: number }) {
  const coins = useLingering(Array.from({ length: pile.coins }, (_, i) => String(i)), COIN_IN, COIN_OFF);
  return (
    <span className="bench-pile" aria-hidden="true">
      {coins.map(({ id, state }) => {
        const i = Number(id);
        return (
          // A coin lies on the one below: of that one only the edge is seen.
          <span key={id} className={state === "new" ? "bench-coin new" : state === "leaving" ? "bench-coin off" : "bench-coin"} style={{ marginBottom: i > 0 ? -unit : 0 }}>
            <Coin whole={i < pile.whole} unit={unit} />
          </span>
        );
      })}
    </span>
  );
}

/** One coin from the side. Whole, it is money someone put in; as an outline, money that is owed. */
export function Coin({ whole, unit }: { whole: boolean; unit: number }) {
  return (
    <svg className={whole ? "coin-side" : "coin-side owed"} viewBox="0 0 10 3" shapeRendering="crispEdges" width={unit * 10} height={unit * 3}>
      {whole ? (
        <>
          <path fill="#c9652b" d="M1 0h8v1h1v1h-1v1h-8v-1h-1v-1h1z" />
          <path fill="#ffb547" d="M1 0h8v1h1v1h-10v-1h1z" />
          <path fill="#ffd98a" d="M2 0h5v1h-5z" />
        </>
      ) : (
        <>
          <path className="coin-hole" d="M1 1h8v1h-8z" />
          <path className="coin-rim" d="M1 0h8v1h-8zM0 1h1v1h-1zM9 1h1v1h-1zM1 2h8v1h-8z" />
        </>
      )}
    </svg>
  );
}
