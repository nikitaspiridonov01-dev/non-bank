import type { Minor } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { money } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { IconButton, Row, Section } from "../ui/kit.tsx";
import { CoinTrack } from "./Settle.tsx";
import "./welcome.css";

/** The friend of the example: nobody's real one, and nothing of theirs is kept anywhere. */
export const EXAMPLE = "example";

/** How long the good news stays before the example makes room for the real thing. */
const DONE_MS = 2600;

/**
 * The app in one move, for someone who has nothing in it yet: a friend owes
 * them, and the coin that settles it is theirs to roll. Nothing is saved.
 */
export function Tryout({ amount, currency, onPaid, onEnd }: {
  amount: Minor; currency: string;
  /** The coin has landed. */
  onPaid: () => void;
  /** Played to the end, or put away: it isn't shown again. */
  onEnd: () => void;
}) {
  const me = useApp((s) => s.me.id);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(onEnd, DONE_MS);
    return () => clearTimeout(timer);
  }, [done, onEnd]);

  return (
    <motion.div
      className="tryout-fold" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      <section className="tryout" aria-label={t.welcome.tag}>
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <motion.div key="done" className="tryout-done" role="status" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }}>
              <b>{t.welcome.done}</b>
              <p>{t.welcome.doneNote}</p>
            </motion.div>
          ) : (
            <motion.div key="try" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <header>
                <span className="tryout-tag">{t.welcome.tag}</span>
                <IconButton icon="close" label={t.welcome.hide} onClick={onEnd} />
              </header>
              <p>{t.welcome.story(t.welcome.friend, money(amount, currency))}</p>
              <CoinTrack from={EXAMPLE} to={me} disabled={false} hint={t.welcome.slide}
                onPaid={async () => onPaid()} onDone={() => setDone(true)} />
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </motion.div>
  );
}

/** Where to begin, in place of an empty list: each way in is one tap. */
export function Starts() {
  const nav = useNav();
  const own = useApp((s) => s.expenses.length === 0 && s.repeats.length === 0);
  const start = (icon: IconName, kind: string, [title, note]: readonly string[], order: number, onClick: () => void) => (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: 0.08 + order * 0.06 }}>
      <Row left={<span className={`tile start ${kind}`}><Icon name={icon} /></span>} title={title} note={note}
        right={<Icon name="next" size={18} />} onClick={onClick} />
    </motion.div>
  );
  return (
    <Section title={t.welcome.start}>
      <div className="list starts">
        {start("scan", "scan", t.welcome.scan, 0, () => nav.open({ name: "compose", scan: true }))}
        {start("people", "split", t.welcome.split, 1, () => nav.open({ name: "compose", flow: true }))}
        {/* Someone who keeps their own expenses here already knows where they are. */}
        {own && start("wallet", "own", t.welcome.own, 2, () => { nav.setTab("expenses"); nav.open({ name: "compose" }); })}
      </div>
      <p className="starts-tip"><Icon name="camera" size={18} /><span>{t.welcome.tip}</span></p>
    </Section>
  );
}
