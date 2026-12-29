// What was being put together when the app was closed: kept on the phone
// while it is on the screen (keeper.ts), and shown next to the plus the
// next time (Waiting.tsx). It comes in a file of its own, fetched once the
// app stands: lib/unfinished.ts is the way to it, and what the screens tell
// it by.

import { flushAll } from "./keeper.ts";

export { Asks } from "./Asks.tsx";
export { keeperOf } from "./keeper.ts";
export { Waiting } from "./Waiting.tsx";

// Out of sight an app may be ended without another word, and Telegram takes a closed one off the screen first.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
window.addEventListener("pagehide", flushAll);
