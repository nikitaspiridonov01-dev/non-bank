import { type Expense, type Repeat, categoryOf } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Plan } from "../data/store.ts";
import { useApp, useStore } from "../data/view.ts";
import { type Entry, feed, monthTotals, planned } from "../lib/feed.ts";
import { finder } from "../lib/find.ts";
import { day, daysFromToday, money, month as monthName } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Empty, IconButton, Money, Rolling, Row, Section, Swipe, Tap, Tile, fit } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { categoryTitle } from "./Categories.tsx";
import "./expenses.css";

/** The user's own spending, a month at a time. */
export function Expenses() {
  const store = useStore();
  const nav = useNav();
  const onEdit = (what: { expense?: Expense; repeat?: Repeat; plan?: Plan }) => nav.open({ name: "compose", ...what });
  const { expenses, splits, plans, repeats, categories, settings, rates, me } = useApp((s) => s);
  const [back, setBack] = useState(0);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);

  const now = Math.floor(Date.now() / 1000);
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
  const after = new Date(today.getFullYear(), today.getMonth() - back + 1, 1);
  const length = Math.round((after.getTime() - first.getTime()) / 86_400_000);
  const entries = useMemo(() => feed(expenses, splits, me.id, categories, now), [expenses, splits, me.id, categories, now]);
  const ofMonth = entries.filter(({ date }) => date * 1000 >= first.getTime() && date * 1000 < after.getTime());
  const totals = monthTotals(ofMonth, length, settings.currency, rates);
  const spent = (totals.about ? t.approximately : "") + money(totals.spent, settings.currency);
  const next = planned(expenses, repeats, plans, now);
  const titleOf = (entry: Entry) => entry.title || categoryTitle(categoryOf(categories, entry.category));

  const found = finder(search);
  const words = found !== null;
  const shown = found
    ? entries.filter(({ title, note, category: id, expense }) => found(title, note, ...categories.filter((c) => c.id === id).map(categoryTitle), ...(expense?.lines ?? []).map((line) => line.name)))
    : ofMonth.filter((entry) => category === null || entry.category === category);
  const used = categories.filter(({ id }) => ofMonth.some((entry) => entry.category === id));
  const days = byDay(shown);

  const remove = (expense: Expense) => {
    haptic.warning();
    void store.deleteExpense(expense.id);
    toast(t.expenses.deleted, { label: t.undo, run: () => void store.saveExpense(expense) });
  };
  const turn = (by: number) => { haptic.select(); setBack((n) => Math.max(0, n + by)); setCategory(null); };

  return (
    <div className="scroll expenses">
      <div className="month">
        <header>
          <div>
            <p>{t.expenses.spent(monthName(first.getTime() / 1000))}</p>
            <h1 style={{ fontSize: fit(spent, 42) }}><Rolling text={spent} /></h1>
          </div>
          <IconButton icon="back" label={monthName(first.getTime() / 1000 - 86_400)} onClick={() => turn(1)} />
          <IconButton icon="next" label={t.today} disabled={back === 0} onClick={() => turn(-1)} />
        </header>
        <Days key={back} totals={totals.days} currency={settings.currency} first={first} today={back === 0 ? today.getDate() : null} />
        {(totals.earned > 0 || totals.missing.length > 0) && (
          <p className="month-note">{[totals.earned > 0 && t.expenses.earned(money(totals.earned, settings.currency)), totals.missing.length > 0 && t.notCounted(totals.missing.join(", "))].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      {next.length > 0 && !searching && (
        <Section title={t.expenses.planned}>
          <div className="planned">
            {next.map(({ id, date, expense, repeat, plan }) => {
              const when = daysFromToday(date) <= 1 ? day(date) : t.expenses.inDays(daysFromToday(date));
              if (plan) {
                // A split to come: its picture, and of its total what will be the user's own.
                const { title, emoji, total, currency, members } = plan.split;
                const own = members.find((member) => member.id === me.id)?.owed ?? 0;
                return (
                  <Tap key={id} className="plan shared" aria-label={`${title}, ${t.plan.split}, ${money(total, currency)}, ${when}`} onClick={() => onEdit({ plan })}>
                    <span><i>{emoji}</i><span className="plan-marks">{plan.rule && <Icon name="repeat" size={16} />}<Icon name="people" size={16} /></span></span>
                    <b>{title}</b>
                    <Money amount={own > 0 ? own : total} currency={currency} />
                    <small>{when}</small>
                  </Tap>
                );
              }
              const { title, category: of, amount, currency, income } = repeat?.template ?? expense!;
              const kind = categoryOf(categories, of);
              return (
                <Tap key={id} className="plan" onClick={() => onEdit(repeat ? { repeat } : { expense: expense! })}>
                  <span><i>{kind.emoji}</i>{repeat && <Icon name="repeat" size={16} />}</span>
                  <b>{title || categoryTitle(kind)}</b>
                  <Money amount={amount} currency={currency} sign={income ? "always" : "auto"} className={income ? "plus" : ""} />
                  <small>{when}</small>
                </Tap>
              );
            })}
          </div>
        </Section>
      )}

      <Section>
        <div className="filters">
          <IconButton icon={searching ? "close" : "search"} label={searching ? t.close : t.expenses.search} onClick={() => { setSearching(!searching); setSearch(""); }} />
          {searching ? (
            <input id="expense-search" autoFocus value={search} placeholder={t.expenses.search} autoComplete="off" onChange={(event) => setSearch(event.target.value)} />
          ) : (
            <div className="chips">
              <Tap className={category === null ? "chip on" : "chip"} feel="select" onClick={() => setCategory(null)}>{t.expenses.all}</Tap>
              {used.map((c) => (
                <Tap key={c.id} className={category === c.id ? "chip on" : "chip"} feel="select" onClick={() => setCategory(category === c.id ? null : c.id)}>{c.emoji} {categoryTitle(c)}</Tap>
              ))}
            </div>
          )}
        </div>
        {days.length === 0 ? (
          <Empty picture={<Cat id={me.id} size={70} asleep />} title={words ? t.nothingFound : t.expenses.empty} note={words ? "" : t.expenses.emptyNote} />
        ) : days.map(([title, ofDay]) => (
          <div key={title}>
            <h3 className="day">{title}</h3>
            <div className="list">
              <AnimatePresence initial={false}>
                {ofDay.map((entry) => (
                  <motion.div key={entry.id} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} style={{ overflow: "hidden" }}>
                    {entry.expense
                      ? <Swipe label={t.delete} icon="trash" danger onSwipe={() => remove(entry.expense!)}><Line entry={entry} title={titleOf(entry)} onClick={() => onEdit({ expense: entry.expense! })} /></Swipe>
                      : <Line entry={entry} title={titleOf(entry)} onClick={() => nav.open({ name: "split", id: entry.id })} />}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}

function Line({ entry, title, onClick }: { entry: Entry; title: string; onClick: () => void }) {
  // A share of a split that the server doesn't have yet.
  const unsent = useApp((s) => (entry.expense ? undefined : s.unsent.get(entry.id)));
  return (
    <Row left={<Tile emoji={entry.emoji} repeats={entry.repeated} unsent={unsent} />} title={title}
      note={entry.expense ? about(entry.expense) : entry.of !== null && entry.of !== entry.amount ? t.expenses.shareOf(money(entry.of, entry.currency)) : t.expenses.share}
      right={<Money amount={entry.amount} currency={entry.currency} sign={entry.income ? "always" : "auto"} className={entry.income ? "plus" : ""} />} onClick={onClick} />
  );
}

/** Under the title of the user's own expense: how much its receipt lists, and the note. */
function about({ lines = [], note }: Expense): string {
  const items = lines.filter((line) => line.kind === "item").length;
  return [items > 0 ? t.receipt.items(items) : "", note].filter(Boolean).join(" · ");
}

/** A bar for every day. Slide along them to see what each day cost. */
function Days({ totals, currency, first, today }: { totals: readonly number[]; currency: string; first: Date; today: number | null }) {
  const [at, setAt] = useState<number | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const most = Math.max(...totals, 1);
  const find = (event: React.PointerEvent) => {
    const box = bars.current!.getBoundingClientRect();
    const i = Math.max(0, Math.min(totals.length - 1, Math.floor(((event.clientX - box.left) / box.width) * totals.length)));
    if (i !== at) { haptic.select(); setAt(i); }
  };
  const date = (i: number) => Math.floor(new Date(first.getFullYear(), first.getMonth(), i + 1, 12).getTime() / 1000);
  return (
    <div className="days">
      <p className={at === null ? "days-label" : "days-label on"}>{at !== null && <>{day(date(at))} <b>{money(totals[at]!, currency)}</b></>}</p>
      <div className="days-bars" ref={bars} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); find(event); }}
        onPointerMove={(event) => { if (event.buttons > 0 || event.pointerType === "mouse") find(event); }}
        onPointerUp={() => setAt(null)} onPointerCancel={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        {totals.map((total, i) => (
          <i key={i} className={`${at === i ? "on" : ""}${today === i + 1 ? " today" : ""}${today !== null && i + 1 > today ? " ahead" : ""}`}>
            {/* Square root: one rent must not flatten every other day. */}
            <motion.b initial={{ scaleY: 0 }} animate={{ scaleY: total === 0 ? 0.05 : 0.1 + 0.9 * Math.sqrt(total / most) }} transition={{ type: "spring", stiffness: 200, damping: 22, delay: i * 0.008 }} />
          </i>
        ))}
      </div>
    </div>
  );
}

function byDay(entries: readonly Entry[]): [string, Entry[]][] {
  const days = new Map<string, Entry[]>();
  for (const entry of entries) {
    const title = day(entry.date);
    days.set(title, [...(days.get(title) ?? []), entry]);
  }
  return [...days];
}
