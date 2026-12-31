// Which networks the key for transfers opens, and in which words the index
// tells of them: asked of the index itself, about an address everyone knows.
// For after a network was switched on or off for the key, and for when
// transfers stop coming:
//
//   ALCHEMY_KEY=… node scripts/transfers.mjs
//
// or in GitHub: Actions → miniapp → Run workflow → "transfers". It prints
// how many transfers came and what is said of each, never the key. It runs
// the server's own code as it is, so Node has to be 22.18 or later.
//
// It asks no faster than the server does, and so takes about a minute: once
// it didn't, and the owner of the key had a letter about it.

import { TOKEN_PROGRAM, tokenAccount } from "../../packages/core/src/chains/index.ts";
import { movesSolana } from "../../packages/server/src/solana.ts";
import { movesTold, pageSolana, questionsAbout } from "../../packages/server/src/wallets.ts";
import { costOf, turnFor } from "../src/transfers.ts";

const key = (process.env.ALCHEMY_KEY ?? "").trim();
if (!key) throw new Error("ALCHEMY_KEY is not set");
/** Whatever is printed goes through this. The index puts the key, or the number of the app it belongs to, into some of its words. */
const clean = (text) => String(text).replaceAll(key, "***").replace(/apps\/[\w-]+/g, "apps/***").replace(/[A-Za-z0-9_-]{24,}/g, "***").slice(0, 400);

/** Has been used on every one of these networks, and is known to belong to a founder of Ethereum. */
const KNOWN = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
/** As each is called by the node of the network, and by the index of all of them where it is called otherwise. With it, a token to ask for by its contract. */
const NETWORKS = [
  ["eth", "eth", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
  ["base", "base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
  ["arb", "arb", "0xaf88d065e77c8cc2239327c5edb3a432268e5831"],
  ["opt", "opt", "0x0b2c639c533813f4aa9d7837caf62653d097ff85"],
  ["polygon", "matic", "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"],
  ["bnb", "bnb", "0x55d398326f99059ff775485246999027b3197955"],
  ["avax", "avax", "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e"],
  ["gnosis", "gnosis", "0xddafbb505ad214d7b80b1f830fccc89b60fb7a83"],
  ["unichain", "unichain", "0x078d782b760474a361dda0af3839290b0ef57ad6"],
  ["robinhood", "robinhood", "0x5fc5360d0400a0fd4f2af552add042d716f1d168"],
  ["plasma", "plasma", "0xb8ce59fc3717ada4c02eadf9682a9e934f625ebb"],
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What is asked of the index of all networks has no name to know its cost by, and is taken for a dear one. */
async function ask(url, body, headers = {}) {
  await pause(turnFor(costOf(Array.isArray(body) ? body : [body])));
  const began = Date.now();
  try {
    const answer = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    });
    const text = await answer.text();
    let said;
    try { said = JSON.parse(text); } catch { said = text; }
    return { status: answer.status, said, bytes: text.length, ms: Date.now() - began };
  } catch (error) {
    return { status: 0, said: String(error?.cause?.code ?? error?.name ?? "no answer"), bytes: 0, ms: Date.now() - began };
  }
}

/** The names of the fields, as deep as they go, with what kind of thing is in each: the shape of an answer without what it says. */
function shape(value, depth = 0) {
  if (Array.isArray(value)) return value.length === 0 ? "[]" : `[${shape(value[0], depth + 1)}] x${value.length}`;
  if (value === null || typeof value !== "object") return value === null ? "null" : typeof value;
  return depth > 4 ? "{…}" : `{ ${Object.entries(value).map(([name, one]) => `${name}: ${shape(one, depth + 1)}`).join(", ")} }`;
}

/** What came, in a few words. `at`: where a transfer has its time. */
const told = (transfers, at) => {
  const kinds = {};
  for (const { category } of transfers) kinds[category] = (kinds[category] ?? 0) + 1;
  const times = transfers.map(at).filter(Boolean);
  return `${transfers.length} (${Object.entries(kinds).map(([kind, n]) => `${kind} ${n}`).join(", ") || "none"}; with a time ${times.length}${times.length ? `, from ${times.at(-1)} to ${times[0]}` : ""})`;
};

const transfers = (more) => ({
  jsonrpc: "2.0", id: 1, method: "alchemy_getAssetTransfers",
  params: [{ fromBlock: "0x0", toBlock: "latest", category: ["external", "erc20"], withMetadata: true, excludeZeroValue: true, order: "desc", maxCount: "0x32", ...more }],
});
const bearer = { authorization: `Bearer ${key}` };
const DATA = "https://api.g.alchemy.com/data/v1";

let shown = 0;
for (const [node, index, token] of NETWORKS) {
  console.log(`\n${node}`);
  // The node of the network: what came to the address and what left it, in one question of two parts, with the key in a header.
  const contractAddresses = [token];
  const both = await ask(`https://${node}-mainnet.g.alchemy.com/v2`, [
    transfers({ toAddress: KNOWN, contractAddresses }), { ...transfers({ fromAddress: KNOWN, contractAddresses }), id: 2 },
  ], bearer);
  const parts = Array.isArray(both.said) ? both.said : [both.said];
  const said = parts.map((part) => (part?.result?.transfers ? told(part.result.transfers, (one) => one.metadata?.blockTimestamp) : clean(JSON.stringify(part?.error ?? part))));
  console.log(`  node: ${both.status}, ${both.bytes} bytes, ${both.ms} ms | came: ${said[0]} | left: ${said[1] ?? "-"}`);
  const inner = await ask(`https://${node}-mainnet.g.alchemy.com/v2`, transfers({ toAddress: KNOWN, category: ["internal"] }), bearer);
  console.log(`  inside contracts: ${inner.said?.result?.transfers ? told(inner.said.result.transfers, (one) => one.metadata?.blockTimestamp) : clean(JSON.stringify(inner.said?.error ?? inner.said))}`);
  // The index of all of them: both ways at once.
  const all = await ask(`${DATA}/${key}/transfers/by-address`, {
    address: KNOWN, networks: [`${index}-mainnet`], category: ["external", "erc20"], contractAddresses, order: "desc", maxCount: 50,
  });
  console.log(`  index: ${all.status}, ${all.bytes} bytes, ${all.ms} ms | ${Array.isArray(all.said?.transfers) ? told(all.said.transfers, (one) => one.blockTimestamp) : ""}${all.said?.error ? ` ${clean(JSON.stringify(all.said.error))}` : ""}${typeof all.said === "string" ? clean(all.said) : ""}`);
  const one = parts[0]?.result?.transfers?.find((transfer) => transfer.category === "erc20");
  if (one && shown < 2) {
    shown += 1;
    console.log(`  one of the node's: ${clean(shape(one))}; its id: ${clean(String(one.uniqueId).replace(/^0x[0-9a-f]+/, "<hash>"))}`);
    if (all.said?.transfers?.[0]) console.log(`  one of the index's: ${clean(shape(all.said.transfers[0]))}; its id: ${clean(String(all.said.transfers[0].uniqueId).replace(/^0x[0-9a-f]+/, "<hash>"))}`);
  }
}

console.log("\nthe index with the key in a header, and five networks at once");
const five = await ask(`${DATA}/transfers/by-address`, {
  address: KNOWN, networks: ["base-mainnet", "arb-mainnet", "opt-mainnet", "matic-mainnet", "bnb-mainnet"], category: ["external", "erc20"], order: "desc", maxCount: 50,
}, bearer);
const networks = {};
for (const { network } of five.said?.transfers ?? []) networks[network] = (networks[network] ?? 0) + 1;
console.log(`  ${five.status}, ${five.bytes} bytes, ${five.ms} ms | ${JSON.stringify(networks)} ${five.said?.error ? clean(JSON.stringify(five.said.error)) : ""}${typeof five.said === "string" ? clean(five.said) : ""}`);

// A transaction can fail and still stand in a block with the coin it was to bring: is that a transfer to the index? Asked about one
// that the node's own receipts say has failed, in the very block it is in.
console.log("\na transaction that failed, on Base");
const open = (body) => ask("https://base-mainnet.g.alchemy.com/v2", body, bearer);
const last = Number((await open({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] })).said?.result ?? 0);
let lost = null;
for (let back = 60; last > 0 && back < 90 && !lost; back += 1) {
  const block = `0x${(last - back).toString(16)}`;
  const { said } = await open([
    { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: [block, true] }, { jsonrpc: "2.0", id: 2, method: "eth_getBlockReceipts", params: [block] },
  ]);
  const part = (id) => (Array.isArray(said) ? said : []).find((one) => one.id === id)?.result;
  const failed = new Set((part(2) ?? []).filter(({ status }) => status === "0x0").map(({ transactionHash }) => transactionHash));
  const tx = part(1)?.transactions?.find(({ hash, value }) => failed.has(hash) && BigInt(value) > 0n);
  if (tx) lost = { block, hash: tx.hash, from: tx.from, value: tx.value };
}
if (lost) {
  const { said, status } = await ask("https://base-mainnet.g.alchemy.com/v2", transfers({ fromAddress: lost.from, category: ["external"], fromBlock: lost.block, toBlock: lost.block }), bearer);
  const there = said?.result?.transfers;
  console.log(`  ${status} | ${there ? `${there.length} transfers of its sender in that block; it is ${there.some(({ hash }) => hash === lost.hash) ? "" : "not "}among them` : clean(JSON.stringify(said?.error ?? said))}`);
} else console.log(`  none found in thirty blocks before ${last}`);

// Where a transfer comes without its time, blocks tell it: one of Unichain comes every second.
console.log("\nthe clock of Unichain");
const beat = await ask("https://unichain-mainnet.g.alchemy.com/v2", [
  { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", false] }, { ...transfers({ toAddress: KNOWN, maxCount: "0x1" }), id: 2 },
], bearer);
const [now, one] = [1, 2].map((id) => (Array.isArray(beat.said) ? beat.said : []).find((part) => part.id === id)?.result);
console.log(`  ${beat.status} | the first block at ${Number(now?.timestamp) - Number(now?.number)}, the last one ${Math.round(Date.now() / 1000) - Number(now?.timestamp)} s ago; the latest transfer in block ${Number(one?.transfers?.[0]?.blockNum)}`);

// Solana's node speaks otherwise: what happened at an account comes whole, with all that anybody held in each transaction. It is asked
// for here with the server's own question, and read by the server's own code: how many transfers it finds, of what, and how long that takes.
console.log("\nSolana");
const NODE = "https://solana-mainnet.g.alchemy.com/v2";
const solana = async (body) => {
  // The key has only so many units a second, and what was asked above has used them up for a while.
  for (let time = 0; ; time += 1) {
    const answer = await ask(NODE, body, bearer);
    const error = answer.said?.[0]?.error ?? answer.said?.error;
    if (time === 3 || (answer.status !== 429 && error?.code !== 429)) return answer;
    await pause(4000);
  }
};
const refused = ({ said }) => clean(JSON.stringify(said?.[0]?.error ?? said?.error ?? said));
/** A founder's of the network, and where it keeps its dollars: worked out as the app does it. */
const FOUNDER = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";
const DOLLARS = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const purse = tokenAccount(FOUNDER, DOLLARS, TOKEN_PROGRAM);
const count = (moves, by) => moves.reduce((sums, move) => ({ ...sums, [by(move)]: (sums[by(move)] ?? 0) + 1 }), {});
const kept = await solana({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [FOUNDER, { mint: DOLLARS }, { encoding: "jsonParsed" }] });
console.log(`  its dollars: ${kept.said?.result ? (kept.said.result.value ?? []).some(({ pubkey }) => pubkey === purse) ? "are where they were worked out to be" : "aren't there" : refused(kept)}`);
for (const [what, at] of [["the wallet itself", FOUNDER], ["where its dollars are", purse], ["a wallet nobody used", "8hqQd2eXvUd2sLTYyGLTjGJzXfYGqSmjGwvWnaWZ1111"]]) {
  const answer = await solana(questionsAbout("sol", at));
  const list = answer.said?.[0]?.result?.data;
  if (!list) { console.log(`  ${what}: ${answer.status}, ${refused(answer)}`); continue; }
  const text = JSON.stringify(answer.said);
  const began = performance.now();
  const moves = movesSolana(at === purse ? FOUNDER : at, at, JSON.parse(text)[0].result.data);
  const took = performance.now() - began;
  const sums = [["ways", (move) => (move.swap ? "traded" : move.from.some(({ address }) => address === FOUNDER) ? "left" : "came")], ["coins", (move) => move.currency]].map(([name, by]) => `${name} ${JSON.stringify(count(moves, by))}`);
  console.log(`  ${what}: ${answer.status}, ${list.length} transactions, ${answer.bytes} bytes, ${answer.ms} ms; ${moves.length} transfers in ${took.toFixed(1)} ms, ${sums.join(", ")}, with a comment ${moves.filter(({ comment }) => comment).length}, with a cost ${moves.filter(({ fee }) => fee).length}`);
}
const several = await Promise.all([FOUNDER, purse, FOUNDER, purse].map((at) => ask(NODE, questionsAbout("sol", at), bearer)));
console.log(`  four at once, as a phone asks: ${several.map((answer) => `${answer.status} ${answer.said?.[0]?.result?.data?.length ?? refused(answer)} (${answer.ms} ms)`).join(" | ")}`);

// What came before the latest is asked for from the place the page before ended at: a block where transfers come by blocks, and on
// Solana whatever the index names. Does the index take that place the way the server does? Nothing later may come back, and what
// stands at the place itself has to come again: some of it may have been past the cut.
console.log("\nwhat came before the latest");
const base = async (before) => {
  const answer = await ask("https://base-mainnet.g.alchemy.com/v2", questionsAbout("base", KNOWN, before), bearer);
  const parts = (Array.isArray(answer.said) ? [...answer.said] : []).sort((a, b) => a.id - b.id).map((part) => part?.result);
  const blocks = parts.slice(0, 2).flatMap((part) => (part?.transfers ?? []).map(({ blockNum }) => Number(blockNum)));
  let page = null;
  let failed = "";
  try { page = movesTold("base", parts, before); } catch (error) { failed = `${error?.constructor?.name}: ${clean(error?.message ?? "")}`; }
  return { answer, blocks, page, failed };
};
const where = (reach) => (reach ? `then from block ${Number(reach.from)}, ${new Date(reach.since * 1000).toISOString().slice(0, 10)}` : "then no more");
const latest = await base();
console.log(`  Base, the latest: ${latest.answer.status}, ${latest.blocks.length} rows, ${latest.page ? `${latest.page.moves.length} transfers, ${where(latest.page.reach)}` : `not read (${latest.failed || refused(latest.answer)})`}`);
if (latest.page?.reach) {
  const from = latest.page.reach.from;
  const earlier = await base(from);
  const told = new Set(latest.page.moves.map(({ id }) => id));
  const span = earlier.blocks.length ? `in blocks ${Math.min(...earlier.blocks)} to ${Math.max(...earlier.blocks)}` : "";
  console.log(`  Base, up to block ${Number(from)}: ${earlier.answer.status}, ${earlier.blocks.length} rows ${span}, ${earlier.blocks.filter((block) => block === Number(from)).length} of them in that very block; ${
    earlier.page ? `${earlier.page.moves.length} transfers, ${earlier.page.moves.filter(({ id }) => told.has(id)).length} of them told before, ${where(earlier.page.reach)}` : `not read (${earlier.failed || refused(earlier.answer)})`}`);
}
/** How a place is written, without what it says. */
const written = (place) => (typeof place === "string" ? place.replace(/\d/g, "9").replace(/[a-z]/gi, "a").slice(0, 40) : String(place));
const first = await solana(questionsAbout("sol", FOUNDER));
const head = first.said?.[0]?.result;
const reached = Array.isArray(head?.data) ? pageSolana(FOUNDER, FOUNDER, head) : null;
console.log(`  Solana, the latest: ${first.status}, ${head?.data?.length ?? refused(first)} transactions; where the ones before begin is written ${written(head?.paginationToken)}, which the server ${reached?.reach ? "takes" : "doesn't take"}`);
if (reached?.reach) {
  const next = await solana(questionsAbout("sol", FOUNDER, reached.reach.from));
  const more = next.said?.[0]?.result;
  const names = (list) => (Array.isArray(list) ? list : []).map((tx) => tx?.transaction?.signatures?.[0]);
  const [was, came] = [names(head.data), names(more?.data)];
  const times = (Array.isArray(more?.data) ? more.data : []).map(({ blockTime }) => blockTime);
  console.log(`  Solana, before that place: ${next.status}, ${Array.isArray(more?.data) ? `${came.length} transactions, ${came.filter((name) => was.includes(name)).length} of them told before, the newest ${
    times.length === 0 ? "none" : times[0] <= head.data.at(-1).blockTime ? "no later than the oldest before" : "LATER than the oldest before"}; then ${written(more?.paginationToken)}` : refused(next)}`);
}
