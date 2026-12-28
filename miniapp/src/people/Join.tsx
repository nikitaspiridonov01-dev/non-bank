// Somebody opened the link to a group, from a chat most likely.
//
// Whoever is known to be in it, and whoever none of its names can be, has
// nothing to say: the group opens at once, and their cat comes to the fire
// (Group.tsx). Others are asked which of the names is theirs. It is one of
// a friend's, for somebody without Telegram until now, and what was shared
// under it is theirs from then on. The question isn't left out for the last
// name either: a whole chat reads the link.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../data/api.ts";
import type { Joining } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header, useNav } from "../nav.tsx";
import { LinkFailed } from "../screens/Failed.tsx";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Empty, Tap, spring } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Campfire } from "./Campfire.tsx";
import { f } from "./words.ts";
import "../screens/invite.css";
import "./group.css";
import "./join.css";

export function JoinScreen({ token }: { token: string }) {
  const store = useStore();
  const nav = useNav();
  const [asked, setAsked] = useState<Joining | null>(null);
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Still on the screen: whoever has gone back in the meantime isn't brought here again. */
  const here = useRef(false);

  const join = async (person?: string | null): Promise<void> => {
    setFailed(null);
    setBusy(true);
    const known = new Set(store.state.people.map(({ id }) => id));
    try {
      const came = await store.joinGroup(token, person);
      if (!here.current) return;
      const { group, which, fresh } = came;
      setBusy(false);
      if (which.length > 0) {
        setAsked(came);
        // The one name there is, or the one that is like theirs, is only to be said yes to.
        const alike = which.filter(({ likely }) => likely);
        return setChosen(which.length === 1 ? which[0]!.id : alike.length === 1 ? alike[0]!.id : null);
      }
      nav.replace({ name: "group", id: group.id, ...(fresh && { fresh: store.state.people.filter(({ id }) => !known.has(id)).length }) });
    } catch (error) {
      if (!here.current) return;
      setBusy(false);
      if (person !== undefined) haptic.error();
      const code = error instanceof ApiFailure ? error.code : "internal";
      // Somebody was quicker. The names that are left are asked for anew.
      if (code === "taken") { toast(explain(error)); return join(); }
      // With the question on the screen the answer can be given once more.
      if (person !== undefined && (code === "offline" || code === "internal")) return toast(explain(error));
      setFailed({ error });
    }
  };
  useEffect(() => {
    here.current = true;
    void join();
    return () => { here.current = false; };
    // Once for a link: what comes of it is on this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    const full = failed.error instanceof ApiFailure && failed.error.code === "too_often" ? failed.error.detail : null;
    return (
      <div className="layer">
        <Header />
        {full === null ? <LinkFailed error={failed.error} again={() => void join()} />
          : <Empty picture={<Cat id="p-late" size={80} asleep />} title={full === "groups" ? f.joinMany : f.joinFull} note={full === "groups" ? f.joinManyNote : f.joinFullNote} />}
      </div>
    );
  }
  if (!asked) return <div className="layer" data-coming=""><Header /></div>;

  const { group, from, which } = asked;
  const [only, another] = which;
  const picked = which.find(({ id }) => id === chosen);
  return (
    <div className="layer">
      <div className="scroll">
        <div className="hero camp">
          <Sky />
          <Header plain />
          <div className="join-head">
            <h1>{group.name}</h1>
            <p>{f.joinFrom(from.name)}</p>
          </div>
          {/* A place is free at the fire, next to whoever has sent the link. */}
          <div className="group-fireside join-fireside" aria-hidden="true">
            <span className="group-mate"><Cat id={from.id} size={60} /></span>
            <Campfire />
            <span className="group-mate right join-free"><Cat id="p-free" size={60} /><b>?</b></span>
          </div>
          <span className="hero-ground" />
        </div>
        <div className="invite-page">
          <h2>{another ? t.invite.which : f.joinAre(only!.name)}</h2>
          {another ? (
            <div className="invite-cats">
              {which.map(({ id, name }, i) => (
                <motion.button key={id} type="button" className={chosen === id ? "invite-cat on" : "invite-cat"} aria-pressed={chosen === id} disabled={busy}
                  initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.bouncy, delay: Math.min(i, 8) * 0.07 }}
                  onClick={() => { haptic.select(); setChosen(id); }}>
                  <motion.span animate={{ y: chosen === id ? [0, -12, 0] : 0 }} transition={{ duration: 0.35 }}><Cat id={id} size={60} /></motion.span>
                  <b>{name}</b>
                </motion.button>
              ))}
            </div>
          ) : (
            <motion.span className="invite-you" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring.bouncy}><Cat id={only!.id} size={110} /></motion.span>
          )}
          <Tap className="link" disabled={busy} onClick={() => void join(null)}>{another ? f.joinOther : t.invite.notMe}</Tap>
        </div>
      </div>
      {/* It comes with the choice and says it back, as on the invitation to a split. */}
      <AnimatePresence initial={false}>
        {picked && (
          <motion.div className="footer" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={spring.quick}>
            <Button busy={busy} onClick={() => void join(picked.id)}>{t.invite.itsMe(picked.name)}</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
