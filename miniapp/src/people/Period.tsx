// Over what a group has shared: the stretch of time to see of it. All of
// it, one of the latest months, a year, or the days from one to another,
// picked in a calendar. The row is the one that the list of the first page
// is filtered by: a key, and choices to its right.

import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { month, monthAndYear, titled } from "../lib/format.ts";
import { ALL_TIME, type Period, daysFrom, within } from "../lib/periods.ts";
import { Calendar } from "../screens/DateSheet.tsx";
import { lose } from "../screens/Feed.tsx";
import { Button, IconButton, Sheet, Tap } from "../ui/kit.tsx";
import { f } from "./words.ts";

/**
 * What a stretch is called on its choice: "All time", "December", and
 * "December 2025" when that isn't this year; "2025"; "Jul 3 – 17", with
 * the years where one of the two days is of another year than this.
 */
export function periodName(period: Period): string {
  const year = new Date().getFullYear();
  if (period.kind === "all") return f.periodAll;
  if (period.kind === "year") return period.id;
  const first = new Date(period.from * 1000);
  if (period.kind === "month") return first.getFullYear() === year ? titled(month(period.from)) : monthAndYear(first);
  const last = new Date((period.to - 1) * 1000);
  const dated = first.getFullYear() !== year || last.getFullYear() !== year;
  // What Russian ends a year with inside a sentence, " г.", has no place on a key.
  return new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short", ...(dated ? { year: "numeric" } : {}) }).formatRange(first, last).replace(/\s*г\./g, "");
}

/** The row of choices. `offered` are the months and years that have something in them; the days of one's own are asked for by the key. */
export function When({ period, offered, onChoose }: { period: Period; offered: readonly Period[]; onChoose: (period: Period) => void }) {
  const [dating, setDating] = useState(false);
  const chips = useRef<HTMLDivElement>(null);
  const own = period.kind === "days";
  // Days of one's own come first in the row, wherever it had been moved to.
  useEffect(() => { if (own) chips.current?.scrollTo({ left: 0 }); }, [own, period.id]);
  return (
    <>
      <div className="filters group-when">
        <IconButton icon="calendar" label={f.periodDates} onClick={() => setDating(true)} />
        <div className="chips" role="radiogroup" aria-label={f.period} ref={chips} onScroll={lose}>
          {own && <Tap className="chip on" role="radio" aria-checked="true" onClick={() => setDating(true)}>{periodName(period)}</Tap>}
          {[ALL_TIME, ...offered].map((one) => {
            const on = one.id === period.id;
            return <Tap key={one.id} className={on ? "chip on" : "chip"} role="radio" aria-checked={on} feel="select" onClick={() => onChoose(one)}>{periodName(one)}</Tap>;
          })}
        </div>
      </div>
      <Sheet open={dating} onClose={() => setDating(false)} title={f.periodDates}>
        <Dates value={own ? period : null} onChoose={(chosen) => { setDating(false); onChoose(chosen); }} />
      </Sheet>
    </>
  );
}

/** Two days are tapped in a calendar, the first and the last, in either order. One alone is that day. A third begins anew. */
function Dates({ value, onChoose }: { value: Period | null; onChoose: (period: Period) => void }) {
  const now = Math.floor(Date.now() / 1000);
  const [ends, setEnds] = useState<readonly number[]>(() => (value ? [value.from, value.to - 1] : []));
  const picked = ends.length > 0 ? daysFrom(ends[0]!, ends.at(-1)!) : null;
  const marks = ends.map((end) => daysFrom(end, end));
  const mark = (day: Date) => {
    const at = day.getTime() / 1000;
    return !picked || !within(picked, at) ? "" : marks.some((one) => within(one, at)) ? "on" : "in";
  };
  return (
    <div className="group-dates">
      <Calendar value={ends.at(-1) ?? now} future={false} mark={mark} plain onChoose={(date) => setEnds(ends.length === 1 ? [ends[0]!, date ?? now] : [date ?? now])} />
      {/* What is picked so far, or what to do next: the line has its place either way. */}
      <p>{ends.length === 0 ? f.periodFirst : ends.length === 1 ? f.periodLast : periodName(picked!)}</p>
      <Button disabled={!picked} onClick={() => picked && onChoose(picked)}>{f.periodShow}</Button>
    </div>
  );
}
