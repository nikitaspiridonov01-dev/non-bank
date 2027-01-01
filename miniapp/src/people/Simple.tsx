// The debts of a group in fewer transfers.
//
// Whoever owes one member who owes another pays that other one at once:
// everyone pays and gets as much as before, in fewer transfers. The plan of
// it is made by the server of what the apps of the group have told it
// (simplify.ts of core, lib/simple.ts). It is a setting of the group, one
// for everyone who sees it, and on unless somebody has turned it off. A quiet
// line under the members of the group, whose sums it changes, says which, and
// opens the switch over a picture of what it does. (It was a second key under
// the name of the group at first, next to the key of what the group takes by
// itself: two of them there were heavy.)
//
// What the plan has the user pay or get stands at the members of the group,
// where it always did. Under them is what it has the others pay each other.
// Two friends without Telegram can't say that one has paid the other: the
// user says it for them there. And the page of a friend, whose sum counts
// what a plan has changed, says so.

import { type Move, inCurrency } from "@nonbank/core";
import { Fragment, type MouseEvent, useMemo, useRef, useState } from "react";
import type { Group } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { money } from "../lib/format.ts";
import { movesOf } from "../lib/simple.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Confirm, Money, Row, Section, Switch, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { f } from "./words.ts";
import "./simple.css";

/** So many transfers between the others are listed at once. One row that says "1 more" would take the place of that one. */
const MOVES_FIRST = 4;

/** The line that says whether the debts are simplified, and opens the switch. */
export function SimpleKey({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <Tap className="group-simple" data-on={on} onClick={onClick}>
      <Icon name="swap" size={16} />
      <span>{f.simpleKey[on ? "on" : "off"]}</span>
      <Icon name="next" size={14} />
    </Tap>
  );
}

/** One way of the picture: who pays whom, and how many transfers that is. The one that holds is lit. */
function Way({ lit, people }: { lit: boolean; people: readonly string[] }) {
  return (
    <div className={lit ? "simple-way lit" : "simple-way"}>
      <span className="simple-chain">
        {people.map((id, i) => (
          <Fragment key={id}>
            {i > 0 && <span className="simple-arrow"><i /><Icon name="next" size={14} /></span>}
            <Avatar id={id} size={34} />
          </Fragment>
        ))}
      </span>
      <small>{f.simpleCount(people.length - 1)}</small>
    </div>
  );
}

/** All of the row turns the switch, not only the switch at its end. */
function flip({ target, currentTarget }: MouseEvent) {
  if (target instanceof Element && !target.closest("button")) currentTarget.querySelector<HTMLElement>('[role="switch"]')?.click();
}

/**
 * The switch itself, in a sheet: turned, it holds at once. Over it, the
 * same debt paid both ways: `through` one of the group `to` another, and
 * to that other one at once. `waiting` are those who are yet to come into
 * a group that has nothing to simplify before they have. Nothing here is
 * there or gone with the switch: it stays under the finger that turns it.
 */
export function Simple({ on, busy, through, to, waiting, onChange }: {
  on: boolean; busy: boolean; through: string; to: string; waiting: string | null; onChange: (on: boolean) => void;
}) {
  const me = useApp((state) => state.me.id);
  return (
    <>
      <div className="simple-picture" aria-hidden="true">
        <Way lit={!on} people={[me, through, to]} />
        <Way lit={on} people={[me, to]} />
      </div>
      <div className="list simple-switch" onClick={flip}>
        <Row title={f.simpleIs[on ? "on" : "off"]} right={<Switch on={on} label={f.simpleTitle} onChange={(next) => { if (!busy) onChange(next); }} />} />
      </div>
      {/* On a small screen in a wordy language the words are what gives way: they scroll, and the switch stays where it is. */}
      <div className="simple-words">
        <p className="simple-how">{f.simpleHow}</p>
        {waiting !== null && <p className="simple-how">{f.simpleWaits(waiting)}</p>}
        <p className="leave-note">{f.ruleNote}</p>
      </div>
    </>
  );
}

/**
 * Under the members of a group: what its plan has the others pay each
 * other, the largest first. A transfer between two friends without Telegram
 * is the user's to mark as paid.
 */
export function Plan({ group }: { group: Group }) {
  const store = useStore();
  const state = useApp((s) => s);
  const { me, splits, settings, rates } = state;
  const [everything, setEverything] = useState(false);
  const [paying, setPaying] = useState<Move | null>(null);
  /** The one that was asked about last stays in the sheet while that goes. */
  const asked = useRef<Move | null>(null);
  if (paying) asked.current = paying;
  const moves = useMemo(() => {
    const worth = ([, , currency, amount]: Move) => inCurrency({ [currency]: amount }, settings.currency, rates).amount;
    return movesOf(group, splits, me.id).sort((a, b) => worth(b) - worth(a));
  }, [group, splits, me.id, settings.currency, rates]);
  if (moves.length === 0) return null;
  const name = (id: string) => nameOf(state, id);
  const listed = everything || moves.length <= MOVES_FIRST + 1 ? moves : moves.slice(0, MOVES_FIRST);
  const paid = async ([from, to, currency, amount]: Move) => {
    try {
      await store.payBack(from, to, amount, currency, group.id);
      haptic.success();
      toast(f.planDone);
    } catch (error) {
      haptic.error();
      toast(explain(error));
    }
  };
  const [from = "", to = "", currency = "", amount = 0] = asked.current ?? [];
  /** Two friends without Telegram can't say that one has paid the other: those transfers are the user's to mark. */
  const theirs = ([payer, payee]: Move) => isGrey(payer) && isGrey(payee);
  return (
    <Section title={f.planTitle}>
      {moves.some(theirs) && <p className="group-plan-note">{f.planNote}</p>}
      <div className="list group-plan">
        {/* Each name has a line of its own: two long ones in one line were both cut short. */}
        {listed.map((move) => {
          const [payer, payee, inWhat, sum] = move;
          return (
            <Row key={`${payer} ${payee} ${inWhat}`} left={<span className="avatars"><Avatar id={payer} /><Avatar id={payee} /></span>}
              title={name(payer)} note={f.planTo(name(payee))} right={<Money amount={sum} currency={inWhat} />}
              onClick={theirs(move) ? () => setPaying(move) : undefined} />
          );
        })}
        {listed.length < moves.length && (
          <Row className="all-friends" left={<span className="tile all-friends-tile"><Icon name="swap" /></span>} title={f.planMore(moves.length - listed.length)}
            right={<Icon name="down" size={18} />} onClick={() => setEverything(true)} />
        )}
      </div>
      <Confirm open={paying !== null} kind="main" icon="check" title={f.planAsk} note={f.planAskNote(name(from), name(to), money(amount, currency))} yes={f.planYes}
        onYes={() => { if (paying) void paid(paying); }} onClose={() => setPaying(null)} />
    </Section>
  );
}

/**
 * On the page of a friend: the sum at its top counts what the plans of
 * groups have changed between the two, and the splits under it don't add
 * up to it. It says in which group, and leads there.
 */
export function SimpleNote({ id }: { id: string }) {
  const nav = useNav();
  const groups = useApp((state) => state.groups);
  const changed = groups.filter(({ plan }) => plan?.shifts.some(([person, , amount]) => person === id && amount !== 0));
  const [first] = changed;
  if (!first) return null;
  return (
    <Tap className="simple-note" onClick={() => nav.open({ name: "group", id: first.id })}>
      <Icon name="swap" size={16} />
      <span>{f.simpleIn(first.name, changed.length - 1)}</span>
      <Icon name="next" size={14} />
    </Tap>
  );
}
