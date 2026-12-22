import { type TransferQuote, convert, currencyFlag, formatMoney } from "@nonbank/core";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { money, percent } from "../lib/format.ts";
import { type Key, press, typedAmount, typedParts, typing } from "../lib/typed.ts";
import { haptic, openOutside } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Keypad, Segmented, Sheet, Tap, TypedAmount, useShake } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { CurrencySheet } from "./Currencies.tsx";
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
  // The debts as they were when the sheet opened: they are gone as soon as the coin lands.
  const [debts] = useState(() => byValue(state.debts.get(person) ?? {}, state));
  const [currency, setCurrency] = useState(debts[0]?.[0] ?? state.settings.currency);
  const owed = debts.find(([code]) => code === currency)?.[1] ?? 0;
  const [text, setText] = useState(() => typing(Math.abs(owed), currency));
  const [editing, setEditing] = useState(owed === 0);
  const [shaking, shake] = useShake();
  const [paidIn, setPaidIn] = useState<string | null>(null);

  const name = nameOf(state, person);
  // With nothing owed either side may be paying ahead.
  const [ahead, setAhead] = useState<"me" | "them">("me");
  const iPay = owed === 0 ? ahead === "me" : owed < 0;
  const [from, to] = iPay ? [state.me.id, person] : [person, state.me.id];
  const amount = typedAmount(text, currency);

  const choose = (code: string) => {
    setCurrency(code);
    setText(typing(Math.abs(debts.find(([c]) => c === code)?.[1] ?? 0), code));
  };
  const key = (k: Key) => {
    const next = press(text, k, currency);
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
      {debts.length === 0 && (
        <Segmented label={t.settle.title} value={ahead} onChange={setAhead}
          options={[{ value: "me", label: t.settle.iPay }, { value: "them", label: t.settle.theyPay(name) }]} />
      )}
      <Tap className="settle-amount" feel={null} aria-label={t.edit} onClick={() => setEditing((on) => !on)}>
        <TypedAmount parts={typedParts(text, currency, t.locale)} currency={currency} shaking={shaking} />
      </Tap>
      <CoinTrack key={`${from}${currency}`} from={from} to={to} disabled={amount === 0} onPaid={pay} onDone={onDone}
        hint={iPay ? t.settle.slidePay(name) : t.settle.slideGot(name)} />
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div key="keys" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }} style={{ overflow: "hidden" }}>
            <Keypad onKey={key} />
          </motion.div>
        )}
      </AnimatePresence>
      {iPay && amount > 0 && <OtherCurrency amount={amount} from={currency} to={paidIn} onChoose={setPaidIn} />}
      <p className="settle-note">{t.settle.note}</p>
    </div>
  );
}

/** Drag the coin across. Enter does the same for a keyboard. */
function CoinTrack({ from, to, disabled, hint, onPaid, onDone }: {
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
    haptic.success();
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

function Coin() {
  return (
    <svg viewBox="0 0 11 11" width="44" height="44" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#c9652b" d="M3 0h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1v-5h1v-2h2z" />
      <path fill="#ffb547" d="M3 1h5v1h1v1h1v5h-1v1h-1v1h-5v-1h-1v-1h-1v-5h1v-1h1z" />
      <path fill="#ffd98a" d="M3 1h4v1h-3v1h-1v1h-1v-2h1z" />
      <path fill="#c9652b" d="M4 4h1v1h-1zM6 4h1v1h-1zM5 6h1v1h-1z" />
    </svg>
  );
}

/** The same sum in the currency the other side wants, and what sending it costs. */
function OtherCurrency({ amount, from, to, onChoose }: { amount: number; from: string; to: string | null; onChoose: (currency: string) => void }) {
  const store = useStore();
  const rates = useApp((s) => s.rates);
  const [choosing, setChoosing] = useState(false);
  const [quote, setQuote] = useState<{ key: string; value: TransferQuote | null } | null>(null);
  const key = `${amount}${from}${to}`;
  useEffect(() => {
    if (!to || to === from) return;
    let current = true;
    // Typing changes the amount with every key: ask when it stops.
    const timer = setTimeout(() => {
      store.quote(amount, from, to).then((value) => current && setQuote({ key, value }), () => current && setQuote({ key, value: null }));
    }, 350);
    return () => { current = false; clearTimeout(timer); };
  }, [store, amount, from, to, key]);
  const converted = useMemo(() => (to ? convert(amount, from, to, rates) : null), [amount, from, to, rates]);
  const offers = quote?.key === key ? quote.value?.offers : undefined;

  return (
    <div className="other">
      <Tap className="other-choose" onClick={() => setChoosing(true)}>
        <Icon name="swap" size={20} />
        <span>{to ? `${currencyFlag(to)} ${to}` : t.settle.otherCurrency}</span>
        {converted !== null && <b>{t.approximately} {formatMoney(converted, to!, { locale: t.locale })}</b>}
        <Icon name="next" size={18} />
      </Tap>
      {offers && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="offers">
          {offers.length === 0 ? <p>{t.settle.noOffers}</p> : (
            <>
              <p>{t.settle.cheapest}</p>
              <ul className="list">
                {offers.slice(0, 3).map((offer) => (
                  <li key={offer.id}>
                    <a className="row" href={offer.url} target="_blank" rel="noopener" onClick={openOutside}>
                      <span className="row-text">
                        <span className="row-title">{offer.name}</span>
                        <span className="row-note">{t.settle.fee(percent(offer.feePercent / 100))}{offer.estimate && `, ${t.settle.estimate}`}</span>
                      </span>
                      <span className="row-right"><b className="money">{money(offer.received, to!)}</b></span>
                      <Icon name="next" size={18} />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="offers-by">{t.settle.by}</p>
            </>
          )}
        </motion.div>
      )}
      <CurrencySheet open={choosing} value={to} onClose={() => setChoosing(false)} onChoose={onChoose} />
    </div>
  );
}
