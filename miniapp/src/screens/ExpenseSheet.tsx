import { type RepeatRule, GENERAL, minorDigits } from "@nonbank/core";
import { useState } from "react";
import { newId } from "../data/store.ts";
import { t } from "../i18n/index.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { day, weekday } from "../lib/format.ts";
import { guess } from "../lib/guess.ts";
import { type Key, press, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { haptic, requestWriteAccess } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Keypad, Segmented, Sheet, Tap, TypedAmount, useShake } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { categoryTitle } from "./Categories.tsx";
import { CurrencySheet } from "./Currencies.tsx";
import { DateSheet } from "./DateSheet.tsx";
import type { Editing } from "./Expenses.tsx";
import "./expense.css";

/** When a repeating expense is added and the bot writes about it. */
const TIME = "10:00";

/** A new expense, or one to change. `editing` is null when the sheet is closed. */
export function ExpenseSheet({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  return (
    <Sheet open={editing !== null} onClose={onClose}>
      {editing && <Editor {...editing} onDone={onClose} />}
    </Sheet>
  );
}

function Editor({ expense, repeat, onDone }: Editing & { onDone: () => void }) {
  const store = useStore();
  const { settings, categories, me } = useApp((s) => s);
  const from = repeat?.template ?? expense;
  const [income, setIncome] = useState(from?.income ?? false);
  const [currency, setCurrency] = useState(from?.currency ?? settings.currency);
  const [text, setText] = useState(typing(from?.amount ?? 0, currency));
  const [title, setTitle] = useState(from?.title ?? "");
  const [category, setCategory] = useState(from?.category ?? GENERAL);
  const [picked, setPicked] = useState(from !== undefined);
  const [date, setDate] = useState<number | null>(expense?.date ?? null);
  const [rule, setRule] = useState<RepeatRule | null>(repeat?.rule ?? null);
  const [open, setOpen] = useState<"currency" | "date" | null>(null);
  const [writing, setWriting] = useState(false);
  const [shaking, shake] = useShake();

  const amount = typedAmount(text, currency);
  const key = (k: Key) => {
    const next = press(text, k, currency);
    if (next === text && k !== "back") return shake();
    setText(next);
  };
  const when = new Date((date ?? Math.floor(Date.now() / 1000)) * 1000);
  const rules: { label: string; rule: RepeatRule | null }[] = [
    { label: t.expense.repeats.never, rule: null },
    { label: t.expense.repeats.month(when.getDate()), rule: { every: "month", days: [when.getDate()], time: TIME } },
    { label: t.expense.repeats.week(weekday(((when.getDay() + 6) % 7) + 1)), rule: { every: "week", days: [((when.getDay() + 6) % 7) + 1], time: TIME } },
    { label: t.expense.repeats.year(new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short" }).format(when)), rule: { every: "year", month: when.getMonth() + 1, day: when.getDate(), time: TIME } },
  ];
  const ahead = rule !== null || (date !== null && date * 1000 > Date.now());

  const save = async () => {
    if (amount === 0) return shake();
    const template = { income, amount, currency, category, title: title.trim(), note: from?.note ?? "" };
    onDone();
    haptic.success();
    try {
      if (rule) {
        // From the chosen day on, that day included.
        const start = Math.floor(new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime() / 1000) - 60;
        await store.saveRepeat({ id: repeat?.id ?? newId(8), rule, template, done: repeat && rule === repeat.rule ? repeat.done : start });
        if (expense) await store.deleteExpense(expense.id);
      } else {
        await store.saveExpense({ ...template, id: expense?.id ?? newId(8), date: date ?? Math.floor(Date.now() / 1000) });
        if (repeat) await store.deleteRepeat(repeat.id);
      }
      if (ahead && settings.remind && !me.canWrite) await store.setCanWrite(await requestWriteAccess());
    } catch (error) {
      toast(explain(error));
    }
  };
  const remove = () => {
    onDone();
    if (repeat) void store.deleteRepeat(repeat.id);
    if (expense) void store.deleteExpense(expense.id);
    toast(t.expenses.deleted, {
      label: t.undo,
      run: () => { if (repeat) void store.saveRepeat(repeat); if (expense) void store.saveExpense(expense); },
    });
  };

  return (
    <form className="expense" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="expense-top">
        <Segmented label={t.expense.new} value={income ? "in" : "out"} onChange={(value) => { setIncome(value === "in"); if (!picked) setCategory(value === "in" ? "salary" : GENERAL); }}
          options={[{ value: "out", label: t.expense.spent }, { value: "in", label: t.expense.income }]} />
        {from && <IconButton icon="trash" label={t.delete} onClick={remove} />}
      </div>
      <TypedAmount parts={typedParts(text, currency, t.locale)} currency={currency} onCurrency={() => setOpen("currency")} shaking={shaking} />
      <div className="line-name">
        <input id="expense-title" value={title} maxLength={60} placeholder={t.expense.titleHint} autoComplete="off" enterKeyHint="done"
          onFocus={() => setWriting(true)} onBlur={() => setWriting(false)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
          onChange={(event) => {
            setTitle(event.target.value);
            const found = guess(event.target.value);
            if (found && !picked && !income) setCategory(found.category);
          }} />
        <Tap className="expense-date" onClick={() => setOpen("date")}><Icon name="calendar" size={18} />{day(date ?? Date.now() / 1000)}</Tap>
      </div>
      <div className="expense-categories">
        {[...categories].sort((a, b) => Number(b.id === category) - Number(a.id === category)).map((c) => (
          <Tap key={c.id} layout="position" className={c.id === category ? "chip on" : "chip"} feel="select" aria-pressed={c.id === category} onClick={() => { setCategory(c.id); setPicked(true); }}>
            {c.emoji} {categoryTitle(c)}
          </Tap>
        ))}
      </div>
      <div className="expense-categories">
        <span className="expense-repeat"><Icon name="repeat" size={18} /></span>
        {rules.map(({ label, rule: option }) => {
          const on = option?.every === rule?.every;
          return <Tap key={label} className={on ? "chip on" : "chip"} feel="select" aria-pressed={on} onClick={() => setRule(on ? rule : option)}>{label}</Tap>;
        })}
      </div>
      {ahead && settings.remind && <p className="expense-remind"><Icon name="bell" size={16} />{t.expense.remind}</p>}
      {!writing && <Keypad onKey={key} decimals={minorDigits(currency) > 0} />}
      <Button submit disabled={amount === 0}>{from ? t.expense.saveChanges : t.expense.save}</Button>
      <CurrencySheet open={open === "currency"} value={currency} onChoose={setCurrency} onClose={() => setOpen(null)} />
      <DateSheet open={open === "date"} value={date} future onChoose={(next) => { setDate(next); if (rule) setRule(null); }} onClose={() => setOpen(null)} />
    </form>
  );
}
