import { type LineSharing, type MemberBreakdown, type Minor, type SplitLine, breakdown, isTimeUnit, linesTotal, pixelCat, position, sharing, transfers } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt/quantity";
import type { Change, HistoryEntry } from "@nonbank/server";
import { motion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { type Sum, day, dayAndTime, each, listOrCount, money, onReceipt, percent, plainAmount } from "../lib/format.ts";
import { claimsPart } from "../lib/claims.ts";
import { useLater } from "../lib/later.ts";
import { lineWay, partOf as partOfLine, partText, percentNote } from "../lib/lines.ts";
import { peoplePart } from "../lib/people.ts";
import { placeAmong, withMe } from "../lib/place.ts";
import { shareSize } from "../lib/podium.ts";
import { upshot } from "../lib/upshot.ts";
import { keptShare, shareWay } from "../lib/weights.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, Avatars, Cat, isGrey } from "../ui/Cat.tsx";
import { Coin } from "../ui/Coin.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Said, Section, Sheet, Tap, fit } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { Step } from "../ui/Step.tsx";
import { toast } from "../ui/toast.tsx";
import { CardHead } from "./CardHead.tsx";
import { repeatLabel } from "./DayLeaf.tsx";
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
  /** What was paid back is put right on a sheet of its own. */
  const [changing, setChanging] = useState(false);
  const [all, setAll] = useState(false);
  /** The sheet about the plan this split came from; "stopped" once it has been ended from here. */
  const [coming, setComing] = useState<"closed" | "open" | "stopped">("closed");
  const [trying, setTrying] = useState(false);
  /** The sheet on which a hand says which group it counts in, where more than one would have it. */
  const [placing, setPlacing] = useState(false);
  const hero = useRef<HTMLDivElement>(null);
  const share = useShareSplit();
  /** What the card says about where to pay comes with the pages of people, a moment after the app, and so does the sheet that changes a payment. */
  const part = useLater(peoplePart);
  /** What the card of a split that waits for ticks says and offers comes the same way (claims/). */
  const claims = useLater(claimsPart, split?.waiting != null);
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
  /** Its receipt is still being ticked by those in it (core `Waiting`): nobody has a share yet, and the card says what it waits for instead (claims/). */
  const waiting = split.waiting ?? null;
  const members = [...split.members].sort((a, b) => b.owed - a.owed);
  const debts = transfers(split.members);
  // Someone's part is always open: the user's own to begin with, or the largest in a split they are not in.
  const chosen = picked ?? (members.some((m) => m.id === state.me.id) ? state.me.id : members[0]?.id ?? null);
  const grey = split.members.filter(({ id: person }) => isGrey(person)).map(({ id: person }) => name(person));
  const lines = details?.lines ?? [];
  // Whose each line is counts only for a split by items; shared another way, the receipt is just what was bought.
  const byItems = split.mode === "items";
  const ids = members.map((m) => m.id);
  // On the receipt whoever reads it comes first of those a line is shared by, and the others stand as they do in the split.
  const readers = split.members.map((m) => m.id).sort((a, b) => Number(b === state.me.id) - Number(a === state.me.id));
  const parts = byItems && lines.length > 0 ? breakdown(lines, ids) : null;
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
  const payers = split.members.filter((m) => m.paid > 0);
  const sharers = members.filter((m) => m.owed > 0);
  // One paid all of it for the other: a split of two with nothing to divide. It is told as it happened, who paid and for whom, not as shares on blocks.
  const told = !payback && split.members.length === 2 && payers.length === 1 && sharers.length === 1 && payers[0]!.id !== sharers[0]!.id
    ? { from: payers[0]!.id, to: sharers[0]!.id } : null;
  // Shares typed as percent, as parts or as time are named as they were typed.
  const weights = split.mode === "amounts" ? details?.weights ?? null : null;
  const divided = sharers.length === 1
    ? (sharers[0]!.id === state.me.id ? t.split.mode.mine : t.split.mode.one(name(sharers[0]!.id)))
    : t.split.mode[shareWay(weights?.unit ?? split.mode)](sharers.length);
  const partOf = (person: string, owed: number) => {
    const typed = weights && keptShare(weights, person);
    if (typed?.unit === "parts") return t.split.partsOf(typed.parts, typed.of);
    if (typed?.unit === "time") return typed.count === typed.whole ? t.split.allTime(t.time.count[typed.in](typed.whole)) : t.split.timeOf(t.time.count[typed.in](typed.count), typed.whole);
    return t.split.partOf(typed ? percent(typed.percent / 100, true) : percent(owed / split.total));
  };
  const friends = new Set(state.people.map(({ id: person }) => person));
  /**
   * What the split comes to for one person, in words: whom they pay, or what
   * comes back to them. A debt of the user's own leads to the friend it is
   * with: that is where it is paid back.
   */
  const outcome = (person: string): Upshot => {
    const me = state.me.id;
    const { gives, back, tone } = upshot(debts, person, me);
    const sum = (amount: number) => money(amount, currency);
    if (gives.length > 0) {
      return {
        tone, lines: gives.map(({ to, amount }) => {
          const other = person === me ? to : to === me ? person : null;
          return {
            text: person === me ? t.split.part.youOwe(name(to), sum(amount)) : to === me ? t.split.part.owesYou(sum(amount)) : t.split.part.owes(name(to), sum(amount)),
            friend: other !== null && friends.has(other) ? other : null, copy: plainAmount(amount, currency),
          };
        }),
      };
    }
    if (back > 0) return { tone, lines: [{ text: person === me ? t.split.part.youBack(sum(back)) : t.split.part.back(sum(back)), friend: null, copy: plainAmount(back, currency) }] };
    return { tone, lines: [{ text: person === me ? t.split.stand.even : t.split.part.even, friend: null }] };
  };
  /** What a split of two comes to when one paid all of it for the other: one debt, said in full, which leads to the friend it is with. */
  const debt = (who: string, whom: string): Upshot => {
    const me = state.me.id;
    const amount = debts[0]?.amount ?? split.total;
    const sum = money(amount, currency);
    const other = who === me ? whom : whom === me ? who : null;
    return {
      tone: who === me ? "minus" : whom === me ? "plus" : "",
      lines: [{
        text: who === me ? t.split.part.youOwe(name(whom), sum) : whom === me ? t.split.part.theyOweYou(name(who), sum) : t.split.part.theyOwe(name(who), name(whom), sum),
        friend: other !== null && friends.has(other) ? other : null, copy: plainAmount(amount, currency),
      }],
    };
  };
  /** The group it is one of, for the one who looks. */
  const group = state.groups.find((one) => one.id === split.group);
  /** How many groups would have it: with more than one, a key next to the group opens the choice between them. */
  const among = group ? placeAmong({ ...split, group: split.marked }, withMe(state.groups, state.me.id), state.me.id).among.length : 0;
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
      haptic.success("drop");
      // What was never sent is gone for good: there is no server to bring it back from.
      if (unsent !== undefined) toast(t.split.deleted);
      else toast(t.split.deleted, { label: t.undo, run: () => void store.restoreSplit(id, split.version + 1).catch((error) => toast(explain(error))) });
    } catch (error) {
      toast(explain(error));
    }
  };

  /**
   * The way to send it to friends. Said where it is done: who can't see the split yet stands over the button that sends it to them, and
   * next to it is the way for a friend without Telegram. It waits at the bottom with the button, wherever the card is read.
   * `web`: with that way. A receipt that waits for ticks has a line of its own for the ways without Telegram (claims/Card.tsx).
   */
  const send = (web = true) => (
    <>
      {grey.length > 0 && (
        <p className="send-note">
          <span>{t.split.waiting(listOrCount(grey))}</span>
          {web && <Tap className="link" onClick={() => void share.copyWeb(split)}><Icon name="link" size={16} />{t.split.webLink}</Tap>}
        </p>
      )}
      {/* A receipt that waits for ticks is sent to be ticked: that is what there is to do about it, after the reader's own ticks. */}
      <Button icon="send" kind={waiting?.todo.includes(state.me.id) ? "quiet" : fresh || grey.length > 0 || waiting ? "main" : "quiet"} busy={share.busy} onClick={() => void share.send(split)}>
        {grey.length > 0 ? t.split.sendIn : t.split.send}
      </Button>
    </>
  );

  return (
    <div className="layer split">
      <div className="scroll">
        <div className="hero" ref={hero}>
          <Sky />
          <Header plain>
            {/* What was paid back is changed on a sheet of its own, and taken back by the button under the card. */}
            <IconButton icon="edit" label={t.edit} onClick={() => (payback ? setChanging(true) : nav.open({ name: "compose", split: id }))} />
            {!payback && <IconButton icon="trash" label={t.delete} onClick={() => setDeleting(true)} />}
          </Header>
          {/* As on the card of an expense of one's own: what it was, of what kind and when, and under that what it came to. */}
          <CardHead emoji={split.emoji} title={payback ? t.split.payback : split.title} kind={payback ? undefined : kind} when={dayAndTime(split.date)} fresh={fresh} />
          <p className="card-amount" style={{ fontSize: fit(money(split.total, currency), 48) }}><Money amount={split.total} currency={currency} /></p>
          {/* What it means for the one who looks, on a plate of its own over the blocks. Where one paid for the other, the line under the two of them says it with the name. */}
          {!payback && !told && (
            // Held for a moment, the plate gives its amount to the clipboard, like every other amount (see hold.ts).
            <p className={`split-stand ${waiting ? "waits" : stand.kind}`} data-copy={stand.kind === "lent" || stand.kind === "borrowed" ? plainAmount(stand.amount, currency) : undefined}>
              {waiting ? t.split.stand.waits
                : stand.kind === "lent" ? t.split.stand.lent(money(stand.amount, currency))
                : stand.kind === "borrowed" ? t.split.stand.borrowed(money(stand.amount, currency))
                : stand.kind === "even" ? t.split.stand.even : t.split.stand.none}
            </p>
          )}
          {payback ? (
            <>
              <Handover from={split.members.find((m) => m.paid > 0)!.id} to={split.members.find((m) => m.owed > 0)!.id} name={name} />
              <span className="hero-ground" />
            </>
          ) : told ? (
            <>
              <PaidFor from={told.from} to={told.to} name={name} />
              <span className="hero-ground" />
            </>
          ) : (
            <Podium currency={currency} picked={waiting ? null : chosen} onPick={setPicked} waits={waiting ? new Set(waiting.todo) : undefined}
              // While it waits nobody stands higher than anybody, and so they stand as they are in the split.
              places={(waiting ? split.members : members).map((m) => ({ ...m, name: name(m.id) }))} />
          )}
        </div>

        <div className="split-page">
          {unsent !== undefined && (
            <div className={unsent === null ? "notice unsent" : "notice unsent warn"}>
              <p>{unsent === null ? t.unsent.waiting : unsent === "internal" ? t.unsent.failing : t.unsent.refused}</p>
              {/* What was paid back has its own button below: the way to try again is here. */}
              {payback && <Tap className="link web-link" disabled={trying} onClick={() => void sendNow()}><Icon name="repeat" size={18} />{t.unsent.tryNow}</Tap>}
            </div>
          )}
          {waiting && claims && <claims.Waits split={split} lines={details ? lines : null} />}
          {/* One paid for the other: there are no parts to look into, only what it comes to. */}
          {told && (
            <div className="split-part told">
              <div className="split-part-slip"><Upshots outcome={debt(told.to, told.from)} onFriend={(friend) => nav.open({ name: "friend", id: friend })} /></div>
            </div>
          )}
          {one && !payback && !told && !waiting && (
            <Part key={one.id} hero={hero} blocks={members.length} id={one.id} name={name(one.id)} share={partOf(one.id, one.owed)} owed={one.owed} paid={one.paid} currency={currency}
              items={shown?.items ?? []} charges={shown?.charges ?? []} outcome={outcome(one.id)} onFriend={(friend) => nav.open({ name: "friend", id: friend })}
              part={(line) => partOfLine(line, one.id, ids)} />
          )}
          {(!(payback || told || waiting) || group || (plan?.rule && coming !== "stopped")) && (
            <div className="split-how">
              {!payback && !told && !waiting && <p className="split-mode">{divided}</p>}
              {group && (
                <Tap className="split-group in-group" onClick={() => nav.open({ name: "group", id: group.id })}>
                  <Icon name="people" size={16} /><span>{group.name}</span><Icon name="next" size={13} />
                </Tap>
              )}
              {among > 1 && (
                <Tap className="split-among" feel="select" aria-haspopup="dialog" onClick={() => setPlacing(true)}>
                  <Icon name="swap" size={15} />{t.split.among(among)}
                </Tap>
              )}
              {plan?.rule && coming !== "stopped" && (
                <Tap className="split-repeats" feel="select" onClick={() => setComing("open")}>
                  <Icon name="repeat" size={15} />{t.plan.card.repeats(repeatLabel(plan.rule, split.date))}<Icon name="next" size={13} />
                </Tap>
              )}
            </div>
          )}

          {/* Who paid is said over the cats, and with one payer what everyone owes is their share, which the blocks say. Only where
              several paid is who pays whom something to be worked out: then it is listed. */}
          {debts.length > 0 && !payback && payers.length > 1 && (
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
            <Receipt lines={lines} bought={details?.bought} currency={currency} people={byItems ? readers : undefined} name={name}
              action={waiting && claims ? <claims.Again split={split} /> : undefined} />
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
                      {entry.changes.length > 0 && <Changes changes={entry.changes} currency={currency} name={name} payback={payback} />}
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
          {/* Where friends can pay the one who looks: a hint to say so, or the question whether what they said is still right
              (people/Details.tsx). It waits at the bottom with the button: under a card as long as the screen it would not be seen.
              The hint waits for a card that has nothing else to say there. */}
          {/* While the receipt waits for ticks nobody owes anybody: where to pay is asked about once it is shared out. */}
          {part && waiting === null && <part.DetailsTip split={split} quiet={unsent !== undefined || grey.length > 0} />}
          {payback
            ? <Button kind="danger" icon="undo" onClick={() => setDeleting(true)}>{t.split.cancelPayback}</Button>
            // It can be sent to friends once the server has it: until then the way there is to send it to the server.
            : unsent !== undefined ? <Button icon="repeat" kind="quiet" busy={trying} onClick={() => void sendNow()}>{t.unsent.tryNow}</Button>
            // While it waits for ticks, sending it is one of the things to do about that, and not always the first: see claims/Card.tsx.
            : waiting ? claims && <claims.WaitsFoot split={split} send={send} onWeb={() => void share.copyWeb(split)} /> : send()}
        </div>
      </div>
      <Sheet open={coming === "open"} onClose={() => setComing("closed")} title={t.plan.card.title}>
        <p className="leave-note">{plan?.mine ? t.plan.card.mine : t.plan.card.theirs(name(split.createdBy))}</p>
        <div className="sheet-buttons">
          {own && <Button icon="edit" onClick={() => { setComing("closed"); nav.open({ name: "compose", plan: own }); }}>{t.plan.card.edit}</Button>}
          <Button kind="danger" onClick={() => void stop()}>{t.plan.card.stop}</Button>
        </div>
      </Sheet>
      {payback && part && <part.PaybackSheet split={changing ? split : null} onClose={() => setChanging(false)} />}
      {part && among > 1 && <part.AmongSheet split={split} open={placing} onClose={() => setPlacing(false)} />}
      <Confirm open={deleting} onClose={() => setDeleting(false)} onYes={() => void remove()} title={payback ? t.split.cancelAsk : t.split.deleteAsk}
        note={payback ? t.split.cancelNote : t.split.deleteFor} yes={payback ? t.split.cancelYes : t.delete} no={payback ? t.split.cancelNo : undefined}
        icon={payback ? "undo" : "trash"} />
    </div>
  );
}

/**
 * What a split comes to for one of its people: a line for each one they pay, or one for what comes back; `friend` is whose page a
 * line leads to, and `copy` what it gives to the clipboard when it is held: the amount in it.
 */
interface Upshot { tone: "plus" | "minus" | ""; lines: readonly { text: string; friend: string | null; copy?: string }[] }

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
function Part({ hero, blocks, id, name, share, owed, paid, currency, items, charges, outcome, onFriend, part }: {
  /** The podium is in it: the slip points at the block that is picked there. */
  hero: RefObject<HTMLDivElement | null>;
  /** How many blocks there are: with one more or one fewer, each stands somewhere else. */
  blocks: number;
  id: string; name: string; share: string; owed: Minor; paid: Minor; currency: string;
  items: MemberBreakdown["items"]; charges: MemberBreakdown["charges"];
  outcome: Upshot;
  onFriend: (id: string) => void;
  /** Their part of a line that others have too: "1 of 2", "2 of 3", "30%". */
  part: (line: SplitLine) => string | null;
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
            {/* What they put in stands right under what is theirs: the two numbers the upshot comes from, each said once. */}
            {paid > 0 && <small className="split-part-paid" data-copy={plainAmount(paid, currency)}>{t.split.part.paid(money(paid, currency))}</small>}
          </span>
        </header>
        <Upshots outcome={outcome} onFriend={onFriend} />
        {(items.length > 0 || charges.length > 0) && (
          <ul>
            {items.map(({ line, amount }) => (
              <li key={line.id}>
                <span>{line.name}{line.quantity ? ` ×${formatQuantity(line.quantity)}` : ""}<i /></span>
                {/* How much of it is theirs stands under its name, always: after the name it was on its line or on the next, by how long the name was. */}
                {part(line) && <small className="split-part-of">{part(line)}</small>}
                <b data-copy={plainAmount(amount, currency)}>{money(amount, currency)}</b>
              </li>
            ))}
            {charges.map((charge) => (
              <li key={charge.line?.id ?? charge.kind} className={charge.kind === "discount" ? "pale discount" : "pale"}>
                {/* One that follows the items is theirs by what they had. One that was given to people says how much of it is theirs. */}
                <span>{charge.name || t.split.service[charge.kind]}{percentNote(charge) && <small> {percentNote(charge)}</small>}<i /></span>
                {charge.line && part(charge.line) && <small className="split-part-of">{part(charge.line)}</small>}
                <b data-copy={plainAmount(charge.amount, currency)}>{money(charge.amount, currency)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  );
}

/** What a part comes to, a line for each one it is owed to: a debt of the user's own leads to the friend it is with. */
function Upshots({ outcome, onFriend }: { outcome: Upshot; onFriend: (id: string) => void }) {
  return (
    <div className="split-part-sum">
      {outcome.lines.map(({ text, friend, copy }) => (friend === null
        ? <p key={text} className={`split-part-upshot ${outcome.tone}`}><Coin size={22} /><span data-copy={copy}>{text}</span></p>
        : <Tap key={text} className={`split-part-upshot ${outcome.tone}`} whileTap={{ scale: 0.985 }} onClick={() => onFriend(friend)}><Coin size={22} /><span data-copy={copy}>{text}</span><Icon name="next" size={15} /></Tap>))}
    </div>
  );
}

interface Written {
  lines: readonly SplitLine[]; currency: string;
  /** Who the split is between, when its lines belong to somebody: it was shared by items. */
  people?: readonly string[] | undefined;
  name?: (id: string) => string;
}

/**
 * The receipt on the card of a split or of an expense: its first lines, and
 * under them the way to all of it. When it was bought is said there and not
 * here: the card has the date of the expense, and another one next to that
 * would only be taken for it.
 */
export function Receipt({ bought, action, ...receipt }: Written & {
  bought: string | null | undefined;
  /** Next to its heading: what can be done about this receipt from here. */
  action?: ReactNode;
}) {
  const [whole, setWhole] = useState(false);
  const { lines } = receipt;
  const more = lines.length - RECEIPT_FIRST;
  return (
    <Section title={t.split.receipt} action={action}>
      {/* A receipt longer than its place here says so itself: how many more lines there are. One that is all here leads on where there is a date to read. */}
      <Paper {...receipt} lines={lines.slice(0, RECEIPT_FIRST)} all={lines}
        more={more > 0 || bought ? { text: more > 0 ? t.split.moreLines(more) : t.flow.review.receipt, onOpen: () => setWhole(true) } : undefined} />
      <Sheet open={whole} onClose={() => setWhole(false)} title={t.split.wholeReceipt(lines.length)} tall>
        <div className="scroll"><Paper {...receipt} bought={bought} total /></div>
      </Sheet>
    </Section>
  );
}

/**
 * A receipt to read: what was bought and for how much. Where it was shared
 * by items, a line shows whose it was by their cats. A line that several
 * people had leads to a sheet of its own, which says how it was shared and
 * what that came to for each of them; a line of one person has nothing more
 * to say than its cat does, and leads nowhere.
 */
export function Paper({ lines, all = lines, currency, bought, total = false, more, people, name }: Written & {
  /** The whole receipt, when `lines` is its beginning: what follows the items is handed out by all of it. */
  all?: readonly SplitLine[];
  /** When it was bought, over the lines. It is named as what the paper says: the expense has a date too. */
  bought?: string | null | undefined; total?: boolean;
  /** The lines are only the first of the receipt: the way to all of it, and what it says. */
  more?: { text: string; onOpen: () => void } | undefined;
}) {
  // The line whose sharing is looked at. It stays the one it was while its sheet goes away.
  const [looked, setLooked] = useState<{ id: string; open: boolean } | null>(null);
  const shares = lines.map((line) => (people ? sharing(line, people, all) : null));
  /** A line leads to how it was shared when more than one person had a part of it. */
  const opens = (shared: (typeof shares)[number]) => shared !== null && shared.parts.length > 1;
  // Where some lines lead on, the amounts of the ones that don't stand in the same column: the room of the arrow is left empty there.
  const column = shares.some(opens) ? " still" : "";
  const titleOf = (line: SplitLine) => line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind]);
  const seen = looked ? lines.findIndex((line) => line.id === looked.id) : -1;
  return (
    <div className={more ? "paper short" : "paper"}>
      {bought && <p className="paper-bought"><span>{t.receipt.bought}</span><span>{onReceipt(bought)}</span></p>}
      {lines.map((line, at) => {
        const shared = shares[at]!;
        const kind = line.kind === "item" ? "paper-line" : line.kind === "discount" ? "paper-line charge discount" : "paper-line charge";
        const way = shared && shared.parts.length > 0 ? lineWay(shared) : null;
        const one = each(line, currency);
        const head = (
          <>
            <span className="paper-name">
              {titleOf(line)}
              {one && <small> <Said {...one} /></small>}
              {percentNote(line) && <small className="line-percent"> {percentNote(line)}</small>}
              {shared && (shared.unit === "items" ? <small>{t.receipt.charges}</small> : shared.parts.length > 0 && (
                <span className="paper-who">
                  <Avatars ids={shared.parts.map((part) => part.id)} max={6} size={22} />
                  {/* Not equally: one word says how, as on the step that hands the lines out. Who had how much is one tap away. */}
                  {(way === "parts" || way === "percent") && <small>{way === "parts" ? t.flow.items.byParts : t.flow.items.byPercent}</small>}
                </span>
              ))}
            </span>
            <Money amount={line.amount} currency={currency} />
          </>
        );
        if (!shared || !opens(shared)) return <div key={line.id} className={`${kind}${column}`}>{head}</div>;
        return (
          <Tap key={line.id} className={`${kind} shared`} aria-haspopup="dialog" feel="select" whileTap={{ scale: 0.985 }} onClick={() => setLooked({ id: line.id, open: true })}>
            {head}<Icon name="next" size={16} />
          </Tap>
        );
      })}
      {more && (
        <Tap className="paper-more" feel="select" whileTap={{ scale: 0.985 }} onClick={more.onOpen}>
          {more.text}<Icon name="next" size={15} />
        </Tap>
      )}
      {total && <p className="paper-total"><span>{t.receipt.total}</span><Money amount={linesTotal(lines)} currency={currency} /></p>}
      {seen >= 0 && shares[seen] && (
        <SharedLine line={lines[seen]!} title={titleOf(lines[seen]!)} shared={shares[seen]} currency={currency} name={name}
          open={looked!.open} onClose={() => setLooked((now) => now && { ...now, open: false })} />
      )}
    </div>
  );
}

/**
 * How one line of a receipt was shared, on a sheet of its own: what the line
 * came to, the way it was shared, said once, with a bar cut the way the line
 * was, and each of the people with what their part came to. Next to a name
 * stands how much of it was theirs only where the parts differ.
 */
function SharedLine({ line, title, shared, currency, name, open, onClose }: {
  line: SplitLine; title: string; shared: LineSharing; currency: string; name?: ((id: string) => string) | undefined; open: boolean; onClose: () => void;
}) {
  const way = lineWay(shared);
  const one = each(line, currency);
  return (
    <Sheet open={open} onClose={onClose} title={[title, percentNote(line)].filter(Boolean).join(" ")}>
      <div className="shared-line">
        <p className="shared-sum"><Money amount={line.amount} currency={currency} sign="auto" />{one && <span><Said {...one} /></span>}</p>
        <div className="shared-way">
          <span className="shared-bar" aria-hidden="true">
            {shared.parts.map((part) => <i key={part.id} style={{ flexGrow: Math.max(1, Math.abs(part.amount)), background: pixelCat(part.id, isGrey(part.id)).fur }} />)}
          </span>
          <b>{way === "equal" ? t.split.line.way.equal(shared.parts.length) : t.split.line.way[way]}</b>
        </div>
        <ul className="shared-parts">
          {shared.parts.map((part) => (
            <li key={part.id}>
              <Avatar id={part.id} size={36} />
              <span className="shared-who">
                <span className="shared-name">{name?.(part.id)}</span>
                {partText(shared, part.weight) && <small>{partText(shared, part.weight)}</small>}
              </span>
              <Money amount={part.amount} currency={currency} sign="auto" />
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

const EVENT = { created: "created", edited: "changed", deleted: "removed", restored: "restored" } as const satisfies Record<HistoryEntry["kind"], string>;

/** Who did it. Someone without Telegram does things on the split's web page: the entry names them. */
function actor(entry: HistoryEntry): string {
  const web = entry.changes.find(([field]) => field === "web");
  return web ? String(web[2]) : entry.by;
}

/**
 * What was paid back, played out: who paid tosses the coin, it turns over in
 * the air and lands by the one it was for, who jumps for it. A tap plays it
 * again. All of it is the browser's to move: see split.css.
 *
 * Who paid stands on the left: money goes from left to right here, as on
 * the sheet that settles and on the page of a friend.
 */
function Handover({ from, to, name }: { from: string; to: string; name: (id: string) => string }) {
  const [run, setRun] = useState(0);
  const landing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);
  // Played again, it is a new button: whoever pressed it with a keyboard is still on it.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (run > 0) button.current?.focus({ preventScroll: true }); }, [run]);
  const again = () => {
    haptic.tap();
    clearTimeout(landing.current);
    landing.current = setTimeout(() => haptic.thud("coin"), 660);
    setRun((n) => n + 1);
  };
  return (
    <button key={run} ref={button} type="button" className={run > 0 ? "handover again" : "handover"} aria-label={t.split.paidBack(name(from), name(to))} onClick={again}>
      <span className="handover-cat from"><b>{name(from)}</b><i><span><Cat id={from} size={64} /></span></i></span>
      <span className="handover-cat to"><b>{name(to)}</b><i><span><Cat id={to} size={64} /></span></i></span>
      <span className="handover-way"><Step /><Step /><Step /></span>
      <span className="handover-toss"><span className="handover-arc"><span className="handover-coin"><Coin size={33} /></span></span></span>
      <span className="handover-sparks"><i /><i /><i /><i /><i /><i /></span>
    </button>
  );
}

/**
 * One paid all of it for the other: the two of them as they stand where
 * money was paid back, who paid on the left, and between them it is said in
 * words over the steps that lead from the one to the other. Nothing is
 * tossed and nobody jumps for it: between the two no money has changed
 * hands yet. It is a picture to read, not a button.
 */
function PaidFor({ from, to, name }: { from: string; to: string; name: (id: string) => string }) {
  return (
    <div className="handover told" role="img" aria-label={t.split.paidFor(name(from), name(to))}>
      <span className="handover-cat from"><b>{name(from)}</b><i><span><Cat id={from} size={64} /></span></i></span>
      <span className="handover-cat to"><b>{name(to)}</b><i><span><Cat id={to} size={64} /></span></i></span>
      <span className="handover-word" aria-hidden="true">{t.split.paidForWord}</span>
      <span className="handover-way"><Step /><Step /><Step /></span>
    </div>
  );
}

function Changes({ changes, currency, name, payback }: { changes: readonly Change[]; currency: string; name: (id: string) => string; payback: boolean }) {
  const pair = (value: unknown) => value as [string, number];
  /** What became of an amount: both of them can be copied. */
  const turned = (say: (before: string, after: string) => string, before: unknown, after: unknown, [was, is] = [currency, currency]) => {
    const sums: Sum[] = [[Number(before) || 0, was], [Number(after) || 0, is]];
    return { text: say(money(...sums[0]!), money(...sums[1]!)), sums };
  };
  const said = (text: string) => ({ text, sums: [] as Sum[] });
  const find = (field: string) => changes.find(([name]) => name === field);
  /** What was paid back has one amount and two people: it is told as that, not as shares and payments. */
  function paidBack() {
    const [total, was, date] = [find("total"), find("currency"), find("date")];
    const gave = changes.find(([field, before, after]) => field === "paid" && pair(before)[1] > 0 && pair(after)[1] === 0);
    const gives = changes.find(([field, before, after]) => field === "paid" && pair(before)[1] === 0 && pair(after)[1] > 0);
    return [
      ...(total ? [turned(t.split.change.amount, total[1], total[2], [String(was?.[1] ?? currency), String(was?.[2] ?? currency)])]
        : was ? [said(t.split.change.currency(String(was[1]), String(was[2])))] : []),
      ...(gave && gives ? [said(t.split.change.payer(name(pair(gave[1])[0]), name(pair(gives[2])[0])))] : []),
      ...(date ? [said(t.split.change.date(day(Number(date[1])), day(Number(date[2]))))] : []),
    ];
  }
  const words = payback ? paidBack() : changes.flatMap(([field, before, after]) => {
    switch (field) {
      case "title": return [said(t.split.change.title(String(before), String(after)))];
      case "total": return [turned(t.split.change.total, before, after)];
      case "date": return [said(t.split.change.date(day(Number(before)), day(Number(after))))];
      case "joined": return [said(t.split.change.joined(name(String(after))))];
      case "left": return [said(t.split.change.left(name(String(before))))];
      case "owed": return [turned((was, is) => t.split.change.owed(name(pair(after)[0]), was, is), pair(before)[1], pair(after)[1])];
      case "paid": return [turned((was, is) => t.split.change.paid(name(pair(after)[0]), was, is), pair(before)[1], pair(after)[1])];
      case "lines": return [said(t.split.change.lines)];
      case "weights": return [said(t.split.change.weights[after === "percent" || after === "parts" ? after : isTimeUnit(after) ? "time" : "amounts"])];
      case "web": return [said(t.split.change.web)];
      case "claimed": return [said(t.split.change.claimed)];
      // It began to wait for ticks, or stopped: with the last of them, or by a hand. How many it waits for is no news.
      case "waiting": return after === null ? [said(t.split.change.counted)] : before === null ? [said(t.split.stand.waits)] : [];
      default: return [];
    }
  });
  return <ul>{(words.length > 0 ? words : [said(t.split.change.other)]).map((one) => <li key={one.text}><Said {...one} /></li>)}</ul>;
}
