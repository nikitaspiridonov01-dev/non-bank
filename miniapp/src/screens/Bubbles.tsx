// The kind of a thing as a bubble: its colour, its tag, the bubble of an
// expense. The field they are picked from is in Field.tsx.

import { type Category, GENERAL, categoryHue } from "@nonbank/core";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/view.ts";
import { byUse } from "../lib/categories.ts";
import "./bubbles.css";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Pic } from "../ui/Pic.tsx";

/** How many things each category was given to. Counted once for all who ask, until something is added or taken away: the field, the bubble of an expense, every tag. */
let counted: { expenses: unknown; splits: unknown; uses: ReadonlyMap<string, number> } | null = null;
export function useUses(): ReadonlyMap<string, number> {
  const expenses = useApp((s) => s.expenses);
  const splits = useApp((s) => s.splits);
  if (counted?.expenses !== expenses || counted.splits !== splits) {
    const uses = new Map<string, number>();
    const count = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);
    expenses.forEach(({ category }) => count(category));
    splits.forEach(({ kind, category }) => { if (kind === "expense") count(category); });
    counted = { expenses, splits, uses };
  }
  return counted.uses;
}

/** The categories in the order of the field: what is used most first, which is the middle; "Other" is last among what was never used. */
export function useCategoriesByUse(coming?: Category): Category[] {
  const saved = useApp((s) => s.categories);
  const uses = useUses();
  return useMemo(() => {
    // One that is about to be saved stands where it will once it is: after the rest, and before the one for everything else.
    const categories = coming ? [...saved, coming] : saved;
    const known = [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
    return byUse(known, uses);
  }, [saved, coming, uses]);
}

/** A category nobody has saved yet, for the colour its bubble is going to have. */
const COMING: Category = { id: "", emoji: "", title: "" };

/** The colour a category's bubble has in the field, wherever else that bubble or its name is shown. With no id it is the colour a new one will have. */
export function useKindHue(id?: string): number {
  const ordered = useCategoriesByUse(id === undefined ? COMING : undefined);
  if (id === undefined) return categoryHue(ordered.indexOf(COMING), ordered.length);
  return categoryHue(Math.max(0, ordered.findIndex((category) => category.id === id)), ordered.length);
}

/** The name of a category on a tag of its bubble's colour: the same where an expense is typed and on the card it becomes. */
export function KindTag({ id, title }: { id: string; title: string }) {
  const hue = useKindHue(id);
  return <span className="kind-name" style={{ "--hue": hue } as React.CSSProperties}>{title}</span>;
}

/** Pixels of light: what flies off a bubble that has made up its mind. On a light page they are darker, to be seen. */
const sparks = () => (document.documentElement.dataset.shade === "dark" ? ["#ffd166", "#fff3c4", "#cfbdf5", "#ffffff"] : ["#f0a202", "#f18a4d", "#8f6be0", "#6e46b4"]);
/** How long each picture is shown while a bubble makes up its mind. */
const SHUFFLE_MS = 110;

/**
 * The kind of an expense as the bubble it is in the field of categories.
 * It is as large as this on every phone, and its picture is drawn on whole
 * squares; when another kind takes its place it comes in larger than it
 * is and settles, never smaller: a picture caught half way is one that
 * looks too small.
 *
 * `thinking`: the kind is being worked out from what the expense is
 * called. The bubble then goes through the pictures there are, one colour
 * after another, with sparks around it, until the answer is there; it
 * lands on it with a few pixels of light. `guessed` marks a kind that was
 * chosen for the user this way, until they choose one themselves. `on`:
 * the field it belongs to is open under it.
 */
export function KindBubble({ emoji, category, on = false, thinking = false, guessed = false }: {
  emoji: string; category: string; on?: boolean; thinking?: boolean; guessed?: boolean;
}) {
  const ordered = useCategoriesByUse();
  const hueOf = (index: number) => categoryHue(Math.max(0, index), ordered.length);
  const box = useRef<HTMLSpanElement>(null);
  // A bubble that is there when its screen arrives is there as it is; one that comes later pops in.
  const arrived = useRef(false);
  useEffect(() => { arrived.current = true; }, []);

  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!thinking || still()) return;
    const timer = setInterval(() => setTurn((n) => n + 1), SHUFFLE_MS);
    return () => clearInterval(timer);
  }, [thinking]);
  // It has made up its mind: a few sparks, and a tick to feel. Not when its field was opened instead, to choose by hand.
  const thought = useRef(thinking);
  useEffect(() => {
    if (thought.current && !thinking && !on) {
      const at = box.current?.getBoundingClientRect();
      if (at) burst(at.left + at.width / 2, at.top + at.height / 2, sparks(), 14);
      haptic.select();
    }
    thought.current = thinking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thinking]);

  const passing = thinking && ordered.length > 0 && !still() ? ordered[turn % ordered.length] : undefined;
  const hue = passing ? hueOf(turn % ordered.length) : hueOf(ordered.findIndex(({ id }) => id === category));
  return (
    <span ref={box} className={`kind-bubble${on ? " on" : ""}${thinking ? " thinking" : ""}`} style={{ "--hue": hue } as React.CSSProperties}>
      <motion.span key={`${emoji}${thinking ? " ?" : ""}`} className="kind-pop" initial={arrived.current && !thinking ? { scale: 1.32 } : false} animate={{ scale: 1 }} transition={LAND}>
        <span className="bubble-ring" />
        <span className="bubble-face">
          <Pic emoji={emoji} size={32} />
          {/* What passes by while it thinks is nothing to read: the kind it is stays the one named. */}
          {passing && <span className="kind-passing" aria-hidden="true"><Pic emoji={passing.emoji} size={32} bare /></span>}
        </span>
      </motion.span>
      {thinking && <span className="kind-sparks" aria-hidden="true"><i /><i /><i /></span>}
      {guessed && !thinking && <i className="kind-guessed" aria-hidden="true" />}
    </span>
  );
}
/** Larger than it is, and down to its size without going under it: a spring that doesn't swing back. */
const LAND = { type: "spring", stiffness: 460, damping: 43 } as const;

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** How long the bubbles take to go when the field closes. */
export const LEAVE_MS = 150;
