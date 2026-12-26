import type { LineKind, SplitLine } from "@nonbank/core";
import { useState } from "react";
import { newId } from "../data/store.ts";
import { t } from "../i18n/index.ts";
import { type Key, press, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { restKeys } from "../ui/frame.ts";
import { Erase, IconButton, Keypad, Segmented, Sheet, TypedAmount, useShake } from "../ui/kit.tsx";

/** One line of a receipt: its name, price and what kind of line it is. */
export function LineSheet({ line, currency, onSave, onDelete, onClose }: {
  line: SplitLine | "new" | null; currency: string; onSave: (line: SplitLine) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  return (
    <Sheet open={line !== null} onClose={onClose}>
      {line !== null && (
        <Editor line={line === "new" ? null : line} currency={currency} onSave={(next) => { onSave(next); onClose(); }} onDelete={(id) => { onDelete(id); onClose(); }} />
      )}
    </Sheet>
  );
}

function Editor({ line, currency, onSave, onDelete }: {
  line: SplitLine | null; currency: string; onSave: (line: SplitLine) => void; onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(line?.name ?? "");
  const [kind, setKind] = useState<LineKind>(line?.kind ?? "item");
  const [text, setText] = useState(typing(Math.abs(line?.amount ?? 0), currency));
  const [shaking, shake] = useShake();
  const amount = typedAmount(text, currency);
  const key = (k: Key) => {
    const next = press(text, k, currency);
    if (next === text && k !== "back") shake();
    setText(next);
  };
  const save = () => {
    if (amount === 0) return shake();
    // Who shares a line, and how, stays with it. Not when a thing that was bought becomes a tip or a discount, or the other way
    // round: those follow the items until someone says otherwise, and an item is nobody's until it is taken.
    const { weights, ...rest } = line ?? {};
    const same = line !== null && (line.kind === "item") === (kind === "item");
    onSave({
      ...rest, id: line?.id ?? newId(8), name: name.trim(), kind,
      amount: kind === "discount" ? -amount : amount, assignees: same ? line.assignees : [],
      ...(same && weights ? { weights } : {}),
    });
  };
  return (
    <form className="line-sheet" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="line-name">
        {/* The price is typed with the keys of the sheet, and they are under the phone's keyboard: the key that ends the name puts the keyboard away, it doesn't save. */}
        <input id="line-name" value={name} maxLength={160} placeholder={t.receipt.line.name} autoComplete="off" enterKeyHint="done" onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); restKeys(); } }} />
        {line && <IconButton icon="trash" label={t.delete} onClick={() => onDelete(line.id)} />}
      </div>
      <TypedAmount parts={typedParts(text, currency, t.locale)} currency={currency} shaking={shaking} />
      {/* What kind of line it is, and at the end of that row what takes a digit back: over the keys, as everywhere. The last key saves. */}
      <div className="keys-tools">
        <Segmented<LineKind> label={t.receipt.line.name} value={kind} onChange={setKind} options={[
          { value: "item", label: t.receipt.line.item },
          { value: "fee", label: t.split.service.fee }, { value: "tip", label: t.split.service.tip }, { value: "discount", label: t.split.service.discount },
        ]} />
        <Erase disabled={text === ""} onClick={() => key("back")} />
      </div>
      <Keypad onKey={key} onDone={save} ready={amount !== 0} done={t.save} />
    </form>
  );
}
