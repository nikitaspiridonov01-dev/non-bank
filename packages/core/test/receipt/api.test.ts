import { describe, expect, it } from "vitest";
import { ReceiptReadError, decodeResponse, requestFields } from "../../src/receipt/index.ts";

describe("the fields sent with a photo", () => {
  it("say when it is a band, and only then", () => {
    expect(requestFields({ band: true, locale: "sr_RS" })).toMatchObject({ band: "1", locale: "sr_RS" });
    expect(requestFields({ band: false, locale: "sr_RS" })).not.toHaveProperty("band");
  });

  it("say when it is one photo of several, in a way an older server takes for a band", () => {
    expect(requestFields({ part: true })).toMatchObject({ part: "1", band: "1" });
    expect(requestFields({ part: false })).toEqual({ prompt_rev: "2" });
    expect(requestFields({ band: true })).not.toHaveProperty("part");
  });

  it("say for how long the answer is waited for, when the caller knows", () => {
    expect(requestFields({ wait: 75 })).toMatchObject({ wait: "75" });
    expect(requestFields({ wait: 74.6 })).toMatchObject({ wait: "75" });
    for (const none of [undefined, 0, -3]) expect(requestFields({ wait: none })).not.toHaveProperty("wait");
  });

  it("always name the prompt this logic was tuned with", () => {
    for (const band of [false, true]) expect(requestFields({ band })).toHaveProperty("prompt_rev", "2");
  });

  it("say what day it is, when the caller does", () => {
    expect(requestFields({ today: "2026-12-28" })).toEqual({ prompt_rev: "2", today: "2026-12-28" });
  });

  it("have the hints that are there", () => {
    expect(requestFields({})).toEqual({ prompt_rev: "2" });
    expect(requestFields({
      exclude: "gemini", locale: "", categories: [{ name: "Groceries", emoji: "🛒" }, { name: "Other" }],
    })).toEqual({
      prompt_rev: "2", exclude_provider: "gemini", categories: '[{"name":"Groceries","emoji":"🛒"},{"name":"Other"}]',
    });
  });
});

describe("the server's answer", () => {
  const body = (receipt: unknown, rest: object = {}) =>
    JSON.stringify({ receipt, provider: "gemini", pool_remaining: 500, pool_low: false, ...rest });
  const decode = (receipt: unknown) => decodeResponse(200, body(receipt)).receipt;
  const failure = (status: number, text: string): ReceiptReadError => {
    try {
      decodeResponse(status, text);
    } catch (error) {
      if (error instanceof ReceiptReadError) return error;
    }
    throw new Error("expected a ReceiptReadError");
  };

  it("is a receipt with who read it", () => {
    let next = 0;
    expect(decodeResponse(200, body({
      storeName: "Maxi", date: "2026-12-15", currency: "RSD", totalAmount: 419.97, suggestedCategory: "Groceries",
      language: "sr", items: [{ name: "Mleko 1L", quantity: 2, price: 75, total: 150 }],
    }, { attempted_providers_count: 3 }), () => `line ${++next}`)).toEqual({
      receipt: {
        storeName: "Maxi", date: "2026-12-15", currency: "RSD", totalAmount: 419.97, suggestedCategory: "Groceries",
        language: "sr",
        items: [{
          id: "line 1", name: "Mleko 1L", quantity: 2, price: 75, total: 150, assignees: [], forcedKind: null,
        }],
      },
      provider: "gemini", attemptedProviders: 3, poolRemaining: 500, poolLow: false,
    });
    expect(decodeResponse(200, body({})).attemptedProviders).toBe(1);
  });

  it("has the halves of the rows that the edges of a photo cut in two, when there are any", () => {
    const edges = (value: unknown) => decodeResponse(200, body({}, { edges: value })).edges;
    expect(edges({ above: { quantity: 6, price: "64,99", total: 389.94 }, below: " Voda Rosa 1,5l " }))
      .toEqual({ above: { quantity: 6, price: 64.99, total: 389.94 }, below: "Voda Rosa 1,5l" });
    expect(edges({ above: null, below: "Voda Rosa 1,5l" })).toEqual({ above: null, below: "Voda Rosa 1,5l" });
    expect(edges({ above: { total: 389.94 } })).toEqual({ above: { quantity: null, price: null, total: 389.94 }, below: null });
    // Numbers that are no amount, a name that is no text: there is no half.
    for (const none of [undefined, null, "above", {}, { above: null, below: null }, { above: { quantity: 2 }, below: " " }, { above: 5, below: 7 }]) {
      expect(edges(none), JSON.stringify(none)).toBeUndefined();
    }
  });

  it("may have numbers written as text", () => {
    const amount = (total: unknown) => decode({ totalAmount: total }).totalAmount;
    expect([12.5, "12.50", "12,50", "1 234,50", "-5", ".5", "1e3"].map(amount))
      .toEqual([12.5, 12.5, 12.5, 1234.5, -5, 0.5, 1000]);
    for (const rubbish of ["-", "", "12 €", "1,234.50", "0b11", "Infinity", null, true, {}]) {
      expect(amount(rubbish), JSON.stringify(rubbish)).toBeNull();
    }
  });

  it("may have lines that are no use: no amount, or no name", () => {
    const { items } = decode({
      items: [
        { name: "Bread", total: "3,20" }, { name: "Bread" }, { name: "Bread", price: 0, total: 0 }, { name: " ", total: 5 },
        { name: 7, total: 5 }, { name: "Popust", price: -2 },
      ],
    });
    expect(items.map(({ name, price, total }) => [name, price, total])).toEqual([["Bread", null, 3.2], ["Popust", -2, null]]);
  });

  it("may have anything missing or of another type", () => {
    expect(decode({ storeName: 7, items: null })).toEqual({
      storeName: null, date: null, items: [], totalAmount: null, currency: null, suggestedCategory: null, language: null,
    });
  });

  it("is an error when it is no receipt", () => {
    for (const text of ["", "<html>", "[]", "{}", body(null), body({}, { pool_low: null }), body({}, { provider: 1 })]) {
      expect(failure(200, text).reason, text).toBe("badResponse");
    }
  });

  it("says when the limit is used up and until when", () => {
    for (const error of ["device_rate_limited", "ip_rate_limited"]) {
      const { reason, resetAt } = failure(429, JSON.stringify({ error, reset_at: 1_800_000_000 }));
      expect(reason).toBe("rateLimited");
      expect(resetAt).toEqual(new Date(1_800_000_000_000));
    }
    // Some other limit, of the network in between.
    expect(failure(429, "slow down")).toMatchObject({ reason: "badStatus", status: 429 });
  });

  it("says when no model could answer and what each one said", () => {
    const attempts = [{ provider: "gemini", error: "x".repeat(100) }, { provider: "mistral", error: "timeout" }];
    expect(failure(503, JSON.stringify({ error: "all_providers_unavailable", attempts }))).toMatchObject({
      reason: "providersUnavailable", attempts: [`gemini: ${"x".repeat(80)}`, "mistral: timeout"],
    });
    expect(failure(503, "not even JSON")).toMatchObject({ reason: "providersUnavailable", attempts: [] });
  });

  it("is an error with its status for any other refusal", () => {
    expect(failure(500, "oops")).toMatchObject({ reason: "badStatus", status: 500 });
    expect(failure(415, JSON.stringify({ error: "bad_request" }))).toMatchObject({ reason: "badStatus", status: 415 });
  });
});
