import { type Minor, convert, minorDigits, noteAbout, rate } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { useCoinBook } from "../lib/coins.ts";
import { day, marketRate, money, plainAmount } from "../lib/format.ts";
import { GRAM, gramLink } from "../lib/gram.ts";
import { tag } from "../lib/seesaw.ts";
import { type Key, press, retyped, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { copyText, haptic, openInTelegram } from "../telegram.ts";
import { CoinTrack } from "../ui/Coin.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Erase, Keypad, Said, Segmented, Sheet, Tap, TypedAmount, useShake } from "../ui/kit.tsx";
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
  const counted = worth === null ? null : <><b data-copy={plainAmount(amount, currency)}>{t.settle.counts(money(amount, currency))}</b><span>{t.settle.rate(...worth)}</span></>;
  // Where to send it: what the friend wrote about that themselves, or else what the user noted about them. A tap copies it.
  const friend = state.people.find(({ id }) => id === person);
  const where = !iPay ? null
    : friend?.details ? { title: t.friend.pay(name), text: friend.details, what: t.friend.payCopied }
    : { title: t.friend.note, text: noteAbout((key) => store.desk.log.get(key), friend ?? { id: person, aliases: [] }), what: t.friend.noteCopied };
  // The wallet that is part of Telegram can send it: to a friend it knows by a username, and in its one coin, at the market rate.
  const username = iPay ? friend?.username : undefined;
  const gram = username === undefined ? null : pays === GRAM ? typed : convert(amount, currency, GRAM, rates);
  const book = useCoinBook(gram !== null);
  /** The debt that is being paid elsewhere: Telegram's form was opened for it, or where to pay was taken along. What is left is to say here that the money went. */
  const [sentFor, setSentFor] = useState<string | null>(null);
  const sent = iPay && sentFor === currency;
  const send = () => {
    if (!openInTelegram(gramLink(username!, gram!))) toast(t.settle.wallet.outside);
    setSentFor(currency);
  };
  // What the two owe each other in this currency once the coin has landed: what the page of the friend will say, a moment ahead. A long
  // name is its first word there: cut at the end of the line, it would be the words after it that are lost, who owes whom.
  const after = owed + (iPay ? amount : -amount);
  const outcome = amount === 0 ? null
    : after === 0 ? <><span>{t.settle.after.then}</span><b>{debts.length > 1 ? t.settle.after.squareIn(currency) : t.settle.after.square}</b></>
    : (
      <>
        <span>{(after > 0 ? (owed > 0 && after < owed ? t.settle.after.theyStill : t.settle.after.they) : owed < 0 && after > owed ? t.settle.after.iStill : t.settle.after.i)(tag(name, 12))}</span>
        <b data-copy={plainAmount(Math.abs(after), currency)}>{money(Math.abs(after), currency)}</b>
      </>
    );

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
        <Tap className="settle-edit" feel={null} aria-label={t.edit} aria-expanded={editing} onClick={() => setEditing((on) => !on)} data-copy={typed > 0 ? plainAmount(typed, pays) : undefined} />
        <TypedAmount parts={typedParts(text, pays, t.locale)} currency={pays} shaking={shaking} onCurrency={changes ? () => setChoosing(true) : undefined} />
      </div>
      <CoinTrack key={`${from}${currency}`} from={from} to={to} disabled={amount === 0} onPaid={pay} onDone={onDone}
        hint={!iPay ? t.settle.slideGot(name) : sent ? t.settle.wallet.slide : t.settle.slidePay(name)} />
      {/* The keys come when the sum is tapped, with what takes a digit back over them. Their last one puts them away again: what pays is the coin. */}
      {/* Under the coin, what a payment is: it counts at once and can be taken back. With the keys open their row says, in a few words,
          what a sum typed there leads to: who owes whom how much once it is paid. Two lines of small print did not fit there, and a sum
          that is more than the debt, or less, went unsaid. It is said as what will be, in the colour of a note: green with a tick it
          read as done, before anything was paid. Always in two lines, the words over the sum: as one sentence it took one line or two,
          as long as it was, and jumped from digit to digit. */}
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
                    <Tap className="settle-wallet settle-where" onClick={() => void copyText(where.text).then(() => { toast(t.copied(where.what)); setSentFor(currency); }, () => {})}>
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
                        <span className="row-note"><Said text={currency === GRAM ? money(gram, GRAM) : t.settle.wallet.atRate(money(gram, GRAM))} sums={[[gram, GRAM]]} /></span>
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
