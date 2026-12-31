import { type Expense, type Repeat, categoryOf } from "@nonbank/core";
import { motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Plan } from "../data/store.ts";
import { nameOf, useApp, useStore } from "../data/view.ts";
import { categoryTitle, unnamedTitle } from "../lib/categories.ts";
import { useWallets } from "../lib/chain.ts";
import { type Item, feed, monthTotals, planned, timeline } from "../lib/feed.ts";
import { findable, sought } from "../lib/find.ts";
import { day, daysFromToday, money, month as monthName, monthOfYear, plainAmount } from "../lib/format.ts";
import { byDay } from "../lib/near.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { restKeys } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { IconButton, Money, Rolling, Said, Section, Swipe, Tap, fit, typedInto } from "../ui/kit.tsx";
import { Long } from "../ui/Long.tsx";
import { shut } from "../ui/moves.ts";
import { Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { ExpenseRow, SplitRow } from "./rows.tsx";
import "./feed.css";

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
  // What happened at the addresses the user watches is among the rest, and counts with it.
  const { part, feed: chain } = useWallets();

  const now = Math.floor(Date.now() / 1000);
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
  const after = new Date(today.getFullYear(), today.getMonth() - back + 1, 1);
  const length = Math.round((after.getTime() - first.getTime()) / 86_400_000);
  const inMonth = ({ date }: { date: number }) => date * 1000 >= first.getTime() && date * 1000 < after.getTime();
  /** How much of it all has happened by now. The time goes on with every look, and the lists below change with it only when something that was ahead has come. */
  const past = [...expenses, ...splits].reduce((n, { date }) => (date <= now ? n + 1 : n), 0);
  // What the month cost: the user's own expenses and their shares of the splits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const entries = useMemo(() => [...feed(expenses, splits, me.id, categories, now), ...chain.entries], [expenses, splits, me.id, categories, past, chain]);
  const totals = monthTotals(entries.filter(inMonth), length, settings.currency, rates);
  const spent = money(totals.spent, settings.currency);
  const next = planned(expenses, repeats, plans, now);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => timeline(expenses, splits, now, chain.items), [expenses, splits, past, chain]);
  const { people } = state;
  /** What each of them is found by. A split is also found by who is in it, an expense by what its receipt lists. Made when it is first looked for, and kept. */
  const words = useMemo(() => {
    const ready = new Map<string, string>();
    return (item: Item): string => {
      let text = ready.get(item.id);
      if (text === undefined) {
        text = findable(
          item.title, item.note, ...categories.filter((c) => c.id === item.category).map(categoryTitle),
          ...(item.expense?.lines ?? []).map((line) => line.name), ...(item.split?.members ?? []).map(({ id }) => nameOf({ me, people }, id)),
        );
        ready.set(item.id, text);
      }
      return text;
    };
    // The words of what changed are made anew with the list it is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, categories, me, people]);
  const { found, used, days } = useMemo(() => {
    const found = sought(search);
    const scope = found ? items.filter((item) => found(words(item))) : back === 0 ? items : items.filter(inMonth);
    const shown = found ? scope : scope.filter((item) => category === null || item.category === category);
    const kinds = new Set(scope.map((item) => item.category));
    return { found, used: categories.filter(({ id }) => kinds.has(id)), days: byDay(shown, ({ date }) => date) };
    // `inMonth` goes by how many months back it is, and by which month this one is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, words, search, category, categories, back, first.getTime()]);

  const remove = async (expense: Expense, row: HTMLElement) => {
    haptic.warning("drop");
    toast(t.expenses.deleted, { label: t.undo, run: () => void store.saveExpense(expense) });
    // The last thing of a day takes the name of the day with it.
    const open = await shut(days.some(({ items }) => items.length === 1 && items[0]!.id === expense.id) ? row.closest<HTMLElement>(".day-group") ?? row : row);
    await store.deleteExpense(expense.id).finally(open);
  };
  const turn = (by: number) => { haptic.select(); setBack((n) => Math.max(0, n + by)); setCategory(null); };

  // Nothing of the user's yet: the page above says where to begin.
  if (items.length === 0 && next.length === 0) return null;
  return (
    <>
      <Section>
        <div className="month">
          {/* A month of another year says which year: the arrows go back as far as there is anything. The line is as long as the card is
              wide, so that the longest of them, "Gastado en septiembre de 2025", stays one line on a narrow phone as well. */}
          <p className="month-title">{t.expenses.spent(first.getFullYear() === today.getFullYear() ? monthName(first.getTime() / 1000) : monthOfYear(first))}</p>
          <header>
            {/* Two buttons stand next to it: on a narrow phone it is set smaller by as much as the phone is narrower. */}
            <h2 style={{ fontSize: `calc(${fit(spent, 34)} * min(1px, 100vw / 393))` }}><span data-copy={plainAmount(totals.spent, settings.currency)}><Rolling text={spent} /></span></h2>
            <IconButton icon="back" label={monthName(first.getTime() / 1000 - 86_400)} onClick={() => turn(1)} />
            {/* Each arrow is called by the month it leads to: "Today" is the key that leads straight back, in the line under them. */}
            <IconButton icon="next" label={monthName(new Date(first.getFullYear(), first.getMonth() + 1, 1).getTime() / 1000)} disabled={back === 0} onClick={() => turn(-1)} />
          </header>
          <Days key={back} totals={totals.days} currency={settings.currency} first={first} today={back === 0 ? today.getDate() : null} onNow={back > 0 ? () => turn(-back) : undefined} />
          {(totals.earned > 0 || totals.missing.length > 0) && (
            <p className="month-note">
              <Said sums={[[totals.earned, settings.currency]]}
                text={[totals.earned > 0 && t.expenses.earned(money(totals.earned, settings.currency)), totals.missing.length > 0 && t.notCounted(totals.missing.join(", "))].filter(Boolean).join(" · ")} />
            </p>
          )}
        </div>
      </Section>

      {/* It stays while something is looked for, though nobody sees it then: gone and back, it would move everything under it. */}
      {next.length > 0 && (
        <Section title={t.expenses.planned}>
          <div className="planned">
            {next.map(({ id, date, expense, repeat, plan }) => {
              const when = daysFromToday(date) <= 1 ? day(date) : t.expenses.inDays(daysFromToday(date));
              if (plan) {
                // A split to come: its picture, and the whole of it, as it will be in the list.
                const { title, emoji, total, currency } = plan.split;
                return (
                  <Tap key={id} className="plan shared" aria-label={`${title}, ${t.plan.split}, ${money(total, currency)}, ${when}`} onClick={() => onEdit({ plan })}>
                    <span><i><Pic emoji={emoji} size={32} /></i><span className="plan-marks">{plan.rule && <Icon name="repeat" size={16} />}<Icon name="people" size={16} /></span></span>
                    <b>{title}</b>
                    <Money amount={total} currency={currency} />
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
          <div className={searching ? "filters asked" : "filters"}>
            <IconButton icon={searching ? "close" : "search"} label={searching ? t.close : t.expenses.search}
              onClick={() => { if (searching) restKeys(); setSearching(!searching); setSearch(""); }} />
            {searching ? (
              <input id="expense-search" ref={typedInto} value={search} placeholder={t.expenses.search} autoComplete="off" enterKeyHint="search" data-finds=""
                onChange={(event) => setSearch(event.target.value)} />
            ) : (
              <div className="chips" onScroll={lose}>
                <Tap className={category === null ? "chip on" : "chip"} feel="select" onClick={() => setCategory(null)}>{t.expenses.all}</Tap>
                {used.map((c) => (
                  <Tap key={c.id} className={category === c.id ? "chip on" : "chip"} feel="select" onClick={() => setCategory(category === c.id ? null : c.id)}><Pic emoji={c.emoji} size={16} /> {categoryTitle(c)}</Tap>
                ))}
              </div>
            )}
          </div>
          <div className={searching ? "feed searching" : "feed"}>
            {days.length === 0 && <p className="home-none">{found ? t.nothingFound : t.expenses.emptyMonth}</p>}
            <Long groups={days} head={({ date }) => day(date)}>
              {(item: Item) => (item.expense
                ? <Swipe label={t.delete} icon="trash" danger onSwipe={(row) => void remove(item.expense!, row)}><ExpenseRow expense={item.expense} onClick={() => nav.open(item.expense!.amount === 0 ? { name: "compose", expense: item.expense! } : { name: "expense", id: item.id })} /></Swipe>
                : item.split ? <SplitRow split={item.split} onClick={() => nav.open({ name: "split", id: item.id })} />
                : part && <part.Row id={item.id} />)}
            </Long>
          </div>
        </Section>
      )}
    </>
  );
}

/** Over how many pixels the chips are lost in front of the key next to them. */
const LOST = 28;
/** The edge they go out at is as soft as they have gone past it: at rest the first of them is whole. */
export function lose({ currentTarget: chips }: React.UIEvent<HTMLElement>): void {
  const by = Math.min(LOST, Math.max(0, Math.round(chips.scrollLeft)));
  chips.toggleAttribute("data-lost", by > 0);
  chips.style.setProperty("--lost", `${by}px`);
}

/** A bar for every day. Slide along them to see what each day cost. */
function Days({ totals, currency, first, today, onNow }: { totals: readonly number[]; currency: string; first: Date; today: number | null; onNow: (() => void) | undefined }) {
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
      <div className="days-top">
        <p className={at === null ? "days-label" : "days-label on"}>{at !== null && <>{day(date(at))} <b>{money(totals[at]!, currency)}</b></>}</p>
        {/* From a month of before, one tap back to this one: in the line that is there anyway, so that nothing moves for it. */}
        {onNow && <Tap className="days-now" onClick={onNow}><Icon name="undo" size={14} />{t.today}</Tap>}
      </div>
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
