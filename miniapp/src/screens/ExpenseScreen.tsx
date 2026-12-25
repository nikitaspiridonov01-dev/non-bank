import { type ExpenseLine, type SplitLine, categoryOf } from "@nonbank/core";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp, useStore } from "../data/view.ts";
import { piles } from "../lib/bench.ts";
import { categoryTitle } from "../lib/categories.ts";
import { addedByRepeat } from "../lib/feed.ts";
import { day, dayAndTime, money } from "../lib/format.ts";
import { typing } from "../lib/typed.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Row, Section, Sheet, Tap, fit } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Bench } from "./Bench.tsx";
import { repeatLabel } from "./DateSheet.tsx";
import { Paper } from "./SplitScreen.tsx";
import "./expense.css";

/** Lines of a receipt on the card itself; the rest is one tap away. */
const RECEIPT_FIRST = 3;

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
  const [whole, setWhole] = useState(false);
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
  const title = expense.title || categoryTitle(kind);
  const now = Math.floor(Date.now() / 1000);
  const lines: SplitLine[] = (expense.lines ?? []).map((line: ExpenseLine, i) => ({ ...line, id: `l${i}`, assignees: [] }));
  // What a repeat has added says so, and leads to the rule while there still is one.
  const repeat = addedByRepeat(id) ? state.repeats.find((one) => id.startsWith(`${one.id}.`)) : undefined;
  const sum = new Map([[me, amount]]);
  const text = money(amount, currency, income ? "always" : "auto");

  const remove = () => {
    haptic.warning();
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
          <div className="split-head">
            <span className="split-emoji"><Pic emoji={kind.emoji} size={48} /></span>
            <div>
              <h1>{title}</h1>
              <p className="split-when">{expense.date > now ? t.expense.planned(day(expense.date)) : dayAndTime(expense.date)}</p>
            </div>
          </div>
          <p className={income ? "expense-amount plus" : "expense-amount"} style={{ fontSize: fit(text, 56) }}>
            <Money amount={amount} currency={currency} sign={income ? "always" : "auto"} />
          </p>
          {/* The user's cat with what it came to in coins, as on the screen it was typed on. */}
          <div className="expense-bench">
            <Bench people={[me]} piles={piles(amount, typing(amount, currency), sum, sum)} payers={[me]} beat={0} free={false} label={title} />
          </div>
        </div>

        <div className="split-page">
          {/* What there is to say about it, a line each: its kind, and the repeat that added it, which leads to the rule. */}
          <div className="list expense-facts">
            <Row left={<span className="tile"><Pic emoji={kind.emoji} size={28} /></span>} title={t.expense.kind} right={categoryTitle(kind)} />
            {repeat && (
              <Row className="expense-repeats" left={<span className="tile"><Icon name="repeat" size={20} /></span>} title={t.repeats}
                right={<>{repeatLabel(repeat.rule, expense.date)}<Icon name="next" size={18} /></>} onClick={() => nav.open({ name: "compose", repeat })} />
            )}
          </div>
          {lines.length > 0 && (
            <Section title={t.split.receipt} action={lines.length > RECEIPT_FIRST ? <Tap className="link" onClick={() => setWhole(true)}>{t.split.showAll}</Tap> : null}>
              <Paper lines={lines.slice(0, RECEIPT_FIRST)} currency={currency} short={lines.length > RECEIPT_FIRST} owners={false} />
            </Section>
          )}
          {note && <Section><p className="split-note">{note}</p></Section>}
          {!repeat && lines.length === 0 && !note && <p className="expense-none">{income ? t.expense.plainIncome : t.expense.plain}</p>}
        </div>
        {/* What comes in is nobody else's. The button follows what the card says; under a card longer than the screen it waits at the bottom. */}
        {!income && (
          <div className="footer">
            <Button icon="people" kind="quiet" onClick={() => nav.open({ name: "compose", expense, flow: true, card: true })}>{t.expense.split}</Button>
          </div>
        )}
      </div>
      <Sheet open={whole} onClose={() => setWhole(false)} title={t.split.wholeReceipt(lines.length)} tall>
        <div className="scroll"><Paper lines={lines} currency={currency} total owners={false} /></div>
      </Sheet>
      <Confirm open={deleting} title={income ? t.expenses.deleteIncomeAsk : t.expenses.deleteAsk} note={t.expenses.deleteNote} yes={t.delete}
        onYes={remove} onClose={() => setDeleting(false)} />
    </div>
  );
}
