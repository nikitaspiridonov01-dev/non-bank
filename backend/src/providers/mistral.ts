import { chatProvider } from "./chat.ts";

// Mistral. One request a second. The old name of Pixtral 12B, retired in
// December 2025, is still answered (by its successor, Ministral 3).
export const mistralProvider = chatProvider({
  id: "mistral",
  endpoint: "https://api.mistral.ai/v1/chat/completions",
  models: ["pixtral-12b-2409", "ministral-14b-latest"],
  dailyLimit: 200,
  key: (env) => env.MISTRAL_API_KEY,
  body: { response_format: { type: "json_object" } },
});
