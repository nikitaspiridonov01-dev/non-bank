import { type MemberBreakdown, type SplitLine, assign, breakdown, claimants, linesTotal, sharing, unassigned } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import { useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { money, percent } from "../../lib/format.ts";
import { howShared, partOf, partText } from "../../lib/lines.ts";
import { haptic } from "../../telegram.ts";
import { Avatar, Avatars, Cat } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Money, Row, Section, Sheet, Tap } from "../../ui/kit.tsx";
import { Step } from "./Step.tsx";

/**
 * One person at a time: which lines of the receipt did they have a part
 * of? Service, tips and discounts aren't asked about: they follow the items.
 *
 * A line that others have too is shared equally to begin with. Who they
 * are stands at its end, and is the way to how it is shared: by parts or
 * by percent, when that is not equally.
 */
export function ItemsStep({ lines, people, at, currency, onChange, onNext, onShare }: {
  lines: readonly SplitLine[]; people: readonly string[]; at: number; currency: string;
  onChange: (lines: SplitLine[]) => void; onNext: () => void;
  /** How a line is shared is asked on a step of its own. */
  onShare: (line: SplitLine) => void;
}) {
  const state = useApp((s) => s);
  const person = people[at]!;
  const you = person === state.me.id;
  const items = lines.filter((line) => line.kind === "item");
  const mine = items.filter((line) => line.assignees.includes(person));
  const last = at === people.length - 1;
  // Until the last person someone may still take them.
  const orphans = last ? unassigned(lines, people) : [];
  const all = mine.length === items.length;

  const give = (ids: ReadonlySet<string>, on: boolean) => onChange(lines.map((line) => (ids.has(line.id) ? assign(line, person, on) : line)));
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
          // Theirs of a line that others have too: how much of it, and what that comes to.
          const shared = on && others.length > 0 ? sharing(line, people) : null;
          const part = shared?.parts.find((one) => one.id === person);
          const name = line.name || t.receipt.line.new;
          return (
            <div key={line.id} className={`pick${on ? " on" : ""}${!on && orphans.includes(line) ? " orphan" : ""}`}>
              <Tap className="pick-main" role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => toggle(line)}>
                <span className={on ? "tick on" : "tick"}><Icon name="check" size={15} /></span>
                <span className="pick-name">
                  {name}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}
                  {shared && part && <small className="pick-part">{partText(shared, part.weight)} · {money(part.amount, currency)}</small>}
                </span>
                <Money amount={line.amount} currency={currency} />
              </Tap>
              {others.length > 0 && (
                <Tap className="pick-others" aria-label={t.flow.items.share(name)} onClick={() => onShare(line)}>
                  <Avatars ids={others} size={22} max={3} /><Icon name="next" size={13} />
                </Tap>
              )}
            </div>
          );
        })}
      </div>
    </Step>
  );
}

/**
 * Everyone's amount before it is confirmed, and what it is made of. Under
 * them the lines that more than one person has a part of, and the service,
 * tips and discounts: each says how it is shared, and a tap changes that.
 */
export function ReviewStep({ lines, people, currency, onConfirm, onShare }: {
  lines: readonly SplitLine[]; people: readonly string[]; currency: string; onConfirm: () => void;
  onShare: (line: SplitLine) => void;
}) {
  const state = useApp((s) => s);
  const [shown, setShown] = useState<string | null>(null);
  const parts = breakdown(lines, people);
  const total = linesTotal(lines);
  const shared = lines.filter((line) => line.kind !== "item" || new Set(claimants(line, people).map(({ id }) => id)).size > 1);
  const part = shown === null ? undefined : parts.get(shown);
  const name = (id: string) => nameOf(state, id);
  return (
    <Step title={t.flow.review.title} note={t.flow.review.note}
      footer={<Button feel="thud" onClick={onConfirm}>{t.flow.confirm}</Button>}>
      <div className="list review">
        {people.map((id) => {
          const mine = parts.get(id)!;
          return (
            <Row key={id} left={<Avatar id={id} />} title={name(id)}
              note={`${t.flow.review.items(mine.items.length)} · ${percent(total > 0 ? mine.total / total : 0)}`}
              right={<Money amount={mine.total} currency={currency} />} onClick={() => { haptic.tap(); setShown(id); }} />
          );
        })}
      </div>
      {shared.length > 0 && (
        <Section title={t.flow.review.shared}>
          <p className="review-shared-note">{t.flow.review.sharedNote}</p>
          <div className="list review-shared">
            {shared.map((line) => (
              <Row key={line.id} title={<>{line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind])}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}</>}
                note={howShared(line, people, lines, name)}
                right={<><Money amount={line.amount} currency={currency} sign="auto" /><Icon name="next" size={16} /></>} onClick={() => onShare(line)} />
            ))}
          </div>
        </Section>
      )}
      <Sheet open={part !== undefined} onClose={() => setShown(null)} title={shown === null ? "" : name(shown)}>
        {part && shown !== null && <Breakdown part={part} currency={currency} label={(line) => partOf(line, shown, people)} />}
      </Sheet>
    </Step>
  );
}

function Breakdown({ part, currency, label }: {
  part: MemberBreakdown; currency: string;
  /** Their part of a line that others have too: "1 of 2", "30%". */
  label: (line: SplitLine) => string | null;
}) {
  return (
    <div className="scroll">
      <ul className="breakdown">
        {part.items.map(({ line, amount }) => (
          <li key={line.id}>
            <span>{line.name || t.receipt.line.new}{label(line) && <small> {label(line)}</small>}</span>
            <Money amount={amount} currency={currency} />
          </li>
        ))}
        {part.charges.map(({ kind, name, amount, line }) => (
          <li key={line?.id ?? kind} className="pale">
            <span>{name ?? t.split.service[kind]}{line && label(line) && <small> {label(line)}</small>}</span>
            <Money amount={amount} currency={currency} sign="auto" />
          </li>
        ))}
        <li className="breakdown-total"><span>{t.receipt.total}</span><Money amount={part.total} currency={currency} /></li>
      </ul>
    </div>
  );
}
