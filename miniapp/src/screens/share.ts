import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { copyLink, haptic, shareLink } from "../telegram.ts";
import { toast } from "../ui/toast.tsx";

/**
 * `send` opens the choice of a chat to send a split to. `copyWeb` is for a
 * friend without Telegram: a link to the split's page in a browser, handed to
 * the phone's own sharing, or copied where there is none.
 */
export function useShareSplit(): { busy: boolean; send: (split: Split) => Promise<void>; copyWeb: (split: Split) => Promise<void> } {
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
  const copyWeb = async (split: Split) => {
    try {
      const { web } = await store.invite(split.id);
      if (await copyLink(web, t.split.sendText(split.title || t.split.payback)) === "copied") toast(t.split.linkCopied);
    } catch (error) {
      toast(explain(error));
    }
  };
  return { busy, send, copyWeb };
}
