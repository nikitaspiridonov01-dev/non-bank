import type { ReactNode } from "react";
import { t } from "../../i18n/index.ts";
import { goBack } from "../../lib/back.ts";
import { framed } from "../../telegram.ts";
import { IconButton } from "../../ui/kit.tsx";

/** One step: a question in large letters, what answers it, and at most one button forward. */
export function Step({ title, note, top, actions, footer, className = "", children }: {
  title: ReactNode; note?: ReactNode; top?: ReactNode; actions?: ReactNode; footer?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <>
      {/* Telegram draws the back button itself: with nothing else in it, the row takes no room. */}
      <header className={framed && !top && !actions ? "header step-head bare" : "header step-head"}>
        {framed ? <span /> : <IconButton icon="back" label={t.back} onClick={() => goBack()} />}
        <p>{top}</p>
        <span className="header-actions">{actions}</span>
      </header>
      <div className={`scroll step ${className}`}>
        <h1 className="step-title">{title}</h1>
        {note && <p className="step-note">{note}</p>}
        {children}
      </div>
      {footer && <div className="footer step-foot">{footer}</div>}
    </>
  );
}
