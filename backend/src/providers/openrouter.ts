import { chatProvider } from "./chat.ts";

// OpenRouter's free models: 50 requests a day, all of them together.
export const openrouterProvider = chatProvider({
  id: "openrouter",
  endpoint: "https://openrouter.ai/api/v1/chat/completions",
  models: ["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free"],
  dailyLimit: 45,
  key: (env) => env.OPENROUTER_API_KEY,
  body: { reasoning: { enabled: false } },
  // Free requests have to say where they come from.
  headers: { "HTTP-Referer": "https://github.com/nikitaspiridonov01-dev/non-bank", "X-Title": "non-bank receipt scanner" },
});
