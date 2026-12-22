// A friend's new split with a scanned receipt, up to iOS 1.0.11: the split is
// uploaded first and its items seconds later. The recipient's app pulls the
// moment it hears of the split, and an app that finds no items then never
// asks again.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

const NOW = Math.floor(Date.UTC(2026, 11, 22, 18) / 1000);
const [FRIEND, ME] = ["brave-otter-2931", "calm-fox-1044"];
const PAIR = "a".repeat(64);
const CHECKSUM = "c".repeat(64);

function setup() {
  const { d1, raw } = testDatabase();
  const env = { DB: d1, ENV: "test", LOG_LEVEL: "silent", PER_DEVICE_DAILY_LIMIT: "60", PER_IP_DAILY_LIMIT: "3" } as unknown as Env;
  const background: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => background.push(p) } as unknown as ExecutionContext;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await worker.fetch(new Request(`https://non-bank.app${path}`, {
      method, headers: { "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }),
    }), env, ctx);
    return { status: res.status, body: await res.json() as Record<string, any> };
  };
  raw.prepare("INSERT INTO pairings (pair_hmac, created_at, status) VALUES (?, ?, 'active')").run(PAIR, NOW);
  return {
    raw, background, call,
    scanned: (user: string, secondsAgo: number) => raw.prepare(
      "INSERT INTO device_quotas (device_id, reset_at, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?)",
    ).run(user, NOW + 86_400, NOW - secondsAgo, NOW - secondsAgo),
    split: (version = 0) => call("POST", "/v1/sync/upload", {
      pair_hmac: PAIR, recipient_id: ME, sender_id: FRIEND, tx_sync_id: "dinner", version, op: "upsert", payload: "c2VjcmV0", checksum: CHECKSUM,
    }),
    items: () => call("POST", `/v1/share-items/${CHECKSUM}`, { payload: "aXRlbXM=" }),
    inbox: async () => (await call("GET", `/v1/sync/inbox?recipient_id=${ME}`)).body.deliveries.map((d: any) => d.tx_sync_id),
  };
}

beforeEach(() => void vi.useFakeTimers({ now: NOW * 1000 }));
afterEach(() => void vi.useRealTimers());

describe("a new split whose receipt items are still on their way", () => {
  it("stays out of the friend's inbox until they are here", async () => {
    const { scanned, split, items, inbox } = setup();
    scanned(FRIEND, 90);
    expect((await split()).body).toEqual({ ok: true, applied: true });
    expect(await inbox()).toEqual([]);
    await items();
    expect(await inbox()).toEqual(["dinner"]);
  });

  it("isn't kept back for longer than the items may take", async () => {
    const { scanned, split, inbox } = setup();
    scanned(FRIEND, 90);
    await split();
    vi.setSystemTime((NOW + 24) * 1000);
    expect(await inbox()).toEqual([]);
    vi.setSystemTime((NOW + 26) * 1000);
    expect(await inbox()).toEqual(["dinner"]);
  });

  it("comes at once from someone who hasn't scanned anything lately", async () => {
    const { scanned, split, inbox } = setup();
    scanned(FRIEND, 3 * 3600);
    scanned(ME, 60); // the recipient's own scan says nothing
    await split();
    expect(await inbox()).toEqual(["dinner"]);
  });

  it("comes at once when it is an edit: its items are uploaded first", async () => {
    const { scanned, split, inbox } = setup();
    scanned(FRIEND, 90);
    await split(1);
    expect(await inbox()).toEqual(["dinner"]);
  });

  it("wakes the friend's phone only when the items are here", async () => {
    const { raw, scanned, split, items, background } = setup();
    // Without the keys of APNs no push is sent, but the wait is the same.
    scanned(FRIEND, 90);
    await split();
    let pushed = false;
    const push = Promise.all(background).then(() => { pushed = true; });
    await vi.advanceTimersByTimeAsync(5000);
    expect(pushed).toBe(false);
    await items();
    await vi.advanceTimersByTimeAsync(2000);
    await push;
    expect(pushed).toBe(true);
    expect(raw.prepare("SELECT count(*) AS n FROM share_items").get()).toEqual({ n: 1 });
  });
});

describe("the budget of one network", () => {
  it("isn't used up by phones that ask for news every minute", async () => {
    const { inbox, items, raw } = setup(); // a budget of 3 scans a day
    for (let i = 0; i < 10; i++) expect(await inbox()).toEqual([]);
    expect((await items()).status).toBe(201);
    expect(raw.prepare("SELECT parse_today FROM ip_quotas").all()).toEqual([{ parse_today: 11 }]);
    expect(raw.prepare("SELECT ip_hash FROM ip_quotas WHERE ip_hash NOT LIKE 'sync:%'").all()).toEqual([]);
  });
});

describe("the items of a long receipt", () => {
  it("fit: 200 lines with names and assignees", async () => {
    const { call } = setup();
    const lines = Array.from({ length: 200 }, (_, i) => ({ n: `Kafa tradicionalna Jacobs 200g/KOM ${i}`, q: 2, p: 459.99, t: 919.98, a: ["__me__", FRIEND] }));
    const payload = Buffer.from(JSON.stringify(lines)).toString("base64");
    expect(payload.length).toBeGreaterThan(20_000);
    expect((await call("POST", `/v1/share-items/${CHECKSUM}`, { payload })).status).toBe(201);
    expect((await call("GET", `/v1/share-items/${CHECKSUM}`)).body).toEqual({ payload });
    expect((await call("POST", `/v1/share-items/${"d".repeat(64)}`, { payload: "A".repeat(70_000) })).status).toBe(413);
  });
});
