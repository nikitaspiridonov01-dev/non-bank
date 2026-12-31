import type { RepeatRule } from "@nonbank/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "../i18n/index.ts";
import { day as dayName, daysFromToday, leaf, monthAndYear, weekday, weekdayHead } from "../lib/format.ts";
import { PLAN_TIME as TIME } from "../lib/plan.ts";
import { standing } from "../ui/frame.ts";
import { Button, Sheet, Tap } from "../ui/kit.tsx";
import { Icon } from "../ui/Icon.tsx";
import "./date.css";

const DAY = 86_400;
/** From this height of the app on, a month has the room of six weeks whether it needs them or not. */
const ROOMY = 800;

/** The ways an expense of that day can come back. */
export function repeatRules(date: number): { label: string; rule: RepeatRule }[] {
  const when = new Date(date * 1000);
  const day = ((when.getDay() + 6) % 7) + 1;
  return [
    { label: t.repeat.day, rule: { every: "day", time: TIME } },
    { label: t.repeat.week(weekday(day)), rule: { every: "week", days: [day], time: TIME } },
    { label: t.repeat.month(when.getDate()), rule: { every: "month", days: [when.getDate()], time: TIME } },
    { label: t.repeat.year(new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short" }).format(when)), rule: { every: "year", month: when.getMonth() + 1, day: when.getDate(), time: TIME } },
  ];
}

/** What a rule is called on the day it starts from. */
export function repeatLabel(rule: RepeatRule, date: number): string {
  return repeatRules(date).find((option) => option.rule.every === rule.every)?.label ?? t.repeat.title;
}

/**
 * The day of an expense as a leaf torn off a calendar. Read aloud it is
 * the day in full. The word that goes with the leaf is `leafWord`: whoever
 * shows the leaf writes it where there is room for it.
 */
export function DayLeaf({ date, rule, className = "", onClick }: { date: number; rule: RepeatRule | null; className?: string; onClick: () => void }) {
  const { month, day } = leaf(date);
  return (
    <Tap className={`day-leaf${rule ? " repeats" : ""} ${className}`} aria-label={rule ? repeatLabel(rule, date) : dayName(date)} onClick={onClick}>
      <span className="leaf-box" aria-hidden="true">
        <span className="leaf"><b>{month}</b><span>{day}</span></span>
        {rule && <i className="leaf-mark"><Icon name="repeat" size={11} /></i>}
      </span>
    </Tap>
  );
}

/** The word that goes with the leaf of a day: "Today", a day of the week, or how often it comes back. */
export const leafWord = (date: number, rule: RepeatRule | null): string => (rule ? t.repeat.short[rule.every] : leaf(date).under);

interface Repeating {
  rule: RepeatRule | null;
  onRule: (rule: RepeatRule | null) => void;
  /** What the choice comes to, in a line under it: who is told, or when the next one comes. */
  note: string | null;
}

/**
 * A month at a time. `null` means now, whenever that turns out to be. With
 * `repeat` the sheet also asks how often, and stays open until "Done".
 */
export function DateSheet({ open, value, future = false, repeat, onChoose, onClose }: {
  open: boolean; value: number | null; future?: boolean; repeat?: Repeating; onChoose: (date: number | null) => void; onClose: () => void;
}) {
  const now = () => Math.floor(Date.now() / 1000);
  const choose = (date: number | null) => {
    onChoose(date);
    // The rule moves with its day: "monthly on the 5th" was about the old one.
    const every = repeat?.rule?.every;
    if (every) repeat.onRule(repeatRules(date ?? now()).find((option) => option.rule.every === every)?.rule ?? null);
    if (!repeat) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose}>
      {open && <Calendar value={value ?? now()} future={future} onChoose={choose} />}
      {open && repeat && <Repeat value={value ?? now()} {...repeat} onDone={onClose} />}
    </Sheet>
  );
}

function Repeat({ value, rule, onRule, note, onDone }: Repeating & { value: number; onDone: () => void }) {
  const chips = useRef<HTMLDivElement>(null);
  const every = rule?.every;
  // The choice made before is further along the row than fits: it is brought into view. Only the row moves.
  useEffect(() => {
    const row = chips.current;
    const on = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [every]);
  return (
    <div className="repeat">
      {/* A line of its own for what the row is about: the choices have the whole width. */}
      <h3><Icon name="repeat" size={18} />{t.repeat.title}</h3>
      <div className="chips" role="radiogroup" aria-label={t.repeat.title} ref={chips}>
        {[{ label: t.repeat.never, rule: null }, ...repeatRules(value)].map((option) => {
          const on = option.rule?.every === rule?.every;
          return <Tap key={option.label} className={on ? "chip on" : "chip"} role="radio" aria-checked={on} feel="select" onClick={() => onRule(option.rule)}>{option.label}</Tap>;
        })}
      </div>
      {/* The line has its place whether there is something to say or not: a sheet that got taller for it would move the whole month under the finger. */}
      <p className="repeat-remind" aria-hidden={note ? undefined : true}>{note && <><Icon name="bell" size={16} />{note}</>}</p>
      <Button onClick={onDone}>{t.done}</Button>
    </div>
  );
}

/**
 * A month of days to pick one of. `mark` says how each day stands instead of the one chosen, "on" or "in" a stretch that is
 * being picked day by day; `plain` leaves out the days near today under it.
 */
export function Calendar({ value, future, mark, plain = false, onChoose }: {
  value: number; future: boolean; mark?: ((day: Date) => string) | undefined; plain?: boolean | undefined; onChoose: (date: number | null) => void;
}) {
  const chosen = new Date(value * 1000);
  const [month, setMonth] = useState(() => new Date(chosen.getFullYear(), chosen.getMonth(), 1));
  const title = monthAndYear(month);
  // Monday first, as in most of the places the app is used.
  const blanks = (month.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  // Six weeks where the phone has the room, so that every month is as tall as any other and the sheet doesn't move
  // under the finger that turns them; on a smaller phone as many as the month takes. The days of the months
  // before and after fill the weeks out, paler: a tap on one turns the calendar to it.
  const tall = useSyncExternalStore(standing.listen, standing.now);
  const weeks = tall >= ROOMY ? 6 : Math.ceil((blanks + count) / 7);
  const pick = (day: Date) => {
    // The time of day stays, so that splits of one day keep their order.
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), chosen.getHours(), chosen.getMinutes());
    const unix = Math.floor(date.getTime() / 1000);
    if (day.getMonth() !== month.getMonth()) setMonth(new Date(day.getFullYear(), day.getMonth(), 1));
    onChoose(daysFromToday(unix) === 0 ? null : unix);
  };
  const now = Math.floor(Date.now() / 1000);
  const near = (date: number | null) => {
    const to = new Date((date ?? now) * 1000);
    setMonth(new Date(to.getFullYear(), to.getMonth(), 1));
    onChoose(date);
  };
  return (
    <div className="calendar">
      <header>
        <Tap aria-label={t.back} onClick={() => move(-1)}><Icon name="back" /></Tap>
        <h2>{title}</h2>
        <Tap aria-label={t.next} onClick={() => move(1)}><Icon name="next" /></Tap>
      </header>
      <div className="calendar-days">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i}>{weekdayHead(i)}</i>
        ))}
        {Array.from({ length: weeks * 7 }, (_, i) => {
          const day = new Date(month.getFullYear(), month.getMonth(), i + 1 - blanks, 12);
          const away = daysFromToday(Math.floor(day.getTime() / 1000));
          const on = chosen.getFullYear() === day.getFullYear() && chosen.getMonth() === day.getMonth() && chosen.getDate() === day.getDate();
          const out = day.getMonth() !== month.getMonth();
          return (
            <Tap key={i} feel="select" className={`${mark ? mark(day) : on ? "on" : ""} ${away === 0 ? "today" : ""} ${out ? "out" : ""}`} disabled={!future && away > 0} onClick={() => pick(day)}>{day.getDate()}</Tap>
          );
        })}
      </div>
      {!plain && (
        <div className="chips">
          <Tap className="chip" onClick={() => near(null)}>{t.today}</Tap>
          <Tap className="chip" onClick={() => near(now - DAY)}>{t.yesterday}</Tap>
          {future && <Tap className="chip" onClick={() => near(now + DAY)}>{t.tomorrow}</Tap>}
        </div>
      )}
    </div>
  );
}
