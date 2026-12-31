// The day of an expense where it is only shown: the leaf of a calendar on
// the screen of an expense, and what a rule that brings it back is called.
// The sheet that chooses a day and its calendar come later, with whatever
// asks for them first (DateSheet.tsx, lib/later.ts).

import type { RepeatRule } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import { day as dayName, leaf, weekday } from "../lib/format.ts";
import { PLAN_TIME as TIME } from "../lib/plan.ts";
import { Tap } from "../ui/kit.tsx";
import { Icon } from "../ui/Icon.tsx";
import "./date.css";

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
