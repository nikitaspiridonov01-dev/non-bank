import { useState } from "react";
import { t } from "../i18n/index.ts";
import { daysFromToday } from "../lib/format.ts";
import { Sheet, Tap } from "../ui/kit.tsx";
import { Icon } from "../ui/Icon.tsx";
import "./date.css";

const DAY = 86_400;

/** A month at a time. `null` means now, whenever that turns out to be. */
export function DateSheet({ open, value, future = false, onChoose, onClose }: {
  open: boolean; value: number | null; future?: boolean; onChoose: (date: number | null) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open && <Calendar value={value ?? Math.floor(Date.now() / 1000)} future={future} onChoose={(date) => { onChoose(date); onClose(); }} />}
    </Sheet>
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
    onChoose(daysFromToday(unix) === 0 && !future ? null : unix);
  };
  const now = Math.floor(Date.now() / 1000);
  return (
    <div className="calendar">
      <header>
        <Tap aria-label={t.back} onClick={() => move(-1)}><Icon name="back" /></Tap>
        <h2>{title}</h2>
        <Tap aria-label={t.assign.next} onClick={() => move(1)}><Icon name="next" /></Tap>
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
        <Tap className="chip" onClick={() => onChoose(null)}>{t.today}</Tap>
        <Tap className="chip" onClick={() => onChoose(now - DAY)}>{t.yesterday}</Tap>
        {future && <Tap className="chip" onClick={() => onChoose(now + DAY)}>{t.tomorrow}</Tap>}
      </div>
    </div>
  );
}
