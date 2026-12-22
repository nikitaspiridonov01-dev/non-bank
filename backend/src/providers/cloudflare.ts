import { ProviderError } from "../types.ts";
import type { Provider } from "./base.ts";
import { MAX_OUTPUT_TOKENS, receiptFrom, receiptMessages } from "./chat.ts";

// Cloudflare Workers AI, on the Worker's own binding. The free 10,000 neurons
// a day are some 60 receipts with this model.
const MODEL = "@cf/google/gemma-4-26b-a4b-it";

export const cloudflareProvider: Provider = {
  id: "cloudflare",
  dailyLimit: 60,
  async parse(req, env) {
    if (!env.AI) throw new ProviderError("cloudflare", "auth_error", "no Workers AI binding");
    let answer: unknown;
    try {
      answer = await (env.AI.run as (model: string, input: unknown) => Promise<unknown>)(req.model ?? MODEL, {
        messages: receiptMessages(req),
        temperature: 0.1,
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        chat_template_kwargs: { enable_thinking: false },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const kind = /neuron|quota|limit|exceeded/i.test(message) ? "rate_limited"
        : /no such model|not found|deprecated/i.test(message) ? "model_gone"
        : "upstream_error";
      throw new ProviderError("cloudflare", kind, message);
    }
    return receiptFrom(answer, "cloudflare");
  },
};
