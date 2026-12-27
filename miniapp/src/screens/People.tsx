import { rankPeople } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { nameOf, useApp } from "../data/view.ts";
import { finder } from "../lib/find.ts";
import { useGroups } from "../lib/groups.ts";
import { useNav } from "../nav.tsx";
import { Avatar, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Row, Search, Tap, spring } from "../ui/kit.tsx";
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
  const groups = useGroups();
  // By their name, or by the name of a group they are in.
  const shown = found ? ids.filter((person) => found(nameOf(state, person), ...groups.filter(({ people }) => people.includes(person)).map(({ name }) => name))) : ids;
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
            <motion.div key={id} className={on ? "on" : undefined} layout="position" transition={spring.quick} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}>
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

/**
 * The way to a new friend, who gets a screen of their own: a quiet line, or,
 * where there is nobody to pick yet, a row like the ones people are in.
 */
export function AddFriend({ row = false, onAdded }: { row?: boolean; onAdded?: (id: string) => void }) {
  const nav = useNav();
  const open = () => nav.open({ name: "person", onAdded });
  if (!row) return <Tap className="link add-friend" onClick={open}><Icon name="friend" size={18} />{t.flow.people.add}</Tap>;
  return (
    <div className="list">
      <Row left={<span className="tile add-friend-tile"><Icon name="friend" /></span>} title={t.flow.people.add} right={<Icon name="next" size={18} />} onClick={open} />
    </div>
  );
}
