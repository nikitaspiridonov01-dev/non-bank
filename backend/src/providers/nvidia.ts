import { chatProvider } from "./chat.ts";

// NVIDIA's hosted models. The free credits don't come back every day: a low
// limit of our own makes them last.
export const nvidiaProvider = chatProvider({
  id: "nvidia",
  endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
  models: ["nvidia/nemotron-3.5-super-vl-120b-a12b"],
  dailyLimit: 50,
  key: (env) => env.NVIDIA_API_KEY,
  body: { reasoning_effort: "none" },
});
