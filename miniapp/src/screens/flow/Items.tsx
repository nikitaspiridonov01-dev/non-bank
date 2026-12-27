import { type MemberBreakdown, type SplitLine, assign, breakdown, linesTotal, sharing, unassigned } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt/quantity";
import { useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { percent } from "../../lib/format.ts";
import { howShared, partOf, percentNote } from "../../lib/lines.ts";
import { haptic } from "../../telegram.ts";
import { Avatar, Avatars, Cat } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Money, Row, Sheet, Tap } from "../../ui/kit.tsx";
import { Paper } from "../SplitScreen.tsx";
import { Step } from "./Step.tsx";

/**
 * One person at a time: which lines of the receipt did they have a part
 * of? Service, tips and discounts aren't asked about: they follow the
 * items. They stand under the items all the same, so that nothing of the
 * receipt is out of sight while it is handed out: not to be ticked, each
 * says how it is shared, and is the way to share it otherwise.
 *
 * A line that others have too is shared equally to begin with. Who they
 * are stands at its end, and is the way to how it is shared: by parts or
 * by percent, when that is not equally. Only then is anything said about
 * it, in a word next to them: "1 of 2" and what that came to, under every
 * shared line, was a sum nobody had asked for in a list that is ticked.
 * What each one's part comes to is on the step the line is shared on, and
 * in what everyone owes at the end.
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
  const extras = lines.filter((line) => line.kind !== "item");
  const nameOfOne = (id: string) => nameOf(state, id);

  const give = (ids: ReadonlySet<string>, on: boolean) => onChange(lines.map((line) => (ids.has(line.id) ? assign(line, person, on) : line)));
  const toggle = (line: SplitLine) => give(new Set([line.id]), !line.assignees.includes(person));

  return (
    <Step className="items" top={t.flow.step(at + 1, people.length)}
      title={<><span className="items-cat"><Cat id={person} size={60} /></span>{you ? t.flow.items.whichYou : t.flow.items.which(nameOf(state, person))}</>}
      note={you ? t.flow.items.noteYou : t.flow.items.note}
      // What nobody has had so far keeps the walk from going on: the button that would go on gives it to the last one asked, all at once.
      // When two share a receipt, that is all there is to do for the second.
      footer={orphans.length > 0
        ? <Button onClick={() => give(new Set(orphans.map((line) => line.id)), true)}>{t.flow.items.rest(orphans.length)}</Button>
        : <Button onClick={onNext}>{mine.length === 0 ? t.flow.items.skip : t.flow.next}</Button>}>
      <div className="step-tools">
        {/* Why it doesn't go on is said where the count stands, in its place: a line that came and went would make the list under the finger
            taller and shorter by itself. */}
        <span className={orphans.length > 0 ? "warn" : undefined}>{orphans.length > 0 ? t.flow.items.orphans(orphans.length) : t.flow.items.count(mine.length, items.length)}</span>
        <Tap className="link" feel="select" onClick={() => give(new Set(items.map((line) => line.id)), !all)}>{all ? t.flow.items.none : t.flow.items.all}</Tap>
      </div>
      <div className="picks">
        {items.map((line) => {
          const on = line.assignees.includes(person);
          const others = people.filter((id) => id !== person && line.assignees.includes(id));
          const unit = others.length > 0 ? sharing(line, people).unit : "equal";
          const how = unit === "parts" ? t.flow.items.byParts : unit === "percent" ? t.flow.items.byPercent : null;
          const name = line.name || t.receipt.line.new;
          return (
            <div key={line.id} className={`pick${on ? " on" : ""}${!on && orphans.includes(line) ? " orphan" : ""}`}>
              <Tap className="pick-main" role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => toggle(line)}>
                <span className={on ? "tick on" : "tick"}><Icon name="check" size={15} /></span>
                <span className="pick-name">
                  {name}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}
                </span>
                <Money amount={line.amount} currency={currency} />
              </Tap>
              {others.length > 0 && (
                <Tap className={how ? "pick-others how" : "pick-others"} aria-label={how ? `${t.flow.items.share(name)}: ${how}` : t.flow.items.share(name)} onClick={() => onShare(line)}>
                  <span><Avatars ids={others} size={22} max={3} /><Icon name="next" size={13} /></span>
                  {how && <small>{how}</small>}
                </Tap>
              )}
            </div>
          );
        })}
      </div>
      {extras.length > 0 && (
        <div className="extras">
          {extras.map((line) => {
            const title = line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind]);
            const how = howShared(line, people, lines, nameOfOne);
            return (
              <Tap key={line.id} className="extra" aria-label={`${t.flow.items.share(title)}: ${how}`} whileTap={{ scale: 0.985 }} onClick={() => onShare(line)}>
                {/* Where an item has what is ticked: the sign of what is worked out, not chosen. */}
                <span className="extra-mark" aria-hidden="true">%</span>
                <span className="pick-name">{title}{percentNote(line) && <small> {percentNote(line)}</small>}<small className="extra-how">{how}</small></span>
                <Money amount={line.amount} currency={currency} sign="auto" />
                <Icon name="next" size={13} />
              </Tap>
            );
          })}
        </div>
      )}
    </Step>
  );
}

/**
 * Everyone's amount before it is confirmed, and what it is made of. Under
 * them the way to the whole receipt, to read: every line with the cats of
 * who had it, as the card of the split will show it. How a line is shared
 * is changed where it is handed out, on the steps before this one.
 */
export function ReviewStep({ lines, people, currency, onConfirm }: {
  lines: readonly SplitLine[]; people: readonly string[]; currency: string; onConfirm: () => void;
}) {
  const state = useApp((s) => s);
  const [shown, setShown] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const parts = breakdown(lines, people);
  const total = linesTotal(lines);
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
      <Tap className="review-receipt" whileTap={{ scale: 0.985 }} onClick={() => { haptic.tap(); setWhole(true); }}>
        <span className="tile"><Icon name="receipt" /></span>
        <span className="row-text">
          <span className="row-title">{t.flow.review.receipt}</span>
          <span className="row-note">{t.flow.review.receiptNote(lines.length)}</span>
        </span>
        <Icon name="next" size={18} />
      </Tap>
      <Sheet open={whole} onClose={() => setWhole(false)} title={t.split.wholeReceipt(lines.length)} tall>
        <div className="scroll"><Paper lines={lines} currency={currency} total people={people} name={name} /></div>
      </Sheet>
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
            <span>{line.name || t.receipt.line.new}{label(line) && <small className="breakdown-of">{label(line)}</small>}</span>
            <Money amount={amount} currency={currency} />
          </li>
        ))}
        {part.charges.map(({ kind, name, amount, line, percent }) => (
          <li key={line?.id ?? kind} className="pale">
            <span>
              {name ?? t.split.service[kind]}{percentNote({ name, percent }) && <small> {percentNote({ name, percent })}</small>}
              {line && label(line) && <small className="breakdown-of">{label(line)}</small>}
            </span>
            <Money amount={amount} currency={currency} sign="auto" />
          </li>
        ))}
        <li className="breakdown-total"><span>{t.receipt.total}</span><Money amount={part.total} currency={currency} /></li>
      </ul>
    </div>
  );
}
