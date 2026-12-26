import type { Rates } from "./currency.ts";
import { type Minor, plainMajor, toMinor } from "./money.ts";

/**
 * Client for CC (https://ccvia.app/developers): market rates, and what a
 * transfer through each service costs. The app uses only the rates for now.
 * No key; 30 requests a minute and 1,000 a day per address, so rates are
 * cached for hours by the caller.
 */
export const CC_API = "https://currency-backend.currency-backend.workers.dev/v1";

export interface TransferOffer {
  id: string;
  name: string;
  /** What reaches the other person, in the currency they get. */
  received: Minor;
  /** Everything it costs against the market rate, in percent of the amount sent. */
  feePercent: number;
  /** Part of the cost is an estimate, not a published price. */
  estimate: boolean;
  url: string;
  /** Credit line some providers require next to their price. */
  attribution: string | null;
}

export interface TransferQuote {
  /** The same amount at the market rate, without fees. */
  market: Minor;
  /** Best first. Empty when no service covers the pair. */
  offers: TransferOffer[];
  /** The comparison on the site. */
  url: string;
}

/**
 * Codes that are one thing at CC and another in the app. MNT is Mantle, a
 * coin, there; here it is Mongolia's tögrög, which CC has no rate for. Its
 * rate is left out: a tögrög at the price of a coin is worse than none.
 */
const NOT_OURS: ReadonlySet<string> = new Set(["MNT"]);

/** `fetch`, or a wrapper around it that adds a timeout. */
export type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class CcError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`CC API answered ${status}`);
    this.name = "CcError";
    this.status = status;
  }
}

async function get(fetch: Fetch, path: string): Promise<Record<string, unknown>> {
  const response = await fetch(`${CC_API}${path}`);
  if (!response.ok) throw new CcError(response.status);
  const body = await response.json();
  if (typeof body !== "object" || body === null) throw new CcError(response.status);
  return body as Record<string, unknown>;
}

export async function fetchRates(fetch: Fetch, base = "USD"): Promise<Rates> {
  const body = await get(fetch, `/rates?base=${encodeURIComponent(base)}`);
  const raw = (body.rates ?? {}) as Record<string, unknown>;
  const rates: Record<string, number> = {};
  for (const [code, value] of Object.entries(raw)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0 && !NOT_OURS.has(code)) rates[code] = value;
  }
  if (Object.keys(rates).length === 0) throw new CcError(200);
  const updatedAt = Math.floor(Date.parse(String(body.updated_at)) / 1000);
  return { base, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0, rates };
}

/** Ways to send `amount` of `from` so that it arrives as `to`. */
export async function fetchQuote(
  fetch: Fetch,
  amount: Minor,
  from: string,
  to: string,
  lang = "en",
): Promise<TransferQuote> {
  const query = Object.entries({ from, to, amount: plainMajor(amount, from), lang })
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");
  const body = await get(fetch, `/quote?${query}`);
  const offers: TransferOffer[] = [];
  for (const entry of Array.isArray(body.providers) ? body.providers : []) {
    const p = entry as Record<string, unknown>;
    if (typeof p.id !== "string" || typeof p.received !== "number" || typeof p.url !== "string") continue;
    // The address goes straight into a link: nothing but a web page.
    if (!p.url.startsWith("https://")) continue;
    offers.push({
      id: p.id,
      name: typeof p.name === "string" ? p.name : p.id,
      received: toMinor(p.received, to),
      feePercent: typeof p.fee_pct === "number" ? p.fee_pct : 0,
      estimate: p.estimate === true,
      url: p.url,
      attribution: typeof p.attribution === "string" ? p.attribution : null,
    });
  }
  offers.sort((a, b) => b.received - a.received);
  const url = typeof body.converter_url === "string" && body.converter_url.startsWith("https://")
    ? body.converter_url
    : "https://ccvia.app/";
  return { market: toMinor(Number(body.mid_result) || 0, to), offers, url };
}
