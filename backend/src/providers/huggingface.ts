import { chatProvider } from "./chat.ts";

// Hugging Face's router to other hosts. A free account has a few cents of
// credit a month, some fifty receipts.
export const huggingfaceProvider = chatProvider({
  id: "huggingface",
  endpoint: "https://router.huggingface.co/v1/chat/completions",
  models: ["google/gemma-4-31B-it"],
  dailyLimit: 20,
  key: (env) => env.HUGGINGFACE_API_KEY,
});
