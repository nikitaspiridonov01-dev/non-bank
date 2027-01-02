import { type Minor, type SplitLine, dateOfReceipt, linesTotal, localDay } from "@nonbank/core";
import { useState } from "react";
import type { Scanned } from "../../data/store.ts";
import { t } from "../../i18n/index.ts";
import { each, money, onReceipt } from "../../lib/format.ts";
import { percentNote } from "../../lib/lines.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Button, Fit, IconButton, Money, Said, Tap } from "../../ui/kit.tsx";
import { toast } from "../../ui/toast.tsx";
import { DateSheet } from "../DateSheet.tsx";
import { type LineAsked, LineSheet } from "../LineSheet.tsx";
import { Scanner } from "../Scan.tsx";
import { Peek } from "./Peek.tsx";
import { Step } from "./Step.tsx";
import "../paper.css";

/**
 * A photo of the receipt, or its lines typed by hand: what stands on the
 * sheet that asks for one (see `isSheet`). While the photo is read the
 * sheet shows that in place of its buttons, and grows to it smoothly.
 */
export function ScanSheet({ onScanned, onType, onBusy, given }: {
  onScanned: (result: Scanned) => void; onType: () => void;
  /** A photo is being read, or no longer. */
  onBusy: (busy: boolean) => void;
  /** A photo sent to the bot's chat, to read without asking. */
  given?: string | undefined;
}) {
  return (
    <div className="scan-sheet">
      <p className="scan-note">{t.scan.note}</p>
      <Fit>
        <Scanner onScanned={onScanned} onBusy={onBusy} given={given} more={<Tap className="link scan-type" onClick={onType}><Icon name="edit" size={18} />{t.receipt.type}</Tap>} />
      </Fit>
    </div>
  );
}

/**
 * What was read from the receipt, to check before it is used: a tap on a
 * line changes its name, its price or what kind of line it is, and one on
 * the day it was bought puts that right.
 */
export function ReceiptStep({ lines, bought, currency, printed, next, needed, onChange, onBought, onNext, onFriends, company }: {
  lines: readonly SplitLine[]; bought: string | null | undefined; currency: string;
  /** The receipt's own total, when it was read. */
  printed: Minor | null;
  /** What the button forward says. */
  next: string;
  /** Without a line there is no way forward. */
  needed: boolean;
  onChange: (lines: SplitLine[]) => void; onBought: (bought: string) => void; onNext: () => void;
  /**
   * The receipt is of the user's own expense, or of one shared evenly: friends ask under it whether it is to be shared by what everyone
   * had. Without an item there is nothing to share. `company`: the friends it is shared with already, who are the ones to ask then.
   */
  onFriends?: (() => void) | undefined;
  company?: readonly string[] | undefined;
}) {
  const [editing, setEditing] = useState<LineAsked>(null);
  const [dating, setDating] = useState(false);
  const now = Math.floor(Date.now() / 1000);
  const sum = linesTotal(lines);
  // What was added on top by hand is not on the paper: a markup never is, and no receipt was read as a percent.
  const read = linesTotal(lines.filter((line) => line.kind !== "markup" && line.percent === undefined));
  const items = lines.filter((line) => line.kind === "item");
  const charges = lines.filter((line) => line.kind !== "item");
  const asked = items.length > 0 && onFriends !== undefined;
  const remove = () => {
    const before = [...lines];
    onChange([]);
    toast(t.receipt.removed, { label: t.undo, run: () => onChange(before) });
  };
  return (
    <Step className={asked ? "receipt asked" : "receipt"} title={t.receipt.title} note={lines.length > 0 ? t.receipt.items(items.length) : undefined}
      actions={lines.length > 0 && <IconButton icon="trash" label={t.receipt.remove} onClick={remove} />}
      footer={<Button disabled={needed && items.length === 0} onClick={onNext}>{next}</Button>}>
      {printed !== null && lines.length > 0 && Math.abs(printed - read) > 2 && (
        <p className="receipt-mismatch"><Said text={t.receipt.mismatch(money(read, currency), money(printed, currency))} sums={[[read, currency], [printed, currency]]} /></p>
      )}
      <div className="paper">
        {bought && (
          <Tap className="paper-bought" aria-label={`${t.receipt.bought}: ${onReceipt(bought)}, ${t.edit}`} whileTap={{ scale: 0.985 }} onClick={() => setDating(true)}>
            <span>{t.receipt.bought}</span><span>{onReceipt(bought)}</span>
          </Tap>
        )}
        {items.map((line) => {
          const one = each(line, currency);
          return (
            <Tap key={line.id} className="paper-line" aria-label={`${line.name}, ${t.edit}`} whileTap={{ scale: 0.985 }} onClick={() => setEditing(line)}>
              <span className="paper-name">{line.name || t.receipt.line.new}{one && <small> <Said {...one} /></small>}</span>
              <Money amount={line.amount} currency={currency} />
            </Tap>
          );
        })}
        {charges.map((line) => (
          <Tap key={line.id} className={line.kind === "discount" ? "paper-line charge discount" : "paper-line charge"} aria-label={`${line.name}, ${t.edit}`} whileTap={{ scale: 0.985 }} onClick={() => setEditing(line)}>
            <span className="paper-name">
              {line.name || t.split.service[line.kind as "fee"]}{percentNote(line) && <small className="line-percent"> {percentNote(line)}</small>}
            </span>
            <Money amount={line.amount} currency={currency} />
          </Tap>
        ))}
        {/* Two ways to add to it: a thing that was bought, and what no receipt prints, a tip left on top or what paying cost. The second waits
            for a first line: a tip on top of nothing is no way to begin a receipt. The first takes all of the row the second leaves. */}
        <div className="paper-adds">
          <Tap className="paper-add" onClick={() => setEditing("new")}><Icon name="plus" size={18} />{t.receipt.add}</Tap>
          {lines.length > 0 && <Tap className="paper-extra" onClick={() => setEditing("extra")}><span aria-hidden="true">%</span>{t.receipt.extra}</Tap>}
        </div>
        {lines.length > 0 && <p className="paper-total"><span>{t.receipt.total}</span><Money amount={sum} currency={currency} /></p>}
      </div>
      {asked && <Peek onClick={onFriends} company={company} />}
      <LineSheet line={editing} lines={lines} currency={currency} onClose={() => setEditing(null)}
        onSave={(line) => onChange(lines.some(({ id }) => id === line.id) ? lines.map((old) => (old.id === line.id ? line : old)) : [...lines, line])}
        onDelete={(id) => onChange(lines.filter((line) => line.id !== id))} />
      {/* Only the day: the time the receipt was printed at, if it says one, stays with it. */}
      <DateSheet open={dating} value={bought ? dateOfReceipt(bought, now) : null} onChoose={(date) => onBought(`${localDay(date ?? now)}${(bought ?? "").slice(10)}`)} onClose={() => setDating(false)} />
    </Step>
  );
}
