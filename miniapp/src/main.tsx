import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { httpApi, httpPhoto } from "./data/api.ts";
import { Store } from "./data/store.ts";
import { remembered, setLanguage } from "./i18n/index.ts";
import "./ui/blink.ts";
import "./ui/frame.ts";
import { rest } from "./ui/idle.ts";
import { ReceiptReadError } from "@nonbank/core/receipt/failure";
import { later } from "./lib/later.ts";
import { thisDevice } from "./lib/where.ts";
import { within } from "./lib/within.ts";
import { Outside } from "./screens/Outside.tsx";
import { cloudStore, deviceStore, inTelegram, initData, language, openInvoice, startParam } from "./telegram.ts";
import "./styles/base.css";

const root = createRoot(document.getElementById("root")!);
/** How long a scan waits for the server, which is told so: it then has time to ask its slower models too. */
const SCAN_WAIT_SECONDS = 75;

// Not waited for at the top of the file: with that in it, the builder keeps what several files share in files of
// their own, and the app starts from five scripts instead of one. The build stops if that happens: vite.config.ts.
void (async () => {
  // The one picked here before, or else Telegram's own. What the settings say comes later, with the settings: see App.
  await setLanguage(remembered() || language);
  if (__DEMO__ && !inTelegram) {
    const { Stage } = await import("./demo/Stage.tsx");
    root.render(<StrictMode><Stage /></StrictMode>);
    return;
  }
  if (!inTelegram) return root.render(<StrictMode><Outside /></StrictMode>);
  const user = window.Telegram!.WebApp!.initDataUnsafe.user!;
  // Reading a receipt is a lot of code that is of no use before there is a photo of one: it comes in a file of its own.
  const reader = later(async () => (await import("./receipt/scanner.ts")).scanner((body) => fetch("/v1/parse-receipt", {
    method: "POST", headers: { authorization: `tma ${initData}` }, body, signal: within(SCAN_WAIT_SECONDS * 1000),
  }), SCAN_WAIT_SECONDS), true);
  const store = new Store({
    api: httpApi(initData),
    user,
    device: thisDevice([user.language_code]),
    cloud: cloudStore(),
    local: deviceStore(),
    fetch: (url, body) => fetch(url, { signal: within(10_000), ...(body === undefined ? {} : { method: "POST", body, headers: { "content-type": "application/json" } }) }),
    photo: httpPhoto(initData),
    pay: openInvoice,
    quiet: rest,
    // Without a connection the reader can't be fetched, and couldn't read anything either.
    scan: async (photos, hints) => (await reader.load().catch((cause: unknown) => { throw new ReceiptReadError("network", { cause }); }))(photos, hints),
  });
  root.render(<StrictMode><App store={store} start={startParam()} /></StrictMode>);
})();
