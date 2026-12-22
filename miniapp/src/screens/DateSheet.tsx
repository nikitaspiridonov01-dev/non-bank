import type { RepeatRule } from "@nonbank/core";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import { daysFromToday, weekday } from "../lib/format.ts";
import { Button, Sheet, Tap } from "../ui/kit.tsx";
import { Icon } from "../ui/Icon.tsx";
import "./date.css";

const DAY = 86_400;
/** When a repeating expense is added and the bot writes about it. */
const TIME = "10:00";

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

interface Repeating {
  rule: RepeatRule | null;
  onRule: (rule: RepeatRule | null) => void;
  /** The bot writes on that day. */
  remind: boolean;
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
      {open && repeat && <Repeat value={value ?? now()} {...repeat} ahead={value !== null && value > now()} onDone={onClose} />}
    </Sheet>
  );
}

function Repeat({ value, rule, onRule, remind, ahead, onDone }: Repeating & { value: number; ahead: boolean; onDone: () => void }) {
  return (
    <div className="repeat">
      <div className="chips" role="radiogroup" aria-label={t.repeat.title}>
        <span className="repeat-icon"><Icon name="repeat" size={18} /></span>
        {[{ label: t.repeat.never, rule: null }, ...repeatRules(value)].map((option) => {
          const on = option.rule?.every === rule?.every;
          return <Tap key={option.label} className={on ? "chip on" : "chip"} role="radio" aria-checked={on} feel="select" onClick={() => onRule(option.rule)}>{option.label}</Tap>;
        })}
      </div>
      {remind && (rule !== null || ahead) && <p className="repeat-remind"><Icon name="bell" size={16} />{t.repeat.remind}</p>}
      <Button onClick={onDone}>{t.done}</Button>
    </div>
  );
}

function Calendar({ value, future, onChoose }: { value: number; future: boolean; onChoose: (date: number | null) => void }) {
  const chosen = new Date(value * 1000);
  const [month, setMonth] = useState(() => new Date(chosen.getFullYear(), chosen.getMonth(), 1));
  const title = new Intl.DateTimeFormat(t.locale, { month: "long", year: "numeric" }).format(month);
  // Monday first, as in most of the places the app is used.
  const blanks = (month.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const pick = (day: number) => {
    // The time of day stays, so that splits of one day keep their order.
    const date = new Date(month.getFullYear(), month.getMonth(), day, chosen.getHours(), chosen.getMinutes());
    const unix = Math.floor(date.getTime() / 1000);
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
          <i key={i}>{new Intl.DateTimeFormat(t.locale, { weekday: "narrow", timeZone: "UTC" }).format(Date.UTC(2026, 0, 5 + i))}</i>
        ))}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const unix = Math.floor(new Date(month.getFullYear(), month.getMonth(), i + 1, 12).getTime() / 1000);
          const away = daysFromToday(unix);
          const on = chosen.getFullYear() === month.getFullYear() && chosen.getMonth() === month.getMonth() && chosen.getDate() === i + 1;
          return (
            <Tap key={i} feel="select" className={`${on ? "on" : ""} ${away === 0 ? "today" : ""}`} disabled={!future && away > 0} onClick={() => pick(i + 1)}>{i + 1}</Tap>
          );
        })}
      </div>
      <div className="chips">
        <Tap className="chip" onClick={() => near(null)}>{t.today}</Tap>
        <Tap className="chip" onClick={() => near(now - DAY)}>{t.yesterday}</Tap>
        {future && <Tap className="chip" onClick={() => near(now + DAY)}>{t.tomorrow}</Tap>}
      </div>
    </div>
  );
}
