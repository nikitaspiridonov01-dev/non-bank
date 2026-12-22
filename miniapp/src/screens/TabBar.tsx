import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import { useBack } from "../lib/back.ts";
import { type Tab, useNav } from "../nav.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Tap, spring } from "../ui/kit.tsx";
import "./tabbar.css";

/** The two halves of the app and, between them, the button that adds things. */
export function TabBar({ onExpense }: { onExpense: () => void }) {
  const nav = useNav();
  const [open, setOpen] = useState(false);
  useBack(open, () => setOpen(false));
  const tab = (value: Tab, icon: IconName) => (
    <Tap className={nav.tab === value ? "tab on" : "tab"} aria-current={nav.tab === value ? "page" : undefined}
      feel={nav.tab === value ? null : "select"} onClick={() => nav.setTab(value)}>
      <Icon name={icon} /><span>{t.tabs[value]}</span>
    </Tap>
  );
  const choices: { icon: IconName; label: string; run: () => void }[] = [
    { icon: "camera", label: t.create.scan, run: () => nav.open({ name: "compose", scan: true }) },
    { icon: "people", label: t.create.split, run: () => nav.open({ name: "compose" }) },
    { icon: "wallet", label: t.create.expense, run: onExpense },
  ];
  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div className="create" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <div className="create-choices">
              {choices.map(({ icon, label, run }, i) => (
                <motion.div key={label} initial={{ y: 70 - i * 10, scale: 0.4, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }}
                  exit={{ y: 40, scale: 0.5, opacity: 0 }} transition={{ ...spring.bouncy, delay: (i === 1 ? 0 : 0.05) }}>
                  <Tap onClick={() => { setOpen(false); run(); }}><i><Icon name={icon} size={28} /></i>{label}</Tap>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <nav className="tabbar">
        {tab("splits", "people")}
        <Tap className="tabbar-add" aria-label={t.create.title} aria-expanded={open} feel="thud" onClick={() => setOpen((on) => !on)}>
          <motion.span animate={{ rotate: open ? 135 : 0 }} transition={spring.bouncy}><Icon name="plus" size={28} /></motion.span>
        </Tap>
        {tab("expenses", "wallet")}
      </nav>
    </>
  );
}
