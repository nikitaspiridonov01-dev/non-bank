import { type Minor, convert, minorDigits, noteAbout, rate } from "@nonbank/core";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { useCoinBook } from "../lib/coins.ts";
import { day, marketRate, money } from "../lib/format.ts";
import { GRAM, gramLink } from "../lib/gram.ts";
import { type Key, press, retyped, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { copyText, haptic, openInTelegram } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Erase, Keypad, Segmented, Sheet, Tap, TypedAmount, useShake } from "../ui/kit.tsx";
import { Drawn, Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { CurrencySheet } from "./Currencies.tsx";
import { DateSheet } from "./DateSheet.tsx";
import "./settle.css";

/** Pay a friend back, or note that they paid: the coin goes from one cat to the other. */
export function SettleSheet({ person, onClose }: { person: string | null; onClose: () => void }) {
  return (
    <Sheet open={person !== null} onClose={onClose} title={t.settle.title}>
      {person !== null && <Settle person={person} onDone={onClose} />}
    </Sheet>
  );
}

function Settle({ person, onDone }: { person: string; onDone: () => void }) {
  const store = useStore();
  const state = useApp((s) => s);
  const { rates } = state;
  // The debts as they were when the sheet opened: they are gone as soon as the coin lands.
  const [debts] = useState(() => byValue(state.debts.get(person) ?? {}, state));
  /** What it is counted in: the currency of the debt that is paid back, or with no debt whatever it is paid in. */
  const [currency, setCurrency] = useState(debts[0]?.[0] ?? state.settings.currency);
  /** A debt may be paid in another currency: then that one is typed, and the debt takes what it is worth at the market rate. */
  const [paidIn, setPaidIn] = useState<string | null>(null);
  /** The sum that was turned into the other currency: it counts as what it was, not as what the rate makes of it on the way back. */
  const [turned, setTurned] = useState<{ paid: Minor; counts: Minor } | null>(null);
  const owed = debts.find(([code]) => code === currency)?.[1] ?? 0;
  const [text, setText] = useState(() => typing(Math.abs(owed), currency));
  const [editing, setEditing] = useState(owed === 0);
  const [choosing, setChoosing] = useState(false);
  const [shaking, shake] = useShake();

  const name = nameOf(state, person);
  // With nothing owed either side may be paying ahead, and in any currency.
  const free = debts.length === 0;
  const [ahead, setAhead] = useState<"me" | "them">("me");
  const iPay = owed === 0 ? ahead === "me" : owed < 0;
  const [from, to] = iPay ? [state.me.id, person] : [person, state.me.id];
  /** The currency of what is typed. */
  const pays = paidIn ?? currency;
  const typed = typedAmount(text, pays);
  const amount = paidIn === null ? typed : turned?.paid === typed ? turned.counts : convert(typed, paidIn, currency, rates) ?? 0;
  // A debt is paid in another currency only by the market rate: without one its currency stays what it is.
  const changes = free || (rates !== null && rate(currency, rates.base, rates) !== null);

  /** `sum` of the debt in `of`, as it is typed in the currency it is paid in. */
  const show = (sum: Minor, of: string, into: string | null) => {
    const other = into === null || into === of ? null : convert(sum, of, into, rates);
    setCurrency(of);
    setPaidIn(other === null ? null : into);
    setTurned(other === null ? null : { paid: other, counts: sum });
    setText(typing(other ?? sum, other === null ? of : into!));
  };
  /** Another debt of the same friend, in the currency that was chosen to pay in. */
  const choose = (code: string) => show(Math.abs(debts.find(([c]) => c === code)?.[1] ?? 0), code, paidIn);
  const payIn = (code: string) => {
    if (!free) return show(amount, currency, code);
    setCurrency(code);
    setText(retyped(text, code));
  };
  const key = (k: Key) => {
    const next = press(text, k, pays);
    if (next === text && k !== "back") shake();
    setText(next);
  };
  const pay = async () => {
    try {
      await store.payBack(from, to, amount, currency);
      toast(iPay ? t.settle.paid(name) : t.settle.got(name));
    } catch (error) {
      haptic.error();
      toast(explain(error));
    }
  };
  const worth = paidIn === null ? null : marketRate(currency, paidIn, rates);
  /**
   * Paid in another currency: what the debt takes the sum for, and the rate behind that. It stands where the line under the coin
   * is, over the keys or in place of the small print, so nothing on the sheet moves when a currency is picked: between the sum and
   * the coin, where it used to open a gap of its own, it pushed the sum up the screen.
   */
  const counted = worth === null ? null : <><b>{t.settle.counts(money(amount, currency))}</b><span>{t.settle.rate(...worth)}</span></>;
  // Where to send it: what the friend wrote about that themselves, or else what the user noted about them. A tap copies it.
  const friend = state.people.find(({ id }) => id === person);
  const where = !iPay ? null
    : friend?.details ? { title: t.friend.pay(name), text: friend.details, what: t.friend.payCopied }
    : { title: t.friend.note, text: noteAbout((key) => store.desk.log.get(key), friend ?? { id: person, aliases: [] }), what: t.friend.noteCopied };
  // The wallet that is part of Telegram can send it: to a friend it knows by a username, and in its one coin, at the market rate.
  const username = iPay ? friend?.username : undefined;
  const gram = username === undefined ? null : pays === GRAM ? typed : convert(amount, currency, GRAM, rates);
  const book = useCoinBook(gram !== null);
  /** The debt Telegram's form was opened for: what is left with it is to say here that the money went. */
  const [sentFor, setSentFor] = useState<string | null>(null);
  const sent = gram !== null && sentFor === currency;
  const send = () => {
    if (!openInTelegram(gramLink(username!, gram!))) toast(t.settle.wallet.outside);
    setSentFor(currency);
  };
  // What the two owe each other in this currency once the coin has landed: what the page of the friend will say, a moment ahead.
  const after = owed + (iPay ? amount : -amount);
  const outcome = amount === 0 ? null
    : after === 0 ? (debts.length > 1 ? t.settle.after.squareIn(currency) : t.settle.after.square)
    : after > 0 ? (owed > 0 && after < owed ? t.settle.after.theyStill : t.settle.after.they)(name, money(after, currency))
    : (owed < 0 && after > owed ? t.settle.after.iStill : t.settle.after.i)(name, money(-after, currency));

  return (
    <div className="settle">
      {debts.length > 1 && (
        <div className="chips">
          {debts.map(([code, value]) => (
            <Tap key={code} className={code === currency ? "chip on" : "chip"} feel="select" onClick={() => choose(code)}>
              {money(Math.abs(value), code)}
            </Tap>
          ))}
        </div>
      )}
      {free && (
        <Segmented label={t.settle.title} value={ahead} onChange={setAhead}
          options={[{ value: "me", label: t.settle.iPay }, { value: "them", label: t.settle.theyPay(name) }]} />
      )}
      {/* The digits open the keys; the sign of the currency is a button of its own over them, and the way to pay in another one. */}
      <div className="settle-amount">
        <Tap className="settle-edit" feel={null} aria-label={t.edit} aria-expanded={editing} onClick={() => setEditing((on) => !on)} />
        <TypedAmount parts={typedParts(text, pays, t.locale)} currency={pays} shaking={shaking} onCurrency={changes ? () => setChoosing(true) : undefined} />
      </div>
      <CoinTrack key={`${from}${currency}`} from={from} to={to} disabled={amount === 0} onPaid={pay} onDone={onDone}
        hint={!iPay ? t.settle.slideGot(name) : sent ? t.settle.wallet.slide : t.settle.slidePay(name)} />
      {/* The keys come when the sum is tapped, with what takes a digit back over them. Their last one puts them away again: what pays is the coin. */}
      {/* Under the coin, what a payment is: it counts at once and can be taken back. With the keys open their row says, in a few words,
          what a sum typed there leads to: who owes whom how much once it is paid. Two lines of small print did not fit there, and a sum
          that is more than the debt, or less, went unsaid. It is said as what will be, in the colour of a note: green with a tick it
          read as done, before anything was paid. */}
      <div className="settle-foot">
        <AnimatePresence initial={false}>
          {editing ? (
            <motion.div key="keys" className="settle-keys" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }} style={{ overflow: "hidden" }}>
              <div className="keys-tools">
                <p className={counted ? "settle-after settle-worth" : "settle-after"} role="status">{counted ?? outcome}</p>
                <Erase disabled={text === ""} onClick={() => key("back")} />
              </div>
              <Keypad onKey={key} decimals={minorDigits(pays) > 0} onDone={() => (typed === 0 ? shake() : setEditing(false))} ready={typed !== 0} />
            </motion.div>
          ) : (
            <motion.div key="note" className="settle-said" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}>
              {/* Another way to pay than from hand to hand: Telegram's own form for sending money, with the friend and the sum in it.
                  It sends Gram, so the row says how much of it the sum is. Whether it went, the coin above says: the form tells nothing.
                  The row comes and goes with who pays, and the sheet grows for it without a jump. */}
              <AnimatePresence initial={false}>
                {where?.text && (
                  <motion.div key="where" className="settle-wallet-room" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
                    <Tap className="settle-wallet settle-where" onClick={() => void copyText(where.text).then(() => toast(t.copied(where.what)), () => {})}>
                      <span className="tile"><Pic emoji="💳" size={28} bare /></span>
                      <span className="row-text">
                        <span className="row-title">{where.title}</span>
                        <span className="row-note">{where.text.split("\n").filter((line) => line.trim()).join(" · ")}</span>
                      </span>
                      <Icon name="copy" size={17} />
                    </Tap>
                  </motion.div>
                )}
                {gram !== null && (
                  <motion.div key="wallet" className="settle-wallet-room" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
                    <Tap className="settle-wallet" disabled={gram === 0} onClick={send}>
                      <span className="tile">{book && <Drawn art={book.art(GRAM)} size={28} />}</span>
                      <span className="row-text">
                        <span className="row-title">{t.settle.wallet.pay}</span>
                        <span className="row-note">{currency === GRAM ? money(gram, GRAM) : t.settle.wallet.atRate(money(gram, GRAM))}</span>
                      </span>
                      <Icon name="next" size={14} />
                    </Tap>
                  </motion.div>
                )}
              </AnimatePresence>
              <p className={counted ? "settle-note settle-worth" : "settle-note"}>{counted ?? (sent ? t.settle.wallet.sent : t.settle.note)}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* For a debt, only the currencies its own has a market rate to. */}
      <CurrencySheet open={choosing} value={pays} from={free ? undefined : currency} onClose={() => setChoosing(false)} onChoose={payIn} />
    </div>
  );
}

/** What was paid back, put right: how much it was, in what, on which day, and which of the two paid. */
export function PaybackSheet({ split, onClose }: { split: Split | null; onClose: () => void }) {
  return (
    <Sheet open={split !== null} onClose={onClose} title={t.settle.change}>
      {split !== null && <Payback split={split} onDone={onClose} />}
    </Sheet>
  );
}

function Payback({ split: now, onDone }: { split: Split; onDone: () => void }) {
  const store = useStore();
  const state = useApp((s) => s);
  // As it was when the sheet opened: that is what is being changed, also while the change is on its way and the card already shows it.
  const [split] = useState(now);
  const [first, second] = [split.members.find((m) => m.paid > 0)!.id, split.members.find((m) => m.owed > 0)!.id];
  /** Who paid: one of the two. */
  const [from, setFrom] = useState(first);
  const [currency, setCurrency] = useState(split.currency);
  const [text, setText] = useState(() => typing(split.total, split.currency));
  const [date, setDate] = useState(split.date);
  const [open, setOpen] = useState<"currency" | "date" | null>(null);
  const [busy, setBusy] = useState(false);
  const [shaking, shake] = useShake();
  const amount = typedAmount(text, currency);
  const same = amount === split.total && currency === split.currency && date === split.date && from === first;
  const side = (person: string) => ({ value: person, label: person === state.me.id ? t.settle.iPaid : t.settle.theyPaid(nameOf(state, person)) });

  const key = (k: Key) => {
    const next = press(text, k, currency);
    if (next === text && k !== "back") shake();
    setText(next);
  };
  const save = async () => {
    if (amount === 0) return shake();
    // Nothing was changed: there is nothing to save, and nobody to tell.
    if (same) return onDone();
    setBusy(true);
    try {
      await store.changePayback(split, from, from === first ? second : first, amount, currency, date);
      haptic.success();
      toast(t.settle.changed);
      onDone();
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };
  return (
    <div className="settle">
      <Segmented label={t.flow.payer.title} value={from} onChange={setFrom} options={[side(first), side(second)]} />
      <div className="settle-amount">
        <TypedAmount parts={typedParts(text, currency, t.locale)} currency={currency} shaking={shaking} onCurrency={() => setOpen("currency")} />
      </div>
      <Tap className="settle-day" feel="select" onClick={() => setOpen("date")}><Icon name="calendar" size={18} />{day(date)}<Icon name="next" size={14} /></Tap>
      <div className="settle-keys">
        <div className="keys-tools"><p className="settle-note">{t.settle.changeNote}</p><Erase disabled={text === ""} onClick={() => key("back")} /></div>
        <Keypad onKey={key} decimals={minorDigits(currency) > 0} onDone={() => void save()} ready={amount !== 0 && !same && !busy} done={t.save} />
      </div>
      <CurrencySheet open={open === "currency"} value={currency} onClose={() => setOpen(null)} onChoose={(code) => { setCurrency(code); setText(retyped(text, code)); }} />
      <DateSheet open={open === "date"} value={date} onChoose={(next) => setDate(next ?? Math.floor(Date.now() / 1000))} onClose={() => setOpen(null)} />
    </div>
  );
}

/**
 * Drag the coin across. Enter does the same for a keyboard.
 *
 * Whoever pays stands on the left with the coin, and it goes to the right:
 * the way money goes everywhere here. On the seesaw of the first page the
 * friends who owe sit on the left of the user and the ones the user owes on
 * the right, and on the page of a friend the two stand the same way.
 */
export function CoinTrack({ from, to, disabled, hint, onPaid, onDone }: {
  from: string; to: string; disabled: boolean; hint: string; onPaid: () => Promise<void>; onDone: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [length, setLength] = useState(200);
  const [landed, setLanded] = useState(false);
  // It rolls: a full turn for every length of its rim.
  const roll = useTransform(x, (value) => (value / (Math.PI * 44)) * 360);
  const filled = useTransform(x, (value) => value + 22);
  const fade = useTransform(x, [0, 70], [1, 0]);

  useEffect(() => {
    const measure = () => setLength(Math.max((track.current?.clientWidth ?? 244) - 44, 80));
    measure();
    const observer = new ResizeObserver(measure);
    if (track.current) observer.observe(track.current);
    // A small push shows that the coin can be moved.
    const hello = animate(x, [0, 16, 0], { duration: 0.7, delay: 0.5 });
    return () => { observer.disconnect(); hello.stop(); };
  }, [x]);

  const land = async () => {
    setLanded(true);
    haptic.success("coin");
    await animate(x, length, { type: "spring", stiffness: 500, damping: 40 });
    const box = track.current?.getBoundingClientRect();
    if (box) burst(box.right + 10, box.top);
    const saved = onPaid();
    await Promise.all([saved, new Promise((resolve) => setTimeout(resolve, 850))]);
    onDone();
  };
  return (
    <div className={disabled ? "coin-row off" : "coin-row"}>
      <Cat id={from} size={50} />
      <div className="coin-track" ref={track}>
        <motion.span className="coin-trail" style={{ width: filled }} />
        <motion.span className="coin-hint" style={{ opacity: fade }}>{hint}</motion.span>
        <motion.button
          type="button" className="coin" aria-label={hint} disabled={disabled || landed} style={{ x, rotate: roll }}
          drag={disabled || landed ? false : "x"} dragConstraints={{ left: 0, right: length }} dragElastic={0.04} dragMomentum={false}
          whileDrag={{ scale: 1.12 }}
          onDragStart={() => haptic.thud()}
          onDragEnd={() => {
            if (x.get() > length * 0.8) void land();
            else animate(x, 0, { type: "spring", stiffness: 400, damping: 28 });
          }}
          onKeyDown={(event) => { if (event.key === "Enter") void land(); }}
        >
          <Coin />
        </motion.button>
      </div>
      <motion.span animate={landed ? { y: [0, -26, 0, -12, 0] } : { y: 0 }} transition={{ duration: 0.8, delay: landed ? 0.1 : 0 }}>
        <Cat id={to} size={50} />
      </motion.span>
    </div>
  );
}

/** The coin that pays a debt back. Sizes in elevens keep its squares whole. */
export function Coin({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 11 11" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#c9652b" d="M3 0h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1v-5h1v-2h2z" />
      <path fill="#ffb547" d="M3 1h5v1h1v1h1v5h-1v1h-1v1h-5v-1h-1v-1h-1v-5h1v-1h1z" />
      <path fill="#ffd98a" d="M3 1h4v1h-3v1h-1v1h-1v-2h1z" />
      <path fill="#c9652b" d="M4 4h1v1h-1zM6 4h1v1h-1zM5 6h1v1h-1z" />
    </svg>
  );
}
