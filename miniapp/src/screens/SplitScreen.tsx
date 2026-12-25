import { type MemberBreakdown, type Minor, type SplitLine, breakdown, linesTotal, position, transfers } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import type { Change, HistoryEntry } from "@nonbank/server";
import { motion } from "motion/react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { categoryTitle } from "../lib/categories.ts";
import { day, dayAndTime, each, list, money, percent } from "../lib/format.ts";
import { shareSize } from "../lib/podium.ts";
import { upshot } from "../lib/upshot.ts";
import { keptShare } from "../lib/weights.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, Avatars, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Section, Sheet, Tap } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { repeatLabel } from "./DateSheet.tsx";
import { Podium } from "./Podium.tsx";
import { Coin } from "./Settle.tsx";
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
  const hero = useRef<HTMLDivElement>(null);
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
  // Someone's part is always open: the user's own to begin with, or the largest in a split they are not in.
  const chosen = picked ?? (members.some((m) => m.id === state.me.id) ? state.me.id : members[0]?.id ?? null);
  const grey = split.members.filter(({ id: person }) => isGrey(person)).map(({ id: person }) => name(person));
  const lines = details?.lines ?? [];
  // Whose each line is counts only for a split by items; shared another way, the receipt is just what was bought.
  const byItems = split.mode === "items";
  const parts = byItems && lines.length > 0 ? breakdown(lines, members.map((m) => m.id)) : null;
  const one = members.find((m) => m.id === chosen) ?? null;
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
  /** What the split comes to for one person, in words: whom they pay, or what comes back to them. */
  const outcome = (person: string): { tone: "plus" | "minus" | ""; lines: string[] } => {
    const me = state.me.id;
    const { gives, back, tone } = upshot(debts, person, me);
    const sum = (amount: number) => money(amount, currency);
    if (gives.length > 0) {
      return { tone, lines: gives.map(({ to, amount }) => (person === me ? t.split.part.youOwe(name(to), sum(amount)) : to === me ? t.split.part.owesYou(sum(amount)) : t.split.part.owes(name(to), sum(amount)))) };
    }
    if (back > 0) return { tone, lines: [person === me ? t.split.part.youBack(sum(back)) : t.split.part.back(sum(back))] };
    return { tone, lines: [person === me ? t.split.stand.even : t.split.part.even] };
  };
  const friends = new Set(state.people.map(({ id: person }) => person));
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
        <div className="hero" ref={hero}>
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
            <motion.span className="split-emoji" initial={fresh ? { scale: 0, rotate: -90 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 13 }}><Pic emoji={split.emoji} size={48} /></motion.span>
            {/* A line for each thing: what it was, what it cost and of what kind, when. */}
            <div>
              <h1>{payback ? t.split.payback : split.title}</h1>
              <p className="split-sum"><Money amount={split.total} currency={currency} />{!payback && kind && <span> · {categoryTitle(kind)}</span>}</p>
              <p className="split-when">{dayAndTime(split.date)}</p>
            </div>
          </div>
          {/* What it means for the one who looks, on a plate of its own over the blocks. */}
          {!payback && (
            <p className={`split-stand ${stand.kind}`}>
              {stand.kind === "lent" ? t.split.stand.lent(money(stand.amount, currency))
                : stand.kind === "borrowed" ? t.split.stand.borrowed(money(stand.amount, currency))
                : stand.kind === "even" ? t.split.stand.even : t.split.stand.none}
            </p>
          )}
          {!payback ? (
            <Podium currency={currency} picked={chosen} onPick={setPicked}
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
          {one && !payback && (
            <Part key={one.id} hero={hero} blocks={members.length} id={one.id} name={name(one.id)} share={partOf(one.id, one.owed)} owed={one.owed} paid={one.paid} currency={currency}
              items={shown?.items ?? []} charges={shown?.charges ?? []} outcome={outcome(one.id)} />
          )}
          {!payback && (
            <div className="split-how">
              <p className="split-mode">{divided}</p>
              {plan?.rule && coming !== "stopped" && (
                <Tap className="split-repeats" feel="select" onClick={() => setComing("open")}>
                  <Icon name="repeat" size={15} />{t.plan.card.repeats(repeatLabel(plan.rule, split.date))}<Icon name="next" size={13} />
                </Tap>
              )}
            </div>
          )}

          {!payback && payers.length > 0 && (
            <Section title={t.split.whoPaid}>
              <div className="payers">
                {payers.map(({ id: person, paid }) => (
                  <span key={person} className="payer">
                    <Avatar id={person} size={30} /><b>{name(person)}</b><Money amount={paid} currency={currency} />
                  </span>
                ))}
              </div>
            </Section>
          )}

          {debts.length > 0 && !payback && (
            <Section title={t.split.shares}>
              <div className="list debts">
                {debts.map(({ from, to, amount }) => {
                  // A debt of the user's own leads to the friend it is with: that is where it is paid back.
                  const other = from === state.me.id ? to : to === state.me.id ? from : null;
                  const content = (
                    <>
                      <Avatar id={from} size={32} /><span className="debt-name">{name(from)}</span>
                      <span className="debt-arrow" aria-label={t.split.to}><PixelArrow /></span>
                      <Avatar id={to} size={32} /><span className="debt-name">{name(to)}</span>
                      <Money amount={amount} currency={currency} className={to === state.me.id ? "plus" : from === state.me.id ? "minus" : ""} />
                    </>
                  );
                  return other !== null && friends.has(other)
                    ? <Tap key={`${from}${to}`} className="row debt" whileTap={{ scale: 0.985 }} onClick={() => nav.open({ name: "friend", id: other })}>{content}<Icon name="next" size={16} /></Tap>
                    : <div key={`${from}${to}`} className="row debt">{content}</div>;
                })}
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
        {/* The button follows what the card says. Under a card longer than the screen it waits at the bottom. */}
        <div className="footer">
          {payback
            ? <Button kind="danger" icon="undo" onClick={() => setDeleting(true)}>{t.split.cancelPayback}</Button>
            // It can be sent to friends once the server has it: until then the way there is to send it to the server.
            : unsent !== undefined ? <Button icon="repeat" kind="quiet" busy={trying} onClick={() => void sendNow()}>{t.unsent.tryNow}</Button>
            : (
              <>
                {/* Said where it is done: who can't see the split yet stands over the button that sends it to them, and next to
                    it is the way for a friend without Telegram. It waits at the bottom with the button, wherever the card is read. */}
                {grey.length > 0 && (
                  <p className="send-note">
                    <span>{t.split.waiting(list(grey))}</span>
                    <Tap className="link" onClick={() => void share.copyWeb(split)}><Icon name="link" size={16} />{t.split.webLink}</Tap>
                  </p>
                )}
                <Button icon="send" kind={fresh || grey.length > 0 ? "main" : "quiet"} busy={share.busy} onClick={() => void share.send(split)}>
                  {grey.length > 0 ? t.split.sendIn : t.split.send}
                </Button>
              </>
            )}
        </div>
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
      <Confirm open={deleting} onClose={() => setDeleting(false)} onYes={() => void remove()} title={payback ? t.split.cancelAsk : t.split.deleteAsk}
        note={payback ? t.split.cancelNote : t.split.deleteFor} yes={payback ? t.split.cancelYes : t.delete} no={payback ? t.split.cancelNo : undefined}
        icon={payback ? "undo" : "trash"} />
    </div>
  );
}

/** An arrow of squares: who owes points at who is owed. */
function PixelArrow() {
  return <svg viewBox="0 0 9 7" width="18" height="14" shapeRendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 3h5v1h-5zM5 0h1v1h1v1h1v1h1v1h-1v1h-1v1h-1v1h-1z" /></svg>;
}

/**
 * One person's part of a split, as a slip hanging from the block they stand
 * on. At its top what matters: their share, what they paid, and the upshot,
 * whom they owe or what comes back to them. Under that what they had: a
 * list as long as the receipt was, which nobody has to read through to get
 * to the upshot.
 */
function Part({ hero, blocks, id, name, share, owed, paid, currency, items, charges, outcome }: {
  /** The podium is in it: the slip points at the block that is picked there. */
  hero: RefObject<HTMLDivElement | null>;
  /** How many blocks there are: with one more or one fewer, each stands somewhere else. */
  blocks: number;
  id: string; name: string; share: string; owed: Minor; paid: Minor; currency: string;
  items: MemberBreakdown["items"]; charges: MemberBreakdown["charges"];
  outcome: { tone: "plus" | "minus" | ""; lines: readonly string[] };
}) {
  const slip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const podium = hero.current?.querySelector<HTMLElement>(".podium");
    const point = () => {
      const place = podium?.querySelector<HTMLElement>(".podium-place.on")?.getBoundingClientRect();
      const box = slip.current?.getBoundingClientRect();
      if (!place || !box) return setAt(null);
      const x = place.left + place.width / 2 - box.left;
      // A block scrolled out of sight has nothing to be pointed at.
      setAt(x > 22 && x < box.width - 22 ? Math.round(x) : null);
    };
    point();
    podium?.addEventListener("scroll", point, { passive: true });
    window.addEventListener("resize", point);
    return () => {
      podium?.removeEventListener("scroll", point);
      window.removeEventListener("resize", point);
    };
  }, [hero, id, blocks]);
  return (
    <motion.div className="split-part" ref={slip} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
      {at !== null && <i className="split-part-point" style={{ left: at }} />}
      <div className="split-part-slip">
        <header className="split-part-head">
          <Avatar id={id} size={44} />
          <span className="split-part-who"><b>{name}</b><small>{share}</small></span>
          {/* The amount says what it is: next to someone who paid, a bare one read as what they paid. */}
          <span className="split-part-share" style={{ "--size": `${shareSize(money(owed, currency))}px` } as React.CSSProperties}>
            <small>{t.split.share}</small><Money amount={owed} currency={currency} />
          </span>
        </header>
        <div className="split-part-sum">
          {paid > 0 && <p className="split-part-paid"><span>{t.split.paidUpfront}</span><i /><b>{money(paid, currency)}</b></p>}
          {outcome.lines.map((line) => <p key={line} className={`split-part-upshot ${outcome.tone}`}><Coin size={22} />{line}</p>)}
        </div>
        {(items.length > 0 || charges.length > 0) && (
          <ul>
            {items.map(({ line, amount }) => (
              <li key={line.id}>
                <span>{line.name}{line.quantity ? ` ×${formatQuantity(line.quantity)}` : ""}
                  {line.assignees.length > 1 && <small> {t.split.sharedBy(line.assignees.length)}</small>}</span>
                <i /><b>{money(amount, currency)}</b>
              </li>
            ))}
            {charges.map((charge) => (
              <li key={charge.kind} className="pale"><span>{charge.name || t.split.service[charge.kind]}</span><i /><b>{money(charge.amount, currency)}</b></li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  );
}

/** A receipt to read: what was bought, for how much, and whose each line is. */
export function Paper({ lines, currency, total = false, short = false, owners }: {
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
      <motion.i className="handover-coin" initial={{ x: -70, rotate: -300 }} animate={{ x: 54, rotate: 0 }} transition={{ duration: 0.9, delay: 0.3, ease: [0.3, 0.7, 0.3, 1] }}><Coin size={30} /></motion.i>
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
