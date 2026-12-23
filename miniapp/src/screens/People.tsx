import { rankPeople } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { finder } from "../lib/find.ts";
import { haptic } from "../telegram.ts";
import { Avatar, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Search, Tap, spring } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import "./people.css";

/** The user first, then friends: those they split with most often lead. */
export function useRanked(added: readonly string[] = []): string[] {
  const { me, people, splits } = useApp((s) => s);
  return useMemo(() => {
    const past = splits.filter((s) => s.kind === "expense").map((s) => ({ people: s.members.map((m) => m.id), date: s.date }));
    return [me.id, ...rankPeople(people, past, added).map(({ id }) => id)];
  }, [me, people, splits, added]);
}

/** From this many people on, a list of them gets a field to look one up. */
const MANY = 8;

/**
 * Looking a friend up by name in a list too long to take in at a glance.
 * `field` is null while the list is short; `shown` are the people to list.
 */
export function useFriendSearch(ids: readonly string[], id: string): { field: React.ReactNode; shown: readonly string[]; typed: boolean } {
  const state = useApp((s) => s);
  const [text, setText] = useState("");
  const found = finder(text);
  const shown = found ? ids.filter((person) => found(nameOf(state, person))) : ids;
  const field = ids.length >= MANY ? <Search id={id} value={text} hint={t.home.findFriend} onChange={setText} /> : null;
  return { field, shown, typed: found !== null };
}

/**
 * People as rows. Several can be ticked, or, with `single`, one tap is the
 * answer and the row that holds it now stands out.
 */
export function Roster({ ids, picked, single = false, onPick }: {
  ids: readonly string[]; picked: readonly string[]; single?: boolean; onPick: (id: string) => void;
}) {
  const state = useApp((s) => s);
  return (
    <div className="list roster" role={single ? "radiogroup" : "group"}>
      <AnimatePresence initial={false}>
        {ids.map((id) => {
          const on = picked.includes(id);
          return (
            <motion.div key={id} layout="position" transition={spring.quick} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}>
              <Tap className={on ? "row on" : "row"} role={single ? "radio" : "checkbox"} aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => onPick(id)}>
                <Avatar id={id} />
                <span className="row-text">
                  <span className="row-title">{nameOf(state, id)}</span>
                  {isGrey(id) && <span className="row-note">{t.flow.people.notHere}</span>}
                </span>
                {single
                  ? on && <span className="roster-mark"><Icon name="check" size={20} /></span>
                  : <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>}
              </Tap>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** A quiet line that turns into a field for a new friend's name. */
export function AddFriend({ open: first = false, onAdded }: { open?: boolean; onAdded: (id: string) => void }) {
  const store = useStore();
  const [open, setOpen] = useState(first);
  if (!open) {
    return <Tap className="link add-friend" onClick={() => setOpen(true)}><Icon name="friend" size={18} />{t.flow.people.add}</Tap>;
  }
  return <NewPerson focus={!first} add={(name) => store.addPerson(name)} onAdded={onAdded} />;
}

export function NewPerson({ add, onAdded, focus = false }: { add: (name: string) => Promise<string>; onAdded: (id: string) => void; focus?: boolean }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      onAdded(await add(name.trim()));
      setName("");
      haptic.success();
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="new-person" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <Cat id={name.trim() ? `p-${name.trim()}` : "p"} size={40} />
      <input id="new-person" value={name} maxLength={35} placeholder={t.flow.people.newName} autoComplete="off" autoFocus={focus} enterKeyHint="done"
        onChange={(event) => setName(event.target.value)} />
      <Button submit className="small" busy={busy} disabled={!name.trim()}>{t.add}</Button>
    </form>
  );
}
