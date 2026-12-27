import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Emitter } from "../lib/emitter.ts";
import { keyboard } from "./frame.ts";
import { Tap, spring } from "./kit.tsx";

interface Toast { id: number; text: string; action?: { label: string; run: () => void } }

const shown = new Emitter<Toast>();
let count = 0;

/** A line over the bottom of the app, gone in a few seconds. */
export function toast(text: string, action?: Toast["action"]): void {
  shown.emit({ id: ++count, text, action });
}

export function Toasts() {
  const [current, setCurrent] = useState<Toast | null>(null);
  useEffect(() => shown.on(setCurrent), []);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), current.action ? 5000 : 3200);
    return () => clearTimeout(timer);
  }, [current]);
  // While something is typed the line stands over the keyboard, not under it.
  const keys = useSyncExternalStore(keyboard.listen, keyboard.now);
  return (
    <div className="toasts" role="status" style={keys > 0 ? { bottom: keys + 16 } : undefined}>
      <AnimatePresence>
        {current && (
          <motion.div key={current.id} className="toast" initial={{ transform: "translateY(40px) scale(0.9)", opacity: 0 }} animate={{ transform: "translateY(0px) scale(1)", opacity: 1 }}
            exit={{ transform: "translateY(20px) scale(0.95)", opacity: 0 }} transition={spring.quick}>
            <span>{current.text}</span>
            {current.action && (
              <Tap onClick={() => { current.action!.run(); setCurrent(null); }}>{current.action.label}</Tap>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
