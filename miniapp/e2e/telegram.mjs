// A stand-in for Telegram around the app: signed init data, its storages and
// a record of what the app asked for.

import { createHmac } from "node:crypto";

/** Init data signed like Telegram does it (core.telegram.org/bots/webapps). */
export function signedIn(token, user, start) {
  const fields = {
    user: JSON.stringify(user), auth_date: String(Math.floor(Date.now() / 1000)), signature: "unused", ...(start && { start_param: start }),
  };
  const text = Object.entries(fields).map(([key, value]) => `${key}=${value}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(text).digest("hex");
  return { initData: new URLSearchParams({ ...fields, hash }).toString(), user, start };
}

/** Runs in the page before the app. */
export function standIn({ initData, user, start }) {
  const calls = (window.telegramCalls = []);
  window.telegramHaptics = [];
  const note = (name) => (...args) => {
    calls.push([name, ...args.filter((arg) => typeof arg !== "function")]);
    if (name === "requestWriteAccess") args[0](true);
  };
  const storage = (name) => {
    const all = () => JSON.parse(localStorage.getItem(name) ?? "{}");
    const save = (items) => localStorage.setItem(name, JSON.stringify(items));
    const soon = (done, ...args) => setTimeout(() => done?.(...args), 15);
    return {
      getKeys: (done) => soon(done, null, Object.keys(all())),
      getItems: (keys, done) => soon(done, null, Object.fromEntries(keys.map((key) => [key, all()[key] ?? ""]))),
      getItem: (key, done) => soon(done, null, all()[key] ?? null),
      setItem: (key, value, done) => {
        // The limits of CloudStorage.
        if (name === "cloud" && (value.length > 4096 || !/^[\w-]{1,128}$/.test(key))) return soon(done, "INVALID");
        save({ ...all(), [key]: value });
        soon(done, null, true);
      },
      removeItems: (keys, done) => {
        const items = all();
        for (const key of keys) delete items[key];
        save(items);
        soon(done, null, true);
      },
    };
  };
  window.telegramStorage = (name) => JSON.parse(localStorage.getItem(name) ?? "{}");
  window.telegramBack = () => {};
  const silent = () => {};
  window.Telegram = {
    WebApp: {
      initData, initDataUnsafe: { user, start_param: start }, colorScheme: "light", isVersionAtLeast: () => true,
      ready: note("ready"), expand: note("expand"), disableVerticalSwipes: note("disableVerticalSwipes"),
      setHeaderColor: note("setHeaderColor"), setBackgroundColor: note("setBackgroundColor"), setBottomBarColor: note("setBottomBarColor"),
      enableClosingConfirmation: note("enableClosingConfirmation"), disableClosingConfirmation: note("disableClosingConfirmation"),
      openTelegramLink: note("openTelegramLink"), requestWriteAccess: note("requestWriteAccess"),
      openLink: note("openLink"), close: note("close"),
      onEvent: silent, offEvent: silent,
      BackButton: { show: note("back.show"), hide: note("back.hide"), onClick: (handler) => { window.telegramBack = handler; } },
      SettingsButton: { show: note("settings.show"), onClick: silent },
      // What the phone would let the hand feel is kept apart from what it would do: most checks count the latter only.
      HapticFeedback: {
        impactOccurred: (style) => window.telegramHaptics.push(style), notificationOccurred: (kind) => window.telegramHaptics.push(kind),
        selectionChanged: () => window.telegramHaptics.push("tick"),
      },
      CloudStorage: storage("cloud"), DeviceStorage: storage("device"),
    },
  };
}
