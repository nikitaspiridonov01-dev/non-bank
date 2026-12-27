import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { copyLink, haptic, shareLink } from "../telegram.ts";
import { toast } from "../ui/toast.tsx";

/**
 * `send` opens the choice of a chat to send a split to; a link meant for one
 * friend, `to`, is made for them alone: whoever opens it is them, and isn't
 * asked which of the names in the split is theirs. `copyWeb` is for a
 * friend without Telegram: a link to the split's page in a browser, handed to
 * the phone's own sharing, or copied where there is none.
 */
export function useShareSplit(): { busy: boolean; send: (split: Split, to?: string) => Promise<void>; copyWeb: (split: Split) => Promise<void> } {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const send = async (split: Split, to?: string) => {
    setBusy(true);
    try {
      // A name that somebody else gave them can't have such a link from here: then it is the split's own.
      const { token, url } = to ? await store.debtsLink(to).catch(() => store.invite(split.id)) : await store.invite(split.id);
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
