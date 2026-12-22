import { chatProvider } from "./chat.ts";

// SambaNova Cloud. Free: 20 requests a minute and 20 a day.
export const sambanovaProvider = chatProvider({
  id: "sambanova",
  endpoint: "https://api.sambanova.ai/v1/chat/completions",
  models: ["gemma-4-31B-it"],
  dailyLimit: 20,
  key: (env) => env.SAMBANOVA_API_KEY,
});
