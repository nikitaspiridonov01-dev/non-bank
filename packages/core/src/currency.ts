import { type Minor, toMajor, toMinor } from "./money.ts";

/** Every currency the app offers. Names come from `Intl.DisplayNames`. */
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

export function isCurrency(code: unknown): code is string {
  return typeof code === "string" && known.has(code);
}

/** Where the first two letters of the code are not the country. */
const FLAG_COUNTRY: Readonly<Record<string, string>> = { ANG: "CW", XCG: "CW", XAF: "CF", XPF: "PF" };
const FLAG_FALLBACK: Readonly<Record<string, string>> = { XCD: "🌎", XOF: "🌍" };

/** Flag emoji of a currency's country: RSD → 🇷🇸, EUR → 🇪🇺. */
export function currencyFlag(code: string): string {
  const fallback = FLAG_FALLBACK[code];
  if (fallback) return fallback;
  const country = FLAG_COUNTRY[code] ?? code.slice(0, 2);
  return String.fromCodePoint(...[...country].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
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
