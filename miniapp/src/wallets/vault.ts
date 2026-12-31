// Room on this device for what happened at the wallets. An address may have
// thousands of transfers, and all of them are kept, so that they are there
// at once the next time and aren't asked for again. The device's own store
// (Telegram's, or the browser's) has a few megabytes for everything the app
// keeps, the splits that wait to be sent among it: what is large goes to
// the browser's database instead, where there is room.
//
// Nothing here is the only copy of anything: it can all be read from the
// networks again, and what the user said about a transfer is in their log.

import type { LocalStore } from "@nonbank/core";

export interface Room {
  /** As many of the latest moves of one wallet as there is room for. */
  most: number;
  /** What was kept under a key, or null. */
  get(key: string): Promise<unknown>;
  /** Keeps a value; null takes it away. */
  set(key: string, value: unknown): Promise<void>;
}

/** Where there is room: this many moves of a wallet. One person's wallet has fewer; an exchange's would never end. */
export const MANY = 10_000;
/** Where there is none to speak of: as many as were kept before there was another place. */
export const FEW = 300;

const NAME = "nonbank";
const KEPT = "kept";
/** A web view that doesn't say in this long whether it has a database is taken to have none. */
const OPEN_MS = 2500;

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let said = false;
    const say = (base: IDBDatabase | null) => {
      // Too late: nobody is waiting for it any more.
      if (said) return void base?.close();
      said = true;
      resolve(base);
    };
    try {
      const asked = indexedDB.open(NAME, 1);
      setTimeout(() => say(null), OPEN_MS);
      asked.onupgradeneeded = () => { asked.result.createObjectStore(KEPT); };
      asked.onsuccess = () => {
        // Whoever else wants the database for itself gets it: this one is opened again when it is needed (`through`).
        asked.result.onversionchange = () => asked.result.close();
        say(asked.result);
      };
      asked.onerror = () => say(null);
      asked.onblocked = () => say(null);
    } catch {
      // A private window, or a frame that may keep nothing.
      say(null);
    }
  });
}

function read(base: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const asked = base.transaction(KEPT).objectStore(KEPT).get(key);
    asked.onsuccess = () => resolve(asked.result ?? null);
    asked.onerror = () => reject(asked.error);
  });
}

function write(base: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const change = base.transaction(KEPT, "readwrite");
    if (value === null) change.objectStore(KEPT).delete(key);
    else change.objectStore(KEPT).put(value, key);
    change.oncomplete = () => resolve();
    change.onerror = change.onabort = () => reject(change.error);
  });
}

/**
 * The room there is on this device. `local` is its own store, for one
 * user already; `prefix` tells the users of one device apart in the
 * database, which is one for all of them.
 */
export async function roomOf(local: LocalStore, prefix: string): Promise<Room> {
  const plain = (most: number): Room => ({
    most,
    get: async (key) => {
      const text = await local.get(key);
      return text ? JSON.parse(text) as unknown : null;
    },
    set: (key, value) => local.set(key, value === null ? "" : JSON.stringify(value)),
  });
  if (local.roomy) return plain(MANY);
  const first = typeof indexedDB === "undefined" ? null : await open();
  if (!first) return plain(FEW);
  let base = first;
  /**
   * The system closes the database of an app that was out of sight for long, and every question to it fails from then on: it is
   * opened once more then, and asked again.
   */
  const through = async <T>(work: (base: IDBDatabase) => Promise<T>): Promise<T> => {
    try {
      return await work(base);
    } catch (error) {
      const again = await open();
      if (!again) throw error;
      base = again;
      return work(again);
    }
  };
  const before = plain(FEW);
  /** What has been moved over from the device's own store, where earlier versions kept it. */
  const moved = new Set<string>();
  return {
    most: MANY,
    get: async (key) => (await through((base) => read(base, prefix + key)).catch(() => null)) ?? before.get(key),
    set: async (key, value) => {
      await through((base) => write(base, prefix + key, value));
      if (moved.has(key)) return;
      moved.add(key);
      // It is here now: the few megabytes of the other place are for what has no other.
      void before.set(key, null).catch(() => {});
    },
  };
}
