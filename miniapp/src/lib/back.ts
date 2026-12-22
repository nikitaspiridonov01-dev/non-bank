import { useEffect, useRef } from "react";
import { setBack } from "../telegram.ts";

// Whatever is on top reacts to "back": an open sheet closes before its
// screen does.
const handlers: { current: () => void }[] = [];

export function goBack(): boolean {
  const top = handlers[handlers.length - 1];
  top?.current();
  return top !== undefined;
}

function update(): void {
  setBack(handlers.length > 0 ? goBack : null);
}

/** While `active`, the back button and Escape call `handler`. */
export function useBack(active: boolean, handler: () => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!active) return;
    handlers.push(latest);
    update();
    return () => {
      handlers.splice(handlers.indexOf(latest), 1);
      update();
    };
  }, [active]);
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && goBack()) event.preventDefault();
});
