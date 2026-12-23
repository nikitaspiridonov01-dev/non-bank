// Rows that several screens show.

import { type ByCurrency, type Expense, categoryOf, position } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { byValue, nameOf, payers, useApp } from "../data/view.ts";
import { categoryTitle } from "../lib/categories.ts";
import { addedByRepeat } from "../lib/feed.ts";
import { day, money } from "../lib/format.ts";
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
  // What it cost the user, like any expense in the list; under it, what it did to who owes whom.
  const share = split.members.find((member) => member.id === me.id)?.owed ?? 0;
  return (
    <Row
      left={<Tile emoji={split.emoji} repeats={madeByPlan(split.id)} unsent={unsent} />}
      title={split.title || t.compose.new}
      note={<>{date}{paid.length === 1 ? t.split.paid(name(paid[0]!)) : t.split.severalPaid(paid.length)} <Money amount={split.total} currency={split.currency} className="inline" /></>}
      right={
        <>
          {share > 0 && <Money amount={share} currency={split.currency} />}
          {stand.kind === "lent" ? <small className="note plus">{t.split.lent(money(stand.amount, split.currency))}</small>
            : stand.kind === "borrowed" ? <small className="note minus">{t.split.owe(money(stand.amount, split.currency))}</small>
            : <small className="note">{stand.kind === "even" ? t.split.even : t.split.notYours}</small>}
        </>
      }
      onClick={onClick}
    />
  );
}

/** An expense or income of the user's own. Read from a receipt, it says how much the receipt lists. */
export function ExpenseRow({ expense, onClick }: { expense: Expense; onClick: () => void }) {
  const kind = useApp((state) => categoryOf(state.categories, expense.category));
  const items = (expense.lines ?? []).filter((line) => line.kind === "item").length;
  return (
    <Row left={<Tile emoji={kind.emoji} repeats={addedByRepeat(expense.id)} />} title={expense.title || categoryTitle(kind)}
      note={[items > 0 ? t.receipt.items(items) : "", expense.note].filter(Boolean).join(" · ")}
      right={<Money amount={expense.amount} currency={expense.currency} sign={expense.income ? "always" : "auto"} className={expense.income ? "plus" : ""} />}
      onClick={onClick} />
  );
}
