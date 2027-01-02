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
const NOBODY: readonly string[] = [];

/**
 * A receipt of the user's own could just as well be shared by what everyone
 * had, and so could one of an expense that is shared evenly. The friends
 * the user splits with most drop in on it from the right, under the paper,
 * the last of them still looking round the edge of the screen, and ask for
 * it to be shared by its items: a tap on them, or on what they say, is a
 * yes. While a long receipt goes on under the edge of the screen they wait
 * there for its end. `company`: the friends the expense is shared with
 * already. It is they who ask then.
 */
export function Peek({ onClick, company = NOBODY }: { onClick: () => void; company?: readonly string[] }) {
  const ranked = useRanked();
  // By who they are, not by the list they came in: that one is made anew whenever the receipt is drawn.
  const theirs = company.slice(0, MOST).join(" ");
  const cats = useMemo(() => (theirs ? theirs.split(" ") : ranked.length > 1 ? ranked.slice(1, 1 + MOST) : ANYBODY), [theirs, ranked]);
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
