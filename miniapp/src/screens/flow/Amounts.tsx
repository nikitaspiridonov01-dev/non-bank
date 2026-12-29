import { type Minor, type TimeUnit, TIME_UNITS, isTimeUnit, minorDigits, splitEvenly } from "@nonbank/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import type { Typed } from "../../lib/draft.ts";
import { money, plainAmount } from "../../lib/format.ts";
import { type Key, press, typedAmount, typedParts, typedPercent, typing } from "../../lib/typed.ts";
import { type Unit, type Weights, MAX_PARTS, WHOLE, onePart, partsOf, percentOf, pressPercent, timeOf, typingPercent, usualTime, weighted, wholeTime } from "../../lib/weights.ts";
import { haptic } from "../../telegram.ts";
import { Avatar } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Erase, Keypad, Money, Said, Segmented, Sheet, Tap, useShake } from "../../ui/kit.tsx";
import { shakeHead } from "../../ui/moves.ts";
import { Step } from "./Step.tsx";

/**
 * How shares are given: as amounts, or in a unit that works the amounts out. Time is one way with three units of its own: days, weeks or
 * months. What was paid can be the same for everyone instead.
 */
type How = "amounts" | Unit | "time" | "even";
const HOWS: readonly ("amounts" | Unit | "time")[] = ["amounts", "percent", "parts", "time"];
/** The row that is nobody's: how long the whole time is. */
const WHOLE_TIME = "*";
/** How long it was about, and for whom it was less. Whoever has no number of their own was there all along. */
interface Stay { whole: string; own: Record<string, string> }
const PAID: readonly How[] = ["even", "amounts"];

/**
 * An amount for each person, typed one row at a time until they add up to
 * the total. Nothing is filled in beforehand: numbers that are already
 * there look like the app's answer and get confirmed unread.
 *
 * Shares can be given as percent, as parts or as time as well. Each of
 * them keeps what was put into it; the one on the screen is the answer.
 *
 * By time, the bill is for so many days, weeks or months, and so is
 * everyone's share of it until someone is given fewer: rent for a month
 * of which one of the flat was away for two weeks. One number is typed
 * for the whole time, and one for each person who wasn't there for all
 * of it. A day costs each person the same.
 *
 * What several people paid is the same for each of them until someone says
 * otherwise: that is the usual case, and it needs no typing at all.
 */
export function AmountsStep({ title, people, total, currency, date, first, weights, evenly, exceed = false, listening = true, onTyped, onConfirm }: {
  title: string; people: readonly string[]; total: Minor; currency: string;
  /** The day of the expense, today when it has none yet: by time, the month it is in is how long the whole time is until someone says. */
  date?: number | null;
  /** The keys of a computer are for this step. */
  listening?: boolean;
  /** What was typed the last time. */
  first: Typed;
  /** Percent and parts are on offer, with what was given in one of them the last time. Left out, it is amounts only: what was paid is never a percent. */
  weights?: Weights | null;
  /** "The same for everyone" is on offer next to the amounts, and is where the step opens when this is true. Left out, it isn't offered. */
  evenly?: boolean | undefined;
  /** More than the total may become the total: what people have paid is a fact. */
  exceed?: boolean;
  /** What there is so far, told with every change of it: in the way that is on the screen, whether it adds up or not. */
  onTyped?: ((typed: Record<string, string>, weights?: Weights) => void) | undefined;
  /** Without anything typed the answer is "the same for everyone". */
  onConfirm: (typed: Record<string, string>, total: Minor, weights?: Weights) => void;
}) {
  const state = useApp((s) => s);
  const kept = weights && isTimeUnit(weights.unit) ? { ...weights, unit: weights.unit } : null;
  const [how, setHow] = useState<How>(kept ? "time" : weights && !isTimeUnit(weights.unit) ? weights.unit : evenly ? "even" : "amounts");
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(people.map((id) => [id, first[id] === "0" ? "" : (first[id] ?? "")])));
  const [percents, setPercents] = useState<Record<string, string>>(() => (weights?.unit === "percent" ? Object.fromEntries(people.map((id) => [id, weights.of[id] ?? ""])) : {}));
  /** Everyone has one part until they are given more or fewer. */
  const [parts, setParts] = useState<Record<string, number>>(() => (weights?.unit === "parts" ? Object.fromEntries(people.map((id) => [id, partsOf(weights.of[id])])) : {}));
  const [active, setActive] = useState(people[0] ?? "");
  // Days, weeks and months each keep what was put into them, like the other ways do.
  const [timeUnit, setTimeUnit] = useState<TimeUnit>(kept?.unit ?? "days");
  const [stays, setStays] = useState<Partial<Record<TimeUnit, Stay>>>(() => {
    if (!kept) return {};
    const whole = wholeTime(kept.of);
    const own = people.flatMap((id) => (kept.of[id] !== undefined && timeOf(kept.of[id]) < whole ? [[id, String(timeOf(kept.of[id]))] as const] : []));
    return { [kept.unit]: { whole: String(whole), own: Object.fromEntries(own) } };
  });
  const [timeAt, setTimeAt] = useState(WHOLE_TIME);
  /** The row was just picked: the first key types its number anew, as nobody adds a digit to "31". */
  const [fresh, setFresh] = useState(true);
  const [asking, setAsking] = useState(false);
  const [shaking, shake] = useShake();

  // Amounts and percents are typed the same way, towards the total or towards a hundred.
  const byPercent = how === "percent";
  const texts = byPercent ? percents : typed;
  const setTexts = byPercent ? setPercents : setTyped;
  /** In cents, or in hundredths of a percent. */
  const value = (id: string) => (byPercent ? percentOf(percents[id]) : typedAmount(typed[id] ?? "", currency));
  const show = (n: number) => (byPercent ? typedPercent(typingPercent(n) || "0", t.locale) : money(n, currency));
  const goal = byPercent ? WHOLE : total;
  const sum = people.reduce((acc, id) => acc + value(id), 0);
  const left = goal - sum;
  const even = left === 0 && sum > 0;
  const over = left < 0;
  // Once everything is handed out, an empty row has nothing to take.
  const closed = (id: string) => left <= 0 && value(id) === 0 && id !== active;

  const count = (id: string) => parts[id] ?? 1;
  const stay: Stay = stays[timeUnit] ?? { whole: String(usualTime(timeUnit, date ?? Date.now() / 1000)), own: {} };
  const setStay = (next: Stay) => setStays({ ...stays, [timeUnit]: next });
  const whole = timeOf(stay.whole);
  /** Nobody was there for longer than it lasted: a number typed while the whole time was longer waits, and counts as far as it can. */
  const span = (id: string) => Math.min(stay.own[id] === undefined ? whole : timeOf(stay.own[id]), whole);
  const less = (id: string) => stay.own[id] !== undefined && span(id) < whole;
  const given: Weights | null = how === "amounts" || how === "even" ? null
    : how === "time" ? { unit: timeUnit, of: Object.fromEntries(people.map((id) => [id, String(span(id))])) }
    : { unit: how, of: how === "percent" ? percents : Object.fromEntries(people.map((id) => [id, String(count(id))])) };
  const amounts = given && weighted(given, people, total);
  const part = (how === "parts" || how === "time") && given ? onePart(given, people, total) : null;
  /** The same for everyone: the total in equal parts, the odd cents with the first. */
  const same = how === "even" ? splitEvenly(total, people.length) : null;
  const opened = useRef(true);
  useEffect(() => {
    if (opened.current) return void (opened.current = false);
    onTyped?.(how === "even" ? {} : typed, given ?? undefined);
  }, [how, typed, percents, parts, timeUnit, stays]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = (k: Key) => {
    const text = texts[active] ?? "";
    const next = byPercent ? pressPercent(text, k) : press(text, k, currency);
    if (next === text) return k === "back" ? undefined : shake();
    setTexts({ ...texts, [active]: next });
  };
  const pick = (id: string) => {
    if (closed(id)) return shake();
    haptic.select();
    setActive(id);
  };
  const timeKey = (k: Key) => {
    if (k === ".") return shake();
    const text = timeAt === WHOLE_TIME ? stay.whole : String(span(timeAt));
    const next = k === "back" ? text.slice(0, -1) : fresh || text === "0" ? k : text + k;
    if (next === text) return undefined;
    // A person is there for the whole time at most; the whole time has the room the server gives it.
    if (timeOf(next) !== (Number(next) || 0) || (timeAt !== WHOLE_TIME && timeOf(next) > whole)) return shake();
    setFresh(false);
    setStay(timeAt === WHOLE_TIME ? { ...stay, whole: next } : { ...stay, own: { ...stay.own, [timeAt]: next } });
  };
  const pickTime = (id: string) => {
    haptic.select();
    setTimeAt(id);
    setFresh(true);
  };
  /** Back to the whole time, for one person. */
  const allAlong = (id: string) => {
    const { [id]: _, ...own } = stay.own;
    setStay({ ...stay, own });
    setFresh(true);
  };
  const days = (n: number) => t.time.count[timeUnit](n);
  const confirm = () => {
    if (how === "even") return onConfirm({}, total);
    if (how === "parts" || how === "time") return part && given ? onConfirm(typed, total, given) : shake();
    if (even) return onConfirm(typed, total, given ?? undefined);
    if (over && exceed && !byPercent) return setAsking(true);
    shake();
  };

  /** What is said about an amount; a percent is no amount. In a span: the line it stands on lays out what is in it one by one. */
  const said = (text: string, amount: number) => <span><Said text={text} sums={byPercent ? [] : [[amount, currency]]} /></span>;
  const status = sum === 0 ? <span className="share-status">{said(t.flow.amounts.upTo(show(goal)), goal)}</span>
    : over ? <span className="share-status over">{said(t.flow.amounts.over(show(-left)), -left)}</span>
    : even ? <span className="share-status even"><Icon name="check" size={14} />{t.flow.amounts.even}</span>
    : (
      <Tap className="share-status left" feel="select"
        onClick={() => setTexts({ ...texts, [active]: byPercent ? typingPercent(value(active) + left) : typing(value(active) + left, currency) })}>
        {t.flow.amounts.left(show(left))}<Icon name="plus" size={14} />
      </Tap>
    );
  const under = (id: string) => amounts && <Money amount={amounts.get(id) ?? 0} currency={currency} />;

  return (
    <Step className="shares" title={title} top={<Money amount={total} currency={currency} />}
      footer={how === "even" ? <Button onClick={confirm}>{t.flow.confirm}</Button> : how === "time" ? (
        <>
          <div className="shares-tools">
            <Tap className="link" disabled={stays[timeUnit] === undefined} onClick={() => { const { [timeUnit]: _, ...rest } = stays; setStays(rest); setFresh(true); }}>{t.flow.amounts.reset}</Tap>
            <span className={part ? "parts-one" : "parts-one none"} aria-live="polite">{part ? <Said text={t.flow.time.one[timeUnit](money(part.amount, currency), part.exact)} sums={[[part.amount, currency]]} /> : t.flow.time.none}</span>
            <Erase disabled={timeAt === WHOLE_TIME ? stay.whole === "" : span(timeAt) === 0 && stay.own[timeAt] === ""} onClick={() => timeKey("back")} />
          </div>
          <Keypad onKey={timeKey} decimals={false} onDone={confirm} ready={part !== null} done={t.flow.confirm} active={listening && !asking} />
        </>
      ) : how === "parts" ? (
        <>
          <div className="shares-tools">
            <Tap className="link" disabled={people.every((id) => count(id) === 1)} onClick={() => setParts({})}>{t.flow.amounts.reset}</Tap>
            <span className={part ? "parts-one" : "parts-one none"} aria-live="polite">{part ? <Said text={t.flow.parts.one(money(part.amount, currency), part.exact)} sums={[[part.amount, currency]]} /> : t.flow.parts.none}</span>
          </div>
          <Button disabled={!part} onClick={confirm}>{t.flow.confirm}</Button>
        </>
      ) : (
        <>
          <div className="shares-tools">
            <Tap className="link" disabled={sum === 0} onClick={() => setTexts({})}>{t.flow.amounts.reset}</Tap>
            <Erase disabled={!texts[active]} onClick={() => key("back")} />
          </div>
          <Keypad onKey={key} decimals={byPercent || minorDigits(currency) > 0} onDone={confirm} ready={even || (over && exceed && !byPercent)} done={t.flow.confirm}
            active={listening && !asking} />
        </>
      )}>
      {weights !== undefined && (
        <Segmented<How> label={t.flow.units.label} value={how} onChange={setHow} options={HOWS.map((unit) => ({ value: unit, label: t.flow.units[unit] }))} />
      )}
      {evenly !== undefined && (
        <Segmented<How> label={t.flow.paid.label} value={how} onChange={setHow} options={PAID.map((one) => ({ value: one, label: one === "even" ? t.flow.paid.evenly : t.flow.units.amounts }))} />
      )}
      {same ? (
        <div className="shares-list">
          {people.map((id, i) => (
            <div key={id} className="share same">
              <div className="share-row">
                <Avatar id={id} size={36} />
                <span className="share-who"><span className="share-name">{nameOf(state, id)}</span></span>
                <span className="share-sum"><Money amount={same[i] ?? 0} currency={currency} /></span>
              </div>
            </div>
          ))}
        </div>
      ) : how === "time" ? (
        // By time every row is as tall typed into as not (`timed`): the list stands still whichever of them the keys type into.
        <div className="shares-list timed" role="radiogroup">
          {/* What the bill is for: so many days, weeks or months. Everyone has all of them until a row of their own says fewer. */}
          <div className={timeAt === WHOLE_TIME ? "share whole on" : "share whole"}>
            <Tap className="share-row" role="radio" aria-checked={timeAt === WHOLE_TIME} data-time="whole" aria-label={`${t.flow.time.whole}: ${days(whole)}`} feel={null} whileTap={{ scale: 0.985 }}
              onClick={() => pickTime(WHOLE_TIME)}>
              <span className="tile whole-tile"><Icon name="calendar" size={22} /></span>
              <span className="share-who"><span className="share-name">{t.flow.time.whole}</span></span>
              <span className="share-sum">{days(whole)}</span>
            </Tap>
            {/* Always there, and the row over them always as tall, so that nothing under it moves when another row is typed into. */}
            <div className="chips time-units" role="group" aria-label={t.flow.time.in}>
              {TIME_UNITS.map((unit) => (
                <Tap key={unit} className={unit === timeUnit ? "chip on" : "chip"} aria-pressed={unit === timeUnit} feel={unit === timeUnit ? null : "select"}
                  onClick={() => { setTimeUnit(unit); setFresh(true); }}>{t.time.units[unit]}</Tap>
              ))}
            </div>
          </div>
          {people.map((id) => (
            <Share key={id} id={id} name={nameOf(state, id)} on={id === timeAt} off={false} even={false} shaking={id === timeAt ? shaking : 0}
              label={days(span(id))} under={under(id)} onPick={() => pickTime(id)} sum={<span className={less(id) ? undefined : "all-along"}>{days(span(id))}</span>}>
              {id === timeAt && (less(id)
                ? <Tap className="share-status back" feel="select" onClick={() => allAlong(id)}>{t.flow.time.back}<Icon name="undo" size={14} /></Tap>
                : <span className="share-status">{t.flow.time.same}</span>)}
            </Share>
          ))}
        </div>
      ) : how === "parts" ? (
        <div className="shares-list">
          {people.map((id) => (
            <Parts key={id} id={id} name={nameOf(state, id)} count={count(id)} under={under(id)}
              onCount={(next) => setParts({ ...parts, [id]: next })} />
          ))}
        </div>
      ) : (
        <div className="shares-list" role="radiogroup">
          {people.map((id) => (
            <Share key={id} id={id} name={nameOf(state, id)} on={id === active} off={closed(id)} even={even && value(id) > 0}
              shaking={id === active ? shaking : 0} label={show(value(id))} under={under(id)} onPick={() => pick(id)}
              sum={byPercent ? (id === active ? typedPercent(percents[id] || "0", t.locale) : show(value(id)))
                : id === active ? <Typing text={typed[id] ?? ""} amount={value(id)} currency={currency} /> : <Money amount={value(id)} currency={currency} />}>
              {id === active && status}
            </Share>
          ))}
        </div>
      )}
      <Sheet open={asking} onClose={() => setAsking(false)} title={t.flow.amounts.exceeds}>
        <p className="leave-note">
          <Said text={t.flow.amounts.exceedsNote(money(-left, currency), money(total, currency), money(sum, currency))} sums={[[-left, currency], [total, currency], [sum, currency]]} />
        </p>
        <div className="sheet-buttons">
          <Button onClick={() => onConfirm(typed, sum)}>{t.flow.amounts.exceedsYes(money(sum, currency))}</Button>
          <Button kind="quiet" onClick={() => setAsking(false)}>{t.flow.amounts.exceedsNo}</Button>
        </div>
      </Sheet>
    </Step>
  );
}

/** An amount as far as it is typed, with the zeros still to come in grey. */
function Typing({ text, amount, currency }: { text: string; amount: number; currency: string }) {
  const parts = typedParts(text, currency, t.locale);
  return <span data-copy={amount === 0 ? undefined : plainAmount(amount, currency)}>{parts.before}{parts.typed}<i>{parts.ghost}</i>{parts.after}</span>;
}

/** How much of a row may be out of sight before the list moves to show it: the empty edge under what the row says. */
const SLACK = 8;

/** One person's row to type into. With percent, what it comes to stands under the name. */
export function Share({ id, name, on, off, even, shaking, label, sum, under, onPick, children }: {
  id: string; name: string; on: boolean; off: boolean; even: boolean; shaking: number;
  /** The value in words, for a screen reader. */
  label: string;
  sum: ReactNode; under: ReactNode; onPick: () => void; children: ReactNode;
}) {
  const value = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const was = useRef(on);
  useEffect(() => {
    if (shaking > 0 && on) shakeHead(value.current);
  }, [shaking, on]);
  // A row tapped at the edge of a long list comes into view whole, with the line under it that says what is left. One that is cut by no more than
  // the empty edge under its words (`SLACK`) is left where it is: all of it can be read, and a list that moves for a few pixels reads as a jump.
  useEffect(() => {
    const list = row.current?.closest(".scroll");
    if (on && !was.current && row.current && list) {
      const [mine, around] = [row.current.getBoundingClientRect(), list.getBoundingClientRect()];
      const by = mine.bottom > around.bottom + SLACK ? mine.bottom - around.bottom + 8 : mine.top < around.top - SLACK ? mine.top - around.top - 8 : 0;
      if (by !== 0) list.scrollBy({ top: by, behavior: "smooth" });
    }
    was.current = on;
  }, [on]);
  return (
    <div ref={row} className={`share${on ? " on" : ""}${off ? " off" : ""}${even ? " even" : ""}`}>
      <Tap className="share-row" role="radio" aria-checked={on} aria-label={`${name}: ${label}`} feel={null} whileTap={{ scale: 0.985 }} onClick={onPick}>
        <Avatar id={id} size={36} />
        <span className="share-who"><span className="share-name">{name}</span>{under && <small>{under}</small>}</span>
        <span className="share-sum" ref={value}>{sum}</span>
      </Tap>
      {children}
    </div>
  );
}

/** One person's number of parts: a tap more, a tap fewer. Nothing is typed. */
export function Parts({ id, name, count, under, onCount }: { id: string; name: string; count: number; under: ReactNode; onCount: (count: number) => void }) {
  return (
    <div className={count > 0 ? "share parts" : "share parts none"}>
      <div className="share-row">
        <Avatar id={id} size={36} />
        <span className="share-who"><span className="share-name">{name}</span><small>{under}</small></span>
        <span className="stepper" role="group" aria-label={`${name}: ${t.flow.parts.count(count)}`}>
          <Tap aria-label={t.flow.parts.fewer} disabled={count === 0} feel="select" onClick={() => onCount(count - 1)}><Icon name="minus" size={20} /></Tap>
          <b>{count}</b>
          <Tap aria-label={t.flow.parts.more} disabled={count === MAX_PARTS} feel="select" onClick={() => onCount(count + 1)}><Icon name="plus" size={20} /></Tap>
        </span>
      </div>
    </div>
  );
}
