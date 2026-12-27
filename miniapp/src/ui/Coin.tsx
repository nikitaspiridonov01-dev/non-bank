import { motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { haptic } from "../telegram.ts";
import { burst } from "./burst.ts";
import { Cat } from "./Cat.tsx";
import { run } from "./moves.ts";
import "./coin.css";

/**
 * Drag the coin across. Enter does the same for a keyboard.
 *
 * Whoever pays stands on the left with the coin, and it goes to the right:
 * the way money goes everywhere here. On the seesaw of the first page the
 * friends who owe sit on the left of the user and the ones the user owes on
 * the right, and on the page of a friend the two stand the same way.
 */
export function CoinTrack({ from, to, disabled, hint, onPaid, onDone }: {
  from: string; to: string; disabled: boolean; hint: string; onPaid: () => Promise<void>; onDone: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [length, setLength] = useState(200);
  const [landed, setLanded] = useState(false);
  // It rolls: a full turn for every length of its rim.
  const roll = useTransform(x, (value) => (value / (Math.PI * 44)) * 360);
  const filled = useTransform(x, (value) => value + 22);
  const fade = useTransform(x, [0, 70], [1, 0]);

  useEffect(() => {
    const measure = () => setLength(Math.max((track.current?.clientWidth ?? 244) - 44, 80));
    measure();
    const observer = new ResizeObserver(measure);
    if (track.current) observer.observe(track.current);
    // A small push shows that the coin can be moved.
    void run(x, [0, 16, 0], { duration: 0.7, delay: 0.5 });
    return () => { observer.disconnect(); x.stop(); };
  }, [x]);

  const land = async () => {
    setLanded(true);
    haptic.success("coin");
    await run(x, length, { type: "spring", stiffness: 500, damping: 40 });
    const box = track.current?.getBoundingClientRect();
    if (box) burst(box.right + 10, box.top);
    const saved = onPaid();
    await Promise.all([saved, new Promise((resolve) => setTimeout(resolve, 850))]);
    onDone();
  };
  return (
    <div className={disabled ? "coin-row off" : "coin-row"}>
      <Cat id={from} size={50} />
      <div className="coin-track" ref={track}>
        <motion.span className="coin-trail" style={{ width: filled }} />
        <motion.span className="coin-hint" style={{ opacity: fade }}>{hint}</motion.span>
        <motion.button
          type="button" className="coin" aria-label={hint} disabled={disabled || landed} style={{ x, rotate: roll }}
          drag={disabled || landed ? false : "x"} dragConstraints={{ left: 0, right: length }} dragElastic={0.04} dragMomentum={false}
          whileDrag={{ scale: 1.12 }}
          onDragStart={() => haptic.thud()}
          onDragEnd={() => {
            if (x.get() > length * 0.8) void land();
            else void run(x, 0, { type: "spring", stiffness: 400, damping: 28 });
          }}
          onKeyDown={(event) => { if (event.key === "Enter") void land(); }}
        >
          <Coin />
        </motion.button>
      </div>
      <motion.span animate={landed ? { y: [0, -26, 0, -12, 0] } : { y: 0 }} transition={{ duration: 0.8, delay: landed ? 0.1 : 0 }}>
        <Cat id={to} size={50} />
      </motion.span>
    </div>
  );
}

/** The coin that pays a debt back. Sizes in elevens keep its squares whole. */
export function Coin({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 11 11" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#c9652b" d="M3 0h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1v-5h1v-2h2z" />
      <path fill="#ffb547" d="M3 1h5v1h1v1h1v5h-1v1h-1v1h-5v-1h-1v-1h-1v-5h1v-1h1z" />
      <path fill="#ffd98a" d="M3 1h4v1h-3v1h-1v1h-1v-2h1z" />
      <path fill="#c9652b" d="M4 4h1v1h-1zM6 4h1v1h-1zM5 6h1v1h-1z" />
    </svg>
  );
}
