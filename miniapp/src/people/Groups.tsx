// Groups of friends.
//
// A group is a name the user gives to some of their friends: the flat, the
// trip, the office. A friend can be in several. It does two things: the
// list of friends can be narrowed to it, and where a split asks who is in
// it, a tap on the group picks all of them. It is the user's own sorting:
// it lives in their Telegram cloud (packages/core/src/friends.ts), the
// server knows nothing of it, and the friends don't see it.
//
// A group is made and changed on a screen of its own, laid out like the one
// a friend is added on: its name is typed at once, and whoever is ticked
// comes to stand in the grass at the top.

import { type FriendGroup, GROUP_KEY, MAX_GROUPS, MAX_GROUP_NAME, cleanGroupName, groupLine, groupsWith, toggled } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { newId } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { useGroups } from "../lib/groups.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatars, Cat } from "../ui/Cat.tsx";
import { restKeys } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, IconButton, Sheet, Tap, spring, typedInto } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Roster, useRanked } from "../screens/People.tsx";
import { f } from "./words.ts";
import "./groups.css";

/** As many cats as stand side by side at the top of a group; the rest are a number. */
const STANDING = 5;

/**
 * A group on a screen of its own: a new one, or one to rename, to put
 * friends into and take them out of, or to delete. `first` are the friends
 * a new one begins with.
 */
export function GroupScreen({ id, first = [] }: { id?: string; first?: readonly string[] }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const was = useGroups().find((group) => group.id === id);
  const [name, setName] = useState(was?.name ?? "");
  const [people, setPeople] = useState<readonly string[]>(was?.people ?? first);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const friends = useRanked().filter((person) => person !== state.me.id);
  const typed = cleanGroupName(name);
  const here = friends.filter((person) => people.includes(person));

  const save = async () => {
    if (!typed || here.length === 0 || busy) return;
    setBusy(true);
    try {
      await store.note([groupLine({ id: was?.id ?? newId(12), name: typed, people: here })]);
      haptic.success();
      nav.close();
    } catch (error) {
      toast(explain(error));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!was) return;
    try {
      await store.note([], [GROUP_KEY + was.id]);
      haptic.success("drop");
      toast(f.groupDeleted(was.name));
      nav.close();
    } catch (error) {
      toast(explain(error));
    }
  };

  return (
    <div className="layer group garden">
      <div className="hero group-hero">
        <Sky />
        <Header plain>{was && <IconButton icon="trash" label={t.delete} onClick={() => setDeleting(true)} />}</Header>
        {/* Whoever is in the group stands in the grass; nobody yet, and the place waits for them. */}
        <div className="group-place" aria-hidden="true">
          <AnimatePresence initial={false} mode="popLayout">
            {here.slice(0, here.length > STANDING ? STANDING - 1 : STANDING).map((person) => (
              <motion.span key={person} layout="position" className="group-cat" initial={{ y: -70, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                exit={{ y: 12, opacity: 0, transition: { duration: 0.12 } }} transition={spring.bouncy}>
                <Cat id={person} size={64} />
              </motion.span>
            ))}
            {here.length > STANDING && <motion.b key="more" layout="position" className="group-more">+{here.length - STANDING + 1}</motion.b>}
            {here.length === 0 && <motion.span key="none" className="group-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{f.groupNobody}</motion.span>}
          </AnimatePresence>
        </div>
        <span className="hero-ground" />
      </div>
      <form className="group-form" onSubmit={(event) => { event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
        <h1>{was ? f.group : f.groupNew}</h1>
        <input id="group-name" value={name} maxLength={MAX_GROUP_NAME} placeholder={f.groupName} autoComplete="off" autoCapitalize="words" enterKeyHint="done"
          ref={was ? undefined : typedInto} onChange={(event) => setName(event.target.value)} />
      </form>
      {/* The keys lie over the foot of the screen, and nothing moves for them or for the finger that looks through the list over them:
          they went at its first touch once, and the list jerked in the hand. Who picks a friend is done with the name: then they go. */}
      <div className="scroll group-people">
        <Roster ids={friends} picked={people} onPick={(person) => { restKeys(); setPeople(people.includes(person) ? people.filter((other) => other !== person) : [...people, person]); }} />
      </div>
      <div className="footer">
        <Button busy={busy} disabled={!typed || here.length === 0} onClick={() => void save()}>
          {typed && here.length > 0 ? f.groupSave(here.length) : !typed ? f.groupNeedsName : f.groupNeedsPeople}
        </Button>
      </div>
      <Confirm open={deleting} title={f.groupDeleteAsk(was?.name ?? "")} note={f.groupDeleteNote} yes={t.delete} onYes={() => void remove()} onClose={() => setDeleting(false)} />
    </div>
  );
}

/**
 * The groups as a row of chips over a list of friends: all of them, or one
 * group. The one picked can be changed by the pencil next to it, and the
 * plus makes a new one, while there is room for more.
 */
export function GroupChips({ value, onChange }: { value: string | null; onChange: (group: string | null) => void }) {
  const nav = useNav();
  const groups = useGroups();
  const on = groups.find((group) => group.id === value);
  // The one that is picked is seen whole: at the edge of the row the pencil came over it.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [bar, chip] = [row.current?.getBoundingClientRect(), row.current?.querySelector(".chip.on")?.getBoundingClientRect()];
    if (bar && chip) row.current!.scrollBy({ left: chip.left + chip.width / 2 - bar.left - bar.width / 2, behavior: "smooth" });
  }, [value]);
  return (
    <div className="group-bar">
      <div ref={row} className="chips group-chips" role="radiogroup" aria-label={f.groups}>
        {groups.length > 0 && <Tap className={on ? "chip" : "chip on"} role="radio" aria-checked={!on} feel="select" onClick={() => onChange(null)}>{f.groupAll}</Tap>}
        {groups.map((group) => (
          <Tap key={group.id} className={group.id === on?.id ? "chip on" : "chip"} role="radio" aria-checked={group.id === on?.id} aria-label={f.groupChip(group.name, group.people.length)}
            feel="select" onClick={() => onChange(group.id)}>
            {group.name}<small>{group.people.length}</small>
          </Tap>
        ))}
        {groups.length < MAX_GROUPS && (
          <Tap className="chip group-add" onClick={() => nav.open({ name: "group" })}><Icon name="plus" size={16} />{groups.length === 0 ? f.groupNew : f.groupNewShort}</Tap>
        )}
      </div>
      {on && <IconButton icon="edit" label={f.groupEdit(on.name)} onClick={() => nav.open({ name: "group", id: on.id })} />}
    </div>
  );
}

/**
 * On the page of a friend: the groups they are in, each a tap from the
 * screen it is changed on, and the way to put them into another.
 */
export function FriendGroups({ id, children }: { id: string; children?: React.ReactNode }) {
  const nav = useNav();
  const store = useStore();
  const state = useApp((s) => s);
  const groups = useGroups();
  const [choosing, setChoosing] = useState(false);
  const mine = groupsWith(groups, id);
  const name = nameOf(state, id);
  const add = () => (groups.length === 0 ? nav.open({ name: "group", first: [id] }) : setChoosing(true));
  const toggle = (group: FriendGroup) => void store.note([groupLine(toggled(group, id))]).catch((error) => toast(explain(error)));
  return (
    <div className="friend-chips">
      {mine.map((group) => (
        <Tap key={group.id} className="chip in-group" aria-label={f.groupEdit(group.name)} onClick={() => nav.open({ name: "group", id: group.id })}>
          <Icon name="people" size={16} />{group.name}
        </Tap>
      ))}
      <Tap className="chip" onClick={add}><Icon name="plus" size={16} />{f.groupShort}</Tap>
      {children}
      <Sheet open={choosing} onClose={() => setChoosing(false)} title={f.groupsOf(name)}>
        <div className="list roster group-pick" role="group">
          {groups.map((group) => {
            const on = group.people.includes(id);
            return (
              <Tap key={group.id} className={on ? "row on" : "row"} role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => toggle(group)}>
                <span className="tile"><Icon name="people" /></span>
                <span className="row-text">
                  <span className="row-title">{group.name}</span>
                  <span className="row-note"><Avatars ids={group.people} size={20} max={6} /></span>
                </span>
                <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
              </Tap>
            );
          })}
        </div>
        {groups.length < MAX_GROUPS && (
          <Tap className="link group-pick-new" onClick={() => { setChoosing(false); nav.open({ name: "group", first: [id] }); }}><Icon name="plus" size={18} />{f.groupNew}</Tap>
        )}
      </Sheet>
    </div>
  );
}
