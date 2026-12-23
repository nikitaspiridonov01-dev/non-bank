// Rows that several screens show.

import { type ByCurrency, position } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { byValue, nameOf, payers, useApp } from "../data/view.ts";
import { day } from "../lib/format.ts";
import { madeByPlan } from "../lib/plan.ts";
import { Avatar } from "../ui/Cat.tsx";
import { Money, Row, Tile } from "../ui/kit.tsx";

/** What a person owes or is owed, each currency on its own line. */
export function Sums({ sums }: { sums: ByCurrency }) {
  const entries = byValue(sums, useApp((state) => state));
  return (
    <>
      {entries.slice(0, 2).map(([currency, amount]) => (
        <Money key={currency} amount={Math.abs(amount)} currency={currency} className={amount > 0 ? "plus" : "minus"} />
      ))}
      {entries.length > 2 && <small className="note">+{entries.length - 2}</small>}
    </>
  );
}

/** "owes you", "you owe", or both when it depends on the currency. */
export function standing(sums: ByCurrency): string {
  const values = Object.values(sums);
  if (values.length === 0) return t.home.settled;
  if (values.every((v) => v > 0)) return t.home.owesYou;
  if (values.every((v) => v < 0)) return t.home.youOwe;
  return `${t.home.owesYou}, ${t.home.youOwe}`;
}

export function PersonRow({ id, sums, onClick }: { id: string; sums: ByCurrency; onClick: () => void }) {
  const name = useApp((state) => nameOf(state, id));
  return <Row left={<Avatar id={id} />} title={name} note={standing(sums)} right={<Sums sums={sums} />} onClick={onClick} />;
}

export function SplitRow({ split, withDay = false, onClick }: { split: Split; withDay?: boolean; onClick: () => void }) {
  const me = useApp((state) => state.me);
  const people = useApp((state) => state.people);
  const name = (id: string) => nameOf({ me, people }, id);
  const unsent = useApp((state) => state.unsent.get(split.id));
  const paid = payers(split);
  const date = withDay ? `${day(split.date)} · ` : "";
  if (split.kind === "payback") {
    const to = split.members.find((m) => m.owed > 0)?.id ?? "";
    return (
      <Row left={<Tile emoji={split.emoji} unsent={unsent} />} title={t.split.paidBack(name(paid[0] ?? ""), name(to))}
        note={date + t.split.payback} right={<Money amount={split.total} currency={split.currency} />} onClick={onClick} />
    );
  }
  const stand = position(split.members, me.id);
  return (
    <Row
      left={<Tile emoji={split.emoji} repeats={madeByPlan(split.id)} unsent={unsent} />}
      title={split.title || t.compose.new}
      note={<>{date}{paid.length === 1 ? t.split.paid(name(paid[0]!)) : t.split.severalPaid(paid.length)} <Money amount={split.total} currency={split.currency} className="inline" /></>}
      right={
        stand.kind === "lent" || stand.kind === "borrowed"
          ? <><small className="note">{stand.kind === "lent" ? t.split.youLent : t.split.youBorrowed}</small>
              <Money amount={stand.amount} currency={split.currency} className={stand.kind === "lent" ? "plus" : "minus"} /></>
          : <small className="note">{stand.kind === "even" ? t.split.even : t.split.notYours}</small>
      }
      onClick={onClick}
    />
  );
}
