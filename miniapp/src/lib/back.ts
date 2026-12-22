import { useEffect, useRef, useState } from "react";
import { setBack } from "../telegram.ts";

// Whatever is on top reacts to "back": an open sheet closes before its
// screen does.
const handlers: { order: number; latest: { current: () => void } }[] = [];
let drawn = 0;

export function goBack(): boolean {
  const top = handlers[handlers.length - 1];
  top?.latest.current();
  return top !== undefined;
}

function update(): void {
  setBack(handlers.length > 0 ? goBack : null);
}

/** While `active`, the back button and Escape call `handler`. */
export function useBack(active: boolean, handler: () => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  // Counted when first drawn, and a screen is drawn before what is inside it. React tells about them in the
  // opposite order, so a screen that arrives with something already open on it would otherwise end up on top.
  const [order] = useState(() => ++drawn);
  useEffect(() => {
    if (!active) return;
    const entry = { order, latest };
    handlers.push(entry);
    handlers.sort((a, b) => a.order - b.order);
    update();
    return () => {
      handlers.splice(handlers.indexOf(entry), 1);
      update();
    };
  }, [active, order]);
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && goBack()) event.preventDefault();
});
