// What happened at an address on Base, Polygon, Solana and others, asked of
// Alchemy's index with the project's own key. What is asked, and what it
// means, is in packages/server/src/wallets.ts; here is only the way there.
//
// What it costs (alchemy.com/docs/reference/compute-unit-costs, as of
// December 2026): a list of transfers takes 120 units, so a look at one
// network, which is two lists, takes 240 of the 30 million a month that are
// free, and one at a list of Solana's transactions 100. The server stops at
// four thousand looks a day. No more than 300 units a second may be spent,
// counted over ten: whoever is told so asks once more a moment later.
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
const BUSY_MS = 1200;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `at`: where the index is, if not at Alchemy: "http://127.0.0.1:8083" for a test. */
export function indexOf(key: string, { at, wait = pause }: { at?: string | undefined; wait?: (ms: number) => Promise<void> } = {}): AskIndex {
  /** What went wrong, fit for a log: the index puts the key, or the number of the project it belongs to, into some of its words. */
  const clean = (text: string) => text.replaceAll(key, "***").replace(/apps\/[\w-]+/g, "apps/***").replace(/[A-Za-z0-9_-]{24,}/g, "***").slice(0, 200);
  return async (network, questions) => {
    const node = NODES[network];
    if (!node) throw new NotOpen("not among the nodes");
    const once = async () => {
      const answer = await fetch(at ? `${at}/${node}` : `https://${node}-mainnet.g.alchemy.com/v2`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(questions), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: answer.status, text: await answer.text() };
    };
    let { status, text } = await once();
    // Said of the whole, or of some of the questions.
    if (status === 429 || /"code":\s*429\b/.test(text.slice(0, 2000))) {
      await wait(BUSY_MS);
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
