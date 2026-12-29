// The link the user's expenses can be read by, for an AI, an automation or a
// program of theirs: fetched for whoever has given one away, and for whoever
// is about to (lib/access.ts).

import { useEffect } from "react";
import { useStore } from "../data/view.ts";
import { copierOf } from "./copier.ts";

export { AccessScreen as Screen } from "./Access.tsx";

/**
 * Keeps what is read there as the app has it, for as long as there is such
 * a link and the app is open. Each time it comes to the front the copy
 * is from then, whether or not anything has changed.
 */
export function Keeping() {
  const store = useStore();
  useEffect(() => {
    const copier = copierOf(store);
    const stop = copier.attend();
    const look = () => { if (document.visibilityState === "visible") void copier.bring(true); };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", look);
    };
  }, [store]);
  return null;
}
