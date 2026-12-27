import { type CSSProperties, useMemo } from "react";
import { t } from "../../i18n/index.ts";
import { Cat } from "../../ui/Cat.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Tap } from "../../ui/kit.tsx";
import { useRanked } from "../People.tsx";
import "./peek.css";

/** So many of them come by. */
const MOST = 3;
/** Two who could be anybody, for whoever has no friends here yet: a light one and a dark one, or side by side they would be one shape. */
const ANYBODY = ["p-somebody-68", "p-somebody-0"];

/**
 * A receipt of the user's own could just as well be shared by what everyone
 * had. The friends the user splits with most drop in on it from the right,
 * under the paper, the last of them still looking round the edge of the
 * screen, and ask to be let in: a tap on them, or on what they say, is a
 * yes. While a long receipt goes on under the edge of the screen they wait
 * there for its end.
 */
export function Peek({ onClick }: { onClick: () => void }) {
  const ranked = useRanked();
  const cats = useMemo(() => (ranked.length > 1 ? ranked.slice(1, 1 + MOST) : ANYBODY), [ranked]);
  return (
    <div className="peek-room">
      <Tap className="peek" onClick={onClick}>
        <span className="peek-says"><span>{t.receipt.friends}</span><Icon name="next" size={14} /></span>
        <span className="peek-cats" aria-hidden="true">
          {cats.map((id, i) => <span key={id} style={{ "--i": i } as CSSProperties}><span><Cat id={id} size={50} /></span></span>)}
        </span>
      </Tap>
    </div>
  );
}
