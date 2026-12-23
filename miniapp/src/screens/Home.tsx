import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { nameOf, overview, sentence, useApp, useStore } from "../data/view.ts";
import { day, money } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { Button, Empty, IconButton, Rolling, Section, Swipe, fit } from "../ui/kit.tsx";
import { Cat } from "../ui/Cat.tsx";
import { Sky } from "../ui/Sky.tsx";
import { AddFriend } from "./People.tsx";
import { PersonRow, SplitRow } from "./rows.tsx";
import { Seesaw } from "./Seesaw.tsx";
import { SettleSheet } from "./Settle.tsx";
import "./home.css";

const FIRST_PAGE = 30;

export function Home() {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const { me, debts, splits, synced, trouble, people } = state;
  const [settling, setSettling] = useState<string | null>(null);
  const [pages, setPages] = useState(1);

  const { currency, open, net, about, missing } = useMemo(() => overview(state), [state]);
  const riders = open.filter(({ amount }) => amount !== 0).map(({ id, amount }) => ({ id, name: nameOf(state, id), amount }));
  const newcomer = synced && splits.length === 0 && people.length === 0;
  const total = (about ? t.approximately : "") + money(Math.abs(net), currency);
  const settled = people.filter(({ id }) => !open.some((debt) => debt.id === id));
  const days = byDay(splits.slice(0, pages * FIRST_PAGE));

  return (
    <div className="scroll">
      <div className="hero">
        <Sky />
        <div className="hero-head">
          <div>
            {/* By the first name, as friends do; a name the user chose is said in full. */}
            <p>{newcomer || !synced ? t.home.hello(me.named ? me.name : me.name.split(" ")[0]!) : open.length === 0 ? t.home.squareNote : net >= 0 ? t.home.getBack : t.home.owe}</p>
            {!synced ? <h1>{t.appName}</h1> : newcomer ? <h1>{t.home.nothingYet}</h1> : open.length === 0 ? <h1>{t.home.square}</h1>
              : <h1 style={{ fontSize: fit(total, 42) }}><Rolling text={total} /></h1>}
            {missing.length > 0 && <p>{t.notCounted(missing.join(", "))}</p>}
          </div>
          <IconButton icon="sliders" label={t.settings.title} onClick={() => nav.open({ name: "settings" })} />
        </div>
        <Seesaw riders={riders} me={me.id} currency={currency} onPick={(id) => nav.open({ name: "friend", id })} />
      </div>

      <div className="home-page">
        {trouble && synced && <p className="notice">{trouble === "offline" ? t.home.offline : sentence(trouble)}</p>}
        {!synced ? (
          <Empty picture={<Cat id={me.id} size={80} asleep />} title={t.home.notLoaded} note={sentence(trouble ?? "offline")}>
            <Button icon="repeat" onClick={() => void store.refresh()}>{t.tryAgain}</Button>
          </Empty>
        ) : newcomer ? (
          <Empty picture={<Cat id={me.id} size={80} />} title={t.home.emptyTitle} note={t.home.emptyNote}>
            <Button icon="plus" onClick={() => nav.open({ name: "compose", flow: true })}>{t.compose.new}</Button>
          </Empty>
        ) : (
          <>
            {people.length > 0 && (
              <Section title={t.home.friends}>
                <div className="list">
                  {open.map(({ id, sums }, i) => (
                    <Appear key={id} order={i}>
                      <Swipe label={t.friend.settle} icon="check" onSwipe={() => setSettling(id)}>
                        <PersonRow id={id} sums={sums} onClick={() => nav.open({ name: "friend", id })} />
                      </Swipe>
                    </Appear>
                  ))}
                  {settled.map(({ id }, i) => (
                    <Appear key={id} order={open.length + i}>
                      <PersonRow id={id} sums={debts.get(id) ?? {}} onClick={() => nav.open({ name: "friend", id })} />
                    </Appear>
                  ))}
                </div>
                {/* Someone to split with later: a friend needs no split to be one. */}
                <div className="home-add"><AddFriend onAdded={() => {}} /></div>
              </Section>
            )}
            <Section title={t.home.recent}>
              {days.map(([title, ofDay]) => (
                <div key={title}>
                  <h3 className="day">{title}</h3>
                  <div className="list">
                    {ofDay.map((split) => <SplitRow key={split.id} split={split} onClick={() => nav.open({ name: "split", id: split.id })} />)}
                  </div>
                </div>
              ))}
              {splits.length > pages * FIRST_PAGE && <motion.div onViewportEnter={() => setPages((n) => n + 1)} style={{ height: 1 }} />}
            </Section>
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
