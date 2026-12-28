import { beforeEach, describe, expect, it } from "vitest";
import { CHUNK, CloudLog, type CloudStore, type LocalStore, LogFullError, MAX_KEYS } from "../src/index.ts";
import { seeded } from "./random.ts";

/** Telegram's cloud: shared by all devices, with real limits and optional failures. */
class FakeCloud implements CloudStore {
  data = new Map<string, string>();
  writes: string[] = [];
  reads: string[][] = [];
  failNext = 0;
  /** Called before every write takes effect: lets tests interleave devices. */
  beforeSet: ((key: string) => Promise<void> | void) | null = null;
  /** Holds an answer back after it was read: a slow connection. */
  afterGet: ((keys: readonly string[]) => Promise<void> | void) | null = null;
  #calls = 0;

  /** The order of keys is not promised, so every call gives another one. */
  async keys() {
    await tick();
    const keys = [...this.data.keys()].sort();
    return this.#calls++ % 2 === 0 ? keys : keys.reverse();
  }
  async get(keys: readonly string[]) {
    await tick();
    this.reads.push([...keys]);
    const values = Object.fromEntries(keys.map((key) => [key, this.data.get(key) ?? ""]));
    await this.afterGet?.(keys);
    return values;
  }
  async set(key: string, value: string) {
    await tick();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(key)) throw new Error(`KEY_INVALID ${key}`);
    if (value.length > 4096) throw new Error("VALUE_TOO_LONG");
    if (!this.data.has(key) && this.data.size >= MAX_KEYS) throw new Error("QUOTA_EXCEEDED");
    await this.beforeSet?.(key);
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("NETWORK");
    }
    this.writes.push(key);
    this.data.set(key, value);
  }
  async remove(keys: readonly string[]) {
    await tick();
    for (const key of keys) this.data.delete(key);
  }
}

class FakeLocal implements LocalStore {
  data = new Map<string, string>();
  async get(key: string) { return this.data.get(key) ?? null; }
  async set(key: string, value: string) { this.data.set(key, value); }
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

let cloud: FakeCloud;
let clock: number;
beforeEach(() => {
  cloud = new FakeCloud();
  clock = 1_800_000_000_000;
});

const device = (name: string, local: LocalStore = new FakeLocal(), skew = 0) =>
  new CloudLog({ cloud, local, device: name, now: () => clock + skew });
const start = async (name: string, local?: LocalStore, skew?: number) => {
  const log = device(name, local, skew);
  await log.loadLocal();
  await log.refresh();
  return log;
};
const contents = (log: CloudLog) => Object.fromEntries([...log.list()].sort(([a], [b]) => (a < b ? -1 : 1)));

describe("one device", () => {
  it("remembers what was put, and forgets what was removed", async () => {
    const log = await start("phone");
    await log.put([["a", 1], ["b", { x: "ж🐱" }]]);
    await log.put([["a", 2]]);
    await log.remove(["b", "never-there"]);
    expect(contents(log)).toEqual({ a: 2 });
    expect(log.get("b")).toBeUndefined();

    const again = await start("phone");
    expect(contents(again)).toEqual({ a: 2 });
  });

  it("knows what was there, also once it is removed", async () => {
    const log = await start("phone");
    await log.put([["e:1", "coffee"]]);
    await log.remove(["e:1"]);
    expect([log.get("e:1"), log.seen("e:1"), log.seen("e:2")]).toEqual([undefined, true, false]);
    // And on every other device.
    expect((await start("desk")).seen("e:1")).toBe(true);
  });

  it("lists by prefix", async () => {
    const log = await start("phone");
    await log.put([["e:1", 1], ["r:1", 2], ["e:2", 3]]);
    expect([...log.list("e:")]).toEqual([["e:1", 1], ["e:2", 3]]);
  });

  it("shows a change before the cloud has it, and uploads a burst in one go", async () => {
    const log = await start("phone");
    cloud.writes = [];
    const saved = Promise.all([log.put([["a", 1]]), log.put([["b", 2]]), log.put([["c", 3]])]);
    expect(contents(log)).toEqual({ a: 1, b: 2, c: 3 });
    expect(log.unsent).toBe(3);
    await saved;
    expect(log.unsent).toBe(0);
    expect(cloud.writes).toEqual(["t_phone_0", "m_phone"]);
  });

  it("starts a new piece only when the last one is full", async () => {
    const log = await start("phone");
    const long = "x".repeat(900);
    for (let i = 0; i < 9; i++) await log.put([[`n${i}`, long]]);
    expect([...cloud.data.keys()].sort()).toEqual(["m_phone", "t_phone_0", "t_phone_1", "t_phone_2"]);
    for (const [key, value] of cloud.data) if (key.startsWith("t_")) expect(value.length).toBeLessThanOrEqual(CHUNK);
    expect(Object.keys(contents(await start("other")))).toHaveLength(9);
  });

  it("refuses an entry that can't fit, and keeps working", async () => {
    const log = await start("phone");
    expect(() => log.put([["big", "x".repeat(CHUNK)]])).toThrow(RangeError);
    await log.put([["ok", 1]]);
    expect(contents(log)).toEqual({ ok: 1 });
  });

  it("starts from local storage before the cloud answers", async () => {
    const local = new FakeLocal();
    const log = await start("phone", local);
    await log.put([["a", 1]]);

    const next = device("phone", local);
    await next.loadLocal();
    expect(contents(next)).toEqual({ a: 1 });
    cloud.reads = [];
    expect(await next.refresh()).toBe(false);
    expect(cloud.reads).toEqual([["m_phone"], []].filter((keys) => keys.length > 0));
  });

  it("adds to what is in the cloud, not to an old local copy", async () => {
    const local = new FakeLocal();
    const log = await start("phone", local);
    await log.put([["a", 1]]);
    const old = new Map(local.data);
    await log.put([["b", 2]]);

    local.data = old;
    const next = device("phone", local);
    await next.loadLocal();
    await next.put([["c", 3]]);
    expect(contents(await start("other"))).toEqual({ a: 1, b: 2, c: 3 });
  });

  it("doesn't mix up a slow refresh and a change made meanwhile", async () => {
    await (await start("phone")).put([["a", 1]]);

    // The first screen is still loading when the user adds something.
    const phone = device("phone");
    let held = false;
    cloud.afterGet = async (keys) => {
      if (held || !keys.includes("t_phone_0")) return;
      held = true;
      for (let i = 0; i < 12; i++) await tick();
    };
    const refreshed = phone.refresh();
    for (let i = 0; i < 4; i++) await tick();
    await phone.put([["b", 2]]);
    await refreshed;
    expect(contents(phone)).toEqual({ a: 1, b: 2 });
    await phone.put([["c", 3]]);
    expect(contents(await start("other"))).toEqual({ a: 1, b: 2, c: 3 });
  });

  it("fetches again what local storage lost", async () => {
    const local = new FakeLocal();
    const log = await start("phone", local);
    await log.put([["a", 1]]);
    local.data.delete("t_phone_0");
    expect(contents(await start("phone", local))).toEqual({ a: 1 });
  });

  it("survives a damaged line", async () => {
    const log = await start("phone");
    await log.put([["a", 1], ["b", 2]]);
    cloud.data.set("t_phone_0", `{oops\n${cloud.data.get("t_phone_0")}\n[1,2]\n["c"]`);
    cloud.data.set("m_phone", "9.9");
    expect(contents(await start("phone"))).toEqual({ a: 1, b: 2 });
  });
});

describe("without a connection", () => {
  it("keeps unsent changes and sends them on the next one", async () => {
    const log = await start("phone");
    cloud.failNext = 1;
    await expect(log.put([["a", 1]])).rejects.toThrow("NETWORK");
    expect(contents(log)).toEqual({ a: 1 });
    expect(log.unsent).toBe(1);
    await log.put([["b", 2]]);
    expect(log.unsent).toBe(0);
    expect(contents(await start("other"))).toEqual({ a: 1, b: 2 });
  });

  it("sends them after a restart too", async () => {
    const local = new FakeLocal();
    const log = await start("phone", local);
    cloud.failNext = 1;
    await expect(log.put([["a", 1]])).rejects.toThrow();

    const next = await start("phone", local);
    expect(next.unsent).toBe(0);
    expect(contents(await start("other"))).toEqual({ a: 1 });
  });

  it("doesn't lose a change when only the stamp failed to upload", async () => {
    const log = await start("phone");
    await log.put([["a", 1]]);
    const other = await start("other");
    let calls = 0;
    cloud.beforeSet = (key) => {
      if (key === "m_phone" && calls++ === 0) throw new Error("NETWORK");
    };
    await expect(log.put([["a", 2]])).rejects.toThrow("NETWORK");
    await log.flush();
    await other.refresh();
    expect(contents(other)).toEqual({ a: 2 });
    expect(cloud.data.get("t_phone_0")!.split("\n")).toHaveLength(2);
  });

  it.each(["during the upload", "while the upload is being wrapped up"])("sends a line added %s", async (when) => {
    const local = new FakeLocal();
    const log = await start("phone", local);
    let late: Promise<void> | null = null;
    const add = () => { late ??= log.put([["late", 1]]); };
    if (when === "during the upload") {
      cloud.beforeSet = (key) => { if (key === "m_phone") add(); };
    } else {
      const set = local.set.bind(local);
      local.set = async (key, value) => {
        await set(key, value);
        if (key === "pending" && value === "") add();
      };
    }
    await log.put([["a", 1]]);
    await late;
    expect(late).not.toBeNull();
    expect(log.unsent).toBe(0);
    expect(contents(await start("other"))).toEqual({ a: 1, late: 1 });
  });
});

describe("several devices", () => {
  it("keeps both changes made at the same moment", async () => {
    const [phone, laptop] = await Promise.all([start("phone"), start("laptop")]);
    await Promise.all([phone.put([["p", 1]]), laptop.put([["l", 2]])]);
    await Promise.all([phone.refresh(), laptop.refresh()]);
    expect(contents(phone)).toEqual({ p: 1, l: 2 });
    expect(contents(laptop)).toEqual({ p: 1, l: 2 });
  });

  it("lets the later change of the same entry win", async () => {
    const phone = await start("phone");
    await phone.put([["a", "phone"]]);
    const laptop = await start("laptop");
    clock += 1000;
    await laptop.put([["a", "laptop"]]);
    await phone.refresh();
    expect(phone.get("a")).toBe("laptop");
  });

  it("lets a change made after seeing another win, even with a slow clock", async () => {
    const phone = await start("phone");
    await phone.put([["a", "phone"]]);
    const slow = await start("slow", undefined, -3_600_000);
    await slow.put([["a", "slow"]]);
    await phone.refresh();
    expect(phone.get("a")).toBe("slow");
  });

  it("agrees on a winner when two devices write in the same millisecond", async () => {
    const [phone, laptop] = await Promise.all([start("phone"), start("laptop")]);
    await Promise.all([phone.put([["a", "phone"]]), laptop.put([["a", "laptop"]])]);
    // Whatever order the devices are read in, the winner is the same.
    await phone.refresh();
    await laptop.refresh();
    expect(phone.get("a")).toBe("phone");
    expect(laptop.get("a")).toBe("phone");
    expect((await start("fresh1")).get("a")).toBe("phone");
    expect((await start("fresh2")).get("a")).toBe("phone");
  });

  it("removes on every device", async () => {
    const phone = await start("phone");
    await phone.put([["a", 1]]);
    const laptop = await start("laptop");
    clock += 1;
    await laptop.remove(["a"]);
    await phone.refresh();
    expect(contents(phone)).toEqual({});
  });

  it("fetches only the pieces that changed", async () => {
    const phone = await start("phone");
    const long = "x".repeat(900);
    for (let i = 0; i < 9; i++) await phone.put([[`n${i}`, long]]);
    const laptop = await start("laptop");
    await phone.put([["one-more", 1]]);
    cloud.reads = [];
    expect(await laptop.refresh()).toBe(true);
    expect(cloud.reads.flat().filter((key) => key.startsWith("t_"))).toEqual(["t_phone_2"]);
  });

  it("stays consistent through random edits, failures and restarts", async () => {
    const random = seeded(3);
    const names = ["phone", "laptop", "tablet"];
    const locals = new Map(names.map((name) => [name, new FakeLocal()]));
    const logs = new Map<string, CloudLog>();
    for (const name of names) logs.set(name, await start(name, locals.get(name)));
    for (let step = 0; step < 250; step++) {
      clock += Math.floor(random() * 5);
      const name = names[Math.floor(random() * names.length)]!;
      const log = logs.get(name)!;
      const roll = random();
      if (roll < 0.1) cloud.failNext = 1;
      if (roll < 0.6) await log.put([[`k${Math.floor(random() * 30)}`, step]]).catch(() => {});
      else if (roll < 0.75) await log.remove([`k${Math.floor(random() * 30)}`]).catch(() => {});
      else if (roll < 0.9) await log.refresh().catch(() => {});
      else if (roll < 0.95) await log.compact().catch(() => {});
      else logs.set(name, await start(name, locals.get(name)).catch(() => log));
    }
    cloud.failNext = 0;
    for (const log of logs.values()) await log.flush();
    for (const log of logs.values()) await log.refresh();
    const [first, ...rest] = [...logs.values()].map(contents);
    expect(Object.keys(first!).length).toBeGreaterThan(5);
    for (const other of rest) expect(other).toEqual(first);
    expect(contents(await start("fresh"))).toEqual(first);
  });
});

describe("compact", () => {
  const fill = async (log: CloudLog) => {
    for (let i = 0; i < 40; i++) {
      clock += 1;
      await log.put([[`k${i % 5}`, `${i}`.repeat(200)]]);
    }
  };

  it("frees space and keeps the contents", async () => {
    const log = await start("phone");
    await fill(log);
    const before = contents(log);
    const pieces = cloud.data.size;
    expect(log.worthCompacting).toBe(true);
    await log.compact();
    expect(cloud.data.size).toBeLessThan(pieces);
    expect(contents(log)).toEqual(before);
    expect(contents(await start("other"))).toEqual(before);
    expect(log.worthCompacting).toBe(false);
  });

  it("loses nothing when it stops halfway", async () => {
    for (let failAt = 0; failAt < 4; failAt++) {
      cloud = new FakeCloud();
      const log = await start("phone");
      await fill(log);
      await log.put([["keep", "me"]]);
      const before = contents(log);
      let writes = 0;
      cloud.beforeSet = () => {
        if (writes++ === failAt) throw new Error("NETWORK");
      };
      await log.compact().catch(() => {});
      cloud.beforeSet = null;
      expect(contents(await start("other"))).toEqual(before);
    }
  });

  it("leaves a line where it is while what replaces it is still on its way", async () => {
    const log = await start("phone");
    await fill(log);
    // The change comes when compacting has begun, and its upload waits for the end of that.
    let late: Promise<void> | null = null;
    let seen: unknown;
    cloud.afterGet = () => { late ??= log.put([["k3", "later"]]); };
    let compacted = false;
    cloud.beforeSet = async (key) => {
      if (compacted) {
        // The first write of the upload: what another device finds until then.
        cloud.beforeSet = null;
        seen = (await start("other")).get("k3");
      }
      compacted = key === "m_phone";
    };
    await log.compact();
    await late;
    cloud.afterGet = null;
    expect(seen).toBe("38".repeat(200));
    expect((await start("another")).get("k3")).toBe("later");
  });

  it("never shows another device an old piece in place of a new one", async () => {
    const half = (letter: string) => letter.repeat(1900);
    const phone = await start("phone");
    for (const letter of "xyz") await phone.put([["k", half(letter)]]);
    expect(cloud.data.has("t_phone_1")).toBe(true);
    const laptop = await start("laptop");

    // One piece is left; then the second one comes back with other contents,
    // written as many times as the one the laptop remembers.
    await phone.compact();
    expect(cloud.data.has("t_phone_1")).toBe(false);
    await phone.put([["n", half("n")]]);
    await phone.put([["m", half("m")]]);
    expect(cloud.data.has("t_phone_1")).toBe(true);
    await laptop.refresh();
    expect(contents(laptop)).toEqual(contents(phone));
  });

  it("doesn't bring back something removed whose old line lives in another log", async () => {
    const phone = await start("phone");
    await phone.put([["a", 1]]);
    const laptop = await start("laptop");
    clock += 1;
    await laptop.remove(["a"]);
    clock += 400 * 86_400_000;
    await laptop.compact();
    expect(contents(await start("fresh"))).toEqual({});
  });

  it("forgets an old removal once nothing needs it", async () => {
    const phone = await start("phone");
    await phone.put([["a", 1]]);
    clock += 1;
    await phone.remove(["a"]);
    clock += 400 * 86_400_000;
    await phone.compact();
    expect(cloud.data.get("t_phone_0")).toBeUndefined();
    expect(contents(await start("fresh"))).toEqual({});
  });
});

describe("limits", () => {
  it("says when the storage is full instead of failing silently", async () => {
    const log = await start("phone");
    await log.put([["a", "x".repeat(3000)]]);
    for (let i = 0; cloud.data.size < MAX_KEYS; i++) cloud.data.set(`m_old${i}`, "0");
    await log.refresh();
    expect(log.usage).toBeGreaterThan(0.99);
    await expect(log.put([["b", "x".repeat(3000)]])).rejects.toThrow(LogFullError);
    expect(log.unsent).toBe(1);
  });

  /** A log of so many pieces with four lines each, in a cloud that has no room for another. */
  const crowded = async (pieces: number, local?: FakeLocal, name = "phone") => {
    cloud = new FakeCloud();
    const log = await start(name, local);
    for (let i = 0; i < pieces * 4; i++) {
      clock += 1;
      await log.put([[`k${i}`, `${i % 10}`.repeat(950)]]);
    }
    for (let i = 0; cloud.data.size < MAX_KEYS; i++) cloud.data.set(`m_old${i}`, "0");
    await log.refresh();
    expect(log.usage).toBe(1);
    return log;
  };

  it("puts what is new where something was deleted, once there can be no more pieces", async () => {
    const log = await crowded(5);
    await expect(log.put([["new", "n".repeat(900)]])).rejects.toThrow(LogFullError);
    // Something in the middle goes: that makes room for what was waiting, and for nothing more.
    clock += 1;
    await log.remove(["k9"]);
    expect([log.unsent, log.usage, cloud.data.size]).toEqual([0, 1, MAX_KEYS]);
    expect(contents(await start("other"))).toEqual(contents(log));
    expect([log.get("k9"), log.get("new")]).toEqual([undefined, "n".repeat(900)]);
    await expect(log.put([["more", "m".repeat(900)]])).rejects.toThrow(LogFullError);
    // An entry that is changed takes the place it had.
    await log.remove(["k1", "k2"]);
    clock += 1;
    await log.put([["k14", "changed".repeat(130)]]);
    expect(log.unsent).toBe(0);
    expect(contents(await start("other"))).toEqual(contents(log));
  });

  it("writes over nothing the cloud has no newer line of yet", async () => {
    const log = await crowded(4);
    // Two changes at once, and the second one is too long for any piece: what it changes must not make room for the first.
    clock += 1;
    await expect(log.put([["new", "n".repeat(900)], ["k5", "b".repeat(1900)]])).rejects.toThrow(LogFullError);
    expect(log.unsent).toBe(2);
    expect([log.get("k5"), (await start("other")).get("k5")]).toEqual(["b".repeat(1900), "5".repeat(950)]);
    // What fits where the old line was goes there, and the one after it waits.
    clock += 1;
    const next = await crowded(4, undefined, "tablet");
    await expect(next.put([["k0", "a".repeat(950)], ["k6", "c".repeat(1900)]])).rejects.toThrow(LogFullError);
    expect(next.unsent).toBe(1);
    const seen = await start("another");
    expect([seen.get("k0"), seen.get("k6")]).toEqual(["a".repeat(950), "6".repeat(950)]);
  });

  it("loses nothing through random edits in a cloud that is full", async () => {
    const random = seeded(11);
    const local = new FakeLocal();
    let log = await crowded(6, local);
    for (let step = 0; step < 300; step++) {
      clock += 1;
      const id = `k${Math.floor(random() * 30)}`;
      const roll = random();
      if (roll < 0.1) cloud.failNext = 1;
      if (roll < 0.5) await log.put([[id, `${step}`.repeat(1 + Math.floor(random() * 250))]]).catch(() => {});
      else if (roll < 0.85) await log.remove([id]).catch(() => {});
      else if (roll < 0.93) await log.compact().catch(() => {});
      else log = await start("phone", local).catch(() => log);
      expect(cloud.data.size).toBeLessThanOrEqual(MAX_KEYS);
    }
    cloud.failNext = 0;
    // Room for all that waits.
    for (const key of [...cloud.data.keys()].filter((name) => name.startsWith("m_old")).slice(0, 40)) cloud.data.delete(key);
    await log.refresh();
    await log.flush();
    expect([log.unsent, Object.keys(contents(log)).length > 5]).toEqual([0, true]);
    expect(contents(await start("other"))).toEqual(contents(log));
  });

  it("erases everything, for every device and from this one's memory", async () => {
    const local = new FakeLocal();
    const phone = await start("phone", local);
    await phone.put(Array.from({ length: 150 }, (_, i) => [`e:${i}`, "x".repeat(60)] as const));
    const laptopLocal = new FakeLocal();
    const laptop = await start("laptop", laptopLocal);
    await laptop.put([["s:settings", { currency: "EUR" }]]);
    await phone.refresh();
    expect(cloud.data.size).toBeGreaterThan(4);

    await phone.erase();
    expect([...cloud.data.keys()]).toEqual([]);
    expect(contents(phone)).toEqual({});
    expect([phone.usage, phone.unsent]).toEqual([0, 0]);
    // Nothing of it is left on the device: the next start has nothing to show.
    expect([...local.data.values()].filter((value) => value !== "")).toEqual([]);
    expect(contents(await start("phone", local))).toEqual({});

    // The other device still shows what it had, until it looks at the cloud.
    expect(Object.keys(contents(laptop))).toHaveLength(151);
    await laptop.refresh();
    expect(contents(laptop)).toEqual({});
    expect(contents(await start("laptop", laptopLocal))).toEqual({});

    // Life goes on from nothing.
    await phone.put([["e:new", 1]]);
    await laptop.refresh();
    expect(contents(laptop)).toEqual({ "e:new": 1 });
  });

  it("can be erased again when the first time stopped halfway", async () => {
    const phone = await start("phone");
    await phone.put(Array.from({ length: 150 }, (_, i) => [`e:${i}`, "x".repeat(60)] as const));
    const remove = cloud.remove.bind(cloud);
    // The connection breaks after the first key is gone.
    cloud.remove = async (keys) => { await remove(keys.slice(0, 1)); throw new Error("NETWORK"); };
    await expect(phone.erase()).rejects.toThrow("NETWORK");
    // The list of pieces went first: nobody sees the log any more, though pieces are left.
    expect(cloud.data.size).toBeGreaterThan(0);
    expect(contents(await start("tablet"))).toEqual({});
    cloud.remove = remove;
    await phone.erase();
    expect(cloud.data.size).toBe(0);
    expect(contents(phone)).toEqual({});
  });

  it("takes only simple device tags, because they become part of the keys", () => {
    expect(() => device("Phone 1")).toThrow(TypeError);
  });
});
