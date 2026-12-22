// Providers that speak OpenAI's chat completions: the same request to another
// address, with another key and model.

import { toBase64 } from "../lib/bytes.ts";
import { buildUserPrompt, receiptSystemPrompt } from "../prompt.ts";
import { ProviderError, type ProviderId, type ProviderRequest, type ProviderResult } from "../types.ts";
import { type Provider, type ProviderEnv, coerceReceipt, extractJSON, refusal } from "./base.ts";

export interface ChatSettings {
  readonly id: ProviderId;
  readonly endpoint: string;
  /** Asked in this order: the next one when a model is gone or busy. */
  readonly models: readonly string[];
  readonly dailyLimit: number;
  readonly key: (env: ProviderEnv) => string | undefined;
  /** More fields of the request. */
  readonly body?: Record<string, unknown>;
  readonly headers?: Record<string, string>;
}

/** 8192 tokens are some 100 items: with less, long receipts came back cut off. */
export const MAX_OUTPUT_TOKENS = 8192;

export function chatProvider({ id, endpoint, models, dailyLimit, key, body, headers }: ChatSettings): Provider {
  const ask = async (model: string, req: ProviderRequest, secret: string): Promise<ProviderResult> => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}`, ...headers },
      body: JSON.stringify({ model, messages: receiptMessages(req), temperature: 0.1, max_tokens: MAX_OUTPUT_TOKENS, ...body }),
    });
    if (!res.ok) throw refusal(id, res.status, await res.text().catch(() => ""));
    return receiptFrom(await res.json(), id);
  };

  return {
    id,
    dailyLimit,
    async parse(req, env) {
      const secret = key(env);
      if (!secret) throw new ProviderError(id, "auth_error", "no API key is set");
      const [first, ...others] = req.model ? [req.model] : models;
      try {
        return await ask(first, req, secret);
      } catch (error) {
        const next = error instanceof ProviderError && (error.kind === "model_gone" || error.kind === "rate_limited") ? others[0] : undefined;
        if (next === undefined) throw error;
        return await ask(next, req, secret);
      }
    },
  };
}

export function receiptMessages(req: ProviderRequest) {
  return [
    { role: "system", content: receiptSystemPrompt(req) },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${buildUserPrompt(req.categories, req.localeHint, req.slice)}\n\nReturn ONLY a single JSON object. No prose, no markdown fences.`,
        },
        { type: "image_url", image_url: { url: `data:${req.imageMime};base64,${toBase64(req.imageBytes)}` } },
      ],
    },
  ];
}

/** The receipt in a chat completion. */
export function receiptFrom(answer: unknown, id: ProviderId): ProviderResult {
  const content = (answer as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new ProviderError(id, "bad_response", `no content: ${JSON.stringify(answer).slice(0, 300)}`);
  }
  // Some models think aloud first, and their thoughts may have braces in them.
  const text = content.replace(/<think>[\s\S]*?<\/think>/g, "");
  return { receipt: coerceReceipt(extractJSON(text, id), id), rawResponseSnippet: text.slice(0, 500) };
}
