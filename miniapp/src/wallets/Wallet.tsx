import { convert } from "@nonbank/core";
import { type Holding, type Network, brief, networkOf, networksOf, shown as written, touches } from "@nonbank/core/chains";
import { useEffect, useMemo, useRef, useState } from "react";
import { explain, useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { BOOK } from "../lib/coin-book.ts";
import { day, money, plainAmount } from "../lib/format.ts";
import { byDay } from "../lib/near.ts";
import { Header, useNav } from "../nav.tsx";
import { copyText, haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Empty, IconButton, Money, Row, Section, Sheet, Tap, fit, typedInto } from "../ui/kit.tsx";
import { Long } from "../ui/Long.tsx";
import { hop } from "../ui/moves.ts";
import { Drawn } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { CoinTile, MoveRow, ago, coinOf, held, missingNote, useWatch, useWorth, walletName } from "./parts.tsx";
import { SEEN_MS } from "./watch.ts";
import { w } from "./words.ts";
import "./wallets.css";

/** As many transfers as an index gives at once (see `look` in the core): with fewer listed nobody wonders whether that is all. */
const FULL = 50;
/** The coins that float by the cat: the ones the wallet holds most of, on all its networks together. */
const AFLOAT = 3;

/** The time, told anew now and then: for what says how long ago something was. */
function useNow(every: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** One address: what it holds, what that is worth, and what happened at it. */
export function WalletScreen({ id }: { id: string }) {
  const nav = useNav();
  const { watcher, picture } = useWatch();
  const me = useApp((state) => state.me.id);
  const main = useApp((state) => state.settings.currency);
  const rates = useApp((state) => state.rates);
  const seen = picture.wallets.find(({ wallet }) => wallet.id === id);
  const worth = useWorth(seen?.holdings ?? []);
  const now = useNow(30_000);
  const [renaming, setRenaming] = useState(false);
  const [stopping, setStopping] = useState(false);
  const cat = useRef<HTMLSpanElement>(null);
  const address = seen?.wallet.address;
  const days = useMemo(() => {
    const here = address === undefined ? [] : picture.moves.filter(({ move }) => touches(move, address));
    return byDay(here.map((shown) => ({ id: shown.move.id, shown })), ({ shown }) => shown.move.time);
  }, [picture.moves, address]);
  // Looked at, it is asked about again unless that was done a moment ago.
  useEffect(() => { void watcher.refresh(SEEN_MS, id); }, [watcher, id]);

  if (!seen) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-gone" size={80} asleep />} title={w.walletGone} note={w.walletGoneNote} />
      </div>
    );
  }
  const { wallet, holdings, silent, unread, at, busy, failed, earlier, cut, most } = seen;
  const name = walletName(wallet);
  const coin = coinOf(wallet.family);
  const some = held(holdings);
  const first = some[0];
  const total = worth.known ? money(worth.sum, worth.currency) : first ? money(first.amount, first.currency) : "";
  // By what each is worth; what has no rate comes after what has.
  const value = (amount: number, currency: string) => convert(amount, currency, main, rates) ?? -1;
  const sums = new Map<string, number>();
  for (const { amount, currency } of some) if (amount > 0) sums.set(currency, (sums.get(currency) ?? 0) + amount);
  const afloat = [...sums].sort(([one, a], [other, b]) => value(b, other) - value(a, one)).slice(0, AFLOAT).map(([currency]) => currency);
  const moves = days.reduce((sum, { items }) => sum + items.length, 0);
  // One address on several networks has what it holds on each under the network's name.
  const several = networksOf(wallet.family).length > 1;
  const places = new Map<Network, Holding[]>();
  for (const holding of some) places.set(holding.network, [...(places.get(holding.network) ?? []), holding]);
  const names = (networks: readonly Network[]) => networks.map((network) => networkOf(network).name).join(", ");
  // The networks whose index didn't answer this time, and those the address was used on where there is nobody to ask what happened.
  const plain = [...new Set(holdings.map(({ network }) => network))].filter((network) => unread.includes(network));

  const copy = async () => {
    await copyText(written(wallet));
    haptic.success("tick");
    toast(t.copied(w.addressCopied));
  };
  const stop = async () => {
    haptic.warning("drop");
    nav.close();
    try {
      const undo = await watcher.remove(id);
      toast(w.stopped, { label: t.undo, run: () => void undo() });
    } catch (error) {
      toast(explain(error));
    }
  };

  return (
    <div className="layer wallet">
      <div className="scroll">
        <div className="hero">
          <Sky />
          <Header plain>
            <IconButton icon="edit" label={w.rename} onClick={() => setRenaming(true)} />
            <IconButton icon="trash" label={w.stop} onClick={() => setStopping(true)} />
          </Header>
          {/* As on the card of an expense: its picture, what it is called, and under that a line of its own, here the address. */}
          <div className="split-head">
            <span className="split-emoji"><Drawn art={BOOK.art(coin)} size={44} /></span>
            <div>
              <h1>{name}</h1>
              <p className="split-when">
                <Tap className="wallet-copy" aria-label={`${w.copyAddress}: ${brief(wallet)}`} onClick={() => void copy()}><span>{brief(wallet)}</span><Icon name="link" size={14} /></Tap>
              </p>
            </div>
          </div>
          {at > 0 ? (
            <>
              <p className="card-amount" style={{ fontSize: fit(total, 48) }}>
                {worth.known ? <Money amount={worth.sum} currency={worth.currency} /> : first && <Money amount={first.amount} currency={first.currency} />}
              </p>
              <p className="wallet-worth">{worth.known ? [w.atRate, worth.missing.length > 0 ? missingNote(worth.missing) : ""].filter(Boolean).join(" · ") : "\u00a0"}</p>
            </>
          ) : (
            <>
              <p className="card-amount wallet-wait">{failed && !busy ? w.unreachable : w.looking}</p>
              <p className="wallet-worth">{failed && !busy ? w.unreachableNote : "\u00a0"}</p>
            </>
          )}
          {/* The user's cat with what the wallet holds afloat next to it. */}
          <div className="wallet-scene">
            <button type="button" className="wallet-cat" aria-label={t.you} onClick={() => { haptic.tap(); hop(cat.current, 40, 460); }}>
              <span ref={cat}><Cat id={me} size={70} asleep={at === 0} /></span>
            </button>
            <span className="wallet-afloat" aria-hidden="true">
              {(afloat.length > 0 ? afloat : [coin]).map((code, i) => (
                <i key={code} className={afloat.length === 0 ? "none" : ""} style={{ "--n": i } as React.CSSProperties}><Drawn art={BOOK.art(code)} size={i === 0 ? 44 : 33} /></i>
              ))}
            </span>
          </div>
          <span className="hero-ground" />
        </div>

        <div className="split-page">
          {at > 0 && (
            <Section title={w.holds}>
              {[...places].map(([network, held]) => (
                <div key={network} className="wallet-place">
                  {several && <h3>{networkOf(network).name}</h3>}
                  <div className="list">
                    {held.map(({ currency, amount }) => {
                      const inMain = convert(amount, currency, main, rates);
                      return (
                        <Row key={currency} className="holding" left={<CoinTile code={currency} />} title={BOOK.name(currency)} note={currency}
                          right={<><Money amount={amount} currency={currency} />{inMain !== null && amount > 0 && <small className="note" data-copy={plainAmount(inMain, main)}>{money(inMain, main)}</small>}</>} />
                      );
                    })}
                  </div>
                </div>
              ))}
              {silent.length > 0 && <p className="wallet-says">{several ? w.silent(names(silent)) : w.silentOne}</p>}
              {plain.length > 0 && <p className="wallet-says">{w.holdsOnly(names(plain))}</p>}
              <p className="wallet-says wallet-fresh">
                <span>{failed && !busy ? w.stale : w.refreshed(ago(at, now))}</span>
                <Tap className="link" disabled={busy} aria-busy={busy} onClick={() => void watcher.refresh(0, id)}>{busy ? w.looking : w.refresh}</Tap>
              </p>
            </Section>
          )}
          {at === 0 && failed && !busy && (
            <div className="footer"><Button kind="quiet" onClick={() => void watcher.refresh(0, id)}>{w.refresh}</Button></div>
          )}

          {/* With none to list where a network told nothing of what happened, or is never asked, "none" would be a guess: what is said above is all there is to say. */}
          {at > 0 && (moves > 0 || (silent.length === 0 && plain.length === 0)) && (
            <Section title={w.transfers}>
              {moves === 0 ? <p className="home-none">{earlier === "reading" ? w.earlierComing : w.noTransfers}</p> : (
                <Long groups={days} head={({ date }) => day(date)}>
                  {({ shown }) => <MoveRow shown={shown} wallet={wallet} onClick={() => nav.open({ name: "wallets", move: shown.move.id })} />}
                </Long>
              )}
              {/* An index gives its latest at once; what came before is read on by itself, and the end of the list says how far that has got. */}
              {moves > 0 && earlier === "reading" && <p className="wallet-says wallet-earlier" role="status">{w.earlierComing}</p>}
              {earlier === "late" && (
                <p className="wallet-says wallet-fresh">
                  <span>{w.earlierLate}</span>
                  <Tap className="link" onClick={() => watcher.resume(id)}>{w.earlierRetry}</Tap>
                </p>
              )}
              {earlier === "short" && <p className="wallet-says">{several ? w.earlierShort(names(cut)) : w.earlierShortOne}</p>}
              {earlier === "most" && <p className="wallet-says">{w.latestMany(most)}</p>}
              {earlier === "whole" && moves >= FULL && silent.length === 0 && unread.length === 0 && <p className="wallet-says wallet-whole">{w.wholeHistory}</p>}
            </Section>
          )}
        </div>
      </div>

      <Sheet open={renaming} onClose={() => setRenaming(false)} title={w.rename} typed>
        <RenameForm name={wallet.name} hint={w.unnamed(wallet.family)} onSave={(text) => { setRenaming(false); void watcher.rename(id, text).catch((error: unknown) => toast(explain(error))); }} />
      </Sheet>
      <Confirm open={stopping} title={w.stopAsk} note={w.stopNote} yes={w.stop} onYes={() => void stop()} onClose={() => setStopping(false)} />
    </div>
  );
}

function RenameForm({ name, hint, onSave }: { name: string; hint: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name);
  return (
    <form className="settings-sheet name-form" onSubmit={(event) => { event.preventDefault(); onSave(text); }}>
      <input id="wallet-rename" value={text} maxLength={32} placeholder={hint} aria-label={w.renameHint} ref={typedInto} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
        onChange={(event) => setText(event.target.value)} />
      <Button submit>{t.save}</Button>
    </form>
  );
}
