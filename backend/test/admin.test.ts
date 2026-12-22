import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../src/index.ts";
import { MIN_ADMIN_TOKEN_LENGTH, isAdminRequest } from "../src/admin.ts";

const TOKEN = "a".repeat(MIN_ADMIN_TOKEN_LENGTH) + "-admin-token";

// Records every D1 query and Workers AI call, so a test can prove a request
// never reached the provider probe (which bumps the per-IP quota in D1
// first, then calls every provider).
function fakeEnv(adminToken?: string) {
  const queries: string[] = [];
  const aiCalls: unknown[] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      const statement = {
        bind: () => statement,
        run: async () => ({ success: true }),
        first: async () => null,
        all: async () => ({ results: [] }),
      };
      return statement;
    },
  };
  const env = {
    DB: db,
    AI: { run: async (...args: unknown[]) => { aiCalls.push(args); return {}; } },
    ENV: "test",
    LOG_LEVEL: "error",
    PER_DEVICE_DAILY_LIMIT: "60",
    ADMIN_TOKEN: adminToken,
  } as unknown as Env;
  return { env, queries, aiCalls };
}

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

function post(path: string, authorization?: string): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (authorization) headers.authorization = authorization;
  return new Request(`https://non-bank.app${path}`, { method: "POST", headers, body: "{}" });
}

describe("/v1/admin/* routes", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Any outbound call would be a provider request — none may happen here.
    fetchSpy = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers 404 to the probe while ADMIN_TOKEN is unset, even with a token", async () => {
    const { env, queries } = fakeEnv(undefined);
    const res = await worker.fetch(post("/v1/admin/test-providers", `Bearer ${TOKEN}`), env, ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found", path: "/v1/admin/test-providers" });
    expect(queries).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("answers 404 without the header, with a wrong token, or with another scheme", async () => {
    const { env, queries } = fakeEnv(TOKEN);
    for (const auth of [undefined, `Bearer ${TOKEN}x`, `Bearer ${TOKEN.slice(1)}`, `Basic ${TOKEN}`, TOKEN]) {
      const res = await worker.fetch(post("/v1/admin/test-providers", auth), env, ctx);
      expect(res.status).toBe(404);
    }
    expect(queries).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("treats a short ADMIN_TOKEN as unset", async () => {
    const short = "short-token";
    const { env, queries } = fakeEnv(short);
    const res = await worker.fetch(post("/v1/admin/test-providers", `Bearer ${short}`), env, ctx);
    expect(res.status).toBe(404);
    expect(queries).toEqual([]);
  });

  it("runs the probe for the right token (here: rejected as not multipart, before any provider call)", async () => {
    const { env, queries } = fakeEnv(TOKEN);
    const res = await worker.fetch(post("/v1/admin/test-providers", `Bearer ${TOKEN}`), env, ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "bad_request" });
    expect(queries.length).toBeGreaterThan(0); // the per-IP quota was bumped
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("no longer serves the licence-acceptance route, token or not", async () => {
    const { env, aiCalls } = fakeEnv(TOKEN);
    for (const auth of [undefined, `Bearer ${TOKEN}`]) {
      const res = await worker.fetch(post("/v1/admin/accept-llama", auth), env, ctx);
      expect(res.status).toBe(404);
    }
    expect(aiCalls).toEqual([]);
  });
});

describe("isAdminRequest", () => {
  const req = (auth?: string) =>
    new Request("https://non-bank.app/v1/admin/test-providers", {
      headers: auth ? { authorization: auth } : {},
    });

  it("accepts only the exact bearer token", async () => {
    expect(await isAdminRequest(req(`Bearer ${TOKEN}`), TOKEN)).toBe(true);
    expect(await isAdminRequest(req(`Bearer  ${TOKEN}`), TOKEN)).toBe(false);
    expect(await isAdminRequest(req(`Bearer ${TOKEN} extra`), TOKEN)).toBe(false);
    expect(await isAdminRequest(req(`bearer ${TOKEN}`), TOKEN)).toBe(false);
    expect(await isAdminRequest(req(), TOKEN)).toBe(false);
    expect(await isAdminRequest(req(`Bearer ${TOKEN}`), undefined)).toBe(false);
    expect(await isAdminRequest(req(`Bearer ${TOKEN}`), "")).toBe(false);
  });
});
