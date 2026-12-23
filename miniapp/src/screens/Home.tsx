import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { nameOf, overview, sentence, useApp, useStore } from "../data/view.ts";
import { day, money, plainAmount } from "../lib/format.ts";
import { exampleAmount } from "../lib/where.ts";
import { useNav } from "../nav.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Rolling, Section, Swipe, Tap, fit } from "../ui/kit.tsx";
import { Cat } from "../ui/Cat.tsx";
import { Sky } from "../ui/Sky.tsx";
import { AddFriend, useFriendSearch } from "./People.tsx";
import { PersonRow, SplitRow } from "./rows.tsx";
import { Seesaw } from "./Seesaw.tsx";
import { SettleSheet } from "./Settle.tsx";
import { EXAMPLE, Starts, Tryout } from "./Welcome.tsx";
import "./home.css";

const FIRST_PAGE = 30;

export function Home() {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const { me, debts, splits, synced, trouble, people, welcomed, rates, unsent } = state;
  // Made without a connection: what still waits to be sent, and what the server wouldn't take.
  const waiting = [...unsent.values()].filter((why) => why === null).length;
  const refused = [...unsent].filter(([, why]) => why !== null).map(([id]) => id);
  const [settling, setSettling] = useState<string | null>(null);
  const [pages, setPages] = useState(1);

  const { currency, open, net, about, missing } = useMemo(() => overview(state), [state]);
  const newcomer = synced && splits.length === 0 && people.length === 0;
  // Nothing to show yet: the page says where to begin instead.
  const starting = synced && splits.length === 0;
  /** The coin of the example has landed: its debt is off the seesaw. It is remembered at once, the good news stays a moment longer. */
  const [played, setPlayed] = useState(false);
  const [over, setOver] = useState(false);
  // With nobody to split with either, an example to play with comes first, once.
  const trying = newcomer && !over && (played || !welcomed);
  const sum = useMemo(() => exampleAmount(currency, rates), [currency, rates]);
  const landExample = useCallback(() => { setPlayed(true); void store.welcome(); }, [store]);
  const endExample = useCallback(() => { setOver(true); void store.welcome(); }, [store]);
  // Someone with a friend or a split has no use for an example any more.
  useEffect(() => {
    if (synced && !newcomer) void store.welcome();
  }, [store, synced, newcomer]);

  const riders = trying && !played ? [{ id: EXAMPLE, name: t.welcome.friend, amount: sum }]
    : open.filter(({ amount }) => amount !== 0).map(({ id, amount }) => ({ id, name: nameOf(state, id), amount }));
  const total = (about ? t.approximately : "") + money(Math.abs(net), currency);
  const settled = people.filter(({ id }) => !open.some((debt) => debt.id === id));
  // With many friends one of them is looked up by name: those who owe come first, as in the list.
  const search = useFriendSearch([...open.map(({ id }) => id), ...settled.map(({ id }) => id)], "find-friend");
  const listed = (id: string) => search.shown.includes(id);
  const days = byDay(splits.slice(0, pages * FIRST_PAGE));
  // The example asks the question the seesaw answers, and ends the way a real debt does.
  const first = played ? t.home.square : trying ? t.welcome.question : t.home.nothingYet;
  const title = !synced ? t.appName : newcomer ? first : open.length === 0 ? t.home.square : null;

  return (
    <div className="scroll">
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
        <Seesaw riders={riders} me={me.id} currency={currency} onPick={(id) => { if (id !== EXAMPLE) nav.open({ name: "friend", id }); }} />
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
            {people.length > 0 && (
              <Section title={t.home.friends}>
                {search.field && <div className="home-find">{search.field}</div>}
                {search.shown.length === 0 ? <p className="home-none">{t.nothingFound}</p> : (
                  <div className="list">
                    {open.filter(({ id }) => listed(id)).map(({ id, sums }, i) => (
                      <Appear key={id} order={i}>
                        <Swipe label={t.friend.settle} icon="check" onSwipe={() => setSettling(id)}>
                          <PersonRow id={id} sums={sums} onClick={() => nav.open({ name: "friend", id })} />
                        </Swipe>
                      </Appear>
                    ))}
                    {settled.filter(({ id }) => listed(id)).map(({ id }, i) => (
                      <Appear key={id} order={open.length + i}>
                        <PersonRow id={id} sums={debts.get(id) ?? {}} onClick={() => nav.open({ name: "friend", id })} />
                      </Appear>
                    ))}
                  </div>
                )}
                {/* Someone to split with later: a friend needs no split to be one. */}
                <div className="home-add"><AddFriend onAdded={() => {}} /></div>
              </Section>
            )}
            {splits.length > 0 && (
              <Section title={t.home.recent}>
                {days.map(([date, ofDay]) => (
                  <div key={date}>
                    <h3 className="day">{date}</h3>
                    <div className="list">
                      {ofDay.map((split) => <SplitRow key={split.id} split={split} onClick={() => nav.open({ name: "split", id: split.id })} />)}
                    </div>
                  </div>
                ))}
                {splits.length > pages * FIRST_PAGE && <motion.div onViewportEnter={() => setPages((n) => n + 1)} style={{ height: 1 }} />}
              </Section>
            )}
          </>
        )}
      </div>
      <SettleSheet person={settling} onClose={() => setSettling(null)} />
    </div>
  );
}

/** The first rows come in one after another. */
function Appear({ order, children }: { order: number; children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: Math.min(order, 8) * 0.04 }}>
      {children}
    </motion.div>
  );
}

function byDay(splits: readonly Split[]): [string, Split[]][] {
  const days = new Map<string, Split[]>();
  for (const split of splits) {
    const title = day(split.date);
    days.set(title, [...(days.get(title) ?? []), split]);
  }
  return [...days];
}
