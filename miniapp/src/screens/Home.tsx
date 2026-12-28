import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { nameOf, overview, sentence, useApp, useStore } from "../data/view.ts";
import { useWallets } from "../lib/chain.ts";
import { money, plainAmount } from "../lib/format.ts";
import { atHand } from "../lib/friends.ts";
import { later, useLater } from "../lib/later.ts";
import { peoplePart } from "../lib/people.ts";
import { exampleAmount } from "../lib/where.ts";
import { useNav } from "../nav.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Rolling, Row, Section, Swipe, Tap, fit } from "../ui/kit.tsx";
import { Cat } from "../ui/Cat.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Feed } from "./Feed.tsx";
import { GroupTiles } from "./GroupTiles.tsx";
import { AddFriend } from "./People.tsx";
import { PersonRow } from "./rows.tsx";
import { Seesaw } from "./Seesaw.tsx";
import { EXAMPLE, Starts, Tryout } from "./Welcome.tsx";
import "./home.css";

/** What the page does as it is scrolled: it can stand without it, and does until there is a moment to spare. */
const walk = later(() => import("./Walk.tsx"), true);
/** The app is on the screen and has come to rest: about when the parts it can start without are fetched, see App.tsx. */
const RESTED_MS = 700;

/**
 * The one screen under everything: who owes whom on the seesaw, the
 * friends, and below them all that happened, the user's own expenses and
 * the splits in one list. Behind all of it is the sky the seesaw stands in.
 */
export function Home() {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const { me, debts, splits, expenses, synced, trouble, people, groups, welcomed, rates, unsent } = state;
  // Made without a connection: what still waits to be sent, and what the server wouldn't take.
  const waiting = [...unsent.values()].filter((why) => why === null).length;
  const refused = [...unsent].filter(([, why]) => why !== null).map(([id]) => id);
  const [settling, setSettling] = useState<string | null>(null);
  /** The sheet to settle on comes a moment after the page: whoever is quicker than that waits for it. */
  const settle = (id: string) => void peoplePart.load().then(() => setSettling(id), () => toast(t.later.title));
  const sheets = peoplePart.now();
  /** Friends added on this page since it was opened. */
  const [fresh, setFresh] = useState<string[]>([]);
  const [rested, setRested] = useState(false);
  const lively = useLater(walk, rested);
  useEffect(() => {
    const timer = setTimeout(() => setRested(true), RESTED_MS);
    return () => clearTimeout(timer);
  }, []);
  /** Where the list of friends begins: the seesaw sends there when it has no seat for some of them. */
  const friends = useRef<HTMLElement>(null);
  /** The addresses the user watches have their rows on this page: nothing for someone who watches none. */
  const { part: wallets, count: watched } = useWallets();

  const { currency, open, net, missing } = useMemo(() => overview(state), [state]);
  const newcomer = synced && splits.length === 0 && people.length === 0 && groups.length === 0;
  // Nothing to show yet: the page says where to begin instead.
  const starting = synced && splits.length === 0 && expenses.length === 0;
  /** The coin of the example has landed: its debt is off the seesaw. It is remembered at once, the good news stays a moment longer. */
  const [played, setPlayed] = useState(false);
  const [over, setOver] = useState(false);
  // With nobody to split with either, an example to play with comes first, once.
  const trying = newcomer && !over && (played || !welcomed);
  const sum = useMemo(() => exampleAmount(currency, rates), [currency, rates]);
  const landExample = useCallback(() => { setPlayed(true); void store.welcome(); }, [store]);
  const endExample = useCallback(() => { setOver(true); void store.welcome(); }, [store]);
  // Someone with a friend, a group or a split has no use for an example any more.
  useEffect(() => {
    if (synced && !newcomer) void store.welcome();
  }, [store, synced, newcomer]);

  const riders = trying && !played ? [{ id: EXAMPLE, name: t.welcome.friend, amount: sum }]
    : open.filter(({ amount }) => amount !== 0).map(({ id, amount }) => ({ id, amount, name: nameOf(state, id) }));
  // Debts in other currencies are in it at today's rate. It isn't marked as "about": what is owed exactly stands in the list under it.
  const total = money(Math.abs(net), currency);
  const settled = people.filter(({ id }) => !open.some((debt) => debt.id === id));
  // The page has rows for a few of them: everyone while they fit, then only those with a debt. Someone added here a moment ago
  // keeps a row as well, until the app is opened anew.
  const near = atHand(open.map(({ id }) => id), settled.map(({ id }) => id), fresh);
  const farDebts = near.rest.filter((id) => open.some((debt) => debt.id === id)).length;
  // The example asks the question the seesaw answers, and ends the way a real debt does.
  const first = played ? t.home.square : trying ? t.welcome.question : t.home.nothingYet;
  const title = !synced ? t.appName : newcomer ? first : open.length === 0 ? t.home.square : null;

  return (
    <>
      <div className="home-sky">{lively && <lively.Air />}</div>
      <div className="scroll home">
        <i className="home-veil" /><i className="home-veil top" />
        {lively && <lively.Walk me={me.id} />}
        <div className="hero">
          <Sky />
          <div className="hero-head">
            <div>
              {/* By the first name, as friends do; a name the user chose is said in full. */}
              <p>{newcomer || !synced ? t.home.hello(me.named ? me.name : me.name.split(" ")[0]!) : open.length === 0 ? t.home.squareNote : net >= 0 ? t.home.getBack : t.home.owe}</p>
              {title !== null ? <h1 className={title.length > 12 ? "long" : undefined}>{title}</h1>
                : <h1 style={{ fontSize: fit(total, 42) }} data-copy={plainAmount(net, currency)}><Rolling text={total} /></h1>}
              {missing.length > 0 && <p>{t.notCounted(missing.join(", "))}</p>}
            </div>
            <IconButton icon="sliders" label={t.settings.title} onClick={() => nav.open({ name: "settings" })} />
          </div>
          <Seesaw
            riders={riders} me={me.id} currency={currency}
            onPick={(id) => { if (id !== EXAMPLE) nav.open({ name: "friend", id }); }}
            onRest={() => friends.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          />
        </div>

        <div className="home-page">
          {trouble && synced && <p className="notice">{trouble !== "offline" ? sentence(trouble) : waiting > 0 ? t.home.offlineKept(waiting) : t.home.offline}</p>}
          {!trouble && waiting > 0 && <p className="notice">{t.home.sending(waiting)}</p>}
          {refused[0] && (
            <Tap className="notice warn" onClick={() => nav.open({ name: "split", id: refused[0]! })}>
              <span>{t.home.refused(refused.length)}</span><Icon name="next" size={14} />
            </Tap>
          )}
          {!synced ? (
            <Empty picture={<Cat id={me.id} size={80} asleep />} title={t.home.notLoaded} note={sentence(trouble ?? "offline")}>
              <Button icon="repeat" onClick={() => void store.refresh()}>{t.tryAgain}</Button>
            </Empty>
          ) : (
            <>
              <AnimatePresence initial={false}>
                {trying && <Tryout key="tryout" amount={sum} currency={currency} onPaid={landExample} onEnd={endExample} />}
              </AnimatePresence>
              {starting && <Starts />}
              {/* With something on the page already, friends have their place on it even before the first one. */}
              {(people.length > 0 || groups.length > 0 || !starting) && (
                <Section title={t.home.friends} ref={friends} action={<Tap className="link" onClick={() => nav.open({ name: "friends" })}>{t.home.groups}</Tap>}>
                  <GroupTiles />
                  {people.length > 0 && (
                    <div className="list">
                      {/* The rows are there with the page. They used to come up one after another: while a phone was busy opening the app, those
                          that had yet to come were empty places in the list. */}
                      {open.filter(({ id }) => near.open.includes(id)).map(({ id, sums }) => (
                        <Swipe key={id} label={t.friend.settle} icon="check" onSwipe={() => settle(id)}>
                          <PersonRow id={id} sums={sums} onClick={() => nav.open({ name: "friend", id })} />
                        </Swipe>
                      ))}
                      {near.settled.map((id) => <PersonRow key={id} id={id} sums={debts.get(id) ?? {}} onClick={() => nav.open({ name: "friend", id })} />)}
                      {/* Everyone else is a tap away, with a word about who they are: nobody the page left out is owed or owing unseen. */}
                      {near.rest.length > 0 && (
                        <Row className="all-friends" left={<span className="tile all-friends-tile"><Icon name="people" /></span>} title={t.home.allFriends}
                          note={t.home.restOfFriends(farDebts, near.rest.length - farDebts)} right={<Icon name="next" size={18} />}
                          onClick={() => nav.open({ name: "friends" })} />
                      )}
                    </div>
                  )}
                  {/* Someone to split with later: a friend needs no split to be one. */}
                  <div className="home-add"><AddFriend onAdded={(id) => setFresh((ids) => [...ids, id])} /></div>
                </Section>
              )}
              {/* The wallets come in a file of their own: their place is kept meanwhile, so that nothing below moves when they are here. */}
              {wallets ? <wallets.Section /> : watched > 0 && (
                <section className="section"><header /><div className="list" style={{ height: Math.min(watched, 3) * 64 }} /></section>
              )}
              <Feed />
              {lively && <lively.End />}
            </>
          )}
        </div>
        {sheets && <sheets.SettleSheet person={settling} onClose={() => setSettling(null)} />}
      </div>
    </>
  );
}
