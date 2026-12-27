import type { ReactNode } from "react";
import { t } from "../../i18n/index.ts";
import { goBack } from "../../lib/back.ts";
import { framed } from "../../telegram.ts";
import { IconButton } from "../../ui/kit.tsx";

/**
 * One step: a question in large letters, what answers it, and at most one
 * button forward. What it says at its top (`top`: which step of how many it
 * is, or the amount it is about) stands in the middle of the screen,
 * whatever is at its sides. Where Telegram draws its own buttons over the
 * app, it stands in their row, between the two: the step then has no strip
 * of its own under them, and what is scrolled goes under that row softly.
 */
export function Step({ title, note, top, actions, footer, className = "", children }: {
  title: ReactNode; note?: ReactNode; top?: ReactNode; actions?: ReactNode; footer?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <>
      {/* Telegram draws the back button itself: with nothing else in it, the row takes no room. */}
      <header className={framed && !top && !actions ? "header step-head bare" : "header step-head"}>
        <span className="step-lead">{!framed && <IconButton icon="back" label={t.back} onClick={() => goBack()} />}</span>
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
