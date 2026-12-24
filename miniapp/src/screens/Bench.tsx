import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { useEffect, useSyncExternalStore } from "react";
import { t } from "../i18n/index.ts";
import { LOW, MOST, type Pile, type Room, catSize, catSizeIn, coinUnit } from "../lib/bench.ts";
import { short as shortPhone } from "../ui/frame.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { spring } from "../ui/kit.tsx";
import "./bench.css";


/**
 * Who is in an expense, large: their cats on a plank like the one of the
 * first screen. Next to each lies their share in coins: whole ones where
 * they paid for it themselves, outlines where they owe it to whoever paid.
 * While the user is alone on the plank, a free place at its end asks for
 * company.
 */
export function Bench({ people, piles, payers, beat, free, label, room, onClick }: {
  people: readonly string[];
  /** The coins next to each, see `piles` of the bench. */
  piles: ReadonlyMap<string, Pile>;
  /** Who put money in: among others they are marked, and they hop to the keys. */
  payers: readonly string[];
  /** Goes up with every key that changed the amount. */
  beat: number;
  /** There is a place for someone else. */
  free: boolean;
  label: string;
  /** Under the sky of an expense: how much room there is on the plank, which is drawn there for all who stand on it. */
  room?: Room | undefined;
  /** Without it the plank is only to look at. */
  onClick?: (() => void) | undefined;
}) {
  const shown = people.length > MOST ? people.slice(0, MOST - 1) : people;
  const more = people.length - shown.length;
  // A short screen has no room to give: the cats there are as small as they were before they had a plank.
  const shortScreen = useSyncExternalStore(shortPhone.listen, shortPhone.now);
  const short = room ? room.tall < LOW : shortScreen;
  // The size goes to each cat itself, not down to it as a style: a cat that has hopped would keep the size it had when it did.
  const count = shown.length + (more > 0 ? 1 : 0);
  const cat = room ? catSizeIn(count, room) : catSize(count, short);
  const unit = coinUnit(cat);
  const scene = (
    <>
      <span className="bench-row">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((id) => (
            <motion.span key={id} layout className="bench-seat" initial={{ y: -70, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={spring.bouncy}>
              <Hopping beat={payers.includes(id) ? beat : 0}>
                {/* Alone, it goes without saying who paid; and a short screen has no room to say it. */}
                {payers.includes(id) && people.length > 1 && !short && <i className="bench-paid">{t.split.paidShort}</i>}
                <Cat id={id} size={cat} />
              </Hopping>
              <Coins pile={piles.get(id) ?? NONE} unit={unit} />
            </motion.span>
          ))}
          {more > 0 && <motion.span key="more" layout className="bench-more">+{more}</motion.span>}
          {free && (
            <motion.span key="free" layout className="bench-free" style={{ width: Math.round(cat * 0.66), height: Math.round(cat * 0.66) }}
              initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.bouncy}><Icon name="plus" size={20} /></motion.span>
          )}
        </AnimatePresence>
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
  const hop = useAnimationControls();
  useEffect(() => {
    if (beat > 0) void hop.start({ y: [0, -8, 0], transition: { duration: 0.2 } });
  }, [beat, hop]);
  return <motion.span className="bench-cat" animate={hop}>{children}</motion.span>;
}

const NONE: Pile = { coins: 0, whole: 0 };

/**
 * Coins seen from the side, one on another: the whole ones below, the
 * outlines of what is owed on them. A new one drops onto the pile; one taken
 * away flies off.
 */
function Coins({ pile, unit }: { pile: Pile; unit: number }) {
  return (
    <span className="bench-pile" aria-hidden="true">
      <AnimatePresence initial={false}>
        {Array.from({ length: pile.coins }, (_, i) => (
          // A coin lies on the one below: of that one only the edge is seen.
          <motion.span key={i} className="bench-coin" style={{ marginBottom: i > 0 ? -unit : 0 }}
            initial={{ y: -46, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -26, opacity: 0, transition: { duration: 0.14 } }}
            transition={{ type: "spring", stiffness: 520, damping: 17 }}>
            <Coin whole={i < pile.whole} unit={unit} />
          </motion.span>
        ))}
      </AnimatePresence>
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
