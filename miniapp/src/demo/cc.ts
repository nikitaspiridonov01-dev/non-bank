import type { Fetch } from "@nonbank/core";
import saved from "./cc.json";

const { updated_at, rates } = saved;
const quotes: Readonly<Record<string, readonly { id: string; name: string; fee_pct: number; estimate: boolean; url: string; attribution?: string }[]>> = saved.quotes;
const known: Readonly<Record<string, number>> = { ...rates, USD: 1 };

/**
 * Answers like CC from what it answered on 22 December 2026. The services
 * and their fees are real; for other amounts the same percent is used.
 */
export const savedCc: Fetch = async (address) => {
  const { pathname, searchParams } = new URL(address);
  const answer = (body: unknown, status = 200) => ({ ok: status === 200, status, json: async () => body });
  if (pathname.endsWith("/rates")) return answer({ base: "USD", updated_at, rates: known });
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const a = known[from];
  const b = known[to];
  const offers = quotes[`${from}/${to}`];
  // A pair that wasn't asked about then isn't one without services.
  if (!a || !b || !offers) return answer({ error: "not saved" }, 404);
  const amount = Number(searchParams.get("amount"));
  const market = (amount * b) / a;
  return answer({
    from, to, amount, mid_result: market, updated_at,
    providers: offers.map((offer) => ({
      ...offer, received: market * (1 - offer.fee_pct / 100), url: `https://ccvia.app${offer.url}`,
    })),
    converter_url: `https://ccvia.app/?from=${from}&to=${to}&amount=${amount}`,
  });
};
