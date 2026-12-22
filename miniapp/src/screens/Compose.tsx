import { type SplitLine, minorDigits } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { type Scanned, type SplitDetails, newId } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { useBack } from "../lib/back.ts";
import { type Draft, draftLeft, draftPaid, draftProblem, draftShares, draftTotal, fromSplit, toSplit } from "../lib/draft.ts";
import { day, list, money } from "../lib/format.ts";
import { guess } from "../lib/guess.ts";
import { type Key, press, typedParts, typing } from "../lib/typed.ts";
import { Header, useNav } from "../nav.tsx";
import { confirmClosing, haptic } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Keypad, Segmented, Sheet, Tap, TypedAmount, spring, useShake } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { Assign } from "./Assign.tsx";
import { CategorySheet } from "./Categories.tsx";
import { CurrencySheet } from "./Currencies.tsx";
import { DateSheet } from "./DateSheet.tsx";
import { PayerSheet, PeopleSheet, Strip, useRanked } from "./People.tsx";
import { ScanSheet } from "./Scan.tsx";
import "./compose.css";

type Focus = { side: "total" } | { side: "owed" | "paid"; id: string };
type Open = "people" | "payer" | "category" | "currency" | "date" | "scan" | "leave" | null;

/** A new split, or changes to one. */
export function Compose({ split, people, scan = false }: { split?: string; people?: readonly string[]; scan?: boolean }) {
  const store = useStore();
  const me = useApp((s) => s.me.id);
  const currency = useApp((s) => s.settings.currency);
  const [details, setDetails] = useState<SplitDetails | null>(null);
  useEffect(() => {
    if (split) store.details(split).then(setDetails, (error) => toast(explain(error)));
  }, [store, split]);
  if (split && !details) return <div className="layer"><Header title={t.compose.edit} /></div>;
  if (details) return <Composer key={details.version} draft={fromSplit(details, details.lines)} saved={details} />;
  return (
    <Composer scan={scan} draft={{
      title: "", emoji: "🧾", category: "general", note: "", currency, date: null, mode: "equal", total: "",
      people: [me, ...(people ?? [])], owed: {}, paid: me, lines: [],
    }} />
  );
}

function Composer({ draft: first, saved, scan = false }: { draft: Draft; saved?: SplitDetails; scan?: boolean }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const [draft, setDraft] = useState(first);
  const [printed, setPrinted] = useState<number | null>(null);
  const [focus, setFocus] = useState<Focus>({ side: "total" });
  const [open, setOpen] = useState<Open>(scan ? "scan" : null);
  const [assigning, setAssigning] = useState(false);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [shaking, shake] = useShake();
  const touched = useRef(false);

  const change = (changes: Partial<Draft>) => {
    touched.current = true;
    setDraft((now) => ({ ...now, ...changes }));
  };
  const dirty = touched.current;
  useEffect(() => {
    confirmClosing(dirty);
    return () => confirmClosing(false);
  }, [dirty]);
  useBack(dirty && !assigning, () => setOpen("leave"));
  useBack(assigning, () => setAssigning(false));

  const total = draftTotal(draft);
  const shares = draftShares(draft);
  const paid = draftPaid(draft);
  const problem = draftProblem(draft);
  const several = typeof draft.paid !== "string";
  // Whoever is in the split or paid stays in sight, then the most frequent ones.
  const ranked = useRanked(added);
  const strip = ranked.filter((id, i) => i < 9 || draft.people.includes(id));
  const { currency } = draft;

  // Keys

  const typed = focus.side === "total" ? draft.total : focus.side === "owed" ? (draft.owed[focus.id] ?? "") : ((several && (draft.paid as Record<string, string>)[focus.id]) || "");
  const onKey = (key: Key) => {
    const next = press(typed, key, currency);
    if (next === typed && !(key === "back" && typed === "")) return shake();
    if (focus.side === "total") change({ total: next });
    else if (focus.side === "owed") change({ owed: { ...draft.owed, [focus.id]: next } });
    else change({ paid: { ...(draft.paid as Record<string, string>), [focus.id]: next } });
  };

  // People

  const togglePerson = (id: string) => {
    const has = draft.people.includes(id);
    const { [id]: _, ...owed } = draft.owed;
    change({
      people: has ? draft.people.filter((other) => other !== id) : [...draft.people, id],
      owed: has ? owed : draft.owed,
      lines: has ? draft.lines.map((line) => ({ ...line, assignees: line.assignees.filter((other) => other !== id) })) : draft.lines,
    });
    if (has && focus.side === "owed" && focus.id === id) setFocus({ side: "total" });
  };
  const addPerson = (id: string) => {
    setAdded((now) => [id, ...now]);
    change({ people: [...draft.people, id] });
  };
  const editShare = (id: string) => {
    if (draft.mode === "equal") change({ mode: "amounts", owed: {} });
    setFocus({ side: "owed", id });
  };
  const setSeveral = () => {
    const payer = typeof draft.paid === "string" ? draft.paid : (Object.keys(draft.paid)[0] ?? state.me.id);
    const people = [...new Set([payer, ...draft.people])];
    change({ paid: Object.fromEntries(people.map((id) => [id, id === payer ? typing(total, currency) : ""])) });
    setFocus({ side: "paid", id: payer });
  };

  const setMode = (mode: Draft["mode"]) => {
    change({ mode, ...(mode === "amounts" && draft.mode === "items" ? { total: typing(total, currency), owed: Object.fromEntries([...shares].map(([id, a]) => [id, typing(a, currency)])) } : {}) });
    setFocus({ side: "total" });
    if (mode === "items" && draft.lines.length === 0) setOpen("scan");
  };

  const onScanned = ({ lines, store: place, currency: read, category, total: printedTotal }: Scanned) => {
    change({
      lines, mode: "items", title: draft.title || (place ?? ""), currency: read,
      ...(draft.title ? {} : guess(place ?? "") ?? { emoji: category?.emoji ?? "🧾", category: category?.id ?? draft.category }),
    });
    setPrinted(printedTotal);
    setOpen(null);
    setAssigning(true);
  };

  const save = async () => {
    if (problem) {
      if (problem === "unassigned") return setAssigning(true);
      return shake();
    }
    setBusy(true);
    const id = saved?.id ?? newId();
    const { data, lines } = toSplit({ ...draft, title: draft.title.trim() || state.categories.find((c) => c.id === draft.category)?.title || t.create.split }, Math.floor(Date.now() / 1000));
    try {
      await store.saveSplit(id, saved?.version ?? 0, data, lines);
      haptic.success();
      if (saved) nav.close();
      else nav.replace({ name: "split", id, fresh: true });
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };

  const left = draftLeft(draft, "owed") || draftLeft(draft, "paid");
  const focused = focus.side === "total" ? null : focus.id;
  const message =
    left > 0 ? t.compose.left(money(left, currency))
    : left < 0 ? t.compose.over(money(-left, currency))
    : draft.mode === "equal" && total > 0 && draft.people.length > 1 ? t.compose.each(money(shares.get(draft.people.at(-1)!) ?? 0, currency))
    : "";
  const parts = draft.mode === "items" ? typedParts(typing(total, currency), currency, t.locale) : typedParts(draft.total, currency, t.locale);
  const payerNames = [...paid.keys()].map((id) => nameOf(state, id));

  return (
    <div className="layer compose">
      <Header title={saved ? t.compose.edit : t.compose.new}>
        <Tap className="chip small" onClick={() => setOpen("date")}><Icon name="calendar" size={18} />{day(draft.date ?? Date.now() / 1000)}</Tap>
      </Header>
      <div className="scroll">
        <div className="compose-title">
          <Tap className="tile" aria-label={t.create.title} onClick={() => setOpen("category")}>
            <motion.span key={draft.emoji} initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={spring.bouncy}>{draft.emoji}</motion.span>
          </Tap>
          <input
            id="split-title" value={draft.title} maxLength={60} placeholder={t.compose.titleHint} autoComplete="off" enterKeyHint="done"
            onFocus={() => setWriting(true)} onBlur={() => setWriting(false)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
            onChange={(event) => change({ title: event.target.value, ...guess(event.target.value) })}
          />
        </div>
        <Tap className="compose-total" feel={null} aria-label={t.edit} disabled={draft.mode === "items"} onClick={() => setFocus({ side: "total" })}>
          <TypedAmount parts={parts} currency={currency} shaking={focus.side === "total" ? shaking : 0} />
        </Tap>
        <div className="compose-under">
          <Tap className="chip small" onClick={() => setOpen("currency")}>{currency}<Icon name="down" size={16} /></Tap>
          <Tap className="chip small" onClick={() => setOpen("payer")}>{t.split.paid(list(payerNames))}<Icon name="down" size={16} /></Tap>
        </div>

        <AnimatePresence initial={false}>
          {several && (
            <motion.div key="payers" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
              <h3 className="compose-label">{t.compose.paidBy}</h3>
              <Strip people={Object.keys(draft.paid)} picked={Object.keys(draft.paid)} amounts={paid} currency={currency} focus={focus.side === "paid" ? focused : null}
                onToggle={(id) => setFocus({ side: "paid", id })} onAmount={(id) => setFocus({ side: "paid", id })} onAdd={() => setOpen("people")} />
            </motion.div>
          )}
        </AnimatePresence>

        <Segmented label={t.compose.who} value={draft.mode} onChange={setMode} options={[
          { value: "equal", label: t.compose.equal }, { value: "amounts", label: t.compose.amounts }, { value: "items", label: t.compose.items },
        ]} />
        <Strip people={strip} picked={draft.people} amounts={shares} currency={currency} focus={focus.side === "owed" ? focused : null}
          onToggle={togglePerson} onAmount={draft.mode === "items" ? undefined : editShare} onAdd={() => setOpen("people")} />
        {message && <p className={left < 0 ? "compose-message over" : "compose-message"}>{message}</p>}

        {draft.mode === "items" && <Lines lines={draft.lines} currency={currency} onAssign={() => setAssigning(true)} onScan={() => setOpen("scan")} />}
      </div>

      <div className="compose-bottom">
        <AnimatePresence initial={false}>
          {draft.mode !== "items" && !writing && (
            <motion.div key="keys" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }} style={{ overflow: "hidden" }}>
              <Keypad onKey={onKey} decimals={minorDigits(currency) > 0} />
            </motion.div>
          )}
        </AnimatePresence>
        <Button busy={busy} disabled={total === 0 || draft.people.length === 0 || problem?.startsWith("owed") || problem?.startsWith("paid")} onClick={() => void save()}>
          {problem === "unassigned" ? t.compose.whoHadWhat : saved ? t.compose.saveChanges : t.compose.save(total > 0 ? money(total, currency) : "")}
        </Button>
      </div>

      <AnimatePresence>
        {assigning && (
          <motion.div className="layer" style={{ zIndex: 7 }} initial={{ x: "100%" }} animate={{ x: "0%" }} exit={{ x: "100%" }} transition={spring.soft}>
            <Assign lines={draft.lines} people={draft.people} currency={currency} printed={printed} onChange={(lines) => change({ lines })}
              onAddPerson={() => setOpen("people")} onDone={() => setAssigning(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      <PeopleSheet open={open === "people"} picked={draft.people} onToggle={togglePerson} onAdded={addPerson} onClose={() => setOpen(null)} />
      <PayerSheet open={open === "payer"} people={[...new Set([state.me.id, ...draft.people, ...strip])]} value={typeof draft.paid === "string" ? draft.paid : null}
        onChoose={(id) => { change({ paid: id }); setFocus({ side: "total" }); }} onSeveral={setSeveral} onClose={() => setOpen(null)} />
      <CategorySheet open={open === "category"} value={draft.category} onChoose={({ id, emoji }) => change({ category: id, emoji })} onClose={() => setOpen(null)} />
      <CurrencySheet open={open === "currency"} value={currency} onChoose={(code) => change({ currency: code })} onClose={() => setOpen(null)} />
      <DateSheet open={open === "date"} value={draft.date} onChoose={(date) => change({ date })} onClose={() => setOpen(null)} />
      <ScanSheet open={open === "scan"} onScanned={onScanned} onClose={() => { setOpen(null); if (draft.lines.length === 0 && draft.mode === "items") change({ mode: "equal" }); }} />
      <Sheet open={open === "leave"} onClose={() => setOpen(null)} title={t.compose.leave}>
        <p className="leave-note">{t.compose.leaveNote}</p>
        <div className="leave-buttons">
          <Button kind="danger" onClick={() => { setOpen(null); nav.close(); }}>{t.compose.leaveYes}</Button>
          <Button onClick={() => setOpen(null)}>{t.compose.leaveNo}</Button>
        </div>
      </Sheet>
    </div>
  );
}

function Lines({ lines, currency, onAssign, onScan }: { lines: readonly SplitLine[]; currency: string; onAssign: () => void; onScan: () => void }) {
  if (lines.length === 0) {
    return (
      <div className="lines-empty">
        <p>{t.compose.itemsNote}</p>
        <Button kind="quiet" icon="camera" onClick={onScan}>{t.compose.scan}</Button>
        <Button kind="quiet" icon="plus" onClick={onAssign}>{t.compose.addLine}</Button>
      </div>
    );
  }
  return (
    <div className="lines">
      <ul>
        {lines.slice(0, 5).map((line) => <li key={line.id}><span>{line.name}</span><b>{money(line.amount, currency)}</b></li>)}
        {lines.length > 5 && <li><span>+{lines.length - 5}</span></li>}
      </ul>
      <div className="lines-buttons">
        <Button kind="quiet" onClick={onAssign}>{t.compose.whoHadWhat}</Button>
        <IconButton icon="camera" label={t.compose.scan} onClick={onScan} />
      </div>
    </div>
  );
}
