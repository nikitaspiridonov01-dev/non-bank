// Hold an amount to copy it, as the iPhone app did, or what an expense is
// called. One listener for the whole app: anything that carries `data-copy`
// answers a long press with that text on the clipboard.

import { type RefObject, useEffect } from "react";
import { t } from "../i18n/index.ts";
import { copyText, haptic } from "../telegram.ts";
import { toast } from "./toast.tsx";

/** How long a finger rests before it is a hold, and how far it may slip meanwhile. */
const HOLD_MS = 450;
const SLIP_PX = 10;
/** A finger is wider than a line of small letters: right next to an amount it means the amount as well. */
const NEAR_PX = 10;
/** So much of what was copied is said: enough to know it by, on a line or two. */
const SAID = 40;
const AROUND = [[0, 0], [0, -NEAR_PX], [0, NEAR_PX], [-NEAR_PX, 0], [NEAR_PX, 0]] as const;

const short = (text: string): string => {
  const letters = [...text];
  return letters.length > SAID ? `${letters.slice(0, SAID - 1).join("").trimEnd()}…` : text;
};

/** What does something of its own when it is pressed. */
const pressed = (at: Element | null) => at?.closest("button, a, input, textarea") ?? null;

/**
 * The amount a finger has come down on, or right beside. It is one with
 * what the finger presses: both are in the same button, or in none. And
 * words that can be selected are left to the phone: a finger that rests on
 * them, however close to an amount, selects them.
 */
function amountAt(app: HTMLElement, x: number, y: number): HTMLElement | null {
  const under = document.elementFromPoint(x, y);
  for (const [right, down] of AROUND) {
    const amount = document.elementFromPoint(x + right, y + down)?.closest<HTMLElement>("[data-copy]");
    if (amount && app.contains(amount) && pressed(amount) === pressed(under)) return amount;
    if (under && getComputedStyle(under).webkitUserSelect !== "none") return null;
  }
  return null;
}

interface Hold { target: HTMLElement; x: number; y: number; timer: number; armed: boolean }

export function useCopyOnHold(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const app = root.current;
    if (!app) return;
    let hold: Hold | null = null;
    const drop = () => {
      if (!hold) return;
      clearTimeout(hold.timer);
      hold.target.classList.remove("held");
      hold = null;
    };
    const down = (event: PointerEvent) => {
      drop();
      if (event.button !== 0) return;
      const target = amountAt(app, event.clientX, event.clientY);
      if (!target) return;
      const next: Hold = { target, x: event.clientX, y: event.clientY, timer: 0, armed: false };
      next.timer = window.setTimeout(() => {
        next.armed = true;
        target.classList.add("held");
        haptic.thud("tick");
      }, HOLD_MS);
      hold = next;
    };
    // A finger that moves is scrolling or swiping, not holding.
    const move = (event: PointerEvent) => {
      if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > SLIP_PX) drop();
    };
    // Copied when the finger lifts: browsers let a page write to the clipboard only while a tap is being handled.
    const up = () => {
      const text = hold?.armed ? hold.target.dataset.copy : undefined;
      drop();
      if (!text) return;
      // The tap that ends the hold must not open what the amount lies on.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      app.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => app.removeEventListener("click", swallow, { capture: true }), 400);
      void copyText(text).then(() => toast(t.copied(short(text))), () => {});
    };
    app.addEventListener("pointerdown", down);
    app.addEventListener("pointermove", move);
    app.addEventListener("pointerup", up);
    app.addEventListener("pointercancel", drop);
    return () => {
      drop();
      app.removeEventListener("pointerdown", down);
      app.removeEventListener("pointermove", move);
      app.removeEventListener("pointerup", up);
      app.removeEventListener("pointercancel", drop);
    };
  }, [root]);
}
