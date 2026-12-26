// The way to the part about wallets (wallets/), which the app starts
// without. Whoever watches an address has it fetched as the app opens; for
// everyone else it comes when they open the page of wallets.

import { useMemo, useSyncExternalStore } from "react";
import { useApp, useStore } from "../data/view.ts";
import type { Entry, Item } from "./feed.ts";
import { later, usePart } from "./later.ts";

export const walletsPart = later(() => import("../wallets/index.ts"));

const NONE: { entries: Entry[]; items: Item[] } = { entries: [], items: [] };
const never = () => () => {};
const none = () => NONE;

/**
 * The part once it is here, and what of the wallets belongs among everything
 * that happened. Nothing for someone who watches no address; `count` is how
 * many they watch, known before the part is here.
 */
export function useWallets() {
  const store = useStore();
  const count = useApp((state) => state.wallets);
  const { here: part, failed } = usePart(walletsPart, count > 0);
  const watch = useMemo(() => part?.watch(store) ?? null, [part, store]);
  // Its file couldn't be fetched: no place is kept for what isn't coming.
  return { part, count: failed ? 0 : count, feed: useSyncExternalStore(watch?.subscribe ?? never, watch?.feed ?? none) };
}
