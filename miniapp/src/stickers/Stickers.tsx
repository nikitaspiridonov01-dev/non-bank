// The stickers with the user's own cat: what they look like, and the button
// that has the bot make them a set of theirs at Telegram
// (packages/server/src/stickers.ts). The pictures here are the very files
// the bot uploads: core draws them for a cat, and the app only has to ask
// with the user's id.

import { catStickers } from "@nonbank/core/stickers";
import { type CSSProperties, useMemo, useState } from "react";
import { ApiFailure } from "../data/api.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { haptic, openInTelegram, openPage } from "../telegram.ts";
import { Button, Sheet, Tap } from "../ui/kit.tsx";
import { hop } from "../ui/moves.ts";
import { toast } from "../ui/toast.tsx";
import { k } from "./words.ts";
import "./stickers.css";

/** A picture as an address to show it by: such a one is shown anywhere, whatever the page may fetch. */
function pngLink(png: Uint8Array): string {
  let text = "";
  for (const byte of png) text += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(text)}`;
}

/** `allow` asks Telegram to let the bot write to the user, and says whether they agreed: Telegram makes a set only for such a one. */
export function StickersSheet({ open, onClose, allow }: { open: boolean; onClose: () => void; allow: () => Promise<boolean> }) {
  return (
    <Sheet open={open} onClose={onClose} title={k.title}>
      <Stickers onClose={onClose} allow={allow} />
    </Sheet>
  );
}

function Stickers({ onClose, allow }: { onClose: () => void; allow: () => Promise<boolean> }) {
  const store = useStore();
  const me = useApp((state) => state.me.id);
  const pictures = useMemo(() => catStickers(me).map(({ name, png }) => ({ name, link: pngLink(png) })), [me]);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await store.stickerSet().catch(async (error: unknown) => {
        // The bot may not write yet: Telegram asks, and with a yes the set is made after all.
        if (!(error instanceof ApiFailure) || error.code !== "cant_write" || !(await allow())) throw error;
        return store.stickerSet();
      });
      haptic.success();
      onClose();
      // Telegram shows the set over the app, with its own button that adds it.
      if (store.onStickers) store.onStickers(url);
      else if (!openInTelegram(url)) openPage(url);
    } catch (error) {
      haptic.error();
      toast(error instanceof ApiFailure && error.code === "too_often" ? k.busy : explain(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-sheet stickers">
      <div className="stickers-strip">
        {pictures.map(({ name, link }, at) => (
          <Tap key={name} className="sticker" data-sticker={name} aria-hidden tabIndex={-1} style={{ "--at": at } as CSSProperties}
            whileTap={{ scale: 0.9 }} onClick={(event) => hop(event.currentTarget, 10, 320)}>
            <img src={link} alt="" width={104} height={104} draggable={false} />
          </Tap>
        ))}
      </div>
      <p className="leave-note stickers-note" aria-live="polite">{busy ? k.making : k.note(pictures.length)}</p>
      <Button busy={busy} onClick={() => void add()}>{k.add}</Button>
    </div>
  );
}
