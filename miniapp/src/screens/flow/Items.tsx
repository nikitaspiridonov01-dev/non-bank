import { type MemberBreakdown, type SplitLine, breakdown, linesTotal, unassigned } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import { useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { percent } from "../../lib/format.ts";
import { haptic } from "../../telegram.ts";
import { Avatar, Avatars, Cat } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Money, Row, Sheet, Tap } from "../../ui/kit.tsx";
import { Step } from "./Step.tsx";

/**
 * One person at a time: which lines of the receipt did they have a part
 * of? Service, tips and discounts aren't asked about: they follow the items.
 */
export function ItemsStep({ lines, people, at, currency, onChange, onNext }: {
  lines: readonly SplitLine[]; people: readonly string[]; at: number; currency: string;
  onChange: (lines: SplitLine[]) => void; onNext: () => void;
}) {
  const state = useApp((s) => s);
  const [shown, setShown] = useState<SplitLine | null>(null);
  const person = people[at]!;
  const you = person === state.me.id;
  const items = lines.filter((line) => line.kind === "item");
  const mine = items.filter((line) => line.assignees.includes(person));
  const last = at === people.length - 1;
  // Until the last person someone may still take them.
  const orphans = last ? unassigned(lines, people) : [];
  const all = mine.length === items.length;

  const give = (ids: ReadonlySet<string>, on: boolean) => onChange(lines.map((line) => (!ids.has(line.id) ? line
    : { ...line, assignees: on ? [...line.assignees.filter((id) => id !== person), person] : line.assignees.filter((id) => id !== person) })));
  const toggle = (line: SplitLine) => give(new Set([line.id]), !line.assignees.includes(person));

  return (
    <Step className="items" top={t.flow.step(at + 1, people.length)}
      title={<><span className="items-cat"><Cat id={person} size={60} /></span>{you ? t.flow.items.whichYou : t.flow.items.which(nameOf(state, person))}</>}
      note={you ? t.flow.items.noteYou : t.flow.items.note}
      footer={
        <>
          {orphans.length > 0 && <p className="items-orphans">{t.flow.items.orphans(orphans.length)}</p>}
          <Button disabled={orphans.length > 0} onClick={onNext}>{mine.length === 0 ? t.flow.items.skip : t.flow.next}</Button>
        </>
      }>
      <div className="step-tools">
        <span>{t.flow.items.count(mine.length, items.length)}</span>
        <Tap className="link" feel="select" onClick={() => give(new Set(items.map((line) => line.id)), !all)}>{all ? t.flow.people.none : t.flow.people.all}</Tap>
      </div>
      <div className="picks">
        {items.map((line) => {
          const on = line.assignees.includes(person);
          const others = people.filter((id) => id !== person && line.assignees.includes(id));
          return (
            <div key={line.id} className={`pick${on ? " on" : ""}${!on && orphans.includes(line) ? " orphan" : ""}`}>
              <Tap className="pick-main" role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => toggle(line)}>
                <span className={on ? "tick on" : "tick"}><Icon name="check" size={15} /></span>
                <span className="pick-name">{line.name || t.receipt.line.new}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}</span>
                <Money amount={line.amount} currency={currency} />
              </Tap>
              {others.length > 0 && (
                <Tap className="pick-others" aria-label={t.flow.items.also} onClick={() => setShown(line)}><Avatars ids={others} size={22} max={3} /></Tap>
              )}
            </div>
          );
        })}
      </div>
      <Sheet open={shown !== null} onClose={() => setShown(null)} title={shown?.name}>
        <p className="leave-note">{t.flow.items.also}</p>
        <div className="list">
          {shown && people.filter((id) => id !== person && shown.assignees.includes(id)).map((id) => <Row key={id} left={<Avatar id={id} />} title={nameOf(state, id)} />)}
        </div>
      </Sheet>
    </Step>
  );
}

/** Everyone's amount before it is confirmed, and what it is made of. */
export function ReviewStep({ lines, people, currency, onConfirm }: {
  lines: readonly SplitLine[]; people: readonly string[]; currency: string; onConfirm: () => void;
}) {
  const state = useApp((s) => s);
  const [shown, setShown] = useState<string | null>(null);
  const parts = breakdown(lines, people);
  const total = linesTotal(lines);
  const charges = lines.some((line) => line.kind !== "item");
  const part = shown === null ? undefined : parts.get(shown);
  return (
    <Step title={t.flow.review.title} note={charges ? t.flow.review.noteCharges : t.flow.review.note}
      footer={<Button feel="thud" onClick={onConfirm}>{t.flow.confirm}</Button>}>
      <div className="list review">
        {people.map((id) => {
          const mine = parts.get(id)!;
          return (
            <Row key={id} left={<Avatar id={id} />} title={nameOf(state, id)}
              note={`${t.flow.review.items(mine.items.length)} · ${percent(total > 0 ? mine.total / total : 0)}`}
              right={<Money amount={mine.total} currency={currency} />} onClick={() => { haptic.tap(); setShown(id); }} />
          );
        })}
      </div>
      <Sheet open={part !== undefined} onClose={() => setShown(null)} title={shown === null ? "" : nameOf(state, shown)}>
        {part && <Breakdown part={part} currency={currency} />}
      </Sheet>
    </Step>
  );
}

function Breakdown({ part, currency }: { part: MemberBreakdown; currency: string }) {
  return (
    <div className="scroll">
      <ul className="breakdown">
        {part.items.map(({ line, amount }) => (
          <li key={line.id}>
            <span>{line.name || t.receipt.line.new}{line.assignees.length > 1 && <small> {t.split.sharedBy(line.assignees.length)}</small>}</span>
            <Money amount={amount} currency={currency} />
          </li>
        ))}
        {part.charges.map(({ kind, name, amount }) => (
          <li key={kind} className="pale"><span>{name ?? t.split.service[kind]}</span><Money amount={amount} currency={currency} sign="auto" /></li>
        ))}
        <li className="breakdown-total"><span>{t.receipt.total}</span><Money amount={part.total} currency={currency} /></li>
      </ul>
    </div>
  );
}
