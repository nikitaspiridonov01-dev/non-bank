import { type LineKind, type SplitLine, WHOLE_PERCENT, percentAmount, percentBase, percentFor } from "@nonbank/core";
import { useRef, useState } from "react";
import { newId } from "../data/store.ts";
import { t } from "../i18n/index.ts";
import { money, moneyPieces, percent } from "../lib/format.ts";
import { type Key, percentParts, press, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { percentOf, pressPercent, typingPercent } from "../lib/weights.ts";
import { restKeys } from "../ui/frame.ts";
import { Erase, IconButton, Keypad, Said, Segmented, Sheet, TypedAmount, useShake } from "../ui/kit.tsx";

/** What the sheet is opened for: a line there is, a new one, or a new one of those that are added on top of what was bought. */
export type LineAsked = SplitLine | "new" | "extra" | null;

/**
 * One line of a receipt: its name, what kind of line it is and its price.
 * What is added on top of what was bought, or taken off it, can be given as
 * a percent of the receipt instead: a tip of ten percent, two percent for
 * paying by card.
 */
export function LineSheet({ line, lines, currency, onSave, onDelete, onClose }: {
  line: LineAsked;
  /** The receipt the line is on, or will be on: what a percent is a percent of. */
  lines: readonly SplitLine[];
  currency: string; onSave: (line: SplitLine) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  // Each time it opens it is for another line. A sheet that is asked for again while it is still on its way out is the same sheet:
  // without a count of the times, the line before would still be typed into it.
  const times = useRef(0);
  const open = useRef(false);
  if (open.current !== (line !== null)) {
    open.current = line !== null;
    if (line !== null) times.current += 1;
  }
  return (
    <Sheet open={line !== null} onClose={onClose}>
      {line !== null && (
        <Editor key={times.current} line={typeof line === "string" ? null : line} extra={line === "extra"} lines={lines} currency={currency}
          onSave={(next) => { onSave(next); onClose(); }} onDelete={(id) => { onDelete(id); onClose(); }} />
      )}
    </Sheet>
  );
}

const KINDS: readonly LineKind[] = ["item", "fee", "tip", "discount", "markup"];

function Editor({ line, extra, lines, currency, onSave, onDelete }: {
  line: SplitLine | null; extra: boolean; lines: readonly SplitLine[]; currency: string; onSave: (line: SplitLine) => void; onDelete: (id: string) => void;
}) {
  const others = lines.filter((each) => each.id !== line?.id);
  // What is added on top is a tip first. Where the receipt has one, it is what paying cost.
  const first: LineKind = !extra ? "item" : others.some((each) => each.kind === "tip") ? "markup" : "tip";
  const [name, setName] = useState(line?.name ?? "");
  const [kind, setKind] = useState<LineKind>(line?.kind ?? first);
  /** What a percent would be a percent of. An item is no percent of anything, and neither is a line on a receipt with nothing on it. */
  const base = percentBase(others, kind);
  // A price is an amount until the user says it is a percent: nothing turns it into one for them. A line they gave as a percent before is still one.
  const [byPercent, setByPercent] = useState(line?.percent !== undefined);
  // What is typed: a percent, or an amount.
  const [text, setText] = useState(line?.percent !== undefined ? typingPercent(line.percent) : typing(Math.abs(line?.amount ?? 0), currency));
  const [shaking, shake] = useShake();
  const amount = byPercent ? Math.abs(percentAmount(base, percentOf(text), kind)) : typedAmount(text, currency);
  const key = (k: Key) => {
    const next = byPercent ? pressPercent(text, k) : press(text, k, currency);
    if (next === text && k !== "back") shake();
    setText(next);
  };
  const choose = (next: LineKind) => {
    if (next === kind) return;
    const can = next !== "item" && percentBase(others, next) > 0;
    // No percent of nothing: what it came to stays, as an amount.
    if (byPercent && !can) { setText(typing(amount, currency)); setByPercent(false); }
    setKind(next);
  };
  /** The same price said the other way: the percent nearest to it, or what the percent comes to. */
  const say = (asPercent: boolean) => {
    if (asPercent === byPercent) return;
    setText(asPercent ? typingPercent(percentFor(amount, base)) : typing(amount, currency));
    setByPercent(asPercent);
  };
  const save = () => {
    if (amount === 0) return shake();
    // Who shares a line, and how, stays with it. Not when a thing that was bought becomes a tip or a discount, or the other way
    // round: those follow the items until someone says otherwise, and an item is nobody's until it is taken.
    const { weights, percent: _, ...rest } = line ?? {};
    const same = line !== null && (line.kind === "item") === (kind === "item");
    onSave({
      ...rest, id: line?.id ?? newId(8), name: name.trim(), kind,
      amount: kind === "discount" ? -amount : amount, assignees: same ? line.assignees : [],
      ...(same && weights ? { weights } : {}),
      ...(byPercent ? { percent: percentOf(text) } : {}),
    });
  };
  const sign = moneyPieces(0, currency).find((part) => part.type === "currency")?.value ?? currency;
  return (
    <form className="line-sheet" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="line-name">
        {/* The price is typed with the keys of the sheet, and they are under the phone's keyboard: the key that ends the name puts the keyboard away, it doesn't save. */}
        <input id="line-name" value={name} maxLength={160} autoComplete="off" enterKeyHint="done" onChange={(event) => setName(event.target.value)}
          // Without a name, what is added on top is called what it is. What a markup is for is said here, where it is named.
          placeholder={kind === "item" ? t.receipt.line.name : kind === "markup" ? t.receipt.line.markupHint : t.split.service[kind]}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); restKeys(); } }} />
        {line && <IconButton icon="trash" label={t.delete} onClick={() => onDelete(line.id)} />}
      </div>
      <div className="line-kinds">
        <Segmented<LineKind> label={t.receipt.line.kind} value={kind} onChange={choose}
          options={KINDS.map((value) => ({ value, label: value === "item" ? t.receipt.line.item : t.split.service[value] }))} />
      </div>
      <TypedAmount parts={byPercent ? percentParts(text, t.locale) : typedParts(text, currency, t.locale)} currency={currency} shaking={shaking} />
      {/*
        Over the keys: how the price is given, as a percent of the receipt or as an amount, and what the one comes to as the other.
        At the end of the row what takes a digit back, as everywhere. The last key saves.
      */}
      <div className="keys-tools">
        {kind !== "item" && base > 0 && (
          <>
            <div className="line-unit">
              <Segmented<"percent" | "amount"> label={t.receipt.line.unit} value={byPercent ? "percent" : "amount"} onChange={(unit) => say(unit === "percent")}
                options={[{ value: "amount", label: sign }, { value: "percent", label: "%" }]} />
            </div>
            <span className="line-worth">
              <Said sums={byPercent ? [[amount, currency], [base, currency]] : [[base, currency]]}
                text={t.receipt.line.of(byPercent ? money(amount, currency) : percent(percentFor(amount, base) / WHOLE_PERCENT, true), money(base, currency))} />
            </span>
          </>
        )}
        <Erase disabled={text === ""} onClick={() => key("back")} />
      </div>
      <Keypad onKey={key} onDone={save} ready={amount !== 0} done={t.save} />
    </form>
  );
}
