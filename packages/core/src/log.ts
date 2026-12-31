// A small synced map on top of Telegram CloudStorage, for everything that
// stays with the user: personal expenses, repeat rules, categories, settings.
//
// CloudStorage has no "write if unchanged", so two devices that read, change
// and write the same key would lose one of the changes. Here every device
// writes only to its own keys and never touches another's. A change is a new
// line in the device's log; the newest line for an id wins everywhere.
//
// Keys:
//   t_<device>_<n>  the device's log, in pieces of up to CHUNK characters
//   m_<device>      a stamp per piece that grows with every write, so that
//                   other devices fetch only what changed
// Lines are JSON, one per change: [id, revision, value], or [id, revision]
// for a removal.

/** Telegram CloudStorage as promises. */
export interface CloudStore {
  keys(): Promise<string[]>;
  /** Missing keys come back absent or as an empty string. */
  get(keys: readonly string[]): Promise<Record<string, string>>;
  set(key: string, value: string): Promise<void>;
  remove(keys: readonly string[]): Promise<void>;
}

/** Storage on this device only, for a fast start. May lose everything at any time. */
export interface LocalStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** It has room for megabytes: nothing else needs to be found for what is large (the wallets of the app keep all that happened at an address). */
  roomy?: true;
}

/** CloudStorage takes values up to 4096 characters and 1024 keys per user. */
const MAX_VALUE = 4096;
export const CHUNK = 4000;
export const MAX_KEYS = 1024;
/** Keys asked for at once. */
const BATCH = 40;
/** Removals are remembered this long, for devices that were away. */
const TOMBSTONE_MS = 180 * 86_400_000;

export class LogFullError extends Error {
  constructor() {
    super("Telegram cloud storage is full");
    this.name = "LogFullError";
  }
}

type Line = { id: string; revision: number; value: unknown; removed: boolean };
type Entry = Line & { device: string };
/**
 * `stamps[i]` is the number of the write that last changed `chunks[i]`,
 * counted over the whole log. It is never used twice, even after pieces were
 * dropped and new ones took their place.
 */
type DeviceLog = { chunks: string[]; stamps: number[]; count: number };

export interface CloudLogOptions {
  cloud: CloudStore;
  local: LocalStore;
  /** This device's tag: lowercase letters and digits, kept in local storage. */
  device: string;
  now?: () => number;
}

export class CloudLog {
  readonly #cloud: CloudStore;
  readonly #local: LocalStore;
  readonly #device: string;
  readonly #now: () => number;

  /** Every device's log as last seen. */
  #logs = new Map<string, DeviceLog>();
  /** The winning line of every id, removals included. */
  #entries = new Map<string, Entry>();
  /** Highest revision seen, so an edit made after seeing another always wins. */
  #revision = 0;
  /** Lines not in the cloud yet. */
  #pending: string[] = [];
  #flushing: Promise<void> | null = null;
  /** Reading and writing the cloud take turns. */
  #turn: Promise<unknown> = Promise.resolve();
  /** The own log was read from the cloud in this session, so it can be appended to. */
  #synced = false;
  /** What local storage holds, to write only what changed. */
  #saved = new Map<string, string>();

  constructor({ cloud, local, device, now = Date.now }: CloudLogOptions) {
    if (!/^[a-z0-9]{3,16}$/.test(device)) throw new TypeError("bad device tag");
    this.#cloud = cloud;
    this.#local = local;
    this.#device = device;
    this.#now = now;
  }

  /** What this device remembers: shown at once, before the cloud answers. */
  async loadLocal(): Promise<void> {
    const [index, pending] = await Promise.all([this.#local.get("index"), this.#local.get("pending")]);
    if (index) {
      const logs = await Promise.all(
        index.split("|").map(async (part) => {
          const [device = "", manifest] = part.split(":");
          const { stamps, count } = parseManifest(manifest);
          const chunks = await Promise.all(stamps.map((_, i) => this.#local.get(`t_${device}_${i}`)));
          // A piece that is gone gets an impossible stamp, so it is fetched again.
          chunks.forEach((chunk, i) => { if (chunk === null) stamps[i] = -1; });
          return [device, { chunks: chunks.map((chunk) => chunk ?? ""), stamps, count }] as const;
        }),
      );
      this.#logs = new Map(logs);
    }
    if (pending) this.#pending = [...pending.split("\n"), ...this.#pending];
    this.#rebuild();
  }

  /**
   * Brings in what other devices wrote. Returns whether anything changed.
   * Unsent lines from an earlier session go out afterwards.
   */
  refresh(): Promise<boolean> {
    return this.#exclusive(() => this.#refresh());
  }

  async #refresh(): Promise<boolean> {
    const keys = await this.#cloud.keys();
    const devices = keys.filter((key) => key.startsWith("m_")).map((key) => key.slice(2));
    const manifests = await this.#read(devices.map((device) => `m_${device}`));

    const wanted: { device: string; index: number }[] = [];
    const logs = new Map<string, DeviceLog>();
    let changed = devices.length !== this.#logs.size;
    for (const device of devices) {
      const { stamps, count } = parseManifest(manifests[`m_${device}`]);
      const known = this.#logs.get(device);
      if (known?.count !== count) changed = true;
      const chunks: string[] = [];
      stamps.forEach((stamp, index) => {
        const same = known && known.stamps[index] === stamp;
        chunks.push(same ? known.chunks[index]! : "");
        if (!same) wanted.push({ device, index });
      });
      logs.set(device, { chunks, stamps, count });
    }
    const texts = await this.#read(wanted.map(({ device, index }) => `t_${device}_${index}`));
    for (const { device, index } of wanted) {
      logs.get(device)!.chunks[index] = texts[`t_${device}_${index}`] ?? "";
    }

    changed ||= wanted.length > 0;
    this.#logs = logs;
    this.#synced = true;
    if (changed) this.#rebuild();
    if (this.#pending.length > 0) await this.#drain();
    else if (changed) await this.#saveLocal();
    return changed;
  }

  get<T>(id: string): T | undefined {
    const entry = this.#entries.get(id);
    return entry && !entry.removed ? (entry.value as T) : undefined;
  }

  /** Current entries whose id starts with `prefix`. */
  *list<T>(prefix = ""): Generator<[id: string, value: T]> {
    for (const [id, entry] of this.#entries) {
      if (!entry.removed && id.startsWith(prefix)) yield [id, entry.value as T];
    }
  }

  /** Whether there is such an entry, or was one that has been removed. */
  seen(id: string): boolean {
    return this.#entries.has(id);
  }

  /** Values must survive JSON. The change is visible at once; the promise is the upload. */
  put(changes: Iterable<readonly [id: string, value: unknown]>): Promise<void> {
    for (const [id, value] of changes) this.#append({ id, value, removed: false });
    return this.flush();
  }

  remove(ids: Iterable<string>): Promise<void> {
    for (const id of ids) {
      if (this.#entries.has(id)) this.#append({ id, value: undefined, removed: true });
    }
    return this.flush();
  }

  /** Share of the storage in use, 0…1. Keys run out first. */
  get usage(): number {
    let keys = 0;
    for (const log of this.#logs.values()) keys += log.chunks.length + 1;
    return keys / MAX_KEYS;
  }

  /** Changes not in the cloud yet, for a "not synced" mark. */
  get unsent(): number {
    return this.#pending.length;
  }

  /** Sends pending lines. Calls that overlap share one upload. */
  flush(): Promise<void> {
    this.#flushing ??= (async () => {
      // Lines added in the same tick travel together.
      await Promise.resolve();
      try {
        await this.#savePending();
        await this.#exclusive(() => this.#drain());
      } finally {
        this.#flushing = null;
      }
      // A line added after the last upload, while this one was finishing.
      if (this.#pending.length > 0) await this.flush();
    })();
    return this.#flushing;
  }

  async #drain(): Promise<void> {
    while (this.#pending.length > 0) await this.#send();
    await this.#saveLocal();
  }

  /**
   * Removes everything: the logs of every device from the cloud, and what
   * this device remembers. For deleting an account. A device that is open
   * elsewhere finds the cloud empty the next time it looks.
   */
  erase(): Promise<void> {
    return this.#exclusive(async () => {
      const keys = await this.#cloud.keys();
      // The lists of pieces first: without its list a log is there for nobody, whatever is left of the pieces.
      const ordered = [...keys.filter((key) => key.startsWith("m_")), ...keys.filter((key) => !key.startsWith("m_"))];
      for (let i = 0; i < ordered.length; i += BATCH) await this.#cloud.remove(ordered.slice(i, i + BATCH));
      const pieces = [...this.#logs].flatMap(([device, log]) => log.chunks.map((_, i) => `t_${device}_${i}`));
      this.#logs = new Map();
      this.#pending = [];
      this.#synced = true;
      this.#rebuild();
      await this.#save([...pieces.map((key): [string, string] => [key, ""]), ["index", ""], ["pending", ""]]);
    });
  }

  #exclusive<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#turn.then(work);
    this.#turn = result.catch(() => undefined);
    return result;
  }

  /**
   * Drops lines that something newer replaced. Only this device's log is
   * rewritten, front to back: a line only ever moves to an earlier piece,
   * so stopping halfway leaves duplicates, never gaps.
   */
  async compact(): Promise<void> {
    await this.flush();
    await this.#exclusive(() => this.#compact());
  }

  async #compact(): Promise<void> {
    // What is about to be written over is what is there now, not what was there when the app was opened.
    await this.#readOwn();
    const own = this.#own();
    const next = pack(own.chunks.flatMap((chunk) => chunk.split("\n")).filter(this.#needed()));
    const old = own.chunks.length;
    const stamps = own.stamps.slice(0, next.length);
    let count = own.count;
    for (let i = 0; i < next.length; i++) {
      if (own.chunks[i] === next[i]) continue;
      await this.#cloud.set(this.#key(i), next[i]!);
      own.chunks[i] = next[i]!;
      stamps[i] = ++count;
    }
    const compacted: DeviceLog = { chunks: next, stamps, count };
    await this.#cloud.set(`m_${this.#device}`, formatManifest(compacted));
    this.#logs.set(this.#device, compacted);
    const extra = Array.from({ length: Math.max(old - next.length, 0) }, (_, i) => this.#key(next.length + i));
    if (extra.length > 0) await this.#cloud.remove(extra);
    this.#rebuild();
    await this.#saveLocal();
  }

  /**
   * Says of a line in this device's log whether it is still needed: one that
   * something newer has replaced is not. But where that is only on its way
   * to the cloud, the old line stays until it is there: `going` is what goes
   * into the very piece the lines are taken from.
   */
  #needed(going?: string): (text: string) => boolean {
    const elsewhere = new Set<string>();
    for (const [device, log] of this.#logs) {
      if (device === this.#device) continue;
      for (const line of parseLines(log.chunks)) elsewhere.add(line.id);
    }
    const cutoff = this.#now() - TOMBSTONE_MS;
    const unsent = new Set([...parseLines(this.#pending)].map((line) => line.revision));
    return (text) => {
      const line = parseLine(text);
      const entry = line && this.#entries.get(line.id);
      if (!line || !entry) return false;
      if (entry.device !== this.#device || entry.revision !== line.revision) {
        return entry.device === this.#device && unsent.has(entry.revision) && !entry.removed && line.id !== going;
      }
      // Without its removal, a line left in another device's log would come back.
      return !line.removed || line.revision > cutoff || elsewhere.has(line.id);
    };
  }

  /** Whether `compact` would free a noticeable part of this device's log. */
  get worthCompacting(): boolean {
    const own = this.#logs.get(this.#device);
    if (!own || own.chunks.length < 3) return false;
    let lines = 0;
    for (const chunk of own.chunks) lines += chunk ? chunk.split("\n").length : 0;
    let live = 0;
    for (const entry of this.#entries.values()) if (entry.device === this.#device) live += 1;
    return live < lines * 0.6;
  }

  #append({ id, value, removed }: Omit<Line, "revision">): void {
    // Later than anything seen, even with this device's clock behind.
    this.#revision = Math.max(this.#now(), this.#revision + 1);
    const line: Entry = { id, value, removed, revision: this.#revision, device: this.#device };
    const text = JSON.stringify(removed ? [id, line.revision] : [id, line.revision, value]);
    if (text.length > CHUNK) throw new RangeError(`entry ${id} is too long`);
    this.#entries.set(id, line);
    this.#pending.push(text);
  }

  async #send(): Promise<void> {
    // The local copy of the own log may be old: read it before adding to it.
    if (!this.#synced) await this.#readOwn();
    const own = this.#own();
    const last = Math.max(own.chunks.length - 1, 0);
    let place = { index: last, ...filled(own.chunks[last] ?? "", this.#pending) };
    // The last piece is full: start the next one.
    if (place.count === 0) place = { index: own.chunks.length, ...filled("", this.#pending) };
    if (place.index >= own.chunks.length && this.usage + 1 / MAX_KEYS > 1) place = this.#room();

    const { index, text, count } = place;
    const stamps = [...own.stamps];
    stamps[index] = ++own.count;
    const manifest = formatManifest({ stamps, count: own.count });
    if (manifest.length > MAX_VALUE) throw new LogFullError();
    await this.#cloud.set(this.#key(index), text);
    // Without the new stamp other devices would keep their old copy, so when
    // this fails the lines stay pending: sending them twice is harmless.
    await this.#cloud.set(`m_${this.#device}`, manifest);
    own.chunks[index] = text;
    own.stamps = stamps;
    this.#pending.splice(0, count);
  }

  /**
   * Where there can be no more pieces: the one with the most room, once what
   * newer lines have replaced is out of it. A line may lie in any of them,
   * so an expense that was deleted makes room for the next one, and nothing
   * else is written over.
   */
  #room(): { index: number; text: string; count: number } {
    const [first] = parseLines(this.#pending);
    const needed = this.#needed(first?.id);
    const pieces = this.#own().chunks.map((chunk, index) => ({ index, text: chunk.split("\n").filter(needed).join("\n") }));
    const [best] = pieces.sort((a, b) => a.text.length - b.text.length);
    const place = best && { index: best.index, ...filled(best.text, this.#pending) };
    if (!place || place.count === 0) throw new LogFullError();
    return place;
  }

  async #readOwn(): Promise<void> {
    const manifest = await this.#read([`m_${this.#device}`]);
    const { stamps, count } = parseManifest(manifest[`m_${this.#device}`]);
    const texts = await this.#read(stamps.map((_, i) => this.#key(i)));
    this.#logs.set(this.#device, { chunks: stamps.map((_, i) => texts[this.#key(i)] ?? ""), stamps, count });
    this.#synced = true;
    this.#rebuild();
  }

  #own(): DeviceLog {
    let own = this.#logs.get(this.#device);
    if (!own) this.#logs.set(this.#device, (own = { chunks: [], stamps: [], count: 0 }));
    return own;
  }

  #key(index: number): string {
    return `t_${this.#device}_${index}`;
  }

  async #read(keys: readonly string[]): Promise<Record<string, string>> {
    const batches: Promise<Record<string, string>>[] = [];
    for (let i = 0; i < keys.length; i += BATCH) batches.push(this.#cloud.get(keys.slice(i, i + BATCH)));
    return Object.assign({}, ...(await Promise.all(batches))) as Record<string, string>;
  }

  #rebuild(): void {
    this.#entries = new Map();
    const take = (line: Line, device: string) => {
      this.#revision = Math.max(this.#revision, line.revision);
      const known = this.#entries.get(line.id);
      if (
        !known ||
        line.revision > known.revision ||
        (line.revision === known.revision && device > known.device)
      ) {
        this.#entries.set(line.id, { ...line, device });
      }
    };
    for (const [device, log] of this.#logs) {
      for (const line of parseLines(log.chunks)) take(line, device);
    }
    for (const line of parseLines(this.#pending)) take(line, this.#device);
  }

  /** Before the upload: a line must not get lost when the app closes in the middle. */
  #savePending(): Promise<void> {
    return this.#save([["pending", this.#pending.join("\n")]]);
  }

  #saveLocal(): Promise<void> {
    const index = [...this.#logs].map(([device, log]) => `${device}:${formatManifest(log)}`).join("|");
    const pieces = [...this.#logs].flatMap(([device, log]) =>
      log.chunks.map((chunk, i): [string, string] => [`t_${device}_${i}`, chunk]),
    );
    return this.#save([...pieces, ["index", index], ["pending", this.#pending.join("\n")]]);
  }

  async #save(values: [key: string, value: string][]): Promise<void> {
    for (const [key, value] of values) {
      if (this.#saved.get(key) === value) continue;
      try {
        await this.#local.set(key, value);
        this.#saved.set(key, value);
      } catch {
        // Only a cache: what is missing here is read from the cloud next time.
        return;
      }
    }
  }
}

function* parseLines(chunks: readonly string[]): Generator<Line> {
  for (const chunk of chunks) {
    for (const text of chunk.split("\n")) {
      const line = parseLine(text);
      if (line) yield line;
    }
  }
}

function parseLine(text: string): Line | null {
  if (!text) return null;
  try {
    const parts = JSON.parse(text) as unknown;
    if (!Array.isArray(parts) || typeof parts[0] !== "string" || typeof parts[1] !== "number") return null;
    return { id: parts[0], revision: parts[1], value: parts[2], removed: parts.length < 3 };
  } catch {
    // One damaged line costs one change, not the log.
    return null;
  }
}

/** A piece with as many of the lines after what is in it as it takes. */
function filled(text: string, lines: readonly string[]): { text: string; count: number } {
  let count = 0;
  for (const line of lines) {
    const joined = text ? `${text}\n${line}` : line;
    if (joined.length > CHUNK) break;
    text = joined;
    count += 1;
  }
  return { text, count };
}

function pack(lines: readonly string[]): string[] {
  const chunks: string[] = [];
  let text = "";
  for (const line of lines) {
    const joined = text ? `${text}\n${line}` : line;
    if (joined.length > CHUNK) {
      chunks.push(text);
      text = line;
    } else {
      text = joined;
    }
  }
  if (text) chunks.push(text);
  return chunks;
}

/** "<count>.<stamp>.<stamp>…" in base 36: a thousand pieces fit in one value. */
function formatManifest({ stamps, count }: Pick<DeviceLog, "stamps" | "count">): string {
  return [count, ...stamps].map((n) => n.toString(36)).join(".");
}

function parseManifest(text: string | undefined): Pick<DeviceLog, "stamps" | "count"> {
  const [count = 0, ...stamps] = (text ?? "").split(".").map((n) => parseInt(n, 36) || 0);
  return { stamps, count };
}
