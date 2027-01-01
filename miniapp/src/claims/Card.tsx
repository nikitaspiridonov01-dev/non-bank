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

/**
 * On the card of a split that waits for ticks, where the card of any other
 * says what it comes to for the reader: what it waits for. That is the
 * reader, others, or a hand, once everyone has ticked and something is
 * left over. `lines`: its receipt, once it is here.
 */
export function Waits({ split, lines }: { split: Split; lines: readonly SplitLine[] | null }) {
  const state = useApp((s) => s);
  const me = state.me.id;
  const todo = split.waiting?.todo ?? [];
  const names = listOrCount(todo.filter((id) => id !== me).map((id) => nameOf(state, id)));
  const loose = lines ? unassigned(lines, split.members.map((member) => member.id)).length : 0;
  // Nobody left to ask: why it isn't shared out is known with the receipt.
  if (todo.length === 0 && !lines) return null;
  return (
    <div className="notice waits">
      <Icon name="clock" size={18} />
      <p>
        {todo.length === 0 ? (loose > 0 ? c.card.loose(loose) : c.card.unclear)
          : !todo.includes(me) ? c.card.them(names)
          : todo.length === 1 ? c.card.you : c.card.youAnd(names)}
      </p>
    </div>
  );
}

/**
 * What the reader can do about it, at the bottom of that card. Asked for
 * their ticks, that comes first. Then the card's own way to send the split
 * to friends (`children`), which now asks them for theirs: quieter under
 * the reader's own ticks, and gone once there is nobody left to ask.
 * While somebody asked can't see the split in the app, a key next to that
 * shows its page as a code for the people at the table (Code.tsx).
 * Under it, quietly: the reader's own ticks can be changed while it waits,
 * and anyone in it can share it out by hand and end the waiting.
 */
export function WaitsFoot({ split, children }: { split: Split; children: ReactNode }) {
  const nav = useNav();
  const me = useApp((s) => s.me.id);
  const todo = split.waiting?.todo ?? [];
  const asked = todo.includes(me);
  const inIt = split.members.some((member) => member.id === me);
  const mark = () => nav.open({ name: "claim", id: split.id, card: true });
  const finish = () => nav.open({ name: "compose", split: split.id, flow: true });
  return (
    <>
      {asked && <div className="waits-first"><Button icon="check" onClick={mark}>{c.card.mark}</Button></div>}
      {todo.length === 0 ? <Button icon="edit" onClick={finish}>{c.card.rest}</Button>
        : todo.some(isGrey) ? <div className="waits-send">{children}<CodeKey split={split} /></div>
        : children}
      {(todo.length > 0 || inIt) && (
        <p className="waits-ways">
          {inIt && !asked && <Tap className="link" onClick={mark}>{c.card.again}</Tap>}
          {todo.length > 0 && <Tap className="link" onClick={finish}>{c.card.finish}</Tap>}
        </p>
      )}
    </>
  );
}
