import { QR_MARGIN, qrCode, qrPath } from "@nonbank/core/qr";
import { useMemo, useState } from "react";
import type { Split } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { c } from "./words.ts";

/** How wide the code may be on the narrowest phone, in pixels: its squares are a whole number of them each. */
const WIDEST = 288;
/** No more cats than this sit on the code. */
const CATS = 3;

/**
 * For the people at the table: the split's page as a code on the screen.
 * Whoever points a camera at it ticks their own items in a browser, with
 * no Telegram and nothing sent to them. Its key is one of the ways that
 * need no Telegram, in their line under the button that sends the split
 * (Card.tsx): as a square next to that button it was taken for a second
 * way to send it there. The link comes first and the sheet opens with the
 * code drawn: the key waits meanwhile, and a second look needs no asking.
 */
export function CodeKey({ split }: { split: Split }) {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const code = useMemo(() => {
    if (link === null) return null;
    const qr = qrCode(link);
    const side = qr.size + 2 * QR_MARGIN;
    return { side, width: side * Math.max(2, Math.floor(WIDEST / side)), d: qrPath(qr) };
  }, [link]);
  /** Who it is shown to: those still to tick that can't see the split in the app. They sit on the code. */
  const cats = (split.waiting?.todo ?? []).filter(isGrey).slice(0, CATS);
  const show = async () => {
    if (link !== null) return setOpen(true);
    setBusy(true);
    try {
      setLink((await store.invite(split.id)).web);
      setOpen(true);
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Tap className="link code-key" aria-busy={busy} disabled={busy} onClick={() => void show()}>
        {busy ? <span className="spinner" /> : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14v2.5M17.5 14H20v2M14 20h2.5M20 19.5v.5" />
          </svg>
        )}
        {c.code.show}
      </Tap>
      <Sheet open={open && code !== null} onClose={() => setOpen(false)} title={c.code.title}>
        {code && (
          <div className={cats.length > 0 ? "code sat-on" : "code"}>
            <div className="code-plate">
              <svg width={code.width} height={code.width} viewBox={`0 0 ${code.side} ${code.side}`} shapeRendering="crispEdges" role="img" aria-label={c.code.label}>
                <path d={code.d} />
              </svg>
              {cats.length > 0 && <span className="code-cats">{cats.map((id) => <Cat key={id} id={id} size={30} />)}</span>}
            </div>
            <p className="code-note">{c.code.note}</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
