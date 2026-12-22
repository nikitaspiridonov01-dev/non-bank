import { type Minor, minorDigits } from "@nonbank/core";
import { animate, useIsPresent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import type { Typed } from "../../lib/draft.ts";
import { money } from "../../lib/format.ts";
import { type Key, press, typedAmount, typedParts, typing } from "../../lib/typed.ts";
import { haptic } from "../../telegram.ts";
import { Avatar } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Keypad, Money, Sheet, Tap, useShake } from "../../ui/kit.tsx";
import { Step } from "./Step.tsx";

/**
 * An amount for each person, typed one row at a time until they add up to
 * the total. Nothing is filled in beforehand: numbers that are already
 * there look like the app's answer and get confirmed unread.
 */
export function AmountsStep({ title, people, total, currency, first, exceed = false, listening = true, onConfirm }: {
  title: string; people: readonly string[]; total: Minor; currency: string;
  /** The keys of a computer are for this step. */
  listening?: boolean;
  /** What was typed the last time. */
  first: Typed;
  /** More than the total may become the total: what people have paid is a fact. */
  exceed?: boolean;
  onConfirm: (typed: Record<string, string>, total: Minor) => void;
}) {
  const state = useApp((s) => s);
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(people.map((id) => [id, first[id] === "0" ? "" : (first[id] ?? "")])));
  const [active, setActive] = useState(people[0] ?? "");
  const [asking, setAsking] = useState(false);
  const [shaking, shake] = useShake();
  const here = useIsPresent();

  const amount = (id: string) => typedAmount(typed[id] ?? "", currency);
  const sum = people.reduce((acc, id) => acc + amount(id), 0);
  const left = total - sum;
  const even = left === 0 && sum > 0;
  const over = left < 0;
  // Once everything is handed out, an empty row has nothing to take.
  const closed = (id: string) => left <= 0 && amount(id) === 0 && id !== active;

  const key = (k: Key) => {
    const text = typed[active] ?? "";
    const next = press(text, k, currency);
    if (next === text) return k === "back" ? undefined : shake();
    setTyped({ ...typed, [active]: next });
  };
  const pick = (id: string) => {
    if (closed(id)) return shake();
    haptic.select();
    setActive(id);
  };
  const confirm = () => {
    if (even) return onConfirm(typed, total);
    if (over && exceed) return setAsking(true);
    shake();
  };

  const status = sum === 0 ? <span className="share-status">{t.flow.amounts.upTo(money(total, currency))}</span>
    : over ? <span className="share-status over">{t.flow.amounts.over(money(-left, currency))}</span>
    : even ? <span className="share-status even"><Icon name="check" size={14} />{t.flow.amounts.even}</span>
    : (
      <Tap className="share-status left" feel="select" onClick={() => setTyped({ ...typed, [active]: typing(amount(active) + left, currency) })}>
        {t.flow.amounts.left(money(left, currency))}<Icon name="plus" size={14} />
      </Tap>
    );

  return (
    <Step className="shares" title={title} top={<Money amount={total} currency={currency} />}
      footer={
        <>
          <div className="shares-tools">
            <Tap className="link" disabled={sum === 0} onClick={() => setTyped({})}>{t.flow.amounts.reset}</Tap>
            <Tap className="shares-back" aria-label={t.erase} disabled={!typed[active]} feel={null} onClick={() => key("back")}><Icon name="backspace" size={26} /></Tap>
          </div>
          <Keypad onKey={key} decimals={minorDigits(currency) > 0} onDone={confirm} ready={even || (over && exceed)} done={t.flow.confirm} active={listening && here && !asking} />
        </>
      }>
      <div className="shares-list" role="radiogroup">
        {people.map((id) => (
          <Share key={id} id={id} name={nameOf(state, id)} on={id === active} off={closed(id)} amount={amount(id)} text={typed[id] ?? ""} currency={currency}
            even={even} shaking={id === active ? shaking : 0} onPick={() => pick(id)}>
            {id === active && status}
          </Share>
        ))}
      </div>
      <Sheet open={asking} onClose={() => setAsking(false)} title={t.flow.amounts.exceeds}>
        <p className="leave-note">{t.flow.amounts.exceedsNote(money(-left, currency), money(total, currency), money(sum, currency))}</p>
        <div className="sheet-buttons">
          <Button onClick={() => onConfirm(typed, sum)}>{t.flow.amounts.exceedsYes(money(sum, currency))}</Button>
          <Button kind="quiet" onClick={() => setAsking(false)}>{t.flow.amounts.exceedsNo}</Button>
        </div>
      </Sheet>
    </Step>
  );
}

function Share({ id, name, on, off, amount, text, currency, even, shaking, onPick, children }: {
  id: string; name: string; on: boolean; off: boolean; amount: Minor; text: string; currency: string; even: boolean; shaking: number;
  onPick: () => void; children: React.ReactNode;
}) {
  const sum = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (shaking > 0 && on && sum.current) animate(sum.current, { x: [0, -8, 7, -5, 3, 0] }, { duration: 0.32 });
  }, [shaking, on]);
  const parts = typedParts(text, currency, t.locale);
  return (
    <div className={`share${on ? " on" : ""}${off ? " off" : ""}${even && amount > 0 ? " even" : ""}`}>
      <Tap className="share-row" role="radio" aria-checked={on} aria-label={`${name}: ${money(amount, currency)}`} feel={null} whileTap={{ scale: 0.985 }} onClick={onPick}>
        <Avatar id={id} size={36} />
        <span className="share-name">{name}</span>
        <span className="share-sum" ref={sum}>
          {on ? <>{parts.before}{parts.typed}<i>{parts.ghost}</i>{parts.after}</> : <Money amount={amount} currency={currency} />}
        </span>
      </Tap>
      {children}
    </div>
  );
}
