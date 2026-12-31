import { type MemberBreakdown, type SplitLine, assign, breakdown, linesTotal, sharing, unassigned } from "@nonbank/core";
import { type PastReceipt, autoSplit } from "@nonbank/core/receipt/habits";
import { formatQuantity } from "@nonbank/core/receipt/quantity";
import { useEffect, useMemo, useRef, useState } from "react";
import { nameOf, useApp } from "../../data/view.ts";
import { t } from "../../i18n/index.ts";
import { percent } from "../../lib/format.ts";
import { howShared, lineWay, partOf, percentNote } from "../../lib/lines.ts";
import { haptic } from "../../telegram.ts";
import { Avatar, Avatars, Cat } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Money, Row, Sheet, Tap } from "../../ui/kit.tsx";
import { Paper } from "../SplitScreen.tsx";
import { Step } from "./Step.tsx";

/** The app hands a receipt out: all its ticks land within so long, no two of them closer than a finger would be, and what they came to is looked at for a moment. */
const CAST_MS = 640;
const CAST_PACE_MS = 90;
const CAST_REST_MS = 300;
/** A tick that lands is felt, but not more often than this: a long receipt would hum. */
const CAST_FELT_MS = 70;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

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
export function ItemsStep({ lines: said, people, at, currency, live = false, past, onAuto, onChange, onNext, onShare }: {
  lines: readonly SplitLine[]; people: readonly string[]; at: number; currency: string;
  /** In front, and not on its way out. */
  live?: boolean;
  /**
   * The receipts these people shared by items before, where the app may hand this one out by them (receipt/habits.ts): before
   * the walk through the people, on its first step. It offers that only where most of the receipt is known well.
   */
  past?: readonly PastReceipt[] | null | undefined;
  /** It was handed out that way: the lines as they are now, each of the app's own marked as such. */
  onAuto?: (lines: SplitLine[]) => void;
  onChange: (lines: SplitLine[]) => void; onNext: () => void;
  /** How a line is shared is asked on a step of its own. */
  onShare: (line: SplitLine) => void;
}) {
  const state = useApp((s) => s);
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const offer = useMemo(() => (past ? autoSplit(past, said, people, now) : null), [past, said, people, now]);
  /** The lines the app would hand out, in the order of the receipt. */
  const autos = useMemo(() => (offer ? offer.lines.filter((line, i) => line !== said[i]) : []), [offer, said]);
  /** It is doing so right now: so many of them have landed. What it says of itself stays what it was when that began. */
  const [cast, setCast] = useState<number | null>(null);
  const told = useRef({ handed: 0, of: 0 });
  /** Done: the run goes on, and this step leaves as it is. */
  const done = useRef(false);
  const fire = useRef(onAuto);
  fire.current = onAuto;
  useEffect(() => {
    // Come back to before it was gone from the page, it is a step like any other again.
    if (live && done.current) { done.current = false; setCast(null); }
  }, [live]);
  useEffect(() => {
    if (cast === null || done.current) return;
    // Left meanwhile: nothing was handed out.
    if (!live || !offer) return setCast(null);
    if (cast < autos.length) {
      const pace = Math.min(CAST_PACE_MS, CAST_MS / autos.length);
      const next = setTimeout(() => {
        if (cast % Math.ceil(CAST_FELT_MS / pace) === 0) haptic.select();
        setCast(cast + 1);
      }, pace);
      return () => clearTimeout(next);
    }
    const over = setTimeout(() => {
      done.current = true;
      haptic.success("magic");
      fire.current?.(offer.lines);
    }, CAST_REST_MS);
    return () => clearTimeout(over);
  }, [cast, live, offer, autos.length]);
  const landed = cast !== null && offer ? new Set(autos.slice(0, cast).map((line) => line.id)) : null;
  /** The lines as they are seen: while the app hands them out, with the ones that have landed so far. */
  const lines = landed && offer ? said.map((line, i) => (landed.has(line.id) ? offer.lines[i]! : line)) : said;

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

  const busy = cast !== null;
  // How much of the receipt is somebody's once the app has handed out what it knows: what a hand ticked before counts too.
  if (offer && !busy) told.current = { handed: items.length - offer.open + offer.known, of: items.length };
  const { handed, of } = told.current;
  const handOut = () => {
    if (!offer) return;
    // Nothing moves for whoever asked for that: it is handed out at once.
    if (calm.matches) { haptic.success("magic"); return onAuto?.(offer.lines); }
    setCast(0);
  };

  return (
    <Step className="items" top={t.flow.step(at + 1, people.length)}
      title={<><span className="items-cat"><Cat id={person} size={60} /></span>{you ? t.flow.items.whichYou : t.flow.items.which(nameOf(state, person))}</>}
      note={you ? t.flow.items.noteYou : t.flow.items.note}
      // What keeps the walk from going on is said by the button that would go on, in its own place: a line over it that came and went
      // made the list under the finger taller and shorter by itself. The same goes for the way to have the app hand the receipt out:
      // it comes when the earlier receipts are known and goes when little is left to hand out, and stands over that button for it.
      footer={(
        <>
          {(offer || busy) && (
            <Tap className={busy ? "magic casting" : "magic"} feel="tap" disabled={busy} whileTap={{ scale: 0.985 }} onClick={handOut}>
              <span className="tile magic-sparks" aria-hidden="true"><i /><i /><i /></span>
              <span className="row-text">
                <span className="row-title">{t.flow.items.magic}</span>
                <span className="row-note">{handed === of ? t.flow.items.magicAll : t.flow.items.magicSome(handed, of)}</span>
              </span>
            </Tap>
          )}
          <Button disabled={busy || orphans.length > 0} onClick={onNext}>{orphans.length > 0 ? t.flow.items.orphans(orphans.length) : mine.length === 0 ? t.flow.items.skip : t.flow.next}</Button>
        </>
      )}>
      <div className="step-tools" inert={busy}>
        <span>{t.flow.items.count(mine.length, items.length)}</span>
        <Tap className="link" feel="select" onClick={() => give(new Set(items.map((line) => line.id)), !all)}>{all ? t.flow.items.none : t.flow.items.all}</Tap>
      </div>
      <div className={busy ? "picks magic-lands" : "picks"} inert={busy}>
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
                  {/* Whose it is, the app said: until a hand says otherwise. */}
                  {line.by === "auto" && <i className="spark" aria-hidden="true" />}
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
        <div className="extras" inert={busy}>
          {extras.map((line) => {
            const title = line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind]);
            const how = howShared(line, people, lines, nameOfOne);
            return (
              <Tap key={line.id} className={line.kind === "discount" ? "extra discount" : "extra"} aria-label={`${t.flow.items.share(title)}: ${how}`} whileTap={{ scale: 0.985 }} onClick={() => onShare(line)}>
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
 *
 * Not so where the app handed the receipt out itself (`LineBy`): nobody
 * has walked through those steps then, and this is where the outcome is
 * first seen. So the receipt is on the page itself, each line with whose
 * it is and one tap from being put right, the app's own marked with a
 * star. What the app didn't know comes first, and nothing is confirmed
 * while an item is nobody's.
 */
export function ReviewStep({ lines, bought, people, currency, onConfirm, onShare }: {
  lines: readonly SplitLine[]; bought: string | null | undefined; people: readonly string[]; currency: string; onConfirm: () => void;
  /** How a line is shared is asked on a step of its own. */
  onShare: (line: SplitLine) => void;
}) {
  const state = useApp((s) => s);
  const [shown, setShown] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const parts = breakdown(lines, people);
  const total = linesTotal(lines);
  const part = shown === null ? undefined : parts.get(shown);
  const name = (id: string) => nameOf(state, id);
  const handed = lines.some((line) => line.by !== undefined);
  const open = unassigned(lines, people);
  return (
    <Step title={t.flow.review.title} note={t.flow.review.note}
      footer={<Button feel="thud" disabled={open.length > 0} onClick={onConfirm}>{open.length > 0 ? t.flow.items.orphans(open.length) : t.flow.confirm}</Button>}>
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
      {/* Nothing is confirmed while an item is nobody's: each of them is one tap from having an owner. */}
      {open.length > 0 && (
        <>
          <h2 className="step-label">{t.flow.review.open}</h2>
          <div className="picks">
            {open.map((line) => (
              <div key={line.id} className="pick orphan">
                <Tap className="pick-main" feel="select" whileTap={{ scale: 0.985 }} onClick={() => onShare(line)}>
                  <span className="pick-name">{line.name || t.receipt.line.new}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}</span>
                  <Money amount={line.amount} currency={currency} />
                  <Icon name="next" size={16} />
                </Tap>
              </div>
            ))}
          </div>
        </>
      )}
      {handed ? (
        <>
          <div className="handed-head">
            <h2 className="step-label">{open.length > 0 ? t.flow.review.rest : t.flow.review.receipt}</h2>
            {lines.some((line) => line.by === "auto") && <span className="handed-key"><i className="spark" aria-hidden="true" />{t.flow.review.auto}</span>}
          </div>
          <Handed lines={lines.filter((line) => !open.includes(line))} all={lines} people={people} currency={currency} onShare={onShare} />
        </>
      ) : (
        <>
          <Tap className="review-receipt" whileTap={{ scale: 0.985 }} onClick={() => { haptic.tap(); setWhole(true); }}>
            <span className="tile"><Icon name="receipt" /></span>
            <span className="row-text">
              <span className="row-title">{t.flow.review.receipt}</span>
              <span className="row-note">{t.flow.review.receiptNote(lines.length)}</span>
            </span>
            <Icon name="next" size={18} />
          </Tap>
          <Sheet open={whole} onClose={() => setWhole(false)} title={t.split.wholeReceipt(lines.length)} tall>
            <div className="scroll"><Paper lines={lines} bought={bought} currency={currency} total people={people} name={name} /></div>
          </Sheet>
        </>
      )}
      <Sheet open={part !== undefined} onClose={() => setShown(null)} title={shown === null ? "" : name(shown)}>
        {part && shown !== null && <Breakdown part={part} currency={currency} label={(line) => partOf(line, shown, people)} />}
      </Sheet>
    </Step>
  );
}

/**
 * The lines of a receipt that are somebody's, as the paper it is: whose
 * each one is by their cats, as on the card of a split. Every line leads to
 * the step that says who shares it, and the ones the app handed out have
 * its star.
 */
function Handed({ lines, all, people, currency, onShare }: {
  lines: readonly SplitLine[];
  /** The whole receipt: what follows the items is handed out by all of it. */
  all: readonly SplitLine[];
  people: readonly string[]; currency: string; onShare: (line: SplitLine) => void;
}) {
  return (
    <div className="paper handed">
      {lines.map((line) => {
        const shared = sharing(line, people, all);
        const way = shared.parts.length > 0 ? lineWay(shared) : null;
        return (
          <Tap key={line.id} className={`paper-line shared${line.kind === "item" ? "" : line.kind === "discount" ? " charge discount" : " charge"}`} feel="select" whileTap={{ scale: 0.985 }} onClick={() => onShare(line)}>
            <span className="paper-name">
              {line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind])}
              {line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}
              {percentNote(line) && <small className="line-percent"> {percentNote(line)}</small>}
              {shared.unit === "items" ? <small>{t.receipt.charges}</small> : (
                <span className="paper-who">
                  <Avatars ids={shared.parts.map((one) => one.id)} max={6} size={22} />
                  {(way === "parts" || way === "percent") && <small>{way === "parts" ? t.flow.items.byParts : t.flow.items.byPercent}</small>}
                  {line.by === "auto" && <i className="spark" aria-hidden="true" />}
                </span>
              )}
            </span>
            <Money amount={line.amount} currency={currency} />
            <Icon name="next" size={16} />
          </Tap>
        );
      })}
    </div>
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
          <li key={line?.id ?? kind} className={kind === "discount" ? "pale discount" : "pale"}>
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
