import { motion } from "motion/react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { type Fit, LOW, type Pile, type Room, catSize, coinUnit, fitted, standing } from "../lib/bench.ts";
import type { Way } from "../lib/draft.ts";
import { short as shortPhone } from "../ui/frame.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { spring } from "../ui/kit.tsx";
import { hop, useLingering, useSlide } from "../ui/moves.ts";
import { Coin, Thing } from "./Thing.tsx";
import "./bench.css";

/** How long a cat or a free place takes to land on the plank, and to leave it; and a coin to drop on its pile, and to fly off. As long as their movements in the styles. */
const SEAT_IN = 520;
const SEAT_OFF = 170;
const COIN_IN = 440;
const COIN_OFF = 150;
/** Not anybody's seat: the place that is free, and the number of those who don't fit. */
const FREE = "+free";
const MORE = "+more";
/** Nor is that: what says which way they share. */
const SIGN = "+sign";

/**
 * Who is in an expense, large: their cats on a plank like the one of the
 * first screen. Next to each lies their share in coins: whole ones where
 * they paid for it themselves, outlines where they owe it to whoever paid.
 * That is all that says who paid: a word over the cat said it twice, and
 * stood in the way of the day and the heading written in the sky over it.
 * Which way they share is a thing that stands at their head, the one that
 * way's own scene is about. While the user is alone on the plank, a free
 * place at its end asks for company. While the steps ask who is in it, that place is a seat: the
 * shape of a cat that isn't there yet, where whoever is ticked next lands.
 */
export function Bench({ people, piles, payers, beat, free, nod = 0, label, room, way = "own", plays = false, whose = [], onClick }: {
  people: readonly string[];
  /** The coins next to each, see `piles` of the bench. */
  piles: ReadonlyMap<string, Pile>;
  /** Who put money in: they hop to the keys. */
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
  /** Which way they share: anything but the user's own has a thing that says so. */
  way?: Way;
  /** That thing is looked at: it is alive. */
  plays?: boolean;
  /** Whose the first lines of the receipt are, where it is shared by its items. */
  whose?: readonly (string | null)[];
  /** Without it the plank is only to look at. */
  onClick?: (() => void) | undefined;
}) {
  const shown = people.slice(0, standing(people.length, room));
  const more = people.length - shown.length;
  // A seat is as wide as a cat: it is there while the row has room for one more.
  const seat = free === "seat" && standing(people.length + 1, room) > people.length;
  // What the free place was when it was last there: it leaves as that.
  const freeAs = useRef(free);
  if (free) freeAs.current = free;
  // A short screen has no room to give: the cats there are as small as they were before they had a plank.
  const shortScreen = useSyncExternalStore(shortPhone.listen, shortPhone.now);
  const short = room ? room.tall < LOW : shortScreen;
  // The size goes to each cat itself, not down to it as a style: a cat that has hopped would keep the size it had when it did.
  const count = shown.length + (more > 0 ? 1 : 0) + (seat ? 1 : 0);
  const small = catSize(count, short);
  const { cat, coin: unit, thing, gap }: Fit = room ? fitted(count, room, way !== "own") : { cat: small, coin: coinUnit(small), thing: 0, gap: 6 };
  // Who has left is seen going, and who has come is seen landing. Nothing here is moved by a script frame by frame: see `moves`.
  // A coin that is tossed over is in the air between the two. Any other thing stands at their head.
  const [first, ...others] = shown;
  const heads = thing === 0 ? shown : way === "for" && first !== undefined ? [first, SIGN, ...others] : [SIGN, ...shown];
  const places = useLingering([...heads, ...(more > 0 ? [MORE] : []), ...(free === true || seat ? [FREE] : [])], SEAT_IN, SEAT_OFF);
  const row = useRef<HTMLSpanElement>(null);
  // Whatever makes a seat wider or narrower moves the others: who is there, a pile where there was none.
  const widths = places.map(({ id, state }) => `${id}${state === "leaving" ? "-" : ""}${(piles.get(id)?.coins ?? 0) > 0 ? "c" : ""}`).join();
  useSlide(row, `${widths}|${people.length}|${short}|${free}`, cat);
  const scene = (
    <>
      <span ref={row} className="bench-row" style={gap === 6 ? undefined : { gap }}>
        {places.map(({ id, state }) => {
          const gone = state === "leaving" ? "" : undefined;
          const coming = state === "new" ? " new" : state === "leaving" ? " off" : "";
          if (id === MORE) return <span key={id} data-gone={gone} className="bench-more">+{more}</span>;
          if (id === SIGN) {
            return (
              <span key={id} data-gone={gone} className={plays ? "bench-thing thing-plays" : "bench-thing"}>
                <span className={`bench-in${coming}`}>{way !== "own" && <Thing way={way} side={thing} whose={whose} />}</span>
              </span>
            );
          }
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
