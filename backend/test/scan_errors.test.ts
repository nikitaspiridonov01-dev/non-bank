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
