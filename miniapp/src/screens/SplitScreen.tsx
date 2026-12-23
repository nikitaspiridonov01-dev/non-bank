import { type SplitLine, breakdown, linesTotal, position, transfers } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import type { Change, HistoryEntry } from "@nonbank/server";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { t } from "../i18n/index.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { categoryTitle } from "../lib/categories.ts";
import { day, dayAndTime, each, list, money, percent } from "../lib/format.ts";
import { keptShare } from "../lib/weights.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, Avatars, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Section, Sheet, Tap } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { repeatLabel } from "./DateSheet.tsx";
import { Podium } from "./Podium.tsx";
import { useShareSplit } from "./share.ts";
import "./paper.css";
import "./split.css";

const HISTORY_FIRST = 4;
/** Lines of a receipt on the card itself; the rest is one tap away. */
const RECEIPT_FIRST = 3;

export function SplitScreen({ id, fresh = false }: { id: string; fresh?: boolean }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const split = state.splits.find((s) => s.id === id);
  const [details, setDetails] = useState<SplitDetails | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [all, setAll] = useState(false);
  const [whole, setWhole] = useState(false);
  /** The sheet about the plan this split came from; "stopped" once it has been ended from here. */
  const [coming, setComing] = useState<"closed" | "open" | "stopped">("closed");
  const [trying, setTrying] = useState(false);
  const share = useShareSplit();
  /** Made without a connection and not on the server yet: null while it waits, or why the server wouldn't take it. */
  const unsent = state.unsent.get(id);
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
  // Whose each line is counts only for a split by items; shared another way, the receipt is just what was bought.
  const byItems = split.mode === "items";
  const parts = byItems && lines.length > 0 ? breakdown(lines, members.map((m) => m.id)) : null;
  const one = members.find((m) => m.id === picked) ?? null;
  const shown = one && parts ? parts.get(one.id) ?? null : null;
  const history = details?.history ?? [];
  // Made by a plan that is still there: it comes back, and anyone in it can stop that.
  const plan = details?.plan ?? null;
  const own = plan?.mine ? state.plans.find((one) => id.startsWith(`${one.id}-`)) ?? null : null;
  const stop = async () => {
    setComing("stopped");
    try {
      if (own) await store.deletePlan(own.id);
      else await store.stopPlan(id);
      haptic.success();
      toast(t.plan.card.stopped);
    } catch (error) {
      setComing("closed");
      toast(explain(error));
    }
  };
  // What this split means for the one who looks at it, who put money in, and how the bill was divided.
  const stand = position(split.members, state.me.id);
  const payers = split.members.filter((m) => m.paid > 0).sort((a, b) => b.paid - a.paid);
  const sharers = members.filter((m) => m.owed > 0);
  // Shares typed as percent or as parts are named as they were typed.
  const weights = split.mode === "amounts" ? details?.weights ?? null : null;
  const divided = sharers.length === 1
    ? (sharers[0]!.id === state.me.id ? t.split.mode.mine : t.split.mode.one(name(sharers[0]!.id)))
    : t.split.mode[weights?.unit ?? split.mode](sharers.length);
  const partOf = (person: string, owed: number) => {
    const typed = weights && keptShare(weights, person);
    if (typed?.unit === "parts") return t.split.partsOf(typed.parts, typed.of);
    return t.split.partOf(typed ? percent(typed.percent / 100, true) : percent(owed / split.total));
  };
  // A category of the friend who made the split may be unknown here: then its picture is all there is.
  const kind = state.categories.find((category) => category.id === split.category);

  /** Another try at sending it, asked for here. */
  const sendNow = async () => {
    setTrying(true);
    await store.retry(id);
    setTrying(false);
    const now = store.state.unsent.get(id);
    if (now === undefined) haptic.success();
    else haptic.warning();
    toast(now === undefined ? t.unsent.sent : now === null ? t.errors.offline : now === "internal" ? t.unsent.failing : t.unsent.refused);
  };
  const remove = async () => {
    setDeleting(false);
    nav.close();
    try {
      await store.deleteSplit(id);
      haptic.success();
      // What was never sent is gone for good: there is no server to bring it back from.
      if (unsent !== undefined) toast(t.split.deleted);
      else toast(t.split.deleted, { label: t.undo, run: () => void store.restoreSplit(id, split.version + 1).catch((error) => toast(explain(error))) });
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
              <p>{!payback && kind && `${categoryTitle(kind)} · `}<Money amount={split.total} currency={currency} /> · <span className="together">{dayAndTime(split.date)}</span></p>
              {!payback && (
                <p className={`split-stand ${stand.kind}`}>
                  {stand.kind === "lent" ? t.split.stand.lent(money(stand.amount, currency))
                    : stand.kind === "borrowed" ? t.split.stand.borrowed(money(stand.amount, currency))
                    : stand.kind === "even" ? t.split.stand.even : t.split.stand.none}
                </p>
              )}
            </div>
          </div>
          {!payback ? (
            <Podium currency={currency} picked={picked} onPick={(person) => setPicked(picked === person ? null : person)}
              places={members.map((m) => ({ ...m, name: name(m.id) }))} />
          ) : <Handover from={split.members.find((m) => m.paid > 0)!.id} to={split.members.find((m) => m.owed > 0)!.id} name={name} />}
        </div>

        <div className="split-page">
          {unsent !== undefined && (
            <div className={unsent === null ? "notice unsent" : "notice unsent warn"}>
              <p>{unsent === null ? t.unsent.waiting : unsent === "internal" ? t.unsent.failing : t.unsent.refused}</p>
              {/* What was paid back has its own button below: the way to try again is here. */}
              {payback && <Tap className="link web-link" disabled={trying} onClick={() => void sendNow()}><Icon name="repeat" size={18} />{t.unsent.tryNow}</Tap>}
            </div>
          )}
          {!payback && <p className="split-mode">{divided}</p>}
          {plan?.rule && coming !== "stopped" && (
            <Tap className="split-repeats" feel="select" onClick={() => setComing("open")}>
              <Icon name="repeat" size={15} />{t.plan.card.repeats(repeatLabel(plan.rule, split.date))}<Icon name="next" size={13} />
            </Tap>
          )}
          <AnimatePresence initial={false} mode="wait">
            {one && !payback && (
              <motion.div key={one.id} className="split-part" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }}>
                <p className="split-part-head"><b>{name(one.id)}</b><span>{partOf(one.id, one.owed)}</span></p>
                <ul>
                  {shown?.items.map(({ line, amount }) => (
                    <li key={line.id}>
                      <span>{line.name}{line.quantity ? ` ×${formatQuantity(line.quantity)}` : ""}
                        {line.assignees.length > 1 && <small> {t.split.sharedBy(line.assignees.length)}</small>}</span>
                      <b>{money(amount, currency)}</b>
                    </li>
                  ))}
                  {shown?.charges.map((charge) => (
                    <li key={charge.kind} className="pale"><span>{charge.name || t.split.service[charge.kind]}</span><b>{money(charge.amount, currency)}</b></li>
                  ))}
                  <li className={shown && shown.items.length > 0 ? "sum" : ""}><span>{t.split.share}</span><b>{money(one.owed, currency)}</b></li>
                  {one.paid > 0 && <li><span>{t.split.paidUpfront}</span><b>{money(one.paid, currency)}</b></li>}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>

          {grey.length > 0 && !payback && unsent === undefined && (
            <div className="notice">
              <p>{t.split.waiting(list(grey))}</p>
              <Tap className="link web-link" onClick={() => void share.copyWeb(split)}><Icon name="link" size={18} />{t.split.webLink}</Tap>
            </div>
          )}

          {!payback && payers.length > 0 && (
            <Section title={t.split.whoPaid}>
              <div className="list">
                {payers.map(({ id: person, paid }) => (
                  <div key={person} className="row payer">
                    <Avatar id={person} /><span className="payer-name">{name(person)}</span>
                    <Money amount={paid} currency={currency} />
                  </div>
                ))}
              </div>
            </Section>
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

          {lines.length > 0 && (
            <Section title={t.split.receipt} action={lines.length > RECEIPT_FIRST ? <Tap className="link" onClick={() => setWhole(true)}>{t.split.showAll}</Tap> : null}>
              <Paper lines={lines.slice(0, RECEIPT_FIRST)} currency={currency} short={lines.length > RECEIPT_FIRST} owners={byItems} />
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
          // It can be sent to friends once the server has it: until then the way there is to send it to the server.
          : unsent !== undefined ? <Button icon="repeat" kind="quiet" busy={trying} onClick={() => void sendNow()}>{t.unsent.tryNow}</Button>
          : <Button icon="send" kind={fresh || grey.length > 0 ? "main" : "quiet"} busy={share.busy} onClick={() => void share.send(split)}>{t.split.send}</Button>}
      </div>
      <Sheet open={whole} onClose={() => setWhole(false)} title={t.split.wholeReceipt(lines.length)} tall>
        <div className="scroll"><Paper lines={lines} currency={currency} total owners={byItems} /></div>
      </Sheet>
      <Sheet open={coming === "open"} onClose={() => setComing("closed")} title={t.plan.card.title}>
        <p className="leave-note">{plan?.mine ? t.plan.card.mine : t.plan.card.theirs(name(split.createdBy))}</p>
        <div className="sheet-buttons">
          {own && <Button icon="edit" onClick={() => { setComing("closed"); nav.open({ name: "compose", plan: own }); }}>{t.plan.card.edit}</Button>}
          <Button kind="danger" onClick={() => void stop()}>{t.plan.card.stop}</Button>
        </div>
      </Sheet>
      <Sheet open={deleting} onClose={() => setDeleting(false)} title={payback ? t.split.cancelAsk : t.split.deleteAsk}>
        <p className="leave-note">{payback ? t.split.cancelNote : t.split.deleteFor}</p>
        <Button kind="danger" icon={payback ? "undo" : "trash"} onClick={() => void remove()}>{payback ? t.split.cancelYes : t.delete}</Button>
      </Sheet>
    </div>
  );
}

/** A receipt to read: what was bought, for how much, and whose each line is. */
function Paper({ lines, currency, total = false, short = false, owners }: {
  lines: readonly SplitLine[]; currency: string; total?: boolean; short?: boolean;
  /** Whether the lines belong to somebody: the split was shared by items. */
  owners: boolean;
}) {
  return (
    <div className={short ? "paper short" : "paper"}>
      {lines.map((line) => (
        <div key={line.id} className={line.kind === "item" ? "paper-line" : "paper-line charge"}>
          <span className="paper-name">
            {line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind])}
            {each(line, currency) && <small> {each(line, currency)}</small>}
            {line.kind === "item"
              ? owners && line.assignees.length > 0 && <span className="paper-who"><Avatars ids={line.assignees} max={6} size={22} /></span>
              : owners && <small>{t.receipt.charges}</small>}
          </span>
          <Money amount={line.amount} currency={currency} />
        </div>
      ))}
      {total && <p className="paper-total"><span>{t.receipt.total}</span><Money amount={linesTotal(lines)} currency={currency} /></p>}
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
      case "weights": return [t.split.change.weights[after === "percent" || after === "parts" ? after : "amounts"]];
      case "web": return [t.split.change.web];
      default: return [];
    }
  });
  return <ul>{(words.length > 0 ? words : [t.split.change.other]).map((text) => <li key={text}>{text}</li>)}</ul>;
}
