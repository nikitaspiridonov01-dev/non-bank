// Whether the phone is a short one: kept on the page as `data-short`, where
// the styles for short phones hang on it, and told to whoever asks.

import { SHORT, standing } from "../lib/short.ts";

const typing = () => {
  const field = document.activeElement;
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || (field instanceof HTMLElement && field.isContentEditable);
};

let size = { width: innerWidth, height: innerHeight };
const listeners = new Set<() => void>();
const mark = () => document.documentElement.toggleAttribute("data-short", size.height <= SHORT);
mark();
window.addEventListener("resize", () => {
  const was = size.height <= SHORT;
  size = standing(size, { width: innerWidth, height: innerHeight }, typing());
  if (size.height <= SHORT === was) return;
  mark();
  for (const changed of listeners) changed();
});

/** Whether the phone is a short one, and a way to hear when that changes. */
export const short = {
  now: () => size.height <= SHORT,
  listen: (changed: () => void) => {
    listeners.add(changed);
    return () => { listeners.delete(changed); };
  },
};

/**
 * Whether the window is low right now, the keyboard counted: for the one
 * screen that has to keep its field clear of the keys. It asks by itself,
 * so that a keyboard coming up doesn't set every other screen anew.
 */
export const low = {
  now: () => innerHeight <= SHORT,
  listen: (changed: () => void) => {
    window.addEventListener("resize", changed);
    return () => window.removeEventListener("resize", changed);
  },
};
