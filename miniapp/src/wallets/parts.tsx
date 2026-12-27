// What the screens about wallets share: the picture as a hook, the coin of
// a wallet, and the rows of wallets and of what happened at them.

import { type Minor, categoryOf, convert } from "@nonbank/core";
import { type Family, type Holding, type Shown, type Wallet, brief, effect, networkOf, networksOf } from "@nonbank/core/chains";
import { useSyncExternalStore } from "react";
import { useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { BOOK } from "../lib/coin-book.ts";
import { money, plainAmount } from "../lib/format.ts";
import { Money, Row } from "../ui/kit.tsx";
import { Drawn, Pic } from "../ui/Pic.tsx";
import { type Picture, type Seen, type Watcher, watcherOf } from "./watch.ts";
import { titleOf, w, whoOf } from "./words.ts";

export function useWatch(): { watcher: Watcher; picture: Picture } {
  const watcher = watcherOf(useStore());
  return { watcher, picture: useSyncExternalStore(watcher.subscribe, watcher.picture) };
}

/** The coin a network of that kind is known by. */
export const coinOf = (family: Family): string => networksOf(family)[0]!.coin;

export const walletName = ({ name, family }: Wallet): string => name || w.unnamed(family);

export function CoinTile({ code, size = 30 }: { code: string; size?: number }) {
  return <span className="tile coin-tile"><Drawn art={BOOK.art(code)} size={size} /></span>;
}

/** What a wallet holds comes to in the user's main money, and which coins have no rate to say. */
export function useWorth(holdings: readonly Holding[]): { sum: Minor; currency: string; missing: string[]; known: boolean } {
  const currency = useApp((state) => state.settings.currency);
  const rates = useApp((state) => state.rates);
  let sum = 0;
  let known = false;
  const missing: string[] = [];
  for (const { amount, currency: coin } of holdings) {
    const worth = convert(amount, coin, currency, rates);
    if (worth === null) {
      if (amount > 0 && !missing.includes(coin)) missing.push(coin);
    } else {
      sum += worth;
      known = true;
    }
  }
  return { sum, currency, missing, known };
}

/** The holdings that are worth showing: what there is some of, and the first coin even when there is none. */
export const held = (holdings: readonly Holding[]): Holding[] => holdings.filter(({ amount }, i) => amount > 0 || i === 0);

/**
 * What a wallet holds, in the small words under what it is worth. One coin
 * says how much of it there is. Of several only the one that comes to most
 * is named, with how many more there are: an amount next to that number was
 * taken for all of it, and "0 ETH +3" for nothing at all.
 */
function useCoins(holdings: readonly Holding[], known: boolean): { text: string; copy?: string } {
  const main = useApp((state) => state.settings.currency);
  const rates = useApp((state) => state.rates);
  const sums = new Map<string, Minor>();
  for (const { amount, currency } of held(holdings)) sums.set(currency, (sums.get(currency) ?? 0) + amount);
  const some = [...sums].filter(([, amount]) => amount > 0);
  const [first] = some.length > 0 ? some.sort((a, b) => (convert(b[1], b[0], main, rates) ?? -1) - (convert(a[1], a[0], main, rates) ?? -1)) : sums;
  if (!first) return { text: "" };
  // With no rate to turn it into money the amount itself stands over these words already.
  return some.length > 1 ? { text: `${first[0]} +${some.length - 1}` } : known ? { text: money(first[1], first[0]), copy: plainAmount(first[1], first[0]) } : { text: "" };
}

export function WalletRow({ seen, onClick }: { seen: Seen; onClick: () => void }) {
  const { wallet, holdings, at, busy, failed } = seen;
  const { sum, currency, known } = useWorth(holdings);
  const coins = useCoins(holdings, known);
  const first = held(holdings)[0];
  return (
    <Row
      className="wallet-row" left={<CoinTile code={coinOf(wallet.family)} />} title={walletName(wallet)}
      note={at === 0 ? (failed && !busy ? w.unreachable : w.looking) : brief(wallet)}
      right={at > 0 && first && (
        <>
          {known ? <Money amount={sum} currency={currency} /> : <Money amount={first.amount} currency={first.currency} />}
          <small className="note" data-copy={coins.copy}>{coins.text}</small>
        </>
      )}
      onClick={onClick}
    />
  );
}

/**
 * Something that happened at a wallet, as a row. In the list of everything
 * it looks like an expense of the user's own, with the coin it was in on
 * the corner of its picture. On the page of one wallet (`wallet`) it says
 * what it did to that wallet, in or out, counted or not.
 */
export function MoveRow({ shown, wallet, onClick }: { shown: Shown; wallet?: Wallet | undefined; onClick: () => void }) {
  const kind = useApp((state) => categoryOf(state.categories, shown.category));
  const main = useApp((state) => state.settings.currency);
  const rates = useApp((state) => state.rates);
  const { move } = shown;
  // On a wallet's own page, what went between the user's wallets has a direction: out of this one, or into it.
  // So has the change of a payment from another wallet of theirs, which is no payment here. Anything else is
  // what it is in their books: a payment costs what went to others, whatever came back to an address of theirs.
  const here = wallet ? effect(move, new Set([wallet.address])).net : 0;
  const inward = here > 0 && shown.net <= 0;
  const net = wallet && (shown.others.length === 0 || inward) ? here : shown.net;
  const worth = convert(Math.abs(net), move.currency, main, rates);
  const off = shown.kind === "skip" || inward;
  const title = inward ? w.between : titleOf(shown);
  // What doesn't count says why, unless its name has said so already.
  const why = !off ? "" : shown.why === "swap" ? w.swapped : shown.why === "own" || inward ? w.between : w.notCounted;
  // On the page of an address that is good on several networks, each transfer says which one it was on.
  const where = wallet && networksOf(wallet.family).length > 1 ? networkOf(move.network).name : "";
  const said = [where, why === title ? "" : why, whoOf(shown), move.pending ? w.pending : "", shown.note].filter(Boolean).join(" · ");
  return (
    <Row
      className={off ? "move-row off" : "move-row"}
      left={off ? <CoinTile code={move.currency} /> : (
        <span className="tile"><Pic emoji={kind.emoji} size={32} /><i className="tile-mark coin-mark" role="img" aria-label={BOOK.name(move.currency)}><Drawn art={BOOK.art(move.currency)} size={16} /></i></span>
      )}
      title={title} note={said}
      right={
        <>
          {wallet || off
            ? <Money amount={net} currency={move.currency} sign="always" className={net > 0 && !off ? "plus" : ""} />
            : <Money amount={Math.abs(net)} currency={move.currency} sign={net > 0 ? "always" : "auto"} className={net > 0 ? "plus" : ""} />}
          {worth !== null && worth > 0 && <small className="note" data-copy={plainAmount(worth, main)}>{money(worth, main)}</small>}
        </>
      }
      onClick={onClick}
    />
  );
}

/** How long ago something was, in a few words. */
export function ago(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return w.justNow;
  return minutes < 60 ? w.minutesAgo(minutes) : w.hoursAgo(Math.floor(minutes / 60));
}

/** The line under a total that leaves out coins nobody gives a rate for. */
export const missingNote = (codes: readonly string[]): string => t.notCounted(codes.join(", "));
