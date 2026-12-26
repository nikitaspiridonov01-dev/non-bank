import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

const KEY = "Incorrect API key provided: 40bd7a*****ea27, organization org_01kr1z";
beforeEach(() => void vi.stubGlobal("fetch", async () => Response.json({ error: { message: KEY } }, { status: 401 })));
afterEach(() => void vi.unstubAllGlobals());

async function scan(ENV: string) {
  const env = { DB: testDatabase().d1, ENV, LOG_LEVEL: "silent", PER_DEVICE_DAILY_LIMIT: "60", GEMINI_API_KEY: "k", MISTRAL_API_KEY: "k" } as unknown as Env;
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), "receipt.jpg");
  form.set("device_id", "brave-otter-2931");
  const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
  const res = await worker.fetch(new Request("https://non-bank.app/v1/parse-receipt", { method: "POST", body: form }), env, ctx);
  return { status: res.status, body: await res.json() as { error: string; attempts: { provider: string; error: string }[] } };
}

describe("a scan that no provider can answer", () => {
  it("says who failed and how, and nothing about our accounts", async () => {
    const { status, body } = await scan("production");
    expect([status, body.error]).toEqual([503, "all_providers_unavailable"]);
    expect(body.attempts).toContainEqual({ provider: "gemini", error: "[gemini] auth_error" });
    expect(JSON.stringify(body)).not.toMatch(/40bd7a|org_/);
  });

  it("says everything on staging", async () => {
    expect(JSON.stringify((await scan("staging")).body)).toContain("40bd7a");
  });
});

describe("one photo of several of a receipt", () => {
  /** What the models are asked, and one answer for all of them. */
  async function scanPart(fields: Record<string, string>, items: unknown[], totalAmount = 0) {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      asked.push(init.body);
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items, totalAmount }) }] } }] });
    });
    const env = { DB: testDatabase().d1, ENV: "production", LOG_LEVEL: "silent", PER_DEVICE_DAILY_LIMIT: "60", GEMINI_API_KEY: "k" } as unknown as Env;
    const form = new FormData();
    form.set("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), "receipt.jpg");
    form.set("device_id", "brave-otter-2931");
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
    const res = await worker.fetch(new Request("https://non-bank.app/v1/parse-receipt", { method: "POST", body: form }), env, ctx);
    return { status: res.status, asked, body: await res.json() as { receipt: { items: { name: string }[]; totalAmount: number | null; cutBelow?: string }; edges?: unknown } };
  }
  const rows = [
    { name: "(cut)", quantity: 6, price: 64.99, total: 389.94 },
    { name: "Kafa Grand Gold 200g", quantity: 1, price: 399.99, total: 399.99 },
    { name: "Jabuka Ajdared", quantity: 0, price: 0, total: 0 },
  ];

  it("is read as a part, and comes back with the halves of the rows its edges cut", async () => {
    const { status, asked, body } = await scanPart({ part: "1", band: "1" }, rows);
    expect(status).toBe(200);
    expect(asked[0]).toContain("ONE OF SEVERAL PHOTOS");
    expect(asked[0]).not.toContain("ONE SLICE");
    expect(body.receipt.items.map((item) => item.name)).toEqual(["Kafa Grand Gold 200g"]);
    expect(body.receipt.cutBelow).toBeUndefined();
    expect(body.edges).toEqual({ above: { quantity: 6, price: 64.99, total: 389.94 }, below: "Jabuka Ajdared" });
  });

  it("may have no items at all, and still has the total", async () => {
    const { status, asked, body } = await scanPart({ part: "1", band: "1" }, [], 6947.04);
    expect(status).toBe(200);
    // Two models said so.
    expect(asked).toHaveLength(2);
    expect(body.receipt.items).toEqual([]);
    expect(body.receipt.totalAmount).toBe(6947.04);
    expect(body.edges).toBeUndefined();
  });

  it("is nothing new for a band or a whole receipt", async () => {
    const band = await scanPart({ band: "1" }, rows);
    expect(band.asked[0]).toContain("ONE SLICE");
    expect(band.body.receipt.items.map((item) => item.name)).toEqual(["Kafa Grand Gold 200g"]);
    expect([band.body.edges, band.body.receipt.cutBelow]).toEqual([undefined, undefined]);

    const whole = await scanPart({}, rows);
    expect(whole.asked[0]).not.toMatch(/ONE SLICE|ONE OF SEVERAL PHOTOS/);
    expect(whole.body.receipt.items.map((item) => item.name)).toEqual(["(cut)", "Kafa Grand Gold 200g"]);
    expect([whole.body.edges, whole.body.receipt.cutBelow]).toEqual([undefined, undefined]);
  });
});
