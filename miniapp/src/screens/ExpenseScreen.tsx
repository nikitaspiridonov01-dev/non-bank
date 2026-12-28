import { type ExpenseLine, type SplitLine, categoryOf } from "@nonbank/core";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp, useStore } from "../data/view.ts";
import { piles } from "../lib/bench.ts";
import { unnamedTitle } from "../lib/categories.ts";
import { addedByRepeat, paidByPhone } from "../lib/feed.ts";
import { day, dayAndTime, money } from "../lib/format.ts";
import { typing } from "../lib/typed.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Row, Section, fit } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Bench } from "./Bench.tsx";
import { CardHead } from "./CardHead.tsx";
import { repeatLabel } from "./DateSheet.tsx";
import { Receipt } from "./SplitScreen.tsx";
import "./expense.css";

/**
 * An expense or income of the user's own, to look at: what it was, what it
 * came to, when, and what there is to it: a note, the receipt it was read
 * from, the repeat that added it. Changing it is one tap away, and so is
 * sharing it with friends.
 */
export function ExpenseScreen({ id }: { id: string }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const expense = state.expenses.find((one) => one.id === id);
  const [deleting, setDeleting] = useState(false);
  if (!expense) {
    // Deleted on another device while it was open here.
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-gone" size={80} asleep />} title={t.expense.gone} note={t.expense.goneNote} />
      </div>
    );
  }
  const me = state.me.id;
  const { amount, currency, income, note } = expense;
  const kind = categoryOf(state.categories, expense.category);
  const title = expense.title || unnamedTitle(kind, income);
  const now = Math.floor(Date.now() / 1000);
  const lines: SplitLine[] = (expense.lines ?? []).map((line: ExpenseLine, i) => ({ ...line, id: `l${i}`, assignees: [] }));
  // What a repeat has added says so, and leads to the rule while there still is one.
  const repeat = addedByRepeat(id) ? state.repeats.find((one) => id.startsWith(`${one.id}.`)) : undefined;
  // And so does what was paid for with the phone: from there it can also be told to stop.
  const byPhone = paidByPhone(id);
  const sum = new Map([[me, amount]]);
  const text = money(amount, currency, income ? "always" : "auto");

  const remove = () => {
    haptic.warning("drop");
    nav.close();
    void store.deleteExpense(id);
    toast(t.expenses.deleted, { label: t.undo, run: () => void store.saveExpense(expense) });
  };

  return (
    <div className="layer expense">
      <div className="scroll">
        <div className="hero">
          <Sky />
          <Header plain>
            <IconButton icon="edit" label={t.edit} onClick={() => nav.open({ name: "compose", expense, card: true })} />
            <IconButton icon="trash" label={t.delete} onClick={() => setDeleting(true)} />
          </Header>
          {/* As on the card of a split: what it was, of what kind and when, and under that what it came to. */}
          <CardHead emoji={kind.emoji} title={title} kind={kind} when={expense.date > now ? t.expense.planned(day(expense.date)) : dayAndTime(expense.date)} />
          <p className={income ? "card-amount plus" : "card-amount"} style={{ fontSize: fit(text, 48) }}>
            <Money amount={amount} currency={currency} sign={income ? "always" : "auto"} />
          </p>
          {/* The user's cat with what it came to in coins, as on the screen it was typed on. */}
          <div className="expense-bench">
            <Bench people={[me]} piles={piles(amount, typing(amount, currency), sum, sum)} payers={[me]} beat={0} free={false} label={title} />
          </div>
        </div>

        <div className="split-page">
          {/* Its kind is said in the head. What else there is to say about it has a line: how it came by itself, which leads to where that is set. */}
          {(repeat || byPhone) && (
            <div className="list expense-facts">
              <Row className="expense-repeats" left={<span className="tile"><Icon name={repeat ? "repeat" : "phone"} size={20} /></span>} title={repeat ? t.repeats : t.byPhone}
                right={<>{repeat && repeatLabel(repeat.rule, expense.date)}<Icon name="next" size={18} /></>} onClick={() => nav.open(repeat ? { name: "compose", repeat } : { name: "pay" })} />
            </div>
          )}
          {lines.length > 0 && <Receipt lines={lines} bought={expense.bought} currency={currency} />}
          {note && <Section><p className="split-note">{note}</p></Section>}
          {!repeat && !byPhone && lines.length === 0 && !note && <p className="expense-none">{income ? t.expense.plainIncome : t.expense.plain}</p>}
        </div>
        {/* What comes in is nobody else's. The button follows what the card says; under a card longer than the screen it waits at the bottom. */}
        {!income && (
          <div className="footer">
            <Button icon="people" kind="quiet" onClick={() => nav.open({ name: "compose", expense, flow: true, card: true })}>{t.expense.split}</Button>
          </div>
        )}
      </div>
      <Confirm open={deleting} title={income ? t.expenses.deleteIncomeAsk : t.expenses.deleteAsk} note={t.expenses.deleteNote} yes={t.delete}
        onYes={remove} onClose={() => setDeleting(false)} />
    </div>
  );
}
