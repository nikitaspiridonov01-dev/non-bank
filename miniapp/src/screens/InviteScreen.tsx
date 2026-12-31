import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { InvitePreview } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { day, money, plainAmount } from "../lib/format.ts";
import { Header, type Route, useNav } from "../nav.tsx";
import { haptic, requestWriteAccess } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Empty, Tap, spring } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { uncovered } from "../ui/splash.tsx";
import { toast } from "../ui/toast.tsx";
import { LinkFailed } from "./Failed.tsx";
import "./invite.css";

type Person = InvitePreview["people"][number];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long the cat is seen before it is somebody's, and after. */
const [BEFORE_MS, AFTER_MS] = [450, 1000];

/** The links that opened for somebody else than this user, by what they said: opened again, they ask. This device remembers. */
const refusals = {
  key: (me: string, token: string) => `nb-not-me-${me}-${token}`,
  has(me: string, token: string): boolean { try { return localStorage.getItem(this.key(me, token)) !== null; } catch { return false; } },
  add(me: string, token: string): void { try { localStorage.setItem(this.key(me, token), "1"); } catch { /* it will not ask then */ } },
};

/**
 * Someone sent a split. Everybody else in it is known by their Telegram, or
 * the link was made for one friend: then whoever opens it is the one who is
 * left, and is told so instead of being asked. Should it have reached
 * someone else, they say that it isn't them, here or on the card of the
 * split, and it is as if they had never been there. With more than one name
 * left there is a question: which of them is the one looking at it?
 */
export function InviteScreen({ token }: { token: string }) {
  const store = useStore();
  const nav = useNav();
  const me = useApp((s) => s.me);
  /** Where the split is opened: at its card, or, where its receipt waits for the reader's own ticks, right at those (claims/). */
  const landing = (id: string): Route => (
    store.state.splits.find((one) => one.id === id)?.waiting?.todo.includes(store.state.me.id) ? { name: "claim", id } : { name: "split", id });
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  /** Why it didn't open, if it didn't; and how many times it was tried. */
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  const [tries, setTries] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  /** The one who is left, while there is nothing to ask. */
  const [sure, setSure] = useState<Person | null>(null);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const cat = useRef<HTMLSpanElement>(null);
  const taking = useRef<Promise<unknown>>(undefined);
  const refused = useRef(false);

  /** The name becomes the user's: the cat gets its colors, and the split opens. */
  const accept = async (person: Person, known: boolean) => {
    setBusy(true);
    try {
      const joining = store.acceptInvite(token, person.id);
      taking.current = joining;
      // Not under the picture the app opens with: that may stay for longer than this takes.
      const [id] = await Promise.all([joining, known ? uncovered().then(() => wait(BEFORE_MS)) : null]);
      if (refused.current) return;
      haptic.success();
      setJoined(true);
      const box = cat.current?.getBoundingClientRect();
      if (box) burst(box.left + box.width / 2, box.top);
      await wait(AFTER_MS);
      // The bot can tell about changes only if it is allowed to write.
      if (!refused.current && !store.state.me.canWrite) await store.setCanWrite(await requestWriteAccess()).catch(() => {});
      if (refused.current) return;
      nav.replace(landing(id));
      if (known) {
        toast(t.invite.you(person.name), { label: t.invite.notMe, run: () => {
          nav.close();
          void giveBack(person).then(() => toast(t.invite.notYours), (error: unknown) => toast(explain(error)));
        } });
      }
    } catch (error) {
      if (refused.current) return;
      haptic.error();
      toast(explain(error));
      setBusy(false);
      // Somebody was quicker, or the line is down: it is up to the user what to do about it.
      setSure(null);
    }
  };
  const giveBack = async (person: Person) => {
    refusals.add(me.id, token);
    await store.refuseInvite(person.id);
  };
  const refuse = async (person: Person) => {
    refused.current = true;
    haptic.tap();
    try {
      await taking.current?.catch(() => {});
      await giveBack(person);
      setGone(true);
    } catch (error) {
      toast(explain(error));
      nav.close();
    }
  };

  useEffect(() => {
    let current = true;
    store.openInvite(token).then((next) => {
      if (!current) return;
      if (next.joined) return nav.replace(landing(next.split.id));
      setInvite(next);
      const [only, ...others] = next.people;
      if (!only || others.length > 0 || refusals.has(store.state.me.id, token)) return;
      setSure(only);
      setChosen(only.id);
      void accept(only, true);
    }, (error: unknown) => current && setFailed({ error }));
    return () => { current = false; };
    // Once for a link: what comes of it is on this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, token, nav, tries]);

  if (failed) return <div className="layer"><Header /><LinkFailed error={failed.error} again={() => { setFailed(null); setTries(tries + 1); }} /></div>;
  if (!invite) return <div className="layer" data-coming=""><Header /></div>;

  const { split, people, from } = invite;
  if (gone && sure) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id={sure.id} size={80} asleep />} title={t.invite.notYours} note={t.invite.notYoursNote(sure.name)} />
      </div>
    );
  }
  const picked = people.find(({ id }) => id === chosen);
  return (
    <div className="layer">
      <div className="scroll">
        <div className="hero invite">
          <Sky />
          <Header plain />
          <div className="invite-head">
            <span className="split-emoji"><Pic emoji={split.emoji} size={48} /></span>
            <h1 data-copy={split.title}>{split.title}</h1>
            <p>{t.invite.from(from)} · {day(split.date)}</p>
            <b data-copy={plainAmount(split.total, split.currency)}>{money(split.total, split.currency)}</b>
          </div>
        </div>
        <div className="invite-page">
          <h2>{sure ? t.invite.you(sure.name) : people.length > 0 ? t.invite.which : t.invite.all}</h2>
          {sure ? (
            <>
              <motion.span className="invite-you" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring.bouncy}>
                <motion.span ref={cat} animate={joined ? { y: [0, -34, 0, -16, 0] } : { y: 0 }} transition={{ duration: 0.9 }}>
                  <Cat id={joined ? me.id : sure.id} size={110} />
                </motion.span>
              </motion.span>
              {/* A receipt that waits for ticks has no shares yet: what the reader's is they say themselves, on the screen after this one. */}
              {sure.owed > 0 && !split.waits && <p><span data-copy={plainAmount(sure.owed, split.currency)}>{t.invite.yourShare(money(sure.owed, split.currency))}</span></p>}
              <Tap className="link" onClick={() => void refuse(sure)}>{t.invite.notMe}</Tap>
            </>
          ) : (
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
                  {!split.waits && <small data-copy={plainAmount(owed, split.currency)}>{money(owed, split.currency)}</small>}
                </motion.button>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* The button comes with the choice and says it back: "I'm Dan". Before that the question over the cats is all there is to
          answer, and a button that could only repeat it had nothing to add. */}
      <AnimatePresence initial={false}>
        {picked && !sure && (
          <motion.div className="footer" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={spring.quick}>
            <Button busy={busy && !joined} onClick={() => void accept(picked, false)}>{t.invite.itsMe(picked.name)}</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
