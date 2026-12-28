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

/**
 * Runs in the page before the app. With `phone` it is Telegram on that kind
 * of phone: it says how tall the app is and how much of the bottom the
 * phone keeps for itself, and `telegramSays` changes its mind about either,
 * the way a keyboard does.
 */
export function standIn({ initData, user, start, phone }) {
  const calls = (window.telegramCalls = []);
  const room = { tall: innerHeight, bottom: phone ? 34 : 0 };
  const heard = {};
  window.telegramSays = (changes) => {
    Object.assign(room, changes);
    for (const name of ["viewportChanged", "safeAreaChanged"]) for (const handler of heard[name] ?? []) handler({ isStateStable: true });
  };
  window.telegramHaptics = [];
  const note = (name) => (...args) => {
    calls.push([name, ...args.filter((arg) => typeof arg !== "function")]);
    if (name === "requestWriteAccess") args[0](true);
    // Telegram's payment form: closed with what the test says came of it, paid unless it says otherwise.
    if (name === "openInvoice") setTimeout(() => args[1]?.(window.telegramPays ?? "paid"), 30);
    // The choice of a chat for a message of the bot's: it is sent, unless the test says what came of it instead.
    if (name === "shareMessage") {
      const error = window.telegramShares;
      setTimeout(() => { for (const handler of heard[error ? "shareMessageFailed" : "shareMessageSent"] ?? []) handler(error && { error }); }, 30);
    }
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
      platform: phone ?? "tdesktop",
      get viewportStableHeight() { return room.tall; },
      get safeAreaInset() { return { top: 0, bottom: room.bottom, left: 0, right: 0 }; },
      hideKeyboard: note("hideKeyboard"),
      ready: note("ready"), expand: note("expand"), disableVerticalSwipes: note("disableVerticalSwipes"),
      setHeaderColor: note("setHeaderColor"), setBackgroundColor: note("setBackgroundColor"), setBottomBarColor: note("setBottomBarColor"),
      enableClosingConfirmation: note("enableClosingConfirmation"), disableClosingConfirmation: note("disableClosingConfirmation"),
      openTelegramLink: note("openTelegramLink"), requestWriteAccess: note("requestWriteAccess"), openInvoice: note("openInvoice"),
      openLink: note("openLink"), close: note("close"), shareMessage: note("shareMessage"),
      onEvent: (name, handler) => { (heard[name] ??= []).push(handler); }, offEvent: silent,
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
