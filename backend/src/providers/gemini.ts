import { toBase64 } from "../lib/bytes.ts";
import { buildUserPrompt, receiptSchema, receiptSystemPrompt } from "../prompt.ts";
import { ProviderError, type ProviderId } from "../types.ts";
import { type Provider, coerceReceipt, refusal } from "./base.ts";
import { MAX_OUTPUT_TOKENS } from "./chat.ts";

// Google's Gemini, the best readers of receipts here. The free limits are per
// model and change without notice (in December 2026: 500 requests a day for
// 3.5 and 3.1 Flash-Lite, 20 for the rest; AI Studio shows them). So each
// model is a provider of its own: when one has used up its day or is
// overloaded, the next one answers.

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
    async parse(req, env, signal) {
      if (!env.GEMINI_API_KEY) throw new ProviderError(id, "auth_error", "GEMINI_API_KEY is not set");
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${req.model ?? model}:generateContent`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: receiptSystemPrompt(req) }] },
          contents: [{
            role: "user",
            parts: [
              { text: buildUserPrompt(req.categories, req.localeHint, req.slice, req.today) },
              { inline_data: { mime_type: req.imageMime, data: toBase64(req.imageBytes) } },
            ],
          }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: receiptSchema(req),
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

export const geminiProvider = gemini({ id: "gemini", model: "gemini-3.5-flash-lite", dailyLimit: 500 });

/** Until May 2027, when Google turns it off. */
export const geminiLiteProvider = gemini({ id: "gemini_lite", model: "gemini-3.1-flash-lite", dailyLimit: 500 });

/** A larger model with few free requests, for receipts that need a second look. */
export const geminiFlashProvider = gemini({
  id: "gemini_flash", model: "gemini-3-flash-preview", dailyLimit: 20,
  generation: { thinkingConfig: { thinkingLevel: "low" }, maxOutputTokens: 2 * MAX_OUTPUT_TOKENS },
});

/**
 * Gemma 4, on the same key as Gemini but with a free allowance of its own (AI
 * Studio shows how large), so it still answers on a day when the Flash-Lite
 * models have used up theirs. Some twelve seconds for a photo, and a worse
 * reader: in a long list of two-line rows it lost its place halfway down.
 * The app sees that in a sum that misses the total.
 *
 * That allowance is 16,000 tokens of input a minute, and one request of ours
 * is some 8,500 with the instructions: it reads a photo a minute, for
 * everyone together. The next one inside that minute is turned away in two
 * seconds and goes on down the list; three in a row and the router leaves it
 * alone for a minute, which is what the limit asks for.
 */
export const gemmaProvider = gemini({ id: "gemma", model: "gemma-4-26b-a4b-it", dailyLimit: 500 });

/** The model of the first versions. */
export const geminiOldProvider = gemini({
  id: "gemini_old", model: "gemini-2.5-flash-lite", dailyLimit: 20, generation: { temperature: 0.1 },
});
