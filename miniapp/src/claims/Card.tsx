import { type SplitLine, unassigned } from "@nonbank/core";
import type { ReactNode } from "react";
import type { Split } from "../data/store.ts";
import { nameOf, useApp } from "../data/view.ts";
import { listOrCount } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Tap } from "../ui/kit.tsx";
import { CodeKey } from "./Code.tsx";
import { c } from "./words.ts";

/*
 * What can be done about a split that waits stands where it belongs, and
 * not in one heap at the bottom of its card. There were five things to tap
 * there, two of them alike and about different matters, and a code for
 * those without Telegram looked like a second way to send it in Telegram.
 * Now: not to wait is said with the waiting (Waits), the reader's own
 * ticks are changed at the receipt they are seen on (Again), and the
 * bottom of the card is about sending it alone (WaitsFoot).
 */

/**
 * On the card of a split that waits for ticks, where the card of any other
 * says what it comes to for the reader: what it waits for. That is the
 * reader, others, or a hand, once everyone has ticked and something is
 * left over. `lines`: its receipt, once it is here.
 *
 * While it waits for others, the way not to is right under those words:
 * anyone in it can tick for them, as they always could, and that ends it.
 */
export function Waits({ split, lines }: { split: Split; lines: readonly SplitLine[] | null }) {
  const nav = useNav();
  const state = useApp((s) => s);
  const me = state.me.id;
  const todo = split.waiting?.todo ?? [];
  const others = todo.filter((id) => id !== me);
  const names = listOrCount(others.map((id) => nameOf(state, id)));
  const loose = lines ? unassigned(lines, split.members.map((member) => member.id)).length : 0;
  // Nobody left to ask: why it isn't shared out is known with the receipt.
  if (todo.length === 0 && !lines) return null;
  return (
    <div className="notice waits">
      <Icon name="clock" size={18} />
      <div>
        <p>
          {todo.length === 0 ? (loose > 0 ? c.card.loose(loose) : c.card.unclear)
            : !todo.includes(me) ? c.card.them(names)
            : todo.length === 1 ? c.card.you : c.card.youAnd(names)}
        </p>
        {others.length > 0 && (
          <Tap className="link waits-skip" onClick={() => nav.open({ name: "compose", split: split.id, flow: true })}>
            <span>{c.card.finish}</span><Icon name="next" size={14} />
          </Tap>
        )}
      </div>
    </div>
  );
}

/**
 * Next to the heading of its receipt, where the reader's ticks are seen as
 * their cat under what they had: the way to change them while it waits.
 * Whoever is still asked has a button for their first ticks instead.
 */
export function Again({ split }: { split: Split }) {
  const nav = useNav();
  const me = useApp((s) => s.me.id);
  if (!split.waiting || split.waiting.todo.includes(me) || !split.members.some((member) => member.id === me)) return null;
  return (
    <Tap className="link waits-again" onClick={() => nav.open({ name: "claim", id: split.id, card: true })}>
      <Icon name="edit" size={16} />{c.card.again}
    </Tap>
  );
}

/**
 * The bottom of that card: how the split gets to those who are to tick.
 * Asked for their own ticks, the reader has those first. Then the card's
 * own way to send the split to friends (`send`), which now asks them for
 * theirs: quieter under the reader's own ticks, and gone once there is
 * nobody left to ask.
 *
 * While somebody asked can't see the split in the app, the ways that need
 * no Telegram stand in a line of their own under that button, and say so:
 * the link to its page in a browser (`onWeb`), and that page as a code for
 * the people at the table (Code.tsx). The card's own link for a friend
 * without Telegram is that first one: `send` is asked to leave it out.
 */
export function WaitsFoot({ split, send, onWeb }: { split: Split; send: (web: boolean) => ReactNode; onWeb: () => void }) {
  const nav = useNav();
  const me = useApp((s) => s.me.id);
  const todo = split.waiting?.todo ?? [];
  const around = todo.some(isGrey);
  return (
    <>
      {todo.includes(me) && (
        <div className="waits-first"><Button icon="check" onClick={() => nav.open({ name: "claim", id: split.id, card: true })}>{c.card.mark}</Button></div>
      )}
      {todo.length === 0
        ? <Button icon="edit" onClick={() => nav.open({ name: "compose", split: split.id, flow: true })}>{c.card.rest}</Button>
        : send(!around)}
      {around && (
        <p className="waits-web">
          <span>{c.code.without}</span>
          <Tap className="link" onClick={onWeb}><Icon name="link" size={16} />{c.code.link}</Tap>
          <CodeKey split={split} />
        </p>
      )}
    </>
  );
}
