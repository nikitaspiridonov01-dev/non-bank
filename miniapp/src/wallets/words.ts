// What the part about wallets says, in English. It is here and not with
// the other texts (i18n/en.ts) because those are fetched with the app's
// first script, and this part comes later. Another language has these in
// its own file, with the rest of what it says (i18n/ru.ts).

import { type Family, type Network, type Shown, brief, networkOf, networksOf } from "@nonbank/core/chains";
import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const many = (n: number, one: string, other: string) => (n === 1 ? one : other).replace("#", String(n));

const EVM = networksOf("evm");

const FAMILY: Readonly<Record<Family, string>> = { ton: "TON", btc: "Bitcoin", ltc: "Litecoin", tron: "TRON", evm: "Ethereum", sol: "Solana" };

const en = {
  title: "Wallets",
  add: "Add an address",
  manage: "Manage",
  all: (n: number) => `All ${n}`,

  emptyTitle: "Watch a wallet",
  emptyNote: "Paste a public address. Its balance shows here, and its transfers join your spending.",
  /** Under the list, and under an empty one: what this is and isn't. */
  onlyLooks: "Only looking: an address can’t move anything. Balances and transfers come from the public indexes of each network.",
  total: (n: number) => many(n, "in # wallet, at the market rate", "in # wallets, at the market rate"),
  atRate: "at the market rate",
  atTodaysRate: (sum: string) => `${sum} at today’s rate`,

  // Adding one
  address: "Address",
  addressHint: "Paste an address",
  name: "Name",
  unknown: "This doesn’t look like an address of a network we can read yet.",
  watched: "You watch this one already.",
  open: "Open",
  samples: "Try one",
  family: FAMILY,
  /**
   * What to expect of an address of each kind, said before it is added: in two lines at most on a phone of the usual width.
   * The room under the address is kept for that much, and what is longer would move the sheet as the address is pasted.
   */
  about: {
    ton: "Gram and the tokens we know: USDT, NOT, MAJOR.",
    btc: "Only this address. A wallet app may use a new one for every payment.",
    ltc: "Only this address. A wallet app may use a new one for every payment.",
    tron: "TRX and USDT.",
    evm: `${EVM.slice(0, 2).map(({ name }) => name).join(", ")} and ${EVM.length - 2} more: their coins, USDT, USDC and a few others.`,
    sol: "SOL and the tokens we know: USDC, USDT, JUP, BONK and others.",
  } satisfies Record<Family, string>,
  unnamed: (family: Family) => `${FAMILY[family]} wallet`,

  // One wallet
  looking: "Looking it up…",
  unreachable: "No answer from the network’s index",
  unreachableNote: "It may be busy, or there is no connection. Nothing is lost: it is asked again.",
  stale: "Couldn’t refresh just now. This is what was seen last.",
  holds: "Holds",
  transfers: "Transfers",
  noTransfers: "No transfers here yet.",
  /** Under the list, while what happened before the latest is being read, and when it can't be just now. */
  earlierComing: "Fetching earlier transfers…",
  earlierLate: "Earlier transfers haven’t come through yet.",
  earlierRetry: "Try again",
  /** An index that doesn't tell what came before; and a device with room for only so many. */
  earlierShort: (names: string) => `${names}: earlier transfers can’t be read.`,
  earlierShortOne: "Earlier transfers can’t be read.",
  latestMany: (n: number) => `The latest ${n.toLocaleString("en")} transfers are shown.`,
  wholeHistory: "That’s the whole history of this address.",
  silent: (names: string) => `${names}: the latest transfers couldn’t be fetched just now.`,
  silentOne: "The latest transfers couldn’t be fetched just now.",
  /** Networks of an address where nobody tells what happened: said once, in place of a list that would never come. */
  holdsOnly: (names: string) => `${names}: only the balance is read for now, transfers aren’t.`,
  refreshed: (ago: string) => `Updated ${ago}`,
  justNow: "just now",
  minutesAgo: (n: number) => many(n, "# min ago", "# min ago"),
  hoursAgo: (n: number) => many(n, "# h ago", "# h ago"),
  refresh: "Refresh",
  rename: "Rename",
  renameHint: "What you call it",
  stop: "Stop watching",
  stopped: "Stopped watching it",
  stopAsk: "Stop watching this address?",
  stopNote: "Its transfers leave your spending. Nothing happens to the wallet itself, and you can add it again.",
  copyAddress: "Copy the address",
  addressCopied: "the address",

  // A transfer
  to: (who: string) => `To ${who}`,
  from: (who: string) => `From ${who}`,
  transfer: "Transfer",
  between: "Between your wallets",
  swapped: "Exchange",
  notCounted: "Not counted",
  pending: "Not confirmed yet",
  yours: "yours",
  whoTitle: "Who is this?",
  whoAsk: (address: string) => `Who is ${address}?`,
  whoNote: "Say it once: every transfer with this address will know.",
  whoName: "A shop, a person, an exchange",
  whoCall: "Call it that",
  whoForget: "Forget who it is",
  /** The same where the address was said to be the user's own. */
  whoNotMine: "It isn’t my address",
  whoMine: "It’s my own address",
  whoMineNote: "Transfers between your own addresses aren’t spending.",
  several: (n: number) => many(n, "and # more address", "and # more addresses"),
  counts: { expense: "Count as an expense", income: "Count as income" },
  countsNote: { own: "Between your own addresses, so it isn’t counted.", swap: "One coin for another, so it isn’t counted." },
  /** Under the same switch: what it is switched for. Every transfer that comes from the address, or every one that goes to it. */
  countsAll: { in: "The same for every transfer from this address.", out: "The same for every transfer to this address." },
  /** Said once it is switched, when there are others it was switched for along with this one. */
  countsAlike: (n: number) => many(n, "The same for # more transfer", "The same for # more transfers"),
  category: "Category",
  titleAndNote: "Title and note",
  titleHint: "What was it?",
  noteHint: "A note for yourself",
  details: "Details",
  network: "Network",
  fee: "Network fee",
  feeTheirs: "paid by the sender",
  comment: "Comment",
  hash: "Transaction",
  hashCopied: "the transaction’s hash",
  received: "Received by",
  changeHint: "If one of them is your wallet’s own, for the change, tap it and say so: then only what left the wallet counts.",
  sent: "Sent by",
  gone: "This transfer isn’t here any more",
  goneNote: "Its wallet is no longer watched, or the network dropped it.",
  walletGone: "This wallet isn’t watched any more",
  walletGoneNote: "It was removed, on this device or another one.",
} as const;

export type WalletWords = Loose<typeof en>;

/** In the language in use. */
export let w: WalletWords = partWords("wallets") ?? en;
onLanguage(() => { w = partWords("wallets") ?? en; });

/** An address written short, the way its network writes it. */
export const short = (network: Network, address: string): string => brief({ family: networkOf(network).family, address });

/** What a move is called in a list: what it was for, where anything says, or else who it was with. */
export function titleOf({ title, name, who, net, move, why }: Shown): string {
  if (title) return title;
  if (why === "own") return w.between;
  if (why === "swap") return w.swapped;
  if (!who) return w.transfer;
  const other = name ?? short(move.network, who);
  return net < 0 ? w.to(other) : w.from(other);
}

/** Who a move was with, for the line under its name, where the name itself doesn't say. */
export function whoOf({ title, name, net, why }: Shown): string {
  if (!name || (!title && !why)) return "";
  // An exchange goes both ways.
  return why ? name : net < 0 ? w.to(name) : w.from(name);
}
