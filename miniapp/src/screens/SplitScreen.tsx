import { breakdown, transfers } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import type { Change, HistoryEntry } from "@nonbank/server";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { t } from "../i18n/index.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day, dayAndTime, list, money } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Section, Sheet, Tap } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Podium } from "./Podium.tsx";
import { useShareSplit } from "./share.ts";
import "./split.css";

const HISTORY_FIRST = 4;

export function SplitScreen({ id, fresh = false }: { id: string; fresh?: boolean }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const split = state.splits.find((s) => s.id === id);
  const [details, setDetails] = useState<SplitDetails | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [all, setAll] = useState(false);
  const share = useShareSplit();
  const version = split?.version;
  useEffect(() => {
    if (version === undefined) return;
    let current = true;
    store.details(id).then((next) => current && setDetails(next), () => {});
    return () => { current = false; };
  }, [store, id, version]);

  if (!split) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-gone" size={80} asleep />} title={t.split.gone} note={t.split.goneNote} />
      </div>
    );
  }
  const name = (person: string) => nameOf(state, person);
  const { currency } = split;
  const payback = split.kind === "payback";
  const members = [...split.members].sort((a, b) => b.owed - a.owed);
  const debts = transfers(split.members);
  const grey = split.members.filter(({ id: person }) => isGrey(person)).map(({ id: person }) => name(person));
  const lines = details?.lines ?? [];
  const parts = lines.length > 0 ? breakdown(lines, members.map((m) => m.id)) : null;
  const shown = picked !== null && parts ? parts.get(picked) : null;
  const history = details?.history ?? [];

  const remove = async () => {
    setDeleting(false);
    nav.close();
    try {
      await store.deleteSplit(id);
      haptic.success();
      toast(t.split.deleted, { label: t.undo, run: () => void store.restoreSplit(id, split.version + 1).catch((error) => toast(explain(error))) });
    } catch (error) {
      toast(explain(error));
    }
  };

  return (
    <div className="layer split">
      <div className="scroll">
        <div className="hero">
          <Sky />
          <Header plain>
            {!payback && (
              <>
                <IconButton icon="edit" label={t.edit} onClick={() => nav.open({ name: "compose", split: id })} />
                <IconButton icon="trash" label={t.delete} onClick={() => setDeleting(true)} />
              </>
            )}
          </Header>
          <div className="split-head">
            <motion.span className="split-emoji" initial={fresh ? { scale: 0, rotate: -90 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 13 }}>{split.emoji}</motion.span>
            <div>
              <h1>{payback ? t.split.payback : split.title}</h1>
              <p><Money amount={split.total} currency={currency} /> · {day(split.date)}</p>
            </div>
          </div>
          {!payback ? (
            <Podium currency={currency} picked={picked} onPick={(person) => setPicked(picked === person ? null : person)}
              places={members.map((m) => ({ ...m, name: name(m.id) }))} />
          ) : <Handover from={split.members.find((m) => m.paid > 0)!.id} to={split.members.find((m) => m.owed > 0)!.id} name={name} />}
        </div>

        <div className="split-page">
          <AnimatePresence initial={false} mode="wait">
            {shown && picked && (
              <motion.div key={picked} className="split-part" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }}>
                <ul>
                  {shown.items.map(({ line, amount }) => (
                    <li key={line.id}>
                      <span>{line.name}{line.quantity ? ` ×${formatQuantity(line.quantity)}` : ""}
                        {line.assignees.length > 1 && <small> {t.split.sharedBy(line.assignees.length)}</small>}</span>
                      <b>{money(amount, currency)}</b>
                    </li>
                  ))}
                  {shown.charges.map((charge) => (
                    <li key={charge.kind} className="pale"><span>{charge.name || t.split.service[charge.kind]}</span><b>{money(charge.amount, currency)}</b></li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>

          {grey.length > 0 && !payback && (
            <div className="notice">
              <p>{t.split.waiting(list(grey))}</p>
              <Tap className="link web-link" onClick={() => void share.copyWeb(split)}><Icon name="link" size={18} />{t.split.webLink}</Tap>
            </div>
          )}

          {debts.length > 0 && !payback && (
            <Section title={t.split.shares}>
              <div className="list">
                {debts.map(({ from, to, amount }) => (
                  <div key={`${from}${to}`} className="row debt">
                    <Avatar id={from} /><span className="debt-name">{name(from)}</span>
                    <span className="debt-arrow" aria-label={t.split.to}><Icon name="next" size={18} /></span>
                    <Avatar id={to} /><span className="debt-name">{name(to)}</span>
                    <Money amount={amount} currency={currency} className={to === state.me.id ? "plus" : from === state.me.id ? "minus" : ""} />
                  </div>
                ))}
              </div>
            </Section>
          )}

          {split.note && <Section><p className="split-note">{split.note}</p></Section>}

          {history.length > 0 && (
            <Section title={t.split.history} action={history.length > HISTORY_FIRST && !all ? <Tap className="link" onClick={() => setAll(true)}>{t.split.showAll}</Tap> : null}>
              <ol className="history">
                {history.slice(0, all ? undefined : HISTORY_FIRST).map((entry) => (
                  <li key={entry.version}>
                    <Avatar id={entry.by} size={32} />
                    <div>
                      <p>{t.split[EVENT[entry.kind]](name(actor(entry)))}</p>
                      {entry.changes.length > 0 && <Changes changes={entry.changes} currency={currency} name={name} />}
                      <small>{dayAndTime(entry.at)}</small>
                    </div>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </div>
      </div>
      <div className="footer">
        {payback
          ? <Button kind="danger" icon="undo" onClick={() => setDeleting(true)}>{t.split.cancelPayback}</Button>
          : <Button icon="send" kind={fresh || grey.length > 0 ? "main" : "quiet"} busy={share.busy} onClick={() => void share.send(split)}>{t.split.send}</Button>}
      </div>
      <Sheet open={deleting} onClose={() => setDeleting(false)} title={payback ? t.split.cancelAsk : t.split.deleteAsk}>
        <p className="leave-note">{payback ? t.split.cancelNote : t.split.deleteFor}</p>
        <Button kind="danger" icon={payback ? "undo" : "trash"} onClick={() => void remove()}>{payback ? t.split.cancelYes : t.delete}</Button>
      </Sheet>
    </div>
  );
}

const EVENT = { created: "created", edited: "changed", deleted: "removed", restored: "restored" } as const satisfies Record<HistoryEntry["kind"], string>;

/** Who did it. Someone without Telegram does things on the split's web page: the entry names them. */
function actor(entry: HistoryEntry): string {
  const web = entry.changes.find(([field]) => field === "web");
  return web ? String(web[2]) : entry.by;
}

function Handover({ from, to, name }: { from: string; to: string; name: (id: string) => string }) {
  return (
    <div className="handover">
      {[from, to].map((id, i) => (
        <span key={id}>
          <motion.i initial={{ x: i === 0 ? -40 : 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }}><Cat id={id} size={60} /></motion.i>
          <b>{name(id)}</b>
        </span>
      ))}
      <motion.i className="handover-coin" initial={{ x: -70, rotate: -300 }} animate={{ x: 54, rotate: 0 }} transition={{ duration: 0.9, delay: 0.3, ease: [0.3, 0.7, 0.3, 1] }}>💸</motion.i>
    </div>
  );
}

function Changes({ changes, currency, name }: { changes: readonly Change[]; currency: string; name: (id: string) => string }) {
  const sum = (value: unknown) => money(Number(value) || 0, currency);
  const pair = (value: unknown) => value as [string, number];
  const words = changes.flatMap(([field, before, after]) => {
    switch (field) {
      case "title": return [t.split.change.title(String(before), String(after))];
      case "total": return [t.split.change.total(sum(before), sum(after))];
      case "date": return [t.split.change.date(day(Number(before)), day(Number(after)))];
      case "joined": return [t.split.change.joined(name(String(after)))];
      case "left": return [t.split.change.left(name(String(before)))];
      case "owed": return [t.split.change.owed(name(pair(after)[0]), sum(pair(before)[1]), sum(pair(after)[1]))];
      case "paid": return [t.split.change.paid(name(pair(after)[0]), sum(pair(before)[1]), sum(pair(after)[1]))];
      case "lines": return [t.split.change.lines];
      case "web": return [t.split.change.web];
      default: return [];
    }
  });
  return <ul>{(words.length > 0 ? words : [t.split.change.other]).map((text) => <li key={text}>{text}</li>)}</ul>;
}
