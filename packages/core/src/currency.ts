import { isCoin } from "./crypto.ts";
import { type Minor, toMajor, toMinor } from "./money.ts";

/** Every currency of a country the app offers. Names come from `Intl.DisplayNames`. Coins are a list of their own: see crypto.ts. */
export const CURRENCIES: readonly string[] = (
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD " +
  "CAD CDF CHF CLP CNH CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GGP GHS " +
  "GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS IMP INR IQD IRR ISK JEP JMD JOD JPY KES KGS KHR KMF KRW " +
  "KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN " +
  "NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE " +
  "SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST " +
  "XAF XCD XCG XOF XPF YER ZAR ZMW ZWG"
).split(" ");

const known = new Set(CURRENCIES);

/** Whether an amount can be in this: the money of a country, or a coin. */
export function isCurrency(code: unknown): code is string {
  return typeof code === "string" && (known.has(code) || isCoin(code));
}

/** Where the first two letters of the code are not the country. */
const FLAG_COUNTRY: Readonly<Record<string, string>> = { ANG: "CW", XCG: "CW", XAF: "CF", XPF: "PF" };
const FLAG_FALLBACK: Readonly<Record<string, string>> = { XCD: "🌎", XOF: "🌍" };

/** Flag emoji of a currency's country: RSD → 🇷🇸, EUR → 🇪🇺. A coin has no country: it is a coin, 🪙. */
export function currencyFlag(code: string): string {
  if (isCoin(code)) return "🪙";
  const fallback = FLAG_FALLBACK[code];
  if (fallback) return fallback;
  const country = FLAG_COUNTRY[code] ?? code.slice(0, 2);
  return String.fromCodePoint(...[...country].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Countries that pay with another country's money, or share one with their neighbours. */
const SHARED: Readonly<Record<string, string>> = {
  EUR: "AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM VA XK YT",
  USD: "AS BQ EC FM GU IO MH MP PR PW SV TC TL UM VG VI",
  XCD: "AG AI DM GD KN LC MS VC",
  XOF: "BF BJ CI GW ML NE SN TG",
  XAF: "CF CG CM GA GQ TD",
  AUD: "CC CX KI NF NR TV",
  NZD: "CK NU PN TK",
  XPF: "NC PF WF",
  DKK: "FO GL",
  XCG: "CW SX",
  CHF: "LI",
  CNY: "CN",
  ILS: "PS",
  MAD: "EH",
  NOK: "SJ",
  GBP: "GS",
};
const OF_REGION: ReadonlyMap<string, string> = new Map([
  // Most codes begin with their country: RSD is Serbia's, JPY Japan's.
  ...CURRENCIES.filter((code) => !code.startsWith("X")).map((code): [string, string] => [code.slice(0, 2), code]),
  ...Object.entries(SHARED).flatMap(([code, regions]) => regions.split(" ").map((region): [string, string] => [region, code])),
]);

/** What people pay with in a country, by its two letters: "RS" → "RSD", "DE" → "EUR". Null for a place the app has no currency for. */
export function currencyOfRegion(region: string): string | null {
  return OF_REGION.get(region.toUpperCase()) ?? null;
}

export function currencyName(code: string, locale = "en"): string {
  try {
    return new Intl.DisplayNames([locale], { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Rates as units of each currency for one unit of `base`. */
export interface Rates {
  base: string;
  /** Unix seconds of the last update at the source. */
  updatedAt: number;
  rates: Readonly<Record<string, number>>;
}

/** Units of `to` for one unit of `from`, or null when a rate is missing. */
export function rate(from: string, to: string, rates: Rates | null): number | null {
  if (from === to) return 1;
  if (!rates) return null;
  const a = from === rates.base ? 1 : rates.rates[from];
  const b = to === rates.base ? 1 : rates.rates[to];
  return a && b && a > 0 && b > 0 ? b / a : null;
}

/** Converts whole units; null when a rate is missing, never the raw number. */
export function convert(amount: Minor, from: string, to: string, rates: Rates | null): Minor | null {
  if (from === to) return amount;
  const r = rate(from, to, rates);
  return r === null ? null : toMinor(toMajor(amount, from) * r, to);
}
