// Writes the list of coins the app offers as money: src/coins.list.ts (codes
// and how many decimals each is written with) and src/coins.ts (what each
// is called). Both come from CC's own list, the same service the rates are
// from, so there is a rate for every one of them.
//
//   node packages/core/scripts/coins.mjs
//
// Run again when CC has added coins; a coin it has dropped stays in the list
// only as long as it is in this file's answer.

import { readFile, writeFile } from "node:fs/promises";

const API = "https://currency-backend.currency-backend.workers.dev/v1";
const here = (file) => new URL(`../src/${file}`, import.meta.url);

/** The ones people pay each other with come first, then the other stablecoins, then the rest as CC orders them. */
const HEAD = ["BTC", "ETH", "USDT", "USDC", "GRAM", "SOL", "BNB", "XRP", "TRX", "DOGE", "LTC", "ADA"];

const response = await fetch(`${API}/currencies?lang=en`);
if (!response.ok) throw new Error(`CC answered ${response.status}`);
const { currencies } = await response.json();

// The codes of money, as the app has them: a coin with the code of a currency can't be told from it.
const money = new Set(/CURRENCIES: readonly string\[\] = \(([^)]*)\)/s.exec(await readFile(here("currency.ts"), "utf8"))[1].match(/[A-Z]{3}/g));

const coins = currencies.filter(({ type }) => type === "crypto" || type === "stablecoin");
const taken = coins.filter(({ code }) => money.has(code));
const kept = coins.filter(({ code }) => !money.has(code) && /^[0-9A-Za-z]{1,10}$/.test(code));
const place = ({ code, type }) => (HEAD.includes(code) ? HEAD.indexOf(code) : type === "stablecoin" ? HEAD.length : HEAD.length + 1);
kept.sort((a, b) => place(a) - place(b));

const note = "// Written by scripts/coins.mjs from CC's list of currencies. Don't edit: run the script again.\n\n";
const list = kept.map(({ code, decimals }) => (decimals === 2 ? code : `${code}:${decimals}`));
const lines = [];
for (let at = 0; at < list.length; at += 16) lines.push(`  "${list.slice(at, at + 16).join(" ")}${at + 16 < list.length ? " " : ""}"`);
await writeFile(here("coins.list.ts"), `${note}/** Each coin's code, and after a colon how many decimals an amount of it is written with where that is not two. In the order they are offered in. */\nexport const COIN_LIST: string =\n${lines.join(" +\n")};\n`);

const names = kept.map(({ code, name }) => `  ${/^[A-Za-z_$][\w$]*$/.test(code) ? code : JSON.stringify(code)}: ${JSON.stringify(name)},`);
await writeFile(here("coins.ts"), `${note}/** What each coin is called. Apart from the rest of the package: only a list of them needs it. */\nexport const COIN_NAMES: Readonly<Record<string, string>> = {\n${names.join("\n")}\n};\n`);

console.log(`${kept.length} coins`);
if (taken.length > 0) console.log(`left out, their codes are money's: ${taken.map(({ code, name }) => `${code} (${name})`).join(", ")}`);
