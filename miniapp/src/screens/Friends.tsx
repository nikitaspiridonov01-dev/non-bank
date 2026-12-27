import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { overview, useApp } from "../data/view.ts";
import { money, plainAmount } from "../lib/format.ts";
import { useGroups } from "../lib/groups.ts";
import { Header, useNav } from "../nav.tsx";
import { GroupChips } from "../people/Groups.tsx";
import { f } from "../people/words.ts";
import { Swipe } from "../ui/kit.tsx";
import { AddFriend, useFriendSearch } from "./People.tsx";
import { PersonRow } from "./rows.tsx";
import { SettleSheet } from "./Settle.tsx";
import "./home.css";
import "./people.css";

/**
 * Everyone the user splits with, on a page of their own: the first page
 * lists only those it has rows for. Those with a debt come first, the
 * largest first, as there; a long list can be searched by name, and it
 * can be narrowed to one of the groups the user sorts friends into.
 */
export function FriendsScreen() {
  const nav = useNav();
  const state = useApp((s) => s);
  const { people, debts } = state;
  const { open, currency, net: all } = useMemo(() => overview(state), [state]);
  const [settling, setSettling] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const groups = useGroups();
  // A group that was deleted from under the list is no longer what narrows it.
  const group = groups.find(({ id }) => id === picked);
  const settled = people.filter(({ id }) => !open.some((debt) => debt.id === id));
  const search = useFriendSearch([...open.map(({ id }) => id), ...settled.map(({ id }) => id)], "find-friend");
  const listed = (id: string) => search.shown.includes(id) && (!group || group.people.includes(id));
  const none = people.every(({ id }) => !listed(id));
  // What the people listed come to together, as the first page says it of everyone: debts in other currencies are in it at today's rate.
  const net = group ? open.filter(({ id }) => group.people.includes(id)).reduce((sum, { amount }) => sum + amount, 0) : all;
  return (
    <div className="layer">
      <Header title={t.home.friends} />
      <div className="scroll friends-page">
        {people.length > 1 && <GroupChips value={group?.id ?? null} onChange={setPicked} />}
        {/* The line is there for everyone as well as for a group: the list under it stands still when another chip is picked. */}
        {groups.length > 0 && (
          <p className="group-sum">
            <span>{f.groupTogether}</span>
            {net === 0 ? <b>{t.home.square}</b> : <b className={net > 0 ? "plus" : "minus"} data-copy={plainAmount(net, currency)}>{net > 0 ? f.groupOwed(money(net, currency)) : f.groupOwes(money(-net, currency))}</b>}
          </p>
        )}
        {search.field && <div className="home-find">{search.field}</div>}
        {people.length === 0 ? null : none ? <p className="home-none">{search.typed || !group ? t.nothingFound : f.groupEmpty}</p> : (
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
