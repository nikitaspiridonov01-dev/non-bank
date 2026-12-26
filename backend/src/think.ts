// A question that takes a word to answer, put to Cloudflare's own model on
// the Worker's binding: the category of an expense by what it is called
// (packages/server/src/guess.ts). The title never leaves Cloudflare for it,
// and the providers of receipts keep their day's allowance for receipts.
//
// What it costs (developers.cloudflare.com/workers-ai/platform/pricing, as of
// December 2026): this model takes 9,091 neurons for a million tokens read
// and 27,273 for a million written. A question is some 200 tokens and its
// answer one or two, so a guess is about 2 neurons of the 10,000 a day that
// are free. The server stops at 2,000 guesses a day, which leaves the larger
// part of the day to the receipts this model reads when the others can't.

import type { Think } from "../../packages/server/src/index.ts";

/** The one the receipts fall back on as well (providers/cloudflare.ts): it reads any language. */
export const THINK_MODEL = "@cf/google/gemma-4-26b-a4b-it";
/** A number and nothing else. */
const MAX_TOKENS = 12;
/** Whoever asked has moved on by then. */
const TIMEOUT_MS = 6000;

export function thinker(ai: Pick<Ai, "run">, model = THINK_MODEL, timeout = TIMEOUT_MS): Think {
  return async (system, question) => {
    let late: ReturnType<typeof setTimeout> | undefined;
    const answer = await Promise.race([
      (ai.run as (model: string, input: unknown) => Promise<unknown>)(model, {
        messages: [{ role: "system", content: system }, { role: "user", content: question }],
        temperature: 0,
        max_completion_tokens: MAX_TOKENS,
        chat_template_kwargs: { enable_thinking: false },
      }),
      new Promise<never>((_, fail) => { late = setTimeout(() => fail(new Error("no answer in time")), timeout); }),
    ]).finally(() => clearTimeout(late));
    return saidIn(answer);
  };
}

/** The words of an answer, in either shape the binding gives one. */
export function saidIn(answer: unknown): string {
  const { choices, response } = (answer ?? {}) as { choices?: { message?: { content?: unknown } }[]; response?: unknown };
  const said = choices?.[0]?.message?.content ?? response;
  if (typeof said !== "string") throw new Error(`no answer: ${JSON.stringify(answer ?? null).slice(0, 200)}`);
  // Some models think aloud first.
  return said.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
