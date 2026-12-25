import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { InvitePreview } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { day, money } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic, requestWriteAccess } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Empty, spring } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import "./invite.css";

/** Someone sent a split: which of its people is the one looking at it? */
export function InviteScreen({ token }: { token: string }) {
  const store = useStore();
  const nav = useNav();
  const me = useApp((s) => s.me);
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const cat = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let current = true;
    store.openInvite(token).then((next) => {
      if (!current) return;
      if (next.joined) nav.replace({ name: "split", id: next.split.id });
      else setInvite(next);
    }, () => current && setFailed(true));
    return () => { current = false; };
  }, [store, token, nav]);

  if (failed) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-late" size={80} asleep />} title={t.invite.expired} note={t.invite.expiredNote} />
      </div>
    );
  }
  if (!invite) return <div className="layer"><Header /></div>;

  const { split, people, from } = invite;
  const accept = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const id = await store.acceptInvite(token, chosen);
      haptic.success();
      setJoined(true);
      const box = cat.current?.getBoundingClientRect();
      if (box) burst(box.left + box.width / 2, box.top);
      // The bot can tell about changes only if it is allowed to write.
      if (!store.state.me.canWrite) await store.setCanWrite(await requestWriteAccess()).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 1100));
      nav.replace({ name: "split", id });
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };
  const name = people.find(({ id }) => id === chosen)?.name;
  return (
    <div className="layer">
      <div className="scroll">
        <div className="hero invite">
          <Sky />
          <Header plain />
          <div className="invite-head">
            <span className="split-emoji"><Pic emoji={split.emoji} size={48} /></span>
            <h1>{split.title}</h1>
            <p>{t.invite.from(from)} · {day(split.date)}</p>
            <b>{money(split.total, split.currency)}</b>
          </div>
        </div>
        <div className="invite-page">
          <h2>{people.length > 0 ? t.invite.which : t.invite.all}</h2>
          <div className="invite-cats">
            {people.map(({ id, name: who, owed }, i) => (
              <motion.button key={id} type="button" className={chosen === id ? "invite-cat on" : "invite-cat"} aria-pressed={chosen === id} disabled={busy}
                initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.bouncy, delay: i * 0.07 }}
                onClick={() => { haptic.select(); setChosen(id); }}>
                <motion.span ref={chosen === id ? cat : undefined} animate={joined && chosen === id ? { y: [0, -30, 0, -16, 0] } : chosen === id ? { y: [0, -12, 0] } : { y: 0 }} transition={{ duration: joined ? 0.9 : 0.35 }}>
                  {/* Grey until now: the cat gets its colors with its owner. */}
                  <Cat id={joined && chosen === id ? me.id : id} size={60} />
                </motion.span>
                <b>{who}</b>
                <small>{money(owed, split.currency)}</small>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
      {/* The button comes with the choice and says it back: "I'm Dan". Before that the question over the cats is all there is to
          answer, and a button that could only repeat it had nothing to add. */}
      <AnimatePresence initial={false}>
        {name && (
          <motion.div className="footer" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={spring.quick}>
            <Button busy={busy && !joined} onClick={() => void accept()}>{t.invite.itsMe(name)}</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
