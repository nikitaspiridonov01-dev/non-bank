// Rows that several screens show.

import { type ByCurrency, type Expense, categoryOf, position } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { byValue, nameOf, payers, useApp } from "../data/view.ts";
import { unnamedTitle } from "../lib/categories.ts";
import { addedByRepeat, paidByPhone } from "../lib/feed.ts";
import { money, plainAmount } from "../lib/format.ts";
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

export function SplitRow({ split, onClick }: { split: Split; onClick: () => void }) {
  const me = useApp((state) => state.me);
  const people = useApp((state) => state.people);
  const name = (id: string) => nameOf({ me, people }, id);
  const unsent = useApp((state) => state.unsent.get(split.id));
  if (split.kind === "payback") {
    const paid = payers(split);
    const to = split.members.find((m) => m.owed > 0)?.id ?? "";
    return (
      <Row left={<Tile emoji={split.emoji} unsent={unsent} />} title={t.split.paidBack(name(paid[0] ?? ""), name(to))}
        note={t.split.payback} right={<Money amount={split.total} currency={split.currency} />} onClick={onClick} />
    );
  }
  const stand = position(split.members, me.id);
  // The whole bill: that is the sum a purchase is remembered by, and found by in the list. Under it, what it did to who owes
  // whom. Who paid and what of it is the user's own are on its card: here they were a third and a fourth figure next to those two.
  return (
    <Row
      left={<Tile emoji={split.emoji} came={madeByPlan(split.id) && "repeat"} unsent={unsent} />}
      title={split.title || t.compose.new}
      right={
        <>
          <Money amount={split.total} currency={split.currency} />
          {/* Its receipt is still being ticked: what it does to who owes whom isn't known yet. */}
          {split.waiting ? <small className="note">{t.split.waits}</small>
            : stand.kind === "lent" ? <small className="note" data-copy={plainAmount(stand.amount, split.currency)}>{t.split.lent(money(stand.amount, split.currency))}</small>
            : stand.kind === "borrowed" ? <small className="note minus" data-copy={plainAmount(stand.amount, split.currency)}>{t.split.owe(money(stand.amount, split.currency))}</small>
            : <small className="note">{stand.kind === "even" ? t.split.even : t.split.notYours}</small>}
        </>
      }
      onClick={onClick}
    />
  );
}

/** An expense or income of the user's own. Read from a receipt, it says how much the receipt lists. Paid for with a phone that didn't say the sum, it asks for it. */
export function ExpenseRow({ expense, onClick }: { expense: Expense; onClick: () => void }) {
  const kind = useApp((state) => categoryOf(state.categories, expense.category));
  const items = (expense.lines ?? []).filter((line) => line.kind === "item").length;
  return (
    <Row left={<Tile emoji={kind.emoji} came={addedByRepeat(expense.id) ? "repeat" : paidByPhone(expense.id) && "phone"} />} title={expense.title || unnamedTitle(kind, expense.income)}
      note={[items > 0 ? t.receipt.items(items) : "", expense.note].filter(Boolean).join(" · ")}
      right={expense.amount === 0 ? <span className="link">{t.howMuch}</span>
        : <Money amount={expense.amount} currency={expense.currency} sign={expense.income ? "always" : "auto"} className={expense.income ? "plus" : ""} />}
      onClick={onClick} />
  );
}
