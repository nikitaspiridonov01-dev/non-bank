import { contradictsItself, settledBy } from "./lines.ts";
import type { Provider, ProviderEnv } from "./providers/base.ts";
import { cloudflareProvider } from "./providers/cloudflare.ts";
import { geminiFlashProvider, geminiLiteProvider, geminiOldProvider, geminiProvider } from "./providers/gemini.ts";
import { mistralProvider } from "./providers/mistral.ts";
import { nvidiaProvider } from "./providers/nvidia.ts";
import { openrouterProvider } from "./providers/openrouter.ts";
import { sambanovaProvider } from "./providers/sambanova.ts";
import { type ProviderQuotaRow, loadProviderQuotas, recordError, recordSuccess } from "./quota.ts";
import { type ParsedReceipt, type ProviderId, type ProviderRequest, ProviderError } from "./types.ts";

/**
 * Every provider, the best and quickest first. One further down answers when
 * those above it are out of requests for the day, overloaded, resting after
 * errors, or excluded by the caller.
 *
 * Not here: Groq, whose free tier takes 7,000 tokens a minute, less than one
 * request; and Hugging Face, which wants a card.
 */
export const PROVIDERS: readonly Provider[] = [
  geminiProvider,
  geminiLiteProvider,
  mistralProvider,
  geminiOldProvider,
  cloudflareProvider,
  openrouterProvider,
  nvidiaProvider,
  sambanovaProvider,
  geminiFlashProvider,
];

/** Who is asked first when one read isn't enough: a larger model that has few free requests. */
const SECOND_LOOK: ProviderId = "gemini_flash";

// The iOS app gives up on a request after 30 seconds. Within that a slow
// provider must leave time for another one.
const ANSWER_WITHIN_MS = 27_000;
const PROVIDER_WITHIN_MS = 18_000;
/** Less than this isn't worth asking for. */
const SHORTEST_MS = 4_000;

// A provider rests for this long after a row of errors: no hammering one that
// is down, and no waiting for it on every scan.
const ERROR_COOLDOWN_SECONDS = 60;
const ERROR_STREAK_THRESHOLD = 3;

type Attempt = { provider: ProviderId; error: string };

export interface RouteResult {
  provider: ProviderId;
  receipt: ParsedReceipt;
  poolRemaining: number;
  poolLow: boolean;
  triedProviders: Attempt[];
}

// How many models must agree that one band of a tall receipt holds no items
// before that is the answer. The iOS app splits a tall receipt into
// overlapping bands and parses each separately, and a band can legitimately
// be empty: the header above the first line, or the footer under the total
// (payment details, fiscal block, QR code). Without this, an empty band
// walked the whole pool: every provider billed, every provider's error
// streak bumped toward the cooldown (shared by all users), and in the end a
// 503 that made the app abandon the tiled parse altogether. Two agreeing
// models is the answer; the first empty one may still be a misread.
const EMPTY_BAND_AGREEMENT = 2;

// And how many must refuse the image itself before no one else is asked. One
// alone may only dislike how it was asked.
const BAD_IMAGE_AGREEMENT = 2;

export interface RouteOptions {
  // The image is one band of a tall receipt (multipart field `band=1`):
  // an empty item list is a valid answer once EMPTY_BAND_AGREEMENT models
  // agree on it.
  band?: boolean;
  // Another set of providers, another deadline; tests only.
  providers?: readonly Provider[];
  withinMs?: number;
}

/**
 * Reads a receipt with the best provider that is available, going down the
 * list until one answers. An answer whose own numbers disagree is checked with
 * the next provider: the app can only check a receipt that is whole on one
 * photo, and the same photo gets the same answer again.
 */
export async function route(
  req: ProviderRequest,
  env: ProviderEnv & { DB: D1Database },
  nowSec: number,
  // Providers the caller wants skipped this request — the client's
  // "second opinion" retry passes the provider that answered the first
  // (unreconciled) parse here, so a DIFFERENT model gets a turn. If the
  // exclusion would empty the candidate list it's ignored (better to
  // answer with the excluded provider than fail the request outright).
  excludeProviders?: ReadonlySet<string>,
  options: RouteOptions = {},
): Promise<RouteResult> {
  const all = options.providers ?? PROVIDERS;
  const quotas = new Map((await loadProviderQuotas(env.DB, nowSec)).map((row) => [row.provider, row]));
  // Better one that is resting than one the caller doesn't want.
  const wanted = orAll(all.filter(({ id }) => !excludeProviders?.has(id)), all);
  const candidates = orAll(wanted.filter((provider) => isAvailable(provider, quotas.get(provider.id), nowSec)), wanted);
  // With someone excluded this is itself a second look.
  const queue = excludeProviders?.size ? secondLookFirst(candidates) : [...candidates];

  const tried: Attempt[] = [];
  const ask = { req, env, nowSec, band: options.band ?? false, until: Date.now() + (options.withinMs ?? ANSWER_WITHIN_MS) };
  const answer = await nextAnswer(queue, tried, ask);
  if (answer === null) throw new RouterExhaustedError(tried);

  let { receipt } = answer;
  if (receipt.items.some(contradictsItself)) {
    // What the check goes through isn't part of how the answer was found.
    const second = await nextAnswer(secondLookFirst(queue), [], ask);
    if (second) receipt = settledBy(receipt, second.receipt);
  }

  const remaining = poolRemaining(all, quotas, answer.provider);
  return {
    provider: answer.provider,
    receipt,
    poolRemaining: remaining,
    poolLow: remaining < 20,
    triedProviders: tried.filter((attempt) => attempt !== answer.attempt),
  };
}

const orAll = <T>(some: readonly T[], all: readonly T[]) => (some.length > 0 ? some : all);
const secondLookFirst = (providers: readonly Provider[]) =>
  [...providers].sort((a, b) => Number(b.id === SECOND_LOOK) - Number(a.id === SECOND_LOOK));

interface Ask {
  req: ProviderRequest;
  env: ProviderEnv & { DB: D1Database };
  nowSec: number;
  band: boolean;
  /** Milliseconds of the clock at which an answer comes too late. */
  until: number;
}

interface Answer {
  provider: ProviderId;
  receipt: ParsedReceipt;
  /** Its entry among the failures, when an empty band turned out to be the answer. */
  attempt?: Attempt;
}

/** Takes providers off the queue until one of them answers; null when none does. */
async function nextAnswer(queue: Provider[], tried: Attempt[], { req, env, nowSec, band, until }: Ask): Promise<Answer | null> {
  const emptyBands: (Answer & { attempt: Attempt })[] = [];
  let badImages = 0;
  while (queue.length > 0 && emptyBands.length < EMPTY_BAND_AGREEMENT && badImages < BAD_IMAGE_AGREEMENT) {
    const left = until - Date.now();
    if (left < SHORTEST_MS) break;
    const provider = queue.shift()!;
    const failed = (error: string) => {
      const attempt = { provider: provider.id, error };
      tried.push(attempt);
      return attempt;
    };
    try {
      const { receipt } = await within(Math.min(left, PROVIDER_WITHIN_MS), (signal) => provider.parse(req, env, signal));
      if (receipt.items.length > 0) {
        await recordSuccess(env.DB, provider.id, nowSec);
        return { provider: provider.id, receipt };
      }
      if (band) {
        // A real, billed answer: count it as one, without an error streak.
        await recordSuccess(env.DB, provider.id, nowSec);
        emptyBands.push({ provider: provider.id, receipt, attempt: failed("empty items array") });
      } else {
        // An empty result from a healthy 200 response is usually a misread
        // image, not a quota issue.
        await recordError(env.DB, provider.id, nowSec, true);
        failed("empty items array");
      }
    } catch (e) {
      const error = e instanceof ProviderError ? e
        : new ProviderError(provider.id, "upstream_error", e instanceof Error ? e.message : String(e));
      if (error.kind === "bad_request") badImages += 1;
      if (error.kind === "model_gone") {
        console.error(JSON.stringify({ ts: Date.now(), level: "error", msg: "provider_model_gone", provider: provider.id, detail: error.message }));
      }
      await recordError(env.DB, provider.id, nowSec, error.kind === "rate_limited");
      failed(error.message);
    }
  }
  // One model alone calling a band empty still beats a 503 that would sink the
  // whole tiled parse.
  const last = emptyBands.at(-1);
  if (!last) return null;
  // A footer band still carries the grand total: keep the first reading of
  // it, from the better model.
  const totalAmount = emptyBands.find(({ receipt }) => receipt.totalAmount !== null)?.receipt.totalAmount ?? null;
  return { ...last, receipt: { ...last.receipt, totalAmount } };
}

/** Rejects when `run` takes longer, and tells it to stop. */
async function within<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`no answer in ${Math.round(ms / 1000)} s`));
          controller.abort();
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export class RouterExhaustedError extends Error {
  constructor(public readonly attempts: Attempt[]) {
    super(`all providers failed: ${attempts.map((a) => `${a.provider}=${a.error.slice(0, 80)}`).join("; ")}`);
  }
}

/** A provider that hasn't been used yet has no row. */
function isAvailable({ dailyLimit }: Provider, row: ProviderQuotaRow | undefined, nowSec: number): boolean {
  if (!row) return true;
  if (row.rpd_used >= dailyLimit) return false;
  return row.consecutive_errors < ERROR_STREAK_THRESHOLD
    || row.last_error_at === null
    || nowSec - row.last_error_at >= ERROR_COOLDOWN_SECONDS;
}

function poolRemaining(all: readonly Provider[], quotas: ReadonlyMap<ProviderId, ProviderQuotaRow>, justUsed: ProviderId): number {
  return all.reduce((sum, { id, dailyLimit }) => {
    const used = (quotas.get(id)?.rpd_used ?? 0) + (id === justUsed ? 1 : 0);
    return sum + Math.max(0, dailyLimit - used);
  }, 0);
}
