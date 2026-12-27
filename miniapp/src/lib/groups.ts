import { type FriendGroup, GROUP_KEY, readGroups } from "@nonbank/core";
import { useMemo } from "react";
import { useApp, useStore } from "../data/view.ts";

/**
 * The groups the user sorts their friends into, by name. They are lines of
 * the user's own log (packages/core/src/friends.ts): theirs alone, and on
 * all their devices.
 */
export function useGroups(): FriendGroup[] {
  const store = useStore();
  // Read anew whenever the log may have changed, and when a friend came or went.
  const personal = useApp((state) => state.personal);
  const people = useApp((state) => state.people);
  return useMemo(() => readGroups(store.desk.log.list(GROUP_KEY), people), [store, personal, people]); // eslint-disable-line react-hooks/exhaustive-deps
}
