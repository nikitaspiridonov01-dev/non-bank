// The part of the app about the addresses the user watches. It comes in a
// file of its own, fetched when the user has such an address or opens the
// page of them (lib/chain.ts): the app starts without it.

export { Row, Screen } from "./Screen.tsx";
export { HomeWallets as Section } from "./Wallets.tsx";
export { watcherOf as watch } from "./watch.ts";
