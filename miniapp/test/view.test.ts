import { type ByCurrency, DEFAULT_SETTINGS, type Rates } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { overview } from "../src/data/view.ts";

// One euro is two dollars and a hundred dinars. Belize dollars have no rate.
const rates: Rates = { base: "USD", updatedAt: 0, rates: { EUR: 0.5, RSD: 50 } };
const all = (debts: Record<string, ByCurrency>, known: Rates | null = rates) =>
  overview({ debts: new Map(Object.entries(debts)), settings: { ...DEFAULT_SETTINGS, currency: "EUR" }, rates: known });

describe("what all debts come to", () => {
  it("is in the main currency, the largest debt first", () => {
    const { open, ...total } = all({ dan: { EUR: 1000 }, boris: { EUR: -500, RSD: -200_000 }, mila: {} });
    expect(total).toEqual({ currency: "EUR", net: -1500, about: true, missing: [] });
    expect(open.map(({ id, amount }) => [id, amount])).toEqual([["boris", -2500], ["dan", 1000]]);
  });
  it("isn't approximate when nothing was converted", () => {
    expect(all({ dan: { EUR: 1000 } })).toMatchObject({ net: 1000, about: false });
    expect(all({ dan: { EUR: 1000, BZD: 700 } })).toMatchObject({ net: 1000, about: false, missing: ["BZD"] });
  });
  it("names what it leaves out", () => {
    expect(all({ dan: { EUR: 1000 }, boris: { BZD: -700 }, mila: { RSD: 100_000, BZD: 300 } }))
      .toMatchObject({ currency: "EUR", net: 2000, about: true, missing: ["BZD"] });
  });
  it("is in the debts' own currency when none of them can be converted", () => {
    expect(all({ boris: { RSD: -120_000 }, dan: { RSD: 20_000 } }, null))
      .toMatchObject({ currency: "RSD", net: -100_000, about: false, missing: [] });
    expect(all({ boris: { BZD: -700 } })).toMatchObject({ currency: "BZD", net: -700, about: false, missing: [] });
  });
  it("is nothing without debts", () => {
    expect(all({ mila: {} }, null)).toEqual({ currency: "EUR", open: [], net: 0, about: false, missing: [] });
  });
});
