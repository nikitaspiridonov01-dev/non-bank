import type { Category } from "@nonbank/core";
import { motion } from "motion/react";
import { categoryTitle } from "../lib/categories.ts";
import { Pic } from "../ui/Pic.tsx";
import { KindTag } from "./Bubbles.tsx";

/**
 * The head of a card, the same on an expense of one's own and on a split:
 * its picture, what it is called, and on the line under that its kind, on
 * the tag the kind has wherever it is named, and when it was. What it came
 * to stands under the head, large and alone, as it does where it is typed.
 * What it is called is held to copy it, as the sum is.
 */
export function CardHead({ emoji, title, kind, when, fresh = false }: {
  emoji: string; title: string;
  /** A category of the friend who made a split may be unknown here: then its picture is all there is. */
  kind?: Category | undefined;
  when: string;
  /** Made a moment ago: its picture spins in. */
  fresh?: boolean;
}) {
  return (
    <div className="split-head">
      <motion.span className="split-emoji" initial={fresh ? { scale: 0, rotate: -90 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 13 }}>
        <Pic emoji={emoji} size={48} />
      </motion.span>
      <div>
        <h1 data-copy={title}>{title}</h1>
        <p className="split-when">{kind && <KindTag id={kind.id} title={categoryTitle(kind)} />}<span>{when}</span></p>
      </div>
    </div>
  );
}
