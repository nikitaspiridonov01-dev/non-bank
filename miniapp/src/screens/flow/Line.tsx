import { type SplitLine, allocate, sharedLike, sharing, tidyLine } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt/quantity";
import { useIsPresent } from "motion/react";
import { useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { money } from "../../lib/format.ts";
import { partText, percentNote } from "../../lib/lines.ts";
import { type Key, typedPercent } from "../../lib/typed.ts";
import { type Unit, type Weights, WHOLE, onePart, percentOf, pressPercent, typingPercent, weighted } from "../../lib/weights.ts";
import { haptic } from "../../telegram.ts";
import { Avatar } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Erase, Keypad, Money, Said, Segmented, Tap, useShake } from "../../ui/kit.tsx";
import { Parts, Share } from "./Amounts.tsx";
import { Step } from "./Step.tsx";

/** How a line is shared: following the items, the same for everyone ticked, or in a unit that works the amounts out. */
type How = "items" | "even" | Unit;
const NAMED: readonly How[] = ["even", "parts", "percent"];

/**
 * One line of a receipt: who shares it, and in what proportions. Three
 * bottles of which two are one person's go by parts, a cake in thirty and
 * seventy by percent. A fee, a tip or a discount follows the items until it
 * is given to people here: equally to all for a discount in halves, or to
 * the two who wanted to leave a tip.
 *
 * Each way keeps what was put into it; the one on the screen is the answer.
 */
export function LineStep({ line, lines, people, currency, listening = true, onDone }: {
  line: SplitLine;
  /** The whole receipt: what follows the items is handed out by it. */
  lines: readonly SplitLine[];
  people: readonly string[]; currency: string;
  /** The keys of a computer are for this step. */
  listening?: boolean;
  onDone: (line: SplitLine) => void;
}) {
  const state = useApp((s) => s);
  const here = useIsPresent();
  const charge = line.kind !== "item";
  const [now] = useState(() => sharing(line, people));
  const named = now.parts.map((part) => part.id);
  const [how, setHow] = useState<How>(now.unit === "equal" ? "even" : now.unit);
  /** Who shares it equally. A fee, a tip or a discount that followed the items so far begins with everyone. */
  const [ticked, setTicked] = useState<readonly string[]>(now.unit === "items" ? people : named);
  /** Whoever is ticked has one part, until they are given more or fewer. */
  const [parts, setParts] = useState<Record<string, number>>(() => (now.unit === "parts" ? Object.fromEntries(people.map((id) => [id, now.parts.find((part) => part.id === id)?.weight ?? 0])) : {}));
  const [percents, setPercents] = useState<Record<string, string>>(() => {
    if (now.unit !== "percent") return {};
    // A hundred again, should someone have left since they were typed.
    const each = allocate(WHOLE, now.parts.map((part) => part.weight));
    return Object.fromEntries(now.parts.map((part, i) => [part.id, typingPercent(each[i]!)]));
  });
  const [active, setActive] = useState(people[0] ?? "");
  const [shaking, shake] = useShake();

  const count = (id: string) => parts[id] ?? (ticked.includes(id) ? 1 : 0);
  const given: Weights | null = how === "parts" ? { unit: "parts", of: Object.fromEntries(people.map((id) => [id, String(count(id))])) }
    : how === "percent" ? { unit: "percent", of: percents } : null;
  const part = how === "parts" && given ? onePart(given, people, line.amount) : null;

  const sum = people.reduce((acc, id) => acc + percentOf(percents[id]), 0);
  const left = WHOLE - sum;
  const even = left === 0;
  // Once the hundred is handed out, an empty row has nothing to take.
  const closed = (id: string) => left <= 0 && percentOf(percents[id]) === 0 && id !== active;
  const show = (hundredths: number) => typedPercent(typingPercent(hundredths) || "0", t.locale);

  /** The line as it would be shared now, or null while that doesn't say who has it. */
  const answer = (): SplitLine | null => {
    if (how === "items") return sharedLike(line, { assignees: [] });
    if (how === "even") {
      // Whoever had it stays where they stood: the odd cent stays with the same person.
      const assignees = [...new Set([...line.assignees.filter((id) => ticked.includes(id)), ...ticked])];
      return assignees.length > 0 ? sharedLike(line, { assignees }) : null;
    }
    const weights = people.map((id) => (how === "parts" ? count(id) : percentOf(percents[id])));
    const sharers = people.filter((_, i) => weights[i]! > 0);
    if (sharers.length === 0 || (how === "percent" && !even)) return null;
    return tidyLine(sharedLike(line, { assignees: sharers, weights: { unit: how, of: Object.fromEntries(people.flatMap((id, i) => (weights[i]! > 0 ? [[id, weights[i]!]] : []))) } }));
  };
  const shared = answer();
  /** What each would pay. Percents that don't make a hundred yet show what each would come to on its own. */
  const amounts = shared ? new Map(sharing(shared, people, lines).parts.map(({ id, amount }) => [id, amount]))
    : given ? weighted(given, people, line.amount) : new Map<string, number>();
  const follow = how === "items" && shared ? sharing(shared, people, lines) : null;

  const key = (k: Key) => {
    const text = percents[active] ?? "";
    const next = pressPercent(text, k);
    if (next === text) return k === "back" ? undefined : shake();
    setPercents({ ...percents, [active]: next });
  };
  const pick = (id: string) => {
    if (closed(id)) return shake();
    haptic.select();
    setActive(id);
  };
  const confirm = () => (shared ? onDone(shared) : shake());

  const status = sum === 0 ? <span className="share-status">{t.flow.amounts.upTo(show(WHOLE))}</span>
    : left < 0 ? <span className="share-status over">{t.flow.amounts.over(show(-left))}</span>
    : even ? <span className="share-status even"><Icon name="check" size={14} />{t.flow.amounts.even}</span>
    : (
      <Tap className="share-status left" feel="select" onClick={() => setPercents({ ...percents, [active]: typingPercent(percentOf(percents[active]) + left) })}>
        {t.flow.amounts.left(show(left))}<Icon name="plus" size={14} />
      </Tap>
    );
  const under = (id: string) => ((amounts.get(id) ?? 0) !== 0 ? <Money amount={amounts.get(id) ?? 0} currency={currency} sign="auto" /> : null);
  const name = (id: string) => nameOf(state, id);

  return (
    <Step className="shares line-step" top={<Money amount={line.amount} currency={currency} sign="auto" />}
      title={<>
        {line.name || (charge ? t.split.service[line.kind as "fee"] : t.receipt.line.new)}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}
        {percentNote(line) && <small> {percentNote(line)}</small>}
      </>}
      note={t.flow.line.note}
      footer={how === "percent" ? (
        <>
          <div className="shares-tools">
            <Tap className="link" disabled={sum === 0} onClick={() => setPercents({})}>{t.flow.amounts.reset}</Tap>
            <Erase disabled={!percents[active]} onClick={() => key("back")} />
          </div>
          <Keypad onKey={key} onDone={confirm} ready={even} done={t.flow.line.done} active={listening && here} />
        </>
      ) : (
        <>
          {how === "parts" && (
            <div className="shares-tools">
              <Tap className="link" disabled={Object.keys(parts).length === 0} onClick={() => setParts({})}>{t.flow.amounts.reset}</Tap>
              <span className={part ? "parts-one" : "parts-one none"} aria-live="polite">{part ? <Said text={t.flow.parts.one(money(part.amount, currency), part.exact)} sums={[[part.amount, currency]]} /> : t.flow.parts.none}</span>
            </div>
          )}
          {how === "even" && !shared && <p className="line-nobody" aria-live="polite">{t.flow.line.nobody}</p>}
          <Button disabled={!shared} onClick={confirm}>{t.flow.line.done}</Button>
        </>
      )}>
      <Segmented<How> label={t.flow.line.label} value={how} onChange={setHow}
        options={(charge ? ["items" as How, ...NAMED] : NAMED).map((one) => ({ value: one, label: one === "items" || one === "even" ? t.flow.line[one] : t.flow.units[one] }))} />
      {how === "items" ? (
        <>
          <p className="line-follows">{t.flow.line.itemsNote}</p>
          <div className="shares-list">
            {follow?.parts.map(({ id, amount, weight }) => (
              <div key={id} className="share same">
                <div className="share-row">
                  <Avatar id={id} size={36} />
                  <span className="share-who"><span className="share-name">{name(id)}</span><small>{partText(follow, weight)}</small></span>
                  <span className="share-sum"><Money amount={amount} currency={currency} sign="auto" /></span>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : how === "even" ? (
        <div className="shares-list" role="group" aria-label={t.flow.line.even}>
          {people.map((id) => {
            const on = ticked.includes(id);
            return (
              <Tap key={id} className={on ? "share ticked on" : "share ticked"} role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }}
                onClick={() => setTicked(on ? ticked.filter((one) => one !== id) : [...ticked, id])}>
                <span className="share-row">
                  <Avatar id={id} size={36} />
                  <span className="share-who"><span className="share-name">{name(id)}</span></span>
                  {on && <span className="share-sum"><Money amount={amounts.get(id) ?? 0} currency={currency} sign="auto" /></span>}
                  <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
                </span>
              </Tap>
            );
          })}
        </div>
      ) : how === "parts" ? (
        <div className="shares-list">
          {people.map((id) => <Parts key={id} id={id} name={name(id)} count={count(id)} under={under(id)} onCount={(next) => setParts({ ...parts, [id]: next })} />)}
        </div>
      ) : (
        <div className="shares-list" role="radiogroup">
          {people.map((id) => (
            <Share key={id} id={id} name={name(id)} on={id === active} off={closed(id)} even={even && percentOf(percents[id]) > 0}
              shaking={id === active ? shaking : 0} label={show(percentOf(percents[id]))} under={under(id)} onPick={() => pick(id)}
              sum={id === active ? typedPercent(percents[id] || "0", t.locale) : show(percentOf(percents[id]))}>
              {id === active && status}
            </Share>
          ))}
        </div>
      )}
    </Step>
  );
}
