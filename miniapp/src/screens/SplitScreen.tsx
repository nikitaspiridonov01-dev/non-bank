import { type MemberBreakdown, type Minor, type SplitLine, breakdown, linesTotal, position, sharing, transfers } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt/quantity";
import type { Change, HistoryEntry } from "@nonbank/server";
import { AnimatePresence, motion } from "motion/react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day, dayAndTime, each, list, money, percent } from "../lib/format.ts";
import { partOf as partOfLine, partText, percentNote } from "../lib/lines.ts";
import { shareSize } from "../lib/podium.ts";
import { upshot } from "../lib/upshot.ts";
import { keptShare } from "../lib/weights.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Avatar, Avatars, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Section, Sheet, Tap, fit } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { Step } from "../ui/Step.tsx";
import { toast } from "../ui/toast.tsx";
import { CardHead } from "./CardHead.tsx";
import { repeatLabel } from "./DateSheet.tsx";
import { Podium } from "./Podium.tsx";
import { Coin, PaybackSheet } from "./Settle.tsx";
import { useShareSplit } from "./share.ts";
import "./paper.css";
import "./split.css";

const HISTORY_FIRST = 4;
/** Lines of a receipt on the card itself; the rest is one tap away. */
const RECEIPT_FIRST = 3;
/** Up to so many people the proportions of a line shared unevenly are written next to them: "2 : 1 : 1". */
const RATIO_MOST = 4;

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
            friend: other !== null && friends.has(other) ? other : null,
          };
        }),
      };
    }
    if (back > 0) return { tone, lines: [{ text: person === me ? t.split.part.youBack(sum(back)) : t.split.part.back(sum(back)), friend: null }] };
    return { tone, lines: [{ text: person === me ? t.split.stand.even : t.split.part.even, friend: null }] };
  };
  /** What a split of two comes to when one paid all of it for the other: one debt, said in full, which leads to the friend it is with. */
  const debt = (who: string, whom: string): Upshot => {
    const me = state.me.id;
    const sum = money(debts[0]?.amount ?? split.total, currency);
    const other = who === me ? whom : whom === me ? who : null;
    return {
      tone: who === me ? "minus" : whom === me ? "plus" : "",
      lines: [{
        text: who === me ? t.split.part.youOwe(name(whom), sum) : whom === me ? t.split.part.theyOweYou(name(who), sum) : t.split.part.theyOwe(name(who), name(whom), sum),
        friend: other !== null && friends.has(other) ? other : null,
      }],
    };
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
            <p className={`split-stand ${stand.kind}`}>
              {stand.kind === "lent" ? t.split.stand.lent(money(stand.amount, currency))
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
            <Podium currency={currency} picked={chosen} onPick={setPicked}
              places={members.map((m) => ({ ...m, name: name(m.id) }))} />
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
          {/* One paid for the other: there are no parts to look into, only what it comes to. */}
          {told && (
            <div className="split-part told">
              <div className="split-part-slip"><Upshots outcome={debt(told.to, told.from)} onFriend={(friend) => nav.open({ name: "friend", id: friend })} /></div>
            </div>
          )}
          {one && !payback && !told && (
            <Part key={one.id} hero={hero} blocks={members.length} id={one.id} name={name(one.id)} share={partOf(one.id, one.owed)} owed={one.owed} paid={one.paid} currency={currency}
              items={shown?.items ?? []} charges={shown?.charges ?? []} outcome={outcome(one.id)} onFriend={(friend) => nav.open({ name: "friend", id: friend })}
              part={(line) => partOfLine(line, one.id, ids)} />
          )}
          {!payback && (!told || (plan?.rule && coming !== "stopped")) && (
            <div className="split-how">
              {!told && <p className="split-mode">{divided}</p>}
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
            <Section title={t.split.receipt} action={lines.length > RECEIPT_FIRST ? <Tap className="link" onClick={() => setWhole(true)}>{t.split.showAll}</Tap> : null}>
              <Paper lines={lines.slice(0, RECEIPT_FIRST)} all={lines} currency={currency} short={lines.length > RECEIPT_FIRST} people={byItems ? readers : undefined} name={name} />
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
        <div className="scroll"><Paper lines={lines} currency={currency} total people={byItems ? readers : undefined} name={name} /></div>
      </Sheet>
      <Sheet open={coming === "open"} onClose={() => setComing("closed")} title={t.plan.card.title}>
        <p className="leave-note">{plan?.mine ? t.plan.card.mine : t.plan.card.theirs(name(split.createdBy))}</p>
        <div className="sheet-buttons">
          {own && <Button icon="edit" onClick={() => { setComing("closed"); nav.open({ name: "compose", plan: own }); }}>{t.plan.card.edit}</Button>}
          <Button kind="danger" onClick={() => void stop()}>{t.plan.card.stop}</Button>
        </div>
      </Sheet>
      {payback && <PaybackSheet split={changing ? split : null} onClose={() => setChanging(false)} />}
      <Confirm open={deleting} onClose={() => setDeleting(false)} onYes={() => void remove()} title={payback ? t.split.cancelAsk : t.split.deleteAsk}
        note={payback ? t.split.cancelNote : t.split.deleteFor} yes={payback ? t.split.cancelYes : t.delete} no={payback ? t.split.cancelNo : undefined}
        icon={payback ? "undo" : "trash"} />
    </div>
  );
}

/** What a split comes to for one of its people: a line for each one they pay, or one for what comes back; `friend` is whose page a line leads to. */
interface Upshot { tone: "plus" | "minus" | ""; lines: readonly { text: string; friend: string | null }[] }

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
            {paid > 0 && <small className="split-part-paid">{t.split.part.paid(money(paid, currency))}</small>}
          </span>
        </header>
        <Upshots outcome={outcome} onFriend={onFriend} />
        {(items.length > 0 || charges.length > 0) && (
          <ul>
            {items.map(({ line, amount }) => (
              <li key={line.id}>
                <span>{line.name}{line.quantity ? ` ×${formatQuantity(line.quantity)}` : ""}
                  {part(line) && <small> {part(line)}</small>}</span>
                <i /><b>{money(amount, currency)}</b>
              </li>
            ))}
            {charges.map((charge) => (
              <li key={charge.line?.id ?? charge.kind} className="pale">
                {/* One that follows the items is theirs by what they had. One that was given to people says how much of it is theirs. */}
                <span>
                  {charge.name || t.split.service[charge.kind]}{percentNote(charge) && <small> {percentNote(charge)}</small>}
                  {charge.line && part(charge.line) && <small> {part(charge.line)}</small>}
                </span>
                <i /><b>{money(charge.amount, currency)}</b>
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
      {outcome.lines.map(({ text, friend }) => (friend === null
        ? <p key={text} className={`split-part-upshot ${outcome.tone}`}><Coin size={22} />{text}</p>
        : <Tap key={text} className={`split-part-upshot ${outcome.tone}`} whileTap={{ scale: 0.985 }} onClick={() => onFriend(friend)}><Coin size={22} /><span>{text}</span><Icon name="next" size={15} /></Tap>))}
    </div>
  );
}

/**
 * A receipt to read: what was bought and for how much. Where it was shared
 * by items, a line shows whose it was by their cats. A line that several
 * people had opens to say how much of it each of them had and what that
 * came to; a line of one person has nothing more to say than its cat does,
 * and does not open.
 */
export function Paper({ lines, all = lines, currency, total = false, short = false, people, name }: {
  lines: readonly SplitLine[];
  /** The whole receipt, when `lines` is its beginning: what follows the items is handed out by all of it. */
  all?: readonly SplitLine[];
  currency: string; total?: boolean; short?: boolean;
  /** Who the split is between, when its lines belong to somebody: it was shared by items. */
  people?: readonly string[] | undefined;
  name?: (id: string) => string;
}) {
  // Each line opens by itself: one that is open stays so, and nothing above a finger moves.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const turn = (id: string) => setOpen((now) => new Set(now.has(id) ? [...now].filter((one) => one !== id) : [...now, id]));
  const shares = lines.map((line) => (people ? sharing(line, people, all) : null));
  /** A line opens when more than one person had a part of it. */
  const opens = (shared: (typeof shares)[number]) => shared !== null && shared.parts.length > 1;
  // Where some lines open, the amounts of the ones that don't stand in the same column: the room of the arrow is left empty there.
  const column = shares.some(opens) ? " still" : "";
  return (
    <div className={short ? "paper short" : "paper"}>
      {lines.map((line, at) => {
        const title = line.name || (line.kind === "item" ? t.receipt.line.new : t.split.service[line.kind]);
        const shared = shares[at]!;
        const kind = line.kind === "item" ? "paper-line" : "paper-line charge";
        const head = (
          <>
            <span className="paper-name">
              {title}
              {each(line, currency) && <small> {each(line, currency)}</small>}
              {percentNote(line) && <small className="line-percent"> {percentNote(line)}</small>}
              {shared && (shared.unit === "items" ? <small>{t.receipt.charges}</small> : shared.parts.length > 0 && (
                <span className="paper-who">
                  <Avatars ids={shared.parts.map((part) => part.id)} max={6} size={22} />
                  {/* Not equally: the proportions stand next to the people, in their order. Of many people they are a row of numbers nobody reads: the line opens for them. */}
                  {shared.unit !== "equal" && shared.parts.length <= RATIO_MOST
                    && <small>{shared.parts.map((part) => (shared.unit === "percent" ? partText(shared, part.weight) : part.weight)).join(" : ")}</small>}
                </span>
              ))}
            </span>
            <Money amount={line.amount} currency={currency} />
          </>
        );
        if (!shared || !opens(shared)) return <div key={line.id} className={`${kind}${column}`}>{head}</div>;
        const on = open.has(line.id);
        return (
          <div key={line.id} className={`${kind} shared${on ? " open" : ""}`}>
            <Tap className="paper-head" aria-expanded={on} feel="select" onClick={() => turn(line.id)}>
              {head}<Icon name="down" size={16} />
            </Tap>
            <AnimatePresence initial={false}>
              {on && (
                <motion.ul className="paper-parts" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }} style={{ overflow: "hidden" }}>
                  {shared.parts.map((part) => (
                    <li key={part.id}>
                      <Avatar id={part.id} size={22} /><span>{name?.(part.id)}</span>
                      <small>{partText(shared, part.weight)}</small>
                      <Money amount={part.amount} currency={currency} sign="auto" />
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        );
      })}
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
    landing.current = setTimeout(() => haptic.thud(), 660);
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
  const sum = (value: unknown, of = currency) => money(Number(value) || 0, of);
  const pair = (value: unknown) => value as [string, number];
  const find = (field: string) => changes.find(([name]) => name === field);
  /** What was paid back has one amount and two people: it is told as that, not as shares and payments. */
  function paidBack(): string[] {
    const [total, was, date] = [find("total"), find("currency"), find("date")];
    const gave = changes.find(([field, before, after]) => field === "paid" && pair(before)[1] > 0 && pair(after)[1] === 0);
    const gives = changes.find(([field, before, after]) => field === "paid" && pair(before)[1] === 0 && pair(after)[1] > 0);
    return [
      ...(total ? [t.split.change.amount(sum(total[1], String(was?.[1] ?? currency)), sum(total[2], String(was?.[2] ?? currency)))]
        : was ? [t.split.change.currency(String(was[1]), String(was[2]))] : []),
      ...(gave && gives ? [t.split.change.payer(name(pair(gave[1])[0]), name(pair(gives[2])[0]))] : []),
      ...(date ? [t.split.change.date(day(Number(date[1])), day(Number(date[2])))] : []),
    ];
  }
  const words = payback ? paidBack() : changes.flatMap(([field, before, after]) => {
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
