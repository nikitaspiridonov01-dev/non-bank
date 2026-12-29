import type { LocalStore } from "@nonbank/core";
import type { Store } from "../data/store.ts";
import { Emitter } from "../lib/emitter.ts";
import type { Half } from "../lib/unfinished.ts";
import { type Unfinished, keep, readBack, written } from "./half.ts";

/** What it is called among what this phone keeps for the user (`Store.desk`). */
export const KEPT = "unfinished";
/** So long after something has changed it is written down, with all that has changed until then. */
export const WRITE_MS = 400;

/**
 * Keeps what is unfinished on this phone, and only there. What is on the
 * screen right now is among it, in case the app is closed in the next
 * moment, but isn't said to be waiting: whoever looks at it knows.
 */
export class Keeper {
  readonly changed = new Emitter();
  /** What waits to be opened again, the latest first. */
  waiting: readonly Unfinished[] = [];
  readonly #local: LocalStore;
  readonly #now: () => number;
  readonly #before: Promise<void>;
  #list: readonly Unfinished[] = [];
  /** What is on the screen, or on its way to be saved, and how to ask what there is of it. */
  readonly #open = new Map<string, () => Half | null>();
  /** What nobody wants to hear of again, also when its screen is still sliding away. */
  readonly #over = new Set<string>();
  #due: ReturnType<typeof setTimeout> | null = null;
  #written = "";

  constructor(local: LocalStore, now = () => Math.floor(Date.now() / 1000)) {
    this.#local = local;
    this.#now = now;
    this.#before = local.get(KEPT).catch(() => null).then((text) => {
      this.#written = text ?? "";
      const known = new Set([...this.#over, ...this.#list.map(({ run }) => run)]);
      this.#list = [...this.#list, ...readBack(text).filter(({ run }) => !known.has(run))];
      this.#told();
    });
  }

  tell(run: string, half: () => Half | null): void {
    if (this.#over.has(run)) return;
    const comes = !this.#open.has(run);
    this.#open.set(run, half);
    if (comes) this.#told();
    this.#due ??= setTimeout(() => this.flush(), WRITE_MS);
  }

  /** Writes down what was told of since the last time, without waiting for more of it. */
  flush(): void {
    if (this.#due === null) return;
    this.#take();
    void this.#write();
  }

  end(run: string): () => void {
    this.#take();
    const was = this.#list.find((one) => one.run === run);
    this.#over.add(run);
    this.#open.delete(run);
    this.#list = this.#list.filter((one) => one !== was);
    void this.#write();
    return () => {
      this.#over.delete(run);
      if (!was) return;
      this.#list = [was, ...this.#list];
      void this.#write();
    };
  }

  left(run: string): void {
    if (!this.#open.has(run)) return;
    this.flush();
    this.#open.delete(run);
    this.#told();
  }

  /** Asks what there is by now of everything on the screen. */
  #take(): void {
    if (this.#due === null) return;
    clearTimeout(this.#due);
    this.#due = null;
    for (const [run, half] of this.#open) this.#list = keep(this.#list, run, half(), this.#now());
  }

  async #write(): Promise<void> {
    this.#told();
    // What the phone has from before is read first: it would be written over.
    await this.#before;
    const text = written(this.#list);
    if (text === this.#written) return;
    this.#written = text;
    await this.#local.set(KEPT, text).catch(() => {});
  }

  #told(): void {
    const waiting = this.#list.filter(({ run }) => !this.#open.has(run));
    if (waiting.length === this.waiting.length && waiting.every((one, i) => one === this.waiting[i])) return;
    this.waiting = waiting;
    this.changed.emit();
  }
}

const keepers = new Map<Store, Keeper>();

/** The one that keeps what is this user's. */
export function keeperOf(store: Store): Keeper {
  let keeper = keepers.get(store);
  if (!keeper) keepers.set(store, (keeper = new Keeper(store.desk.local)));
  return keeper;
}

/** The app may be gone in a moment: what isn't written down yet is written now. */
export const flushAll = (): void => { for (const keeper of keepers.values()) keeper.flush(); };
