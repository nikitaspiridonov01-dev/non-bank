// What the app uses from Telegram (core.telegram.org/bots/webapps), as
// promises and with a fallback for a plain browser.

import type { CloudStore, LocalStore } from "@nonbank/core";
import { type Sound, sound } from "./lib/sound.ts";

type Done<T = unknown> = (error: string | null, value?: T) => void;

interface DeviceStorage {
  setItem(key: string, value: string, done: Done): void;
  getItem(key: string, done: Done<string | null>): void;
}

interface WebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; first_name: string; language_code?: string } };
  colorScheme: "light" | "dark";
  /** "ios", "android", "tdesktop" and so on. */
  platform?: string;
  /** How tall Telegram says the app is; less while the keyboard is up. */
  viewportStableHeight?: number;
  /** What the phone keeps for itself at the edges of a full-screen app. */
  safeAreaInset?: { top: number; bottom: number };
  hideKeyboard?(): void;
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor(color: string): void;
  disableVerticalSwipes(): void;
  enableClosingConfirmation(): void;
  disableClosingConfirmation(): void;
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  close(): void;
  shareMessage(id: string): void;
  requestWriteAccess(done: (granted: boolean) => void): void;
  openInvoice(url: string, done?: (status: string) => void): void;
  onEvent(event: string, handler: (about?: { error?: string }) => void): void;
  offEvent(event: string, handler: () => void): void;
  BackButton: { show(): void; hide(): void; onClick(handler: () => void): void };
  SettingsButton: { show(): void; onClick(handler: () => void): void };
  HapticFeedback: {
    impactOccurred(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
    notificationOccurred(type: "error" | "success" | "warning"): void;
    selectionChanged(): void;
  };
  CloudStorage: {
    getKeys(done: Done<string[]>): void;
    getItems(keys: readonly string[], done: Done<Record<string, string>>): void;
    setItem(key: string, value: string, done: Done): void;
    removeItems(keys: readonly string[], done: Done): void;
  };
  DeviceStorage: DeviceStorage;
}

declare global {
  interface Window { Telegram?: { WebApp?: WebApp } }
}

const app = window.Telegram?.WebApp;
/** The script works in any browser, but only Telegram gives it init data. */
export const inTelegram = Boolean(app?.initData);
/** Runs `use` when the user's Telegram has that version of the API. */
const since = (version: string, use: (app: WebApp) => void) => {
  if (inTelegram && app!.isVersionAtLeast(version)) use(app!);
};

/**
 * Whether Telegram draws its own buttons over the top of the app, the way
 * back among them: then the app draws none of its own. The demo can pretend
 * it does (`?framed` in its address), to show how the screens stand under
 * those buttons; a page of the app that got no such address never does.
 */
export const framed = inTelegram || (__DEMO__ && new URLSearchParams(location.search).has("framed"));

/**
 * A phone, where a keyboard comes up over the bottom of the app when
 * something is typed. Null on a computer. The demo is opened in the browser
 * of a phone as well, and stands on its keyboard there as in Telegram.
 */
export const phone: "ios" | "android" | null = inTelegram
  ? app!.platform === "ios" ? "ios" : app!.platform?.startsWith("android") ? "android" : null
  : !__DEMO__ ? null : /iPhone|iPod/.test(navigator.userAgent) ? "ios" : /Android.*Mobile/.test(navigator.userAgent) ? "android" : null;

/**
 * What Telegram says about the room the app has: how tall it is, which is
 * less while the keyboard is up and is said before the window itself gets
 * lower, and how much the phone keeps for itself at the bottom. Zero and
 * null where it says nothing.
 */
export const room = {
  tall: (): number => (inTelegram ? app!.viewportStableHeight ?? 0 : 0),
  bottom: (): number | null => (inTelegram ? app!.safeAreaInset?.bottom ?? null : null),
  listen: (changed: () => void): void => {
    since("6.0", (tg) => tg.onEvent("viewportChanged", changed));
    since("8.0", (tg) => tg.onEvent("safeAreaChanged", changed));
  },
};

/** Puts the phone's keyboard away, where letting go of the field alone doesn't. */
export function hideKeys(): void {
  since("9.1", (tg) => tg.hideKeyboard?.());
}

export const initData = app?.initData ?? "";
export const language = app?.initDataUnsafe.user?.language_code ?? navigator.language;

/** What followed `?startapp=` in the link that opened the app. */
export function startParam(): string | null {
  return app?.initDataUnsafe.start_param ?? new URLSearchParams(location.search).get("startapp");
}

/** Call when the first screen is on the page. */
export function ready(): void {
  since("6.0", (tg) => {
    tg.ready();
    tg.expand();
  });
  // Lists, sheets and dragging need the vertical swipe; the header still closes the app.
  since("7.7", (tg) => tg.disableVerticalSwipes());
}

// Theme

const dark = matchMedia("(prefers-color-scheme: dark)");

export function theme(): "light" | "dark" {
  if (inTelegram) return app!.colorScheme;
  // A page around the app may have its own switch.
  const forced = document.documentElement.dataset.theme;
  return forced === "dark" || forced === "light" ? forced : dark.matches ? "dark" : "light";
}

export function onTheme(changed: () => void): () => void {
  since("6.0", (tg) => tg.onEvent("themeChanged", changed));
  dark.addEventListener("change", changed);
  const page = new MutationObserver(changed);
  page.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    since("6.0", (tg) => tg.offEvent("themeChanged", changed));
    dark.removeEventListener("change", changed);
    page.disconnect();
  };
}

/** Colors of Telegram's own bars around the app. The page hears of the header's too: the demo draws that bar itself. */
export function paintBars(header: string, background: string): void {
  document.documentElement.style.setProperty("--bar", header);
  since("6.9", (tg) => {
    tg.setHeaderColor(header);
    tg.setBackgroundColor(background);
  });
  since("7.10", (tg) => tg.setBottomBarColor(background));
}

// Buttons of the header

let goBack: (() => void) | null = null;
const backWatchers = new Set<() => void>();

/** Shows Telegram's back button while there is somewhere to go. */
export function setBack(handler: (() => void) | null): void {
  goBack = handler;
  since("6.1", (tg) => (handler ? tg.BackButton.show() : tg.BackButton.hide()));
  for (const changed of backWatchers) changed();
}
/** What the back button does now, for the demo's stand-in of Telegram's own. */
export const backButton = {
  now: () => goBack,
  listen: (changed: () => void) => {
    backWatchers.add(changed);
    return () => { backWatchers.delete(changed); };
  },
};
since("6.1", (tg) => tg.BackButton.onClick(() => goBack?.()));

export function onSettings(handler: () => void): void {
  since("7.0", (tg) => {
    tg.SettingsButton.onClick(handler);
    tg.SettingsButton.show();
  });
}

/** Asks before the app is closed, while something typed isn't saved. */
export function confirmClosing(on: boolean): void {
  since("6.2", (tg) => (on ? tg.enableClosingConfirmation() : tg.disableClosingConfirmation()));
}

/**
 * What a moment feels like under the finger and, for a few of them, what it
 * sounds like: `heard` names the sound, see lib/sound.ts.
 */
export const haptic = {
  /** Something was pressed or put down. */
  tap: () => since("6.1", (tg) => tg.HapticFeedback.impactOccurred("light")),
  /** Something was picked up, or landed with weight. */
  thud: (heard?: Sound) => {
    since("6.1", (tg) => tg.HapticFeedback.impactOccurred("medium"));
    if (heard) sound(heard);
  },
  /** A choice moved to another value. */
  select: () => since("6.1", (tg) => tg.HapticFeedback.selectionChanged()),
  success: (heard: Sound = "done") => {
    since("6.1", (tg) => tg.HapticFeedback.notificationOccurred("success"));
    sound(heard);
  },
  warning: (heard?: Sound) => {
    since("6.1", (tg) => tg.HapticFeedback.notificationOccurred("warning"));
    if (heard) sound(heard);
  },
  error: () => since("6.1", (tg) => tg.HapticFeedback.notificationOccurred("error")),
};

// Links and messages

/** Lets the user pick a chat for a link with a text next to it. */
export function shareLink(url: string, text: string): void {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (inTelegram) app!.openTelegramLink(share);
  else window.open(share, "_blank", "noopener");
}

/** What to do should Telegram fail to show the message it was given last. */
let plainly: (() => void) | null = null;
since("8.0", (tg) => tg.onEvent("shareMessageFailed", (about) => {
  const instead = plainly;
  plainly = null;
  // Closed without picking a chat: that is an answer too.
  if (about?.error !== "USER_DECLINED") instead?.();
}));

/**
 * Lets the user pick a chat for a message the bot has made ready
 * (packages/server/src/share.ts), by its id. `otherwise` is for where there
 * is no such message, or Telegram can't show it: an older one doesn't know
 * them, and a newer one says so when it comes to it.
 */
export function shareMessage(id: string | null, otherwise: () => void): void {
  if (id === null || !inTelegram || !app!.isVersionAtLeast("8.0")) return otherwise();
  plainly = otherwise;
  try {
    app!.shareMessage(id);
  } catch {
    // It takes the last one for open still. Whoever has tapped here has closed it.
    plainly = null;
    otherwise();
  }
}

/**
 * Opens a link of Telegram's own in Telegram, with the app staying where it
 * is: a chat, or the wallet's form for sending money. False outside
 * Telegram, where there is nothing that would open it.
 */
export function openInTelegram(url: string): boolean {
  if (!inTelegram) return false;
  app!.openTelegramLink(url);
  return true;
}

/**
 * Shows Telegram's own payment form for an invoice of the bot's, and says
 * what came of it once the form is closed. "pending": Telegram has taken the
 * payment and is still at it.
 */
export function openInvoice(link: string): Promise<"paid" | "cancelled" | "failed" | "pending"> {
  return new Promise((resolve) => {
    if (!inTelegram || !app!.isVersionAtLeast("6.1")) return resolve("failed");
    app!.openInvoice(link, (status) => resolve(status === "paid" || status === "cancelled" || status === "pending" ? status : "failed"));
  });
}

/**
 * Hands a link to the phone's own sharing (any messenger), or copies it where
 * that isn't there: Telegram on Android and on a computer.
 */
export async function copyLink(url: string, text: string): Promise<"shared" | "copied"> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ url, text });
      return "shared";
    } catch (error) {
      // Closed without picking anything: that is an answer too.
      if (error instanceof DOMException && error.name === "AbortError") return "shared";
    }
  }
  await copyText(url);
  return "copied";
}

/** Puts a text on the clipboard. It has to be called while the user's tap is being handled: browsers ask for that. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // An older WebView: the way that works without the clipboard permission.
    const field = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    field.style.cssText = "position:fixed;opacity:0";
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

/** Opens a page of the web outside the app. */
export function openPage(url: string): void {
  if (inTelegram && app!.isVersionAtLeast("6.1")) app!.openLink(url);
  else window.open(url, "_blank", "noopener");
}

/** Closes the app. A plain browser has nothing to close: the page stays. */
export function closeApp(): void {
  since("6.0", (tg) => tg.close());
}

/** Asks to let the bot write to the user. */
export function requestWriteAccess(): Promise<boolean> {
  return new Promise((resolve) => {
    if (inTelegram && app!.isVersionAtLeast("6.9")) app!.requestWriteAccess(resolve);
    else resolve(!inTelegram);
  });
}

// Storage

function call<T>(start: (done: Done<T>) => void): Promise<T | undefined> {
  return new Promise((resolve, reject) => start((error, value) => (error ? reject(new Error(error)) : resolve(value))));
}

/** The user's own cloud in Telegram; it follows them to every device. */
export function cloudStore(): CloudStore {
  const cloud = app!.CloudStorage;
  return {
    keys: async () => (await call<string[]>((done) => cloud.getKeys(done))) ?? [],
    get: async (keys) => (await call<Record<string, string>>((done) => cloud.getItems(keys, done))) ?? {},
    set: async (key, value) => void (await call((done) => cloud.setItem(key, value, done))),
    remove: async (keys) => void (await call((done) => cloud.removeItems(keys, done))),
  };
}

/** Storage of this device, for a fast start. */
export function deviceStore(): LocalStore {
  if (inTelegram && app!.isVersionAtLeast("9.0")) {
    const device = app!.DeviceStorage;
    return {
      get: async (key) => (await call<string | null>((done) => device.getItem(key, done))) ?? null,
      set: async (key, value) => void (await call((done) => device.setItem(key, value, done))),
    };
  }
  // Private windows may refuse it: the app then starts from the network.
  return {
    get: async (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    set: async (key, value) => { try { localStorage.setItem(key, value); } catch { /* no fast start next time */ } },
  };
}
