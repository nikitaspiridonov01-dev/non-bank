import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { httpApi, httpPhoto } from "./data/api.ts";
import { Store } from "./data/store.ts";
import { setLanguage } from "./i18n/index.ts";
import "./ui/short.ts";
import { scanner } from "./receipt/scanner.ts";
import { thisDevice } from "./lib/where.ts";
import { within } from "./lib/within.ts";
import { Outside } from "./screens/Outside.tsx";
import { cloudStore, deviceStore, inTelegram, initData, language, startParam } from "./telegram.ts";
import "./styles/base.css";

const root = createRoot(document.getElementById("root")!);

await setLanguage(language);
if (__DEMO__ && !inTelegram) {
  const { Stage } = await import("./demo/Stage.tsx");
  root.render(<StrictMode><Stage /></StrictMode>);
} else if (!inTelegram) {
  root.render(<StrictMode><Outside /></StrictMode>);
} else {
  const user = window.Telegram!.WebApp!.initDataUnsafe.user!;
  const store = new Store({
    api: httpApi(initData),
    user,
    device: thisDevice([user.language_code]),
    cloud: cloudStore(),
    local: deviceStore(),
    fetch: (url) => fetch(url, { signal: within(10_000) }),
    photo: httpPhoto(initData),
    scan: scanner((body) => fetch("/v1/parse-receipt", {
      method: "POST", headers: { authorization: `tma ${initData}` }, body, signal: within(75_000),
    })),
  });
  root.render(<StrictMode><App store={store} start={startParam()} /></StrictMode>);
}
