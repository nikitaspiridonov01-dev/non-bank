import { useRef, useState } from "react";
import { explain, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { STAR } from "../lib/star.ts";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Sheet, Tap } from "../ui/kit.tsx";
import { hop } from "../ui/moves.ts";
import { Drawn } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import "./tip.css";

/** How many Stars a thank-you can be: a small one, the usual, a big one. Each has a pile of one, two and three stars. */
const SIZES = [50, 150, 500] as const;
/** The cat of the house: the same one for everybody. */
const HOUSE_CAT = "u-non-bank";
const GOLD = ["#ffe07a", "#ffc233", "#f09a1e", "#fff3c4"];

/**
 * A thank-you to the makers in Telegram Stars. Picking a size is all there
 * is to do here: Telegram's own form shows what is asked and asks for a yes.
 */
export function TipSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label={t.tip.row}>
      <Tip onClose={onClose} />
    </Sheet>
  );
}

function Tip({ onClose }: { onClose: () => void }) {
  const store = useStore();
  /** The size whose form is being made or is open. */
  const [asked, setAsked] = useState<number | null>(null);
  const [thanked, setThanked] = useState<number | null>(null);
  const cat = useRef<HTMLDivElement>(null);
  const send = async (stars: number) => {
    if (asked !== null) return;
    setAsked(stars);
    try {
      const came = await store.tip(stars);
      if (came === "paid" || came === "pending") {
        haptic.success("magic");
        setThanked(stars);
        const box = cat.current?.getBoundingClientRect();
        if (box) burst(box.left + box.width / 2, box.top + box.height / 2, GOLD);
        hop(cat.current, 16, 360);
      } else if (came === "failed") {
        haptic.error();
        toast(t.tip.failed);
      }
      // Closed without paying: nothing happened, and nothing is said.
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setAsked(null);
    }
  };
  /** As many stars as the size has in its pile. */
  const pile = (stars: number, side: number) => SIZES.filter((size) => size <= stars).map((one) => <Drawn key={one} art={STAR} size={side} />);
  return (
    <div className="tip">
      <div className="tip-cat" ref={cat}><Cat id={HOUSE_CAT} size={90} /></div>
      {/* The thanks take the place of the question, in the room the question took: the sheet stays as tall as it was. */}
      <div className="tip-states">
        <div className={thanked === null ? "tip-state" : "tip-state away"}>
          <h2>{t.tip.title}</h2>
          <p className="tip-text">{t.tip.text}</p>
          <div className="tip-sizes">
            {SIZES.map((stars) => (
              <Tap key={stars} className="tip-size" disabled={asked !== null} aria-busy={asked === stars} aria-label={t.tip.send(stars)} onClick={() => void send(stars)}>
                <span className="tip-pile">{pile(stars, 32)}</span>
                <b>{stars}</b>
              </Tap>
            ))}
          </div>
          <p className="tip-note">{t.tip.note}</p>
        </div>
        {thanked !== null && (
          <div className="tip-state came" role="status">
            <h2>{t.tip.thanks}</h2>
            <p className="tip-text">{t.tip.came(thanked)}</p>
            <span className="tip-pile big">{pile(thanked, 48)}</span>
            <Button onClick={onClose}>{t.done}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
