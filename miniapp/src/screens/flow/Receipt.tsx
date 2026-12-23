import { type Minor, type SplitLine, linesTotal } from "@nonbank/core";
import { useState } from "react";
import type { Scanned } from "../../data/store.ts";
import { t } from "../../i18n/index.ts";
import { each, money } from "../../lib/format.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Button, IconButton, Money, Tap } from "../../ui/kit.tsx";
import { toast } from "../../ui/toast.tsx";
import { LineSheet } from "../LineSheet.tsx";
import { Scanner } from "../Scan.tsx";
import { Step } from "./Step.tsx";
import "../paper.css";

/** A photo of the receipt, or its lines typed by hand. */
export function ScanStep({ onScanned, onType, given }: {
  onScanned: (result: Scanned) => void; onType: () => void;
  /** A photo sent to the bot's chat, to read without asking. */
  given?: string | undefined;
}) {
  return (
    <Step className="scan-step" title={t.scan.title} note={t.scan.note}>
      <Scanner onScanned={onScanned} given={given} more={<Tap className="link scan-type" onClick={onType}><Icon name="edit" size={18} />{t.receipt.type}</Tap>} />
    </Step>
  );
}

/**
 * What was read from the receipt, to check before it is used: a tap on a
 * line changes its name, its price or what kind of line it is.
 */
export function ReceiptStep({ lines, currency, printed, next, needed, byItems, onChange, onNext }: {
  lines: readonly SplitLine[]; currency: string;
  /** The receipt is shared line by line: service, tips and discounts follow what each person had. */
  byItems: boolean;
  /** The receipt's own total, when it was read. */
  printed: Minor | null;
  /** What the button forward says. */
  next: string;
  /** Without a line there is no way forward. */
  needed: boolean;
  onChange: (lines: SplitLine[]) => void; onNext: () => void;
}) {
  const [editing, setEditing] = useState<SplitLine | "new" | null>(null);
  const sum = linesTotal(lines);
  const items = lines.filter((line) => line.kind === "item");
  const charges = lines.filter((line) => line.kind !== "item");
  const remove = () => {
    const before = [...lines];
    onChange([]);
    toast(t.receipt.removed, { label: t.undo, run: () => onChange(before) });
  };
  return (
    <Step className="receipt" title={t.receipt.title} note={lines.length > 0 ? t.receipt.items(items.length) : undefined}
      actions={lines.length > 0 && <IconButton icon="trash" label={t.receipt.remove} onClick={remove} />}
      footer={<Button disabled={needed && items.length === 0} onClick={onNext}>{next}</Button>}>
      {printed !== null && lines.length > 0 && Math.abs(printed - sum) > 2 && (
        <p className="receipt-mismatch">{t.receipt.mismatch(money(sum, currency), money(printed, currency))}</p>
      )}
      <div className="paper">
        {items.map((line) => (
          <Tap key={line.id} className="paper-line" aria-label={`${line.name}, ${t.edit}`} whileTap={{ scale: 0.985 }} onClick={() => setEditing(line)}>
            <span className="paper-name">{line.name || t.receipt.line.new}{each(line, currency) && <small> {each(line, currency)}</small>}</span>
            <Money amount={line.amount} currency={currency} />
          </Tap>
        ))}
        {charges.map((line) => (
          <Tap key={line.id} className="paper-line charge" aria-label={`${line.name}, ${t.edit}`} whileTap={{ scale: 0.985 }} onClick={() => setEditing(line)}>
            <span className="paper-name">{line.name || t.split.service[line.kind as "fee"]}{byItems && <small>{t.receipt.charges}</small>}</span>
            <Money amount={line.amount} currency={currency} />
          </Tap>
        ))}
        <Tap className="paper-add" onClick={() => setEditing("new")}><Icon name="plus" size={18} />{t.receipt.add}</Tap>
        {lines.length > 0 && <p className="paper-total"><span>{t.receipt.total}</span><Money amount={sum} currency={currency} /></p>}
      </div>
      <LineSheet line={editing} currency={currency} onClose={() => setEditing(null)}
        onSave={(line) => onChange(lines.some(({ id }) => id === line.id) ? lines.map((old) => (old.id === line.id ? line : old)) : [...lines, line])}
        onDelete={(id) => onChange(lines.filter((line) => line.id !== id))} />
    </Step>
  );
}
