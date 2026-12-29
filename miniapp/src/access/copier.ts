// Keeps the copy of the user's expenses at the server as the app has them,
// for as long as they have an address it is read at. It is locked here, with
// a key made of the secret in the address; what goes over the network says
// how many months there are and nothing of what is in them.
//
// A copy is made of what is on the screen, and that may be old: another
// device of the user's has added something, and this one, left open, hasn't
// heard. So before anything is sent the app makes sure that it has it all.

import { type Lock, lockOf } from "@nonbank/core/access";
import { ApiFailure, zone } from "../data/api.ts";
import type { State, Store } from "../data/store.ts";
import { spoken } from "../i18n/index.ts";
import { MADE_OF, copyOf } from "./copy.ts";

/** Several things done one after another go together. */
export const SOON_MS = 1500;
/** It didn't work out: once more after this long, if nothing else asks for it before; and each time it fails again after twice as long, up to half an hour. */
export const AGAIN_MS = 60_000;
const MOST_DOUBLED = 5;
/** What the app has read less than this ago is new enough to be copied. */
const FRESH_MS = 60_000;
/** So much goes in one request, in letters and in parts. A year of a few hundred expenses is one of them. */
const AT_ONCE = 300_000;
const PARTS_AT_ONCE = 40;

/** What the copier has to do with: the store, as far as that. */
export type Source = Pick<Store, "state" | "subscribe" | "fresh" | "saveSettings"> & { readonly desk: Pick<Store["desk"], "api" | "quiet"> };

export class Copier {
  readonly #store: Source;
  /** The parts as the server has them, as far as this device left them there: each text, and its mark. */
  #there = new Map<string, { text: string; mark: string }>();
  /** What opens them. */
  #secret = "";
  #lock: Promise<Lock> | null = null;
  /** The server knew nothing of this one the last time. */
  #lost = "";
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<boolean> | null = null;
  /** Something was asked for while a copy was on its way; and it is to be said that it is from now, though nothing has changed. */
  #once = false;
  #anyway = false;
  /** Why it didn't work out the last time, and how many times in a row it hasn't. */
  trouble: unknown = null;
  #failed = 0;

  constructor(store: Source) {
    this.#store = store;
  }

  /** From now on whatever changes in the app goes into the copy. Returns how to stop that. */
  attend(): () => void {
    let before: State = this.#store.state;
    const stop = this.#store.subscribe(() => {
      const now = this.#store.state;
      if (MADE_OF.every((key) => now[key] === before[key])) return;
      before = now;
      this.#in(SOON_MS);
    });
    return () => {
      stop();
      clearTimeout(this.#timer);
    };
  }

  #in(ms: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.bring(), ms);
  }

  /**
   * Brings the copy in line with the app. `anyway`: the server is told so
   * even when nothing has changed, and the copy is from now. Resolves to
   * whether all of it is there. Never rejects: why it isn't is in `trouble`.
   */
  bring(anyway = false): Promise<boolean> {
    this.#once = true;
    this.#anyway ||= anyway;
    return this.#running ??= this.#run().finally(() => { this.#running = null; });
  }

  async #run(): Promise<boolean> {
    let done = false;
    while (this.#once) {
      const anyway = this.#anyway;
      this.#once = this.#anyway = false;
      done = await this.#try(anyway);
    }
    return done;
  }

  async #try(anyway: boolean): Promise<boolean> {
    const { state, desk: { api, quiet } } = this.#store;
    const made = () => copyOf(this.#store.state, zone(), spoken());
    try {
      if (state.settings.access === "") return false;
      // Not under a finger: a long list takes a moment to go through.
      await quiet();
      if (!anyway && this.#has(state.settings.access, made())) return true;
      if (!(await this.#store.fresh(FRESH_MS))) throw new ApiFailure("offline");
      // Another device may have made a new address meanwhile, or turned it off.
      const secret = this.#store.state.settings.access;
      if (secret === "") return false;
      const lock = await this.#lockOf(secret);
      const parts = made();
      const marks = await Promise.all([...parts].map(async ([part, text]) => {
        const there = this.#there.get(part);
        return [part, there?.text === text ? there.mark : await lock.mark(part, text)] as const;
      }));
      let { wanted } = await api("access_copy", { id: lock.id, marks });
      // Every time at least one of them gets there, unless another device is at it with a copy of its own. That one is the last, then.
      for (let times = marks.length + 2; wanted.length > 0; times--) {
        if (times === 0) throw new ApiFailure("internal");
        const sent: [part: string, mark: string, sealed: string][] = [];
        let size = 0;
        for (const [part, mark] of marks) {
          if (!wanted.includes(part)) continue;
          const sealed = await lock.seal(part, parts.get(part)!);
          if (sent.length > 0 && (size + sealed.length > AT_ONCE || sent.length === PARTS_AT_ONCE)) break;
          sent.push([part, mark, sealed]);
          size += sealed.length;
        }
        ({ wanted } = await api("access_copy", { id: lock.id, marks, parts: sent }));
      }
      this.#there = new Map(marks.map(([part, mark]) => [part, { text: parts.get(part)!, mark }]));
      this.trouble = null;
      this.#failed = 0;
      this.#lost = "";
      return true;
    } catch (error) {
      this.trouble = error;
      const code = error instanceof ApiFailure ? error.code : "internal";
      // What was refused is refused the next time too. Everything else gets better by itself.
      if (code === "bad_request" || code === "unauthorized" || (code === "not_found" && (await this.#isOver()))) return false;
      this.#anyway = true;
      this.#in(AGAIN_MS * 2 ** Math.min(this.#failed++, MOST_DOUBLED));
      return false;
    }
  }

  /**
   * There is nobody to bring it to: another device of the user's has taken
   * the address away, or has made a new one. A new one is about to be in the
   * settings, so that the first time this is only noted. The second time the
   * user has none, and the settings are told so.
   */
  async #isOver(): Promise<boolean> {
    const secret = this.#secret;
    if (this.#lost !== secret) {
      this.#lost = secret;
      return false;
    }
    if (!(await this.#store.fresh(0))) return false;
    if (this.#store.state.settings.access === secret) await this.#store.saveSettings({ access: "" }).catch(() => { /* it holds on this device, and goes to the others later */ });
    return this.#store.state.settings.access === "";
  }

  /** Whether the server has these very parts, as far as is known here. */
  #has(secret: string, parts: ReadonlyMap<string, string>): boolean {
    return secret === this.#secret && parts.size === this.#there.size && [...parts].every(([part, text]) => this.#there.get(part)?.text === text);
  }

  /** Another secret is another copy: nothing of it is there yet. */
  #lockOf(secret: string): Promise<Lock> {
    if (secret !== this.#secret) {
      this.#secret = secret;
      this.#lock = null;
      this.#there = new Map();
    }
    return this.#lock ??= lockOf(secret);
  }
}

const copiers = new WeakMap<Source, Copier>();

/** The one of this app: what keeps the copy while the app is open, and the page that shows it is there, are at the same. */
export function copierOf(store: Source): Copier {
  let copier = copiers.get(store);
  if (!copier) copiers.set(store, (copier = new Copier(store)));
  return copier;
}
