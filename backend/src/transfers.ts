// What happened at an address on Base, Polygon, Solana and others, asked of
// Alchemy's index with the project's own key. What is asked, and what it
// means, is in packages/server/src/wallets.ts; here is only the way there.
//
// What it costs (alchemy.com/docs/reference/compute-unit-costs, as of
// December 2026): a list of transfers takes 120 units, so a look at one
// network, which is two lists, takes 240 of the 30 million a month that are
// free, and one at a list of Solana's transactions 100. The server stops at
// four thousand looks a day.
//
// What there is less of is speed (alchemy.com/docs/reference/throughput):
// 300 units a second, counted over the last ten. Two wallets that are used
// on eight networks each are more than that, looked at together for the
// first time. So the questions take turns here, and what doesn't fit waits
// for its own. Whoever is told all the same that it was too much, by another
// copy of this server perhaps, asks again a moment later.
//
// The key goes in a header, never in the address: addresses end up in logs.

import { type AskIndex, NotOpen } from "../../packages/server/src/index.ts";

/** What each network is called in the addresses of its nodes there. */
const NODES: Readonly<Partial<Record<Parameters<AskIndex>[0], string>>> = {
  bnb: "bnb", base: "base", arbitrum: "arb", optimism: "opt", polygon: "polygon", gnosis: "gnosis", unichain: "unichain", robinhood: "robinhood",
  sol: "solana",
};
/** The wallet's page waits for this along with everything else it asks: past that it is better off with the balance alone. */
const TIMEOUT_MS = 6000;
/** It gives up after twenty seconds. That leaves so many for all the waiting there is before the last answer. */
const PATIENCE_MS = 13_000;
/** So long after it was told that it was too much, the first time and the second, or up to twice as long: those that were told so together don't come back together. */
const BUSY_MS = [1200, 3000];

/** So much may be spent in so long. A little less than is said, and in a little longer: neither the clocks are the same there, nor is this the only copy of the server. */
const UNITS = 2700;
const SPAN_MS = 10_500;
/** What each question costs. One that isn't known here is taken for a dear one. */
const COSTS: Readonly<Record<string, number>> = { alchemy_getAssetTransfers: 120, getTransactionsForAddress: 100, eth_getBlockByNumber: 20 };
const DEAR = 500;
export const costOf = (questions: readonly { method?: string }[]): number => questions.reduce((all, { method }) => all + (COSTS[method ?? ""] ?? DEAR), 0);

/** What was spent of late, and what is about to be: when, and how much. It is everybody's, whoever asks. */
export const spent: { at: number; units: number }[] = [];
/**
 * Sets so many units aside for the first moment that has room for them, and
 * gives how long it is until then. Null if that is more than `most` ms:
 * then nothing is set aside.
 */
export function turnFor(units: number, most = Infinity): number | null {
  const now = Date.now();
  while (spent[0] && spent[0].at <= now - SPAN_MS) spent.shift();
  let at = now;
  let sum = units + spent.reduce((all, one) => all + one.units, 0);
  for (const one of spent) {
    if (sum <= UNITS) break;
    sum -= one.units;
    at = one.at + SPAN_MS;
  }
  if (at - now > most) return null;
  spent.push({ at, units });
  return at - now;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `at`: where the index is, if not at Alchemy: "http://127.0.0.1:8083" for a test, where nobody counts. */
export function indexOf(key: string, { at }: { at?: string | undefined } = {}): AskIndex {
  /** What went wrong, fit for a log: the index puts the key, or the number of the project it belongs to, into some of its words. */
  const clean = (text: string) => text.replaceAll(key, "***").replace(/apps\/[\w-]+/g, "apps/***").replace(/[A-Za-z0-9_-]{24,}/g, "***").slice(0, 200);
  return async (network, questions) => {
    const node = NODES[network];
    if (!node) throw new NotOpen("not among the nodes");
    const began = Date.now();
    const left = () => PATIENCE_MS - (Date.now() - began);
    const once = async () => {
      if (!at) {
        const turn = turnFor(costOf(questions), left());
        if (turn === null) throw new Error("there is no turn for it in time");
        if (turn > 0) await pause(turn);
      }
      const answer = await fetch(at ? `${at}/${node}` : `https://${node}-mainnet.g.alchemy.com/v2`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(questions), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: answer.status, text: await answer.text() };
    };
    let { status, text } = await once();
    for (const ms of BUSY_MS) {
      const rest = ms * (1 + Math.random());
      // Said of the whole, or of some of the questions.
      if ((status !== 429 && !/"code":\s*429\b/.test(text.slice(0, 2000))) || rest > left()) break;
      await pause(rest);
      ({ status, text } = await once());
    }
    if (status !== 200) {
      if (/is not enabled for this app/i.test(text)) throw new NotOpen(clean(text));
      throw new Error(`${status} ${clean(text)}`);
    }
    const said: unknown = JSON.parse(text);
    const parts = new Map((Array.isArray(said) ? said as { id?: unknown; result?: unknown; error?: unknown }[] : []).map((part) => [part.id, part]));
    return questions.map((_, i) => {
      const part = parts.get(i + 1);
      if (part?.result === undefined || part.result === null) throw new Error(`no answer: ${clean(JSON.stringify(part?.error ?? (Array.isArray(said) ? "one is missing" : said)))}`);
      return part.result;
    });
  };
}
