import { chatProvider } from "./chat.ts";

// Groq. The free tier takes 8,000 tokens a minute, about one receipt.
export const groqProvider = chatProvider({
  id: "groq",
  endpoint: "https://api.groq.com/openai/v1/chat/completions",
  models: ["qwen/qwen3.8-27b"],
  dailyLimit: 100,
  key: (env) => env.GROQ_API_KEY,
  body: { response_format: { type: "json_object" } },
});
