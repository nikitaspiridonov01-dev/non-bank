import { type Expense, type Repeat, categoryOf } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Plan } from "../data/store.ts";
import { nameOf, useApp, useStore } from "../data/view.ts";
import { categoryTitle, unnamedTitle } from "../lib/categories.ts";
import { useWallets } from "../lib/chain.ts";
import { type Item, feed, monthTotals, planned, timeline } from "../lib/feed.ts";
import { finder } from "../lib/find.ts";
import { day, daysFromToday, money, month as monthName } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { restKeys } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { IconButton, Money, Rolling, Section, Swipe, Tap, fit, typedInto } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { ExpenseRow, SplitRow } from "./rows.tsx";
import "./feed.css";

const FIRST_PAGE = 30;

/**
 * Everything that happened, in one list: the user's own expenses and the
 * splits, newest first, under what the month has cost so far and what is
 * coming up. The list goes back as far as there is anything; turned to an
 * earlier month, it shows that month alone.
 */
export function Feed() {
  const store = useStore();
  const nav = useNav();
  /** What is still to come is a rule or a plan: there is nothing of it to look at yet, only to change. */
  const onEdit = (what: { repeat?: Repeat; plan?: Plan }) => nav.open({ name: "compose", ...what });
  const state = useApp((s) => s);
  const { expenses, splits, plans, repeats, categories, settings, rates, me } = state;
  const [back, setBack] = useState(0);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  // What happened at the addresses the user watches is among the rest, and counts with it.
  const { part, feed: chain } = useWallets();

  const now = Math.floor(Date.now() / 1000);
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
  const after = new Date(today.getFullYear(), today.getMonth() - back + 1, 1);
  const length = Math.round((after.getTime() - first.getTime()) / 86_400_000);
  const inMonth = ({ date }: { date: number }) => date * 1000 >= first.getTime() && date * 1000 < after.getTime();
  // What the month cost: the user's own expenses and their shares of the splits.
  const entries = useMemo(() => [...feed(expenses, splits, me.id, categories, now), ...chain.entries], [expenses, splits, me.id, categories, now, chain]);
  const totals = monthTotals(entries.filter(inMonth), length, settings.currency, rates);
  const spent = money(totals.spent, settings.currency);
  const next = planned(expenses, repeats, plans, now);

  const items = useMemo(() => timeline(expenses, splits, now, chain.items), [expenses, splits, now, chain]);
  const found = finder(search);
  /** A split is also found by who is in it, an expense by what its receipt lists. */
  const words = (item: Item) => [
    item.title, item.note, ...categories.filter((c) => c.id === item.category).map(categoryTitle),
    ...(item.expense?.lines ?? []).map((line) => line.name), ...(item.split?.members ?? []).map(({ id }) => nameOf(state, id)),
  ];
  const scope = found ? items.filter((item) => found(...words(item))) : back === 0 ? items : items.filter(inMonth);
  const shown = found ? scope : scope.filter((item) => category === null || item.category === category);
  const used = categories.filter(({ id }) => scope.some((item) => item.category === id));
  const days = byDay(shown.slice(0, pages * FIRST_PAGE));

  const remove = (expense: Expense) => {
    haptic.warning("drop");
    void store.deleteExpense(expense.id);
    toast(t.expenses.deleted, { label: t.undo, run: () => void store.saveExpense(expense) });
  };
  const turn = (by: number) => { haptic.select(); setBack((n) => Math.max(0, n + by)); setCategory(null); setPages(1); };

  // Nothing of the user's yet: the page above says where to begin.
  if (items.length === 0 && next.length === 0) return null;
  return (
    <>
      <Section>
        <div className="month">
          <header>
            <div>
              <p>{t.expenses.spent(monthName(first.getTime() / 1000))}</p>
              <h2 style={{ fontSize: fit(spent, 34) }}><Rolling text={spent} /></h2>
            </div>
            <IconButton icon="back" label={monthName(first.getTime() / 1000 - 86_400)} onClick={() => turn(1)} />
            <IconButton icon="next" label={t.today} disabled={back === 0} onClick={() => turn(-1)} />
          </header>
          <Days key={back} totals={totals.days} currency={settings.currency} first={first} today={back === 0 ? today.getDate() : null} />
          {(totals.earned > 0 || totals.missing.length > 0) && (
            <p className="month-note">{[totals.earned > 0 && t.expenses.earned(money(totals.earned, settings.currency)), totals.missing.length > 0 && t.notCounted(totals.missing.join(", "))].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      </Section>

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
                    <span><i><Pic emoji={emoji} size={32} /></i><span className="plan-marks">{plan.rule && <Icon name="repeat" size={16} />}<Icon name="people" size={16} /></span></span>
                    <b>{title}</b>
                    <Money amount={own > 0 ? own : total} currency={currency} />
                    <small>{when}</small>
                  </Tap>
                );
              }
              const { title, category: of, amount, currency, income } = repeat?.template ?? expense!;
              const kind = categoryOf(categories, of);
              return (
                <Tap key={id} className="plan" onClick={() => (repeat ? onEdit({ repeat }) : nav.open({ name: "expense", id: expense!.id }))}>
                  <span><i><Pic emoji={kind.emoji} size={32} /></i>{repeat && <Icon name="repeat" size={16} />}</span>
                  <b>{title || unnamedTitle(kind, income)}</b>
                  <Money amount={amount} currency={currency} sign={income ? "always" : "auto"} className={income ? "plus" : ""} />
                  <small>{when}</small>
                </Tap>
              );
            })}
          </div>
        </Section>
      )}

      {items.length > 0 && (
        <Section>
          {/* The field of the search goes to the top of the screen as it is taken (ui/frame.ts): what is found has the room under it. */}
          <div className="filters">
            <IconButton icon={searching ? "close" : "search"} label={searching ? t.close : t.expenses.search}
              onClick={() => { if (searching) restKeys(); setSearching(!searching); setSearch(""); setPages(1); }} />
            {searching ? (
              <input id="expense-search" ref={typedInto} value={search} placeholder={t.expenses.search} autoComplete="off" enterKeyHint="search" data-finds=""
                onChange={(event) => setSearch(event.target.value)} />
            ) : (
              <div className="chips">
                <Tap className={category === null ? "chip on" : "chip"} feel="select" onClick={() => setCategory(null)}>{t.expenses.all}</Tap>
                {used.map((c) => (
                  <Tap key={c.id} className={category === c.id ? "chip on" : "chip"} feel="select" onClick={() => setCategory(category === c.id ? null : c.id)}><Pic emoji={c.emoji} size={16} /> {categoryTitle(c)}</Tap>
                ))}
              </div>
            )}
          </div>
          <div className={searching ? "feed searching" : "feed"}>
            {days.length === 0 && <p className="home-none">{found ? t.nothingFound : t.expenses.emptyMonth}</p>}
            {days.map(([title, ofDay]) => (
              <div key={title} className="day-group">
                <h3 className="day">{title}</h3>
                <div className="list">
                  <AnimatePresence initial={false}>
                    {ofDay.map((item) => (
                      <motion.div key={item.id} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} style={{ overflow: "hidden" }}>
                        {item.expense
                          ? <Swipe label={t.delete} icon="trash" danger onSwipe={() => remove(item.expense!)}><ExpenseRow expense={item.expense} onClick={() => nav.open({ name: "expense", id: item.id })} /></Swipe>
                          : item.split ? <SplitRow split={item.split} onClick={() => nav.open({ name: "split", id: item.id })} />
                          : part && <part.Row id={item.id} />}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            ))}
            {shown.length > pages * FIRST_PAGE && <motion.div onViewportEnter={() => setPages((n) => n + 1)} style={{ height: 1 }} />}
          </div>
        </Section>
      )}
    </>
  );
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

function byDay(items: readonly Item[]): [string, Item[]][] {
  const days = new Map<string, Item[]>();
  for (const item of items) {
    const title = day(item.date);
    days.set(title, [...(days.get(title) ?? []), item]);
  }
  return [...days];
}
