// Shape returned by the Worker to iOS. Mirrors `ParsedReceipt` in the
// Swift codebase exactly — keep in sync with non-bank/Models/ReceiptItem.swift.
export interface ParsedReceiptItem {
  name: string;
  quantity: number | null;
  price: number | null;
  total: number | null;
}

export interface ParsedReceipt {
  storeName: string | null;
  date: string | null;
  currency: string | null;
  totalAmount: number | null;
  // New field — LLM picks the closest match from the category list iOS
  // sent in the request, or returns null if nothing fits.
  suggestedCategory: string | null;
  // ISO-639-1 language code of the receipt text. The model fills this
  // in when it can identify a dominant script / wording; iOS surfaces
  // it as analytics-only data (no UI consumption) for the
  // localisation-prioritisation dashboard. `null` collapses to
  // `other` on the iOS side.
  language: string | null;
  items: ParsedReceiptItem[];
  // The name the model put last without any numbers. Asked for only of one
  // photo of several (`PART_NOTE`), whose bottom edge can cut a row in two;
  // never sent as part of the receipt (see `edges` in `ParseResponse`).
  cutBelow?: string;
}

// Wrapped response so the client can show which provider answered and how
// much quota is left across the pool.
export interface ParseResponse {
  receipt: ParsedReceipt;
  provider: ProviderId;
  // Total remaining requests across the pool (sum of unused quota for all
  // providers that aren't currently rate-limited or erroring).
  pool_remaining: number;
  // Hint for the iOS client: when `true`, fall back to local OCR for the
  // next request — the cloud is nearly tapped out.
  pool_low: boolean;
  // Number of providers the router walked through before getting a
  // successful parse. `1` is the happy path (head-of-queue won);
  // `4+` is a signal that the leading provider is silently
  // degrading. iOS surfaces this as analytics-only.
  attempted_providers_count: number;
  // Only for one photo of several (`part=1`): the halves of rows that its
  // top and bottom edge cut off. See `cutEdges` in prompt.ts.
  edges?: {
    above: Pick<ParsedReceiptItem, "quantity" | "price" | "total"> | null;
    below: string | null;
  };
}

// A tag that the app gets back as a string and may send in `exclude_provider`.
// Who is asked first is in router.ts.
export type ProviderId =
  | "gemini"
  | "gemini_lite"
  | "gemini_flash"
  | "gemini_old"
  | "gemma"
  | "cloudflare"
  | "openrouter"
  | "mistral"
  | "sambanova"
  | "nvidia";

// Inputs forwarded to a provider adapter. Image is raw bytes (the Worker
// accepts multipart/form-data, decodes once, then hands the same bytes to
// whichever provider wins routing).
export interface ProviderRequest {
  imageBytes: Uint8Array;
  imageMime: string;
  // Existing user categories — passed to the LLM so it can pick one. We
  // send name + emoji so the model has visual context too.
  categories: Array<{ name: string; emoji?: string }>;
  // Locale hint from iOS (`Locale.current.identifier`) — helps the model
  // pick the right currency symbol family for ambiguous receipts.
  localeHint?: string;
  // The image is one slice of a tall receipt the app cut into overlapping
  // bands (multipart `band=1`): the user prompt says which edge rows
  // belong to the neighbouring slice (see `buildUserPrompt`). "part": it is
  // one photo of several that the user took of one receipt (`part=1`).
  slice?: boolean | "part";
  // Use the system prompt with the two-line-row rules (a numbers-only line
  // belongs to the name above it; see `receiptSystemPrompt`).
  twoLineRows?: boolean;
  // The day it is for the user, "2026-12-28" (multipart `today`). With it the
  // model is asked for the time of the purchase as well (see `dateNote`).
  today?: string;
  // Another model of the provider than its usual one. Only staging takes it
  // from a request, to compare models on the same photo.
  model?: string;
}

export interface ProviderResult {
  receipt: ParsedReceipt;
  // For telemetry / debugging only — not exposed to iOS.
  rawResponseSnippet?: string;
}

// Errors are typed so the router can decide retry vs. give-up.
export class ProviderError extends Error {
  constructor(
    public readonly provider: ProviderId,
    public readonly kind: ProviderErrorKind,
    message: string,
    public readonly status?: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(`[${provider}] ${kind}: ${message}`);
  }
}

export type ProviderErrorKind =
  // Rate-limited or quota exhausted at provider — skip & try next.
  | "rate_limited"
  // Provider is reachable but the model returned malformed/no JSON — likely
  // a one-off; downgrade priority briefly.
  | "bad_response"
  // Network or 5xx — try next provider.
  | "upstream_error"
  // Auth/config issue — disable the provider for this request, alert in logs.
  | "auth_error"
  // The provider no longer has the model. Nothing is wrong with the image, but
  // someone has to put in another model: logged as an error.
  | "model_gone"
  // Image rejected (too large, wrong format) — don't retry on other providers
  // either; iOS should preprocess differently.
  | "bad_request";
