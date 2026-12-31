// Groups of friends, as they are made and changed.
//
// A group is a name for some of the user's friends: the flat, the trip, the
// office. A friend can be in several. The splits that are said to be of it
// are counted together on its page (Group.tsx), and where a split asks who
// is in it, a tap on the group picks all of them. The server keeps it (its
// groups.ts): whoever comes into it by a link sees it as well, and can
// change it like anyone in it.
//
// It is made and changed on a screen of its own, laid out like the one a
// friend is added on: its name is typed at once, and whoever is ticked
// comes to sit in the clearing at the top. Nobody has to be: the others can
// be invited once the group is there. A new one is also told there which
// splits it takes by itself (Rule.tsx); of one that is there, its own page
// says that.

import { type GroupRule, MAX_GROUPS, MAX_GROUP_NAME, cleanGroupName } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Group } from "../data/store.ts";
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
import { Rule, RuleKey } from "./Rule.tsx";
import { f } from "./words.ts";
import "./groups.css";

/** As many cats as stand side by side at the top of a group; the rest are a number. */
const STANDING = 5;

/**
 * A group on a screen of its own: a new one, or one to rename, to put
 * friends into and take them out of, or to be done with. `first` are the
 * friends a new one begins with.
 */
export function GroupEdit({ id, first = [] }: { id?: string; first?: readonly string[] }) {
  const store = useStore();
  const nav = useNav();
  const me = useApp((state) => state.me.id);
  const was = useGroups().find((group) => group.id === id);
  const [name, setName] = useState(was?.name ?? "");
  const [people, setPeople] = useState<readonly string[]>(was?.people ?? first);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** Which splits a new one takes by itself, and whether that is being said. */
  const [rule, setRule] = useState<GroupRule>("marked");
  const [ruling, setRuling] = useState(false);
  const friends = useRanked().filter((person) => person !== me);
  const typed = cleanGroupName(name);
  const here = friends.filter((person) => people.includes(person));
  /** With one friend the rules that take anything are one, said by the name of that friend. */
  const only = useApp((state) => (here.length === 1 ? nameOf(state, here[0]!) : null));
  /** Someone else sees it as well: then it isn't the user's to delete, only to leave. */
  const shared = (was?.joined.length ?? 0) > 0;

  const save = async () => {
    if (!typed || busy) return;
    setBusy(true);
    try {
      if (was) {
        const [add, remove] = [here.filter((person) => !was.people.includes(person)), was.people.filter((person) => !here.includes(person))];
        if (typed !== was.name || add.length + remove.length > 0) await store.changeGroup(was.id, { ...(typed === was.name ? {} : { name: typed }), add, remove });
        haptic.success();
        nav.close();
      } else {
        const made = await store.createGroup(typed, here, rule);
        haptic.success();
        nav.replace({ name: "group", id: made });
        // What its rule has taken of the splits there were is said, as it is where a rule is changed.
        const brought = store.state.splits.filter((split) => split.group === made).length;
        if (brought > 0) toast(f.groupBrought(brought));
      }
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };
  const leave = async () => {
    if (!was) return;
    // The page of the group lies under this screen, and has nothing more to show either.
    nav.close();
    nav.close();
    try {
      await store.leaveGroup(was.id);
      haptic.success("drop");
      toast(shared ? f.groupLeftIt(was.name) : f.groupDeleted(was.name));
    } catch (error) {
      toast(explain(error));
    }
  };

  return (
    <div className="layer group camp">
      <div className="hero group-hero">
        <Sky />
        <Header plain>{was && <IconButton icon={shared ? "exit" : "trash"} label={shared ? f.groupLeave : t.delete} onClick={() => setLeaving(true)} />}</Header>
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
        {/* The keys go for it: the sheet it opens has nothing to type. */}
        {!was && <RuleKey rule={rule} friend={only} onClick={() => { restKeys(); setRuling(true); }} />}
      </form>
      {/* The keys lie over the foot of the screen, and nothing moves for them or for the finger that looks through the list over them:
          they went at its first touch once, and the list jerked in the hand. Who picks a friend is done with the name: then they go. */}
      <div className="scroll group-people">
        <Roster ids={friends} picked={people} onPick={(person) => { restKeys(); setPeople(people.includes(person) ? people.filter((other) => other !== person) : [...people, person]); }} />
      </div>
      <div className="footer">
        <Button busy={busy} disabled={!typed} onClick={() => void save()}>{!typed ? f.groupNeedsName : f.groupSave(here.length)}</Button>
      </div>
      <Sheet open={ruling} onClose={() => setRuling(false)} title={f.ruleTitle}>
        <Rule before={rule} friend={only} onSave={(picked) => { setRule(picked); setRuling(false); }} />
      </Sheet>
      <Confirm open={leaving} icon={shared ? "exit" : "trash"} title={shared ? f.groupLeaveAsk(was?.name ?? "") : f.groupDeleteAsk(was?.name ?? "")}
        note={shared ? f.groupLeaveNote : f.groupDeleteNote} yes={shared ? f.groupLeaveYes : t.delete} onYes={() => void leave()} onClose={() => setLeaving(false)} />
    </div>
  );
}

/**
 * The way to another group: a key by the title of the page of friends, in
 * the colour that leads on. It stood after the groups in their row once,
 * and was out of sight as soon as there were two of them.
 */
export function NewGroup() {
  const nav = useNav();
  const groups = useGroups();
  if (groups.length >= MAX_GROUPS) return null;
  return <Tap className="group-add" onClick={() => nav.open({ name: "groupEdit" })}><Icon name="plus" size={18} />{f.groupNew}</Tap>;
}

/**
 * On the page of a friend: the groups they are in, each a tap from its own
 * page, and the way to put them into another.
 */
export function FriendGroups({ id, children }: { id: string; children?: React.ReactNode }) {
  const nav = useNav();
  const store = useStore();
  const state = useApp((s) => s);
  const { groups } = state;
  const [choosing, setChoosing] = useState(false);
  const mine = groups.filter((group) => group.people.includes(id));
  const name = nameOf(state, id);
  const add = () => (groups.length === 0 ? nav.open({ name: "groupEdit", first: [id] }) : setChoosing(true));
  const toggle = ({ id: group, people }: Group) =>
    void store.changeGroup(group, people.includes(id) ? { remove: [id] } : { add: [id] }).catch((error) => toast(explain(error)));
  return (
    <div className="friend-chips">
      {mine.map((group) => (
        <Tap key={group.id} className="chip in-group" onClick={() => nav.open({ name: "group", id: group.id })}>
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
          <Tap className="link group-pick-new" onClick={() => { setChoosing(false); nav.open({ name: "groupEdit", first: [id] }); }}><Icon name="plus" size={18} />{f.groupNew}</Tap>
        )}
      </Sheet>
    </div>
  );
}
