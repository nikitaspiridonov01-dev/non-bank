import { toBase64 } from "../lib/bytes.ts";
import { RECEIPT_JSON_SCHEMA, buildUserPrompt, receiptSystemPrompt } from "../prompt.ts";
import { ProviderError, type ProviderId } from "../types.ts";
import { type Provider, coerceReceipt, refusal } from "./base.ts";
import { MAX_OUTPUT_TOKENS } from "./chat.ts";

// Google's Gemini, the best readers of receipts here. The free limits are per
// model, a few requests a minute and from 20 to some hundreds a day, and
// change without notice; AI Studio shows them. So each model is a provider of
// its own: when one has used up its day, the next one answers.

interface GeminiSettings {
  readonly id: ProviderId;
  readonly model: string;
  readonly dailyLimit: number;
  readonly generation?: Record<string, unknown>;
}

function gemini({ id, model, dailyLimit, generation }: GeminiSettings): Provider {
  return {
    id,
    dailyLimit,
    async parse(req, env) {
      if (!env.GEMINI_API_KEY) throw new ProviderError(id, "auth_error", "GEMINI_API_KEY is not set");
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${req.model ?? model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: receiptSystemPrompt(req) }] },
          contents: [{
            role: "user",
            parts: [
              { text: buildUserPrompt(req.categories, req.localeHint, req.slice) },
              { inline_data: { mime_type: req.imageMime, data: toBase64(req.imageBytes) } },
            ],
          }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: RECEIPT_JSON_SCHEMA,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            ...generation,
          },
        }),
      });
      if (!res.ok) throw refusal(id, res.status, await res.text().catch(() => ""));
      const data = await res.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
      const text = (data.candidates?.[0]?.content?.parts ?? []).filter((part) => !part.thought).map((part) => part.text ?? "").join("");
      if (!text) throw new ProviderError(id, "bad_response", `no text: ${JSON.stringify(data).slice(0, 300)}`);
      let receipt: unknown;
      try {
        receipt = JSON.parse(text);
      } catch {
        throw new ProviderError(id, "bad_response", `not JSON: ${text.slice(0, 200)}`);
      }
      return { receipt: coerceReceipt(receipt, id), rawResponseSnippet: text.slice(0, 500) };
    },
  };
}

export const geminiProvider = gemini({ id: "gemini", model: "gemini-3.5-flash-lite", dailyLimit: 1000 });

/** A larger model: slower, and another pair of eyes when a receipt doesn't add up. */
export const geminiFlashProvider = gemini({
  id: "gemini_flash", model: "gemini-3.8-flash", dailyLimit: 1000,
  generation: { thinkingConfig: { thinkingLevel: "low" }, maxOutputTokens: 2 * MAX_OUTPUT_TOKENS },
});

/** The model of the first versions, on the 20 requests a day it has left. */
export const geminiOldProvider = gemini({
  id: "gemini_old", model: "gemini-2.5-flash-lite", dailyLimit: 1000, generation: { temperature: 0.1 },
});
