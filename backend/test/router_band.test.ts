import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROVIDERS, answerWithin, readersHealth, route, RouterExhaustedError } from "../src/router.ts";
import type { Provider } from "../src/providers/base.ts";
import type { ParsedReceipt, ProviderId } from "../src/types.ts";
import { ProviderError } from "../src/types.ts";
import { testDatabase } from "./d1.ts";

/** The Worker's own tables, with what the router wrote about a provider. */
function database() {
  const { d1, raw } = testDatabase();
  const row = (provider: string) =>
    raw.prepare("SELECT rpd_used, total_requests, total_errors, consecutive_errors FROM provider_quotas WHERE provider = ?").get(provider) as Record<string, number> | undefined;
  return { d1, raw, row, errors: (provider: ProviderId) => row(provider)?.consecutive_errors ?? 0 };
}

function receipt(items: number, totalAmount: number | null = null): ParsedReceipt {
  return {
    storeName: null,
    date: null,
    currency: "RSD",
    totalAmount,
    suggestedCategory: null,
    language: null,
    items: Array.from({ length: items }, (_, i) => ({ name: `Item ${i + 1}`, quantity: 1, price: 100, total: 100 })),
  };
}

/** Providers in the order they are written, and a list of who was asked. */
function stubs(answers: Partial<Record<ProviderId, ParsedReceipt | Error>>) {
  const calls: ProviderId[] = [];
  const providers = (Object.entries(answers) as Array<[ProviderId, ParsedReceipt | Error]>).map(([id, answer]): Provider => ({
    id,
    dailyLimit: 1000,
    parse: async () => {
      calls.push(id);
      if (answer instanceof Error) throw answer;
      return { receipt: answer };
    },
  }));
  return { providers, calls };
}

const req = { imageBytes: new Uint8Array([1]), imageMime: "image/jpeg", categories: [] };
const NOW = 1_800_000_000;

const env = ({ d1 }: ReturnType<typeof database>) => ({ DB: d1 });

describe("route — band mode (one slice of a tall receipt)", () => {
  it("accepts an empty band once two models agree, without error streaks", async () => {
    const db = database();
    const { providers, calls } = stubs({
      gemini: receipt(0, 4564.4),
      mistral: receipt(0),
      cloudflare: receipt(3),
      nvidia: receipt(3),
    });
    const out = await route(req, env(db), NOW, undefined, { band: true, providers });
    expect(calls).toEqual(["gemini", "mistral"]);
    expect(out.receipt.items).toHaveLength(0);
    // The footer band's grand total survives, from the first model that read it.
    expect(out.receipt.totalAmount).toBe(4564.4);
    expect(out.provider).toBe("mistral");
    expect(out.triedProviders.map((t) => t.provider)).toEqual(["gemini"]);
    expect(db.errors("gemini")).toBe(0);
    expect(db.errors("mistral")).toBe(0);
  });

  it("takes a second model's items over the first model's empty answer", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: receipt(0), mistral: receipt(4), cloudflare: receipt(2) });
    const out = await route(req, env(db), NOW, undefined, { band: true, providers });
    expect(calls).toEqual(["gemini", "mistral"]);
    expect(out.receipt.items).toHaveLength(4);
    expect(out.provider).toBe("mistral");
  });

  it("counts a provider error between the two empty answers as a failed attempt", async () => {
    const db = database();
    const { providers, calls } = stubs({
      gemini: receipt(0),
      mistral: new Error("upstream 500"),
      cloudflare: receipt(0),
    });
    const out = await route(req, env(db), NOW, undefined, { band: true, providers });
    expect(calls).toEqual(["gemini", "mistral", "cloudflare"]);
    expect(out.receipt.items).toHaveLength(0);
    expect(out.provider).toBe("cloudflare");
    expect(out.triedProviders.map((t) => t.provider)).toEqual(["gemini", "mistral"]);
    expect(db.errors("mistral")).toBe(1);
  });

  it("returns a lone empty answer when no second model is left, instead of a 503", async () => {
    const db = database();
    const { providers } = stubs({ gemini: receipt(0, 120), mistral: new Error("rate limited") });
    const out = await route(req, env(db), NOW, undefined, { band: true, providers });
    expect(out.receipt.items).toHaveLength(0);
    expect(out.receipt.totalAmount).toBe(120);
    expect(out.provider).toBe("gemini");
    expect(out.triedProviders.map((t) => t.provider)).toEqual(["mistral"]);
  });

  it("still fails when every provider errors", async () => {
    const db = database();
    const { providers } = stubs({ gemini: new Error("a"), mistral: new Error("b") });
    await expect(route(req, env(db), NOW, undefined, { band: true, providers })).rejects.toBeInstanceOf(
      RouterExhaustedError,
    );
  });
});

describe("route — whole receipts (no band flag) are unchanged", () => {
  it("treats an empty answer as a misread and walks the whole pool", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: receipt(0), mistral: receipt(0), cloudflare: receipt(0) });
    await expect(route(req, env(db), NOW, undefined, { providers })).rejects.toBeInstanceOf(RouterExhaustedError);
    expect(calls).toEqual(["gemini", "mistral", "cloudflare"]);
    expect(db.errors("gemini")).toBe(1);
  });

  it("moves past an empty answer to the next model's items", async () => {
    const db = database();
    const { providers } = stubs({ gemini: receipt(0), mistral: receipt(2) });
    const out = await route(req, env(db), NOW, undefined, { providers });
    expect(out.receipt.items).toHaveLength(2);
    expect(out.provider).toBe("mistral");
  });
});

describe("route — who is asked", () => {
  const gone = new ProviderError("gemini", "model_gone", "The model has reached its end of life");
  const refused = (id: ProviderId) => new ProviderError(id, "bad_request", "unknown field");

  it("asks the best provider as long as it answers, however much it has done today", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: receipt(2), mistral: receipt(3) });
    for (let i = 0; i < 5; i++) await route(req, env(db), NOW, undefined, { providers });
    expect(calls).toEqual(Array(5).fill("gemini"));
    expect(db.row("gemini")).toMatchObject({ rpd_used: 5, total_errors: 0 });
  });

  it("needs no row in the database for a provider that is new", async () => {
    const db = database();
    const { providers } = stubs({ gemini_flash: receipt(2) });
    expect(db.row("gemini_flash")).toBeUndefined();
    await route(req, env(db), NOW, undefined, { providers });
    expect(db.row("gemini_flash")).toEqual({ rpd_used: 1, total_requests: 1, total_errors: 0, consecutive_errors: 0 });
  });

  it("goes past a model that was retired, and past one provider that dislikes the request", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: gone, sambanova: refused("sambanova"), openrouter: receipt(2) });
    const out = await route(req, env(db), NOW, undefined, { providers });
    expect(calls).toEqual(["gemini", "sambanova", "openrouter"]);
    expect(out.provider).toBe("openrouter");
  });

  it("stops when two providers say the image itself is bad", async () => {
    const { providers, calls } = stubs({ gemini: refused("gemini"), mistral: refused("mistral"), cloudflare: receipt(2) });
    await expect(route(req, env(database()), NOW, undefined, { providers })).rejects.toBeInstanceOf(RouterExhaustedError);
    expect(calls).toEqual(["gemini", "mistral"]);
  });

  it("lets a provider rest for a minute after three errors in a row, unless there is no one else", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: new Error("503"), mistral: receipt(2) });
    for (let i = 0; i < 4; i++) await route(req, env(db), NOW, undefined, { providers });
    expect(calls).toEqual(["gemini", "mistral", "gemini", "mistral", "gemini", "mistral", "mistral"]);
    await route(req, env(db), NOW + 60, undefined, { providers });
    expect(calls.slice(-2)).toEqual(["gemini", "mistral"]);

    const alone = stubs({ gemini: new Error("503") });
    await expect(route(req, env(db), NOW + 61, undefined, { providers: alone.providers })).rejects.toBeInstanceOf(RouterExhaustedError);
    expect(alone.calls).toEqual(["gemini"]);
  });

  it("asks a resting provider rather than one the app excludes", async () => {
    const db = database();
    const { providers, calls } = stubs({ gemini: receipt(2), mistral: new Error("503") });
    for (let i = 0; i < 4; i++) {
      await expect(route(req, env(db), NOW, new Set(["gemini"]), { providers })).rejects.toBeInstanceOf(RouterExhaustedError);
    }
    expect(calls).toEqual(Array(4).fill("mistral"));
  });

  it("leaves out whom the app excludes, unless that is everyone", async () => {
    const { providers, calls } = stubs({ gemini: receipt(2), mistral: receipt(3) });
    expect((await route(req, env(database()), NOW, new Set(["gemini"]), { providers })).provider).toBe("mistral");
    await route(req, env(database()), NOW, new Set(["gemini", "mistral"]), { providers });
    expect(calls).toEqual(["mistral", "gemini"]);
  });
});

describe("route — a line whose own numbers disagree", () => {
  const line = (name: string, quantity: number | null, price: number | null, total: number) => ({ name, quantity, price, total });
  const read = (...items: ReturnType<typeof line>[]): ParsedReceipt => ({ ...receipt(0, 6952.99), items });
  const yogurt = line("Jogurt Grekos 150g", 1, 59.99, 59.99);
  // From the receipt: "329,99  2  659,98".
  const wrong = line("Jagoda 250g/KOM", 2, 329.99, 329.99);
  const right = line("Jagoda 250g", 2, 329.99, 659.98);

  it("is read once more by the next provider", async () => {
    const { providers, calls } = stubs({ gemini: read(yogurt, wrong), mistral: read(yogurt, right), cloudflare: receipt(1) });
    const out = await route(req, env(database()), NOW, undefined, { providers });
    expect(calls).toEqual(["gemini", "mistral"]);
    expect(out.receipt.items).toEqual([yogurt, { ...right, name: "Jagoda 250g/KOM" }]);
    expect(out).toMatchObject({ provider: "gemini", triedProviders: [] });
  });

  it("stays as it is when the other read doesn't settle it", async () => {
    for (const other of [read(yogurt), read(yogurt, wrong), read(yogurt, line("Jagoda", 2, null, 659.98)), new Error("503")]) {
      const { providers } = stubs({ gemini: read(yogurt, wrong), mistral: other });
      expect((await route(req, env(database()), NOW, undefined, { providers })).receipt.items).toEqual([yogurt, wrong]);
    }
  });

  it("isn't settled by one of two different lines at the same price", async () => {
    const { providers } = stubs({
      gemini: read(line("Nutrino", 2, 189.99, 189.99)),
      mistral: read(line("Nutrino Strong", 1, 189.99, 189.99), line("Nutrino Matcha", 2, 189.99, 379.98)),
    });
    expect((await route(req, env(database()), NOW, undefined, { providers })).receipt.items[0].total).toBe(189.99);
  });

  it("costs nothing when the numbers agree, as printed", async () => {
    const { providers, calls } = stubs({
      gemini: read(
        yogurt, right, line("Limun Mayer/KG", 0.142, 159.99, 22.72), line("Sargarepa domaca/KG", 0.484, 89.99, 43.56),
        line("Biftek", 0.124, 2000, 247.2), line("Pivo", 3, 3.33, 10), line("Popust", 1, -50, -50), line("Kafa", 2, null, 5),
      ),
      mistral: receipt(1),
    });
    await route(req, env(database()), NOW, undefined, { providers });
    expect(calls).toEqual(["gemini"]);
  });
});

describe("route — an app that waits half a minute", () => {
  const slow = (id: ProviderId, asked: ProviderId[]): Provider => ({
    id, dailyLimit: 100,
    parse: (_req, _env, signal) => new Promise((_, reject) => {
      asked.push(id);
      signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  });
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("gets the next provider's answer when the first one hangs", async () => {
    const { providers, calls } = stubs({ mistral: receipt(2) });
    const answer = route(req, env(database()), NOW, undefined, { providers: [slow("gemini", calls), ...providers] });
    await vi.advanceTimersByTimeAsync(18_000);
    expect(await answer).toMatchObject({ provider: "mistral", triedProviders: [{ provider: "gemini", error: expect.stringContaining("no answer in 18 s") }] });
  });

  it("isn't kept waiting by everyone in turn", async () => {
    const asked: ProviderId[] = [];
    const answer = route(req, env(database()), NOW, undefined, { providers: [slow("gemini", asked), slow("mistral", asked), slow("openrouter", asked)] });
    const failure = expect(answer).rejects.toBeInstanceOf(RouterExhaustedError);
    await vi.advanceTimersByTimeAsync(27_000);
    await failure;
    expect(asked).toEqual(["gemini", "mistral"]);
  });

  it("gives a caller that waits longer the time to hear a slow reserve", async () => {
    // Two that hang for their 18 seconds each, then one that answers: too late for an app that waits 30, in time for one that waits 75.
    const asked: ProviderId[] = [];
    const { providers } = stubs({ cloudflare: receipt(2) });
    const answer = route(req, env(database()), NOW, undefined, {
      providers: [slow("gemini", asked), slow("mistral", asked), ...providers], withinMs: answerWithin(75),
    });
    await vi.advanceTimersByTimeAsync(36_000);
    expect(await answer).toMatchObject({ provider: "cloudflare" });
    expect(asked).toEqual(["gemini", "mistral"]);
  });

  it("doesn't keep even that one waiting for ever", async () => {
    const asked: ProviderId[] = [];
    const all = (["gemini", "mistral", "cloudflare", "openrouter", "nvidia"] as const).map((id) => slow(id, asked));
    const failure = expect(route(req, env(database()), NOW, undefined, { providers: all, withinMs: answerWithin(75) }))
      .rejects.toBeInstanceOf(RouterExhaustedError);
    await vi.advanceTimersByTimeAsync(50_000);
    await failure;
    expect(asked).toEqual(["gemini", "mistral", "cloudflare"]);
  });

  it("doesn't wait for a second look at a line longer than for the answer", async () => {
    const { providers, calls } = stubs({ gemini: { ...receipt(0), items: [{ name: "Jagoda", quantity: 2, price: 329.99, total: 329.99 }] } });
    const answer = route(req, env(database()), NOW, undefined, { providers: [...providers, slow("mistral", calls), slow("openrouter", calls)] });
    await vi.advanceTimersByTimeAsync(27_000);
    expect((await answer).receipt.items[0].total).toBe(329.99);
    expect(calls).toEqual(["gemini", "mistral", "openrouter"]);
  });
});

describe("the providers of the app", () => {
  it("keep the model with few free requests for second looks", async () => {
    expect(PROVIDERS[0].id).toBe("gemini");
    expect(PROVIDERS.at(-1)!.id).toBe("gemini_flash");
    const asked: ProviderId[] = [];
    const providers = PROVIDERS.map(({ id, dailyLimit }): Provider => ({ id, dailyLimit, parse: async () => { asked.push(id); return { receipt: receipt(1) }; } }));
    await route(req, env(database()), NOW, undefined, { providers });
    await route(req, env(database()), NOW, new Set(["gemini"]), { providers });
    expect(asked).toEqual(["gemini", "gemini_flash"]);
  });

  it("each have an id of their own", () => {
    expect(new Set(PROVIDERS.map(({ id }) => id)).size).toBe(PROVIDERS.length);
  });

  it("have a reserve on Google's key that doesn't draw on the allowance of the models above it", () => {
    const ids = PROVIDERS.map(({ id }) => id);
    expect(ids).toContain("gemma");
    expect(ids.indexOf("gemma")).toBeGreaterThan(ids.indexOf("gemini_old"));
    expect(ids.indexOf("gemma")).toBeLessThan(ids.indexOf("cloudflare"));
  });
});

describe("how long an answer may take", () => {
  it("is what the iOS app waits for, unless the caller says it waits longer", () => {
    expect(answerWithin(undefined)).toBe(27_000);
    expect(answerWithin(Number.NaN)).toBe(27_000);
    // Never less: an app that says 5 gets no worse an answer than one that says nothing.
    expect([5, 30, 37].map(answerWithin)).toEqual([27_000, 27_000, 27_000]);
    // Ten seconds of the wait are for the photo's way there and the answer's way back.
    expect(answerWithin(45)).toBe(35_000);
    expect([60, 75, 600].map(answerWithin)).toEqual([50_000, 50_000, 50_000]);
  });
});

describe("who reads receipts, for the owner", () => {
  it("says of each provider how much it read today, when it last answered and whether it fails", async () => {
    const db = database();
    const failing = new ProviderError("sambanova", "auth_error", "Incorrect API key provided");
    const { providers } = stubs({ gemini: receipt(2), sambanova: failing, nvidia: failing, mistral: receipt(1) });
    await route(req, env(db), NOW, undefined, { providers });
    await route(req, env(db), NOW + 60, new Set(["gemini"]), { providers });
    await route(req, env(db), NOW + 120, new Set(["gemini"]), { providers });
    expect(await readersHealth(db.d1, NOW + 7200, providers)).toEqual([
      "gemini: 1/1000 today, answered 2 h ago",
      "sambanova: 0/1000 today, never answered, 2 errors in a row",
      "nvidia: 0/1000 today, never answered, 2 errors in a row",
      "mistral: 2/1000 today, answered 2 h ago",
    ]);
    expect(await readersHealth(db.d1, NOW + 130, [...providers, ...stubs({ cloudflare: receipt(1) }).providers])).toEqual([
      "gemini: 1/1000 today, answered 2 min ago",
      "sambanova: 0/1000 today, never answered, 2 errors in a row",
      "nvidia: 0/1000 today, never answered, 2 errors in a row",
      "mistral: 2/1000 today, answered just now",
      "cloudflare: not asked yet",
    ]);
    // The next day the counts start again; that it never answered stays known.
    expect((await readersHealth(db.d1, NOW + 3 * 86_400, providers))[1]).toBe("sambanova: 0/1000 today, never answered");
    expect((await readersHealth(db.d1, NOW + 3 * 86_400, providers))[0]).toBe("gemini: 0/1000 today, answered 3 days ago");
  });
});

