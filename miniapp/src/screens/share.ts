import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { haptic, shareLink } from "../telegram.ts";
import { toast } from "../ui/toast.tsx";

/** Opens the choice of a chat to send a split to. */
export function useShareSplit(): { busy: boolean; send: (split: Split) => Promise<void> } {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const send = async (split: Split) => {
    setBusy(true);
    try {
      const { token, url } = await store.invite(split.id);
      haptic.tap();
      if (store.onShare) store.onShare(token);
      else shareLink(url, t.split.sendText(split.title || t.split.payback));
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return { busy, send };
}
