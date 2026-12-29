import { describe, expect, it } from "vitest";
import { ACCESS_ID, ACCESS_MARK, ACCESS_PART, ACCESS_SEALED, ACCESS_SECRET, ACCESS_SECRET_LENGTH, accessId, lockOf, monthOf, wallTime } from "../src/access/index.ts";
import { Book, CloudLog, makeBackup, randomId, writeBackup } from "../src/index.ts";

const secret = () => randomId(ACCESS_SECRET_LENGTH, (bytes) => crypto.getRandomValues(bytes));

describe("the lock on a copy", () => {
  it("opens with the secret it was locked with, whatever is in it", async () => {
    const mine = secret();
    expect(mine).toMatch(ACCESS_SECRET);
    const lock = await lockOf(mine);
    // As much as a month can hold, and in every alphabet there is.
    const rows = Array.from({ length: 900 }, (_, i) => ({ id: `e${i}`, title: `Кофе ${i} ☕ ñandú`, amount: i * 7, note: "x".repeat(i % 40) }));
    for (const text of ["", "[]", "Ужин с Борисом 🍝", JSON.stringify(rows)]) {
      const sealed = await lock.seal("2026-12", text);
      expect(sealed).toMatch(ACCESS_SEALED);
      expect(await (await lockOf(mine)).open("2026-12", sealed)).toBe(text);
    }
    // Lists pack well: what travels and what is kept is a fraction of the text.
    const text = JSON.stringify(rows);
    expect((await lock.seal("2026-12", text)).length).toBeLessThan(text.length / 3);
  });

  it("never looks the same twice, and says nothing of what is in it", async () => {
    const lock = await lockOf(secret());
    const [one, two] = [await lock.seal("about", "the same"), await lock.seal("about", "the same")];
    expect(one).not.toBe(two);
    expect(one.slice(1, 13)).not.toBe(two.slice(1, 13));
  });

  it("stays shut for another secret, for another part, and when it was tampered with", async () => {
    const lock = await lockOf(secret());
    const sealed = await lock.seal("2026-12", "[1]");
    await expect((await lockOf(secret())).open("2026-12", sealed)).rejects.toThrow();
    await expect(lock.open("2026-11", sealed)).rejects.toThrow();
    const at = sealed.length - 6;
    await expect(lock.open("2026-12", sealed.slice(0, at) + (sealed[at] === "A" ? "B" : "A") + sealed.slice(at + 1))).rejects.toThrow();
  });

  it("works where nothing can be packed", async () => {
    const was = globalThis.CompressionStream;
    try {
      for (const none of [undefined, class { constructor() { throw new TypeError("no such format"); } }]) {
        Object.assign(globalThis, { CompressionStream: none });
        const lock = await lockOf(secret());
        const sealed = await lock.seal("2026-12", "[1,2,3]");
        expect(sealed[0]).toBe("j");
        expect(await lock.open("2026-12", sealed)).toBe("[1,2,3]");
      }
    } finally {
      Object.assign(globalThis, { CompressionStream: was });
    }
  });

  it("is known by a name the secret can't be told from, and marks what is in a part", async () => {
    const mine = secret();
    const lock = await lockOf(mine);
    expect(lock.id).toMatch(ACCESS_ID);
    expect(lock.id).toBe(await accessId(mine));
    expect(lock.id).not.toContain(mine.slice(0, 6));
    expect(await accessId(secret())).not.toBe(lock.id);
    const mark = await lock.mark("2026-12", "[1]");
    expect(mark).toMatch(ACCESS_MARK);
    // The same as long as it is the same, on every device of the user's.
    expect(await (await lockOf(mine)).mark("2026-12", "[1]")).toBe(mark);
    for (const other of [await lock.mark("2026-12", "[2]"), await lock.mark("2026-11", "[1]"), await (await lockOf(secret())).mark("2026-12", "[1]")]) expect(other).not.toBe(mark);
  });
});

describe("what a copy is made of", () => {
  it("has a part for every month, and one for what they are read with", () => {
    for (const part of ["about", "2026-12", "1999-01"]) expect(part).toMatch(ACCESS_PART);
    for (const part of ["", "2026", "2026-13", "2026-00", "2026-1", "about ", "2026-12-01", "ABOUT"]) expect(part).not.toMatch(ACCESS_PART);
  });

  it("tells a moment by the clock on the wall", () => {
    const at = wallTime(new Date(2026, 0, 5, 7, 4).getTime() / 1000);
    expect(at).toBe("2026-01-05T07:04");
    expect(monthOf(at)).toBe("2026-01");
  });

  it("the secret is in no file the user can send to somebody", async () => {
    const kept = new Map<string, string>();
    const book = new Book(new CloudLog({
      cloud: {
        keys: async () => [...kept.keys()], get: async (keys) => Object.fromEntries(keys.map((key) => [key, kept.get(key) ?? ""])),
        set: async (key, value) => void kept.set(key, value), remove: async (keys) => keys.forEach((key) => kept.delete(key)),
      },
      local: { get: async () => null, set: async () => {} }, device: "phone",
    }));
    expect(book.settings().access).toBe("");
    const mine = secret();
    await book.saveSettings({ currency: "EUR", access: mine });
    expect(book.settings().access).toBe(mine);
    expect(writeBackup(makeBackup(book, { id: "u1", name: "Anna" }, [], 1))).not.toContain(mine);
  });
});
