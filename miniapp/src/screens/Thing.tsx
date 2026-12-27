import { pixelCat } from "@nonbank/core";
import type { Way } from "../lib/draft.ts";
import { isGrey } from "../ui/Cat.tsx";
import "./thing.css";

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

/** The lines of a receipt: how long each is. */
const LINES = ["M2 2h6v1h-6z", "M2 4h4v1h-4z", "M2 6h5v1h-5z"];

/** A receipt, ten squares wide and tall. A line that is someone's is in the colour of their cat. */
export function Receipt({ whose, side, className, style }: { whose: readonly (string | null)[]; side: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg className={className} viewBox="0 0 10 10" width={10 * side} height={10 * side} shapeRendering="crispEdges" style={style}>
      <path className="scene-paper" d="M0 0h10v9h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1v-1h-1v1h-1z" />
      {LINES.map((line, i) => {
        const taker = whose[i];
        return <path key={line} className="scene-line" d={line} style={taker ? { fill: pixelCat(taker, isGrey(taker)).fur, opacity: 1 } : undefined} />;
      })}
    </svg>
  );
}

/** A coin cut into four pieces, none larger than another. */
function Quarters({ side }: { side: number }) {
  return (
    <svg className="quarters" viewBox="0 0 11 11" width={11 * side} height={11 * side} shapeRendering="crispEdges">
      {["", "scale(-1 1)", "scale(1 -1)", "scale(-1 -1)"].map((turned, i) => (
        <g key={turned} transform={`translate(5.5 5.5) ${turned}`}>
          <g className={i < 2 ? "quarter" : "quarter upper"}>
            <path fill="#c9652b" d="M.5 .5h5v2h-1v2h-2v1h-2z" />
            <path fill={i === 3 ? "#ffd98a" : "#ffb547"} d="M.5 .5h4v2h-1v1h-1v1h-2z" />
          </g>
        </g>
      ))}
    </svg>
  );
}

/** A pair of scales that never rest level. */
function Balance({ side }: { side: number }) {
  const lean = "M8 0h3v1h-3zM5 1h3v1h-3zM2 2h3v1h-3z";
  return (
    <svg className="balance" viewBox="0 0 13 11" width={13 * side} height={11 * side} shapeRendering="crispEdges">
      <path className="scene-post" d="M6 2h1v7h1v1h2v1h-7v-1h2v-1h1z" />
      {[0, 1].map((way) => (
        <g key={way} className="balance-lean" transform={way ? "translate(13 0) scale(-1 1)" : undefined}>
          <path className="scene-beam" d={lean} />
          <path className="scene-strings" d="M10 1h1v1h-1zM9 2h1v1h-1zM11 2h1v1h-1zM2 3h1v1h-1zM1 4h1v1h-1zM3 4h1v1h-1z" />
          <path className="balance-pans" d="M8 3h5v1h-5zM9 4h3v1h-3zM0 5h5v1h-5zM1 6h3v1h-3z" />
        </g>
      ))}
    </svg>
  );
}

/**
 * What says which way an expense is shared, once those who share it stand
 * on the plank: the thing the scene of that way has at its middle, small.
 * A coin in equal pieces, the receipt, a pair of scales, a coin tossed over
 * from the one who pays to the other. Without it three of the ways would
 * look alike: the same cats with their coins.
 */
export function Thing({ way, side, whose }: { way: Exclude<Way, "own">; side: number; whose: readonly (string | null)[] }) {
  if (way === "equal") return <Quarters side={side} />;
  if (way === "items") return <Receipt whose={whose} side={side} />;
  if (way === "amounts") return <Balance side={side} />;
  return <span className="tossed" style={{ height: 9 * side }}><Coin whole unit={Math.max(2, side)} /></span>;
}
