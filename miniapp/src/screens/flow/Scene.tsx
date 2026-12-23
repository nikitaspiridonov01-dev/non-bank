import { motion } from "motion/react";
import type { Way } from "../../lib/draft.ts";
import { Cat } from "../../ui/Cat.tsx";
import { Coin } from "../Bench.tsx";

/** Who stands in the picture of a way, and with how many coins: whole ones are paid, outlines are owed. */
const CAST: Readonly<Record<Way, readonly (readonly [coins: number, whole: number])[]>> = {
  own: [[3, 3]],
  equal: [[2, 2], [2, 0]],
  amounts: [[3, 3], [1, 0]],
  items: [[2, 2], [3, 0]],
  for: [[0, 0], [3, 0]],
};

/**
 * A way of sharing an expense as a small scene, in the cats and coins of
 * the screen it leads back to: the one who pays has whole coins, whoever
 * owes has outlines of them. The cats are the user's own and a friend's.
 */
export function WayScene({ way, cats, order = 0 }: {
  way: Way;
  /** The user first, then whoever else there is to show. */
  cats: readonly string[];
  /** Its place among the others: the scenes come in one after another. */
  order?: number;
}) {
  const cast = CAST[way].map(([coins, whole], i) => ({ id: cats[i] ?? `p-somebody-${i}`, coins, whole }));
  return (
    <span className={`way-scene ${way}`} aria-hidden="true">
      {way === "items" && (
        <svg className="way-receipt" viewBox="0 0 8 10" width="24" height="30" shapeRendering="crispEdges">
          <path className="way-paper" d="M0 0h8v9h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1z" />
          <path className="way-lines" d="M1 2h6v1h-6zM1 4h4v1h-4zM1 6h5v1h-5z" />
        </svg>
      )}
      {cast.map(({ id, coins, whole }, i) => (
        <motion.span key={i} className="way-seat" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.1 + order * 0.05 + i * 0.07 }}>
          {way === "for" && i === 1 && (
            <svg className="way-arrow" viewBox="0 0 7 5" width="21" height="15" shapeRendering="crispEdges"><path d="M0 2h4v1h-4zM4 0h1v1h1v1h1v1h-1v1h-1v1h-1z" /></svg>
          )}
          <Cat id={id} size={way === "own" ? 40 : 30} />
          {coins > 0 && (
            <span className="way-pile">
              {Array.from({ length: coins }, (_, at) => <Coin key={at} whole={at < whole} unit={2} />)}
            </span>
          )}
        </motion.span>
      ))}
    </span>
  );
}
