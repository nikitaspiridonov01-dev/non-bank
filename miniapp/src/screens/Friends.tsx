import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { overview, useApp } from "../data/view.ts";
import { Header, useNav } from "../nav.tsx";
import { NewGroup } from "../people/Groups.tsx";
import { Swipe } from "../ui/kit.tsx";
import { GroupTiles } from "./GroupTiles.tsx";
import { AddFriend, useFriendSearch } from "./People.tsx";
import { PersonRow } from "./rows.tsx";
import { SettleSheet } from "./Settle.tsx";
import "./home.css";
import "./people.css";

/**
 * Everyone the user splits with, on a page of their own: the first page
 * lists only those it has rows for. The groups stand over them, each with
 * a page of its own, and after them the way to another. Those with a debt
 * come first, the largest first, as on the first page; a long list can be
 * searched by name, or by the name of a group.
 */
export function FriendsScreen() {
  const nav = useNav();
  const state = useApp((s) => s);
  const { people, debts } = state;
  const { open } = useMemo(() => overview(state), [state]);
  const [settling, setSettling] = useState<string | null>(null);
  const settled = people.filter(({ id }) => !open.some((debt) => debt.id === id));
  const search = useFriendSearch([...open.map(({ id }) => id), ...settled.map(({ id }) => id)], "find-friend");
  const listed = (id: string) => search.shown.includes(id);
  return (
    <div className="layer">
      <Header title={t.home.friends} />
      <div className="scroll friends-page">
        <GroupTiles><NewGroup /></GroupTiles>
        {search.field && <div className="home-find">{search.field}</div>}
        {people.length === 0 ? null : search.shown.length === 0 ? <p className="home-none">{t.nothingFound}</p> : (
          <div className="list">
            {open.filter(({ id }) => listed(id)).map(({ id, sums }) => (
              <Swipe key={id} label={t.friend.settle} icon="check" onSwipe={() => setSettling(id)}>
                <PersonRow id={id} sums={sums} onClick={() => nav.open({ name: "friend", id })} />
              </Swipe>
            ))}
            {settled.filter(({ id }) => listed(id)).map(({ id }) => (
              <PersonRow key={id} id={id} sums={debts.get(id) ?? {}} onClick={() => nav.open({ name: "friend", id })} />
            ))}
          </div>
        )}
        <div className="home-add"><AddFriend /></div>
      </div>
      <SettleSheet person={settling} onClose={() => setSettling(null)} />
    </div>
  );
}
