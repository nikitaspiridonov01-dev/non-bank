// The networks the app can look an address up in, and the few tokens on
// each that it tells apart from the thousands anyone can make.

import type { Family } from "./address.ts";

export type Network = "ton" | "btc" | "ltc" | "tron" | "sol" | "eth" | "bnb" | "polygon" | "arbitrum" | "optimism" | "base" | "avalanche";

export interface NetworkInfo {
  id: Network;
  family: Family;
  name: string;
  /** Its own coin, under the code the app has for it, and how many decimals the network counts it with. */
  coin: string;
  decimals: number;
  /** For Ethereum and its kin: the number a network goes by, and the name of its public node. */
  chain?: number;
  node?: string;
  /**
   * Set where only what an address holds is read: nobody tells, without a
   * key, what happened at it. The index asked for Ethereum and its kin (see
   * sources.ts) says "chain not supported" of these, and the ones that
   * do serve them want an account. Solana's public nodes keep a few days.
   */
  holdsOnly?: true;
}

/** In the order they are shown in. A family's first network is the one its addresses are named after. */
export const NETWORKS: readonly NetworkInfo[] = [
  { id: "ton", family: "ton", name: "TON", coin: "GRAM", decimals: 9 },
  { id: "btc", family: "btc", name: "Bitcoin", coin: "BTC", decimals: 8 },
  { id: "eth", family: "evm", name: "Ethereum", coin: "ETH", decimals: 18, chain: 1, node: "ethereum-rpc" },
  { id: "tron", family: "tron", name: "TRON", coin: "TRX", decimals: 6 },
  { id: "sol", family: "sol", name: "Solana", coin: "SOL", decimals: 9, holdsOnly: true },
  { id: "ltc", family: "ltc", name: "Litecoin", coin: "LTC", decimals: 8 },
  { id: "bnb", family: "evm", name: "BNB Chain", coin: "BNB", decimals: 18, chain: 56, node: "bsc-rpc", holdsOnly: true },
  { id: "base", family: "evm", name: "Base", coin: "ETH", decimals: 18, chain: 8453, node: "base-rpc", holdsOnly: true },
  { id: "arbitrum", family: "evm", name: "Arbitrum", coin: "ETH", decimals: 18, chain: 42161, node: "arbitrum-one-rpc", holdsOnly: true },
  { id: "optimism", family: "evm", name: "Optimism", coin: "ETH", decimals: 18, chain: 10, node: "optimism-rpc", holdsOnly: true },
  { id: "polygon", family: "evm", name: "Polygon", coin: "POL", decimals: 18, chain: 137, node: "polygon-bor-rpc", holdsOnly: true },
  { id: "avalanche", family: "evm", name: "Avalanche", coin: "AVAX", decimals: 18, chain: 43114, node: "avalanche-c-chain-rpc" },
];

export const networkOf = (id: Network): NetworkInfo => NETWORKS.find((network) => network.id === id)!;

export const networksOf = (family: Family): NetworkInfo[] => NETWORKS.filter((network) => network.family === family);

type Token = readonly [code: string, decimals: number];

const DOLLARS: Token = ["USDT", 6];
const CIRCLE: Token = ["USDC", 6];
const DAI: Token = ["DAI", 18];

/**
 * A token is told by the address of its contract, written the way the
 * network's index writes it, and never by its name: anyone can make a
 * token called USDT, and many have. Each of these was asked of its own
 * contract for its name and decimals (see docs).
 */
export const TOKENS: Readonly<Record<Network, Readonly<Record<string, Token>>>> = {
  ton: {
    "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe": DOLLARS,
    "0:2f956143c461769579baef2e32cc2d7bc18283f40d20bb03e432cd603ac33ffc": ["NOT", 9],
    "0:ae3e6d351e576276e439e7168117fd64696fd6014cb90c77b2f2cbaacd4fcc00": ["MAJOR", 9],
  },
  btc: {},
  ltc: {},
  tron: { TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: DOLLARS },
  // Only the coin itself is asked about there, see sources.ts.
  sol: {},
  eth: {
    "0xdac17f958d2ee523a2206206994597c13d831ec7": DOLLARS,
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": CIRCLE,
    "0x6b175474e89094c44da98b954eedeac495271d0f": DAI,
    "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599": ["WBTC", 8],
    "0x514910771af9ca656af840dff83e8264ecf986ca": ["LINK", 18],
    "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984": ["UNI", 18],
    "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9": ["AAVE", 18],
    "0x95ad61b0a150d79219dcf64e1e6cc01f0b64c4ce": ["SHIB", 18],
    "0x6982508145454ce325ddbe47a25d4ec3d2311933": ["PEPE", 18],
    "0x4c9edd5852cd905f086c759e8383e09bff1e68b3": ["USDe", 18],
    "0x6c3ea9036406852006290770bedfcaba0e23a0e8": ["PYUSD", 6],
    "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c": ["EURC", 6],
  },
  bnb: {
    "0x55d398326f99059ff775485246999027b3197955": ["USDT", 18],
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": ["USDC", 18],
    "0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3": DAI,
  },
  polygon: {
    "0xc2132d05d31c914a87c6611c10748aeb04b58e8f": DOLLARS,
    "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": CIRCLE,
    "0x2791bca1f2de4661ed88a30c99a7a9449aa84174": CIRCLE,
    "0x8f3cf7ad23cd3cadbd9735aff958023239c6a063": DAI,
  },
  arbitrum: {
    "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9": DOLLARS,
    "0xaf88d065e77c8cc2239327c5edb3a432268e5831": CIRCLE,
    "0xff970a61a04b1ca14834a43f5de4533ebddb5cc8": CIRCLE,
    "0xda10009cbd5d07dd0cecc66161fc93d7c9000da1": DAI,
  },
  optimism: {
    "0x94b008aa00579c1307b0ef2c499ad98a8ce58e58": DOLLARS,
    "0x0b2c639c533813f4aa9d7837caf62653d097ff85": CIRCLE,
    "0x7f5c764cbc14f9669b88837ca1490cca17c31607": CIRCLE,
    "0xda10009cbd5d07dd0cecc66161fc93d7c9000da1": DAI,
  },
  base: {
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": CIRCLE,
    "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2": DOLLARS,
    "0x50c5725949a6f0c72e6c4a641f24049a917db0cb": DAI,
  },
  avalanche: {
    "0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7": DOLLARS,
    "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e": CIRCLE,
  },
};
