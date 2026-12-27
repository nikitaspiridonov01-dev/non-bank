import { type CSSProperties, type ReactNode, useMemo } from "react";
import { t } from "../i18n/index.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Tap } from "../ui/kit.tsx";
import { useRanked } from "./People.tsx";
import "./peek.css";

/** So many of them fit over a button, with room for what they ask. */
const MOST = 3;

/**
 * A receipt of the user's own could just as well be shared by what everyone
 * had. The friends the user splits with most look over the edge of the
 * button that keeps it as it is (`children`), and ask to be let in: a tap
 * on them, or on what they say, is a yes. Without `onClick` there is
 * nothing to share, and the button is alone.
 */
export function Peek({ onClick, children }: { onClick: (() => void) | undefined; children: ReactNode }) {
  return <div className="peeked">{onClick && <Friends onClick={onClick} />}{children}</div>;
}

function Friends({ onClick }: { onClick: () => void }) {
  const ranked = useRanked();
  // Whoever has no friends here yet is asked by two who could be anybody.
  const cats = useMemo(() => (ranked.length > 1 ? ranked.slice(1, 1 + MOST) : ["p-somebody-1", "p-somebody-2"]), [ranked]);
  return (
    <Tap className="peek" onClick={onClick}>
      <span className="peek-cats" aria-hidden="true">
        {cats.map((id, i) => <span key={id} style={{ "--i": i } as CSSProperties}><span><Cat id={id} size={50} /></span></span>)}
      </span>
      <span className="peek-says" style={{ "--i": cats.length } as CSSProperties}><span>{t.receipt.friends}</span><Icon name="next" size={14} /></span>
    </Tap>
  );
}
