import { useMemo } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { type Standing, atOnce, byUse, standings } from "../lib/groups.ts";
import { useNav } from "../nav.tsx";
import { Cat } from "../ui/Cat.tsx";
import { Money, Tap } from "../ui/kit.tsx";
import "./tiles.css";

/** As many cats as fit on a tile. */
const CATS = 5;

/**
 * The user's groups as a row of tiles, each a small picture of its page:
 * the same sky, what the user gets back from it or owes in it, and its
 * people on the ground. A finger moves the row along, a tap opens one.
 */
export function GroupTiles({ children }: { children?: React.ReactNode }) {
  const nav = useNav();
  const state = useApp((s) => s);
  const { groups, splits, me } = state;
  const shown = useMemo(() => byUse(groups, splits, Date.now() / 1000), [groups, splits]);
  if (groups.length === 0 && !children) return null;
  return (
    <div className="group-tiles">
      {shown.map(({ id, name, people }) => {
        const standing = standings(state).get(id);
        return (
          <Tap key={id} className="group-tile camp" whileTap={{ scale: 0.97 }} onClick={() => nav.open({ name: "group", id })}>
            <b>{name}</b>
            <span className="group-tile-sum">{standing ? <Stands standing={standing} /> : t.home.square}</span>
            <i>{[me.id, ...people].slice(0, CATS).map((person) => <Cat key={person} id={person} size={30} asleep={!standing} />)}</i>
          </Tap>
        );
      })}
      {children}
    </div>
  );
}

/** What the user gets back or owes. Where both come to the same, both are said: it isn't settled for that. */
function Stands({ standing }: { standing: Standing }) {
  const state = useApp((s) => s);
  const { currency, net, owed } = atOnce(standing, state);
  if (net === 0) return <><Money amount={owed} currency={currency} sign="always" /> <Money amount={-owed} currency={currency} /></>;
  return <>{net < 0 ? t.home.owe : t.home.getBack} <Money amount={Math.abs(net)} currency={currency} /></>;
}
