import type { Minor } from "@nonbank/core";
import { animate, motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { briefMoney, money, plainAmount } from "../lib/format.ts";
import { paidMark, sumSize } from "../lib/podium.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { isCalm, spring } from "../ui/kit.tsx";
import "./podium.css";

export interface Place {
  id: string;
  name: string;
  owed: Minor;
  paid: Minor;
}

const LOW = 30;
/** The tallest block, with a cat on it and a mark over the cat, leaves air under what the card says above the blocks: a mark right under that read as one more line of it. */
const HIGH = 88;

/**
 * Shares as blocks with the cats standing on them: the taller the block, the
 * bigger the share. What is written on a block is that share. Whoever put
 * money in has a mark over their cat that says how much: next to a share,
 * the word alone read as if the share were what they paid.
 */
export function Podium({ places, currency, picked, onPick }: {
  places: readonly Place[]; currency: string; picked: string | null; onPick: (id: string) => void;
}) {
  const most = Math.max(...places.map(({ owed }) => owed), 1);
  // Only a crowd that doesn't fit is scrolled sideways. One that fits leaves the sideways finger to the screen, which goes back by it.
  const row = useRef<HTMLDivElement>(null);
  const [crowded, setCrowded] = useState(false);
  useLayoutEffect(() => {
    const element = row.current;
    if (element) setCrowded(element.scrollWidth > element.clientWidth + 1);
  }, [places.length]);
  const marks = new Map(places.filter(({ paid }) => paid > 0).map(({ id, paid }) => [id, briefMoney(paid, currency)]));
  const mark = paidMark([...marks.values()], places.length);
  return (
    // Marks of two lines are taller: the blocks get that much more sky.
    <div ref={row} className={`podium${crowded ? " crowded" : ""}${marks.size > 0 && mark.stacked ? " tall" : ""}`} style={{ "--count": places.length } as React.CSSProperties}>
      {places.map(({ id, name, owed, paid }, i) => {
        const sum = money(owed, currency);
        const put = marks.get(id);
        return (
          // The block stays on the ground when it is picked: only the cat on it hops. A block that moved showed the sky under it for a moment.
          <button key={id} type="button" className={picked === id ? "podium-place on" : "podium-place"} aria-pressed={picked === id}
            aria-label={`${name}: ${sum}${paid > 0 ? `, ${t.split.part.paid(money(paid, currency))}` : ""}`}
            onClick={(event) => {
              haptic.select();
              const cat = event.currentTarget.querySelector(".podium-hop");
              if (cat && !isCalm()) animate(cat, { y: [0, -9, 0] }, { duration: 0.28, ease: "easeOut" });
              onPick(id);
            }}>
            <motion.span className="podium-cat" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.bouncy, delay: 0.1 + i * 0.06 }}>
              <span className="podium-hop">
                {put !== undefined && (
                  <i className={mark.stacked ? "podium-paid paid-tag stacked" : "podium-paid paid-tag"} style={{ fontSize: mark.size }} data-copy={plainAmount(paid, currency)}>
                    <span>{t.split.paidWord}</span> <b>{put}</b>
                  </i>
                )}
                <Cat id={id} size={40} />
              </span>
            </motion.span>
            <motion.span className="podium-block" initial={{ height: 0 }} animate={{ height: LOW + (HIGH - LOW) * (owed / most) }}
              transition={{ type: "spring", stiffness: 170, damping: 19, delay: 0.1 + i * 0.06 }}>
              <b style={{ fontSize: sumSize(sum, places.length) }} data-copy={plainAmount(owed, currency)}>{sum}</b>
            </motion.span>
            <span className="podium-name">{name}</span>
          </button>
        );
      })}
    </div>
  );
}
