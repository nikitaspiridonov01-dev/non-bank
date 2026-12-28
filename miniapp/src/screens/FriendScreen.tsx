import { between } from "@nonbank/core";
import { Fragment, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { ApiFailure } from "../data/api.ts";
import type { Split } from "../data/store.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day, money } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { copyLink, haptic } from "../telegram.ts";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Coin } from "../ui/Coin.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Row, Section, Sheet, Tap, Tile, typedInto } from "../ui/kit.tsx";
import { Long } from "../ui/Long.tsx";
import { hop } from "../ui/moves.ts";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { FriendPapers } from "../people/Details.tsx";
import { SettleSheet } from "./Settle.tsx";
import { useShareSplit } from "./share.ts";
import "./friend.css";

export function FriendScreen({ id }: { id: string }) {
  const store = useStore();
  const nav = useNav();
  const state = useApp((s) => s);
  const [settling, setSettling] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const share = useShareSplit();

  const name = nameOf(state, id);
  const me = state.me.id;
  const sums = byValue(state.debts.get(id) ?? {}, state);
  // The two ways stay apart: which one is larger may take a rate that isn't there.
  const ways = [
    { title: t.friend.owesYou(name), sums: sums.filter(([, amount]) => amount > 0) },
    { title: t.friend.youOwe(name), sums: sums.filter(([, amount]) => amount < 0) },
  ].filter((way) => way.sums.length > 0).sort((a, b) => sums.indexOf(a.sums[0]!) - sums.indexOf(b.sums[0]!));
  const { splits } = state;
  const together = useMemo(() => splits.filter((split) => split.members.some((m) => m.id === id)), [splits, id]);
  const all = useMemo(() => [{ id: "together", items: together }], [together]);
  /** The longest of the debts as it is written. The more there are and the longer they are, the smaller all of them are set: the cat next to them keeps its place. */
  const longest = Math.max(0, ...sums.map(([currency, amount]) => money(Math.abs(amount), currency).length));
  const set = sums.length > 2 || longest > (sums.length === 2 ? 10 : 13) ? "friend-head smaller" : sums.length === 2 || longest > 9 ? "friend-head small" : "friend-head";

  const remind = async () => {
    try {
      await store.nudge(id);
      haptic.success();
      toast(t.friend.reminded(name));
    } catch (error) {
      haptic.warning();
      toast(error instanceof ApiFailure && error.code === "too_often" ? t.friend.remindedAlready : explain(error));
    }
  };
  /** For a friend without Telegram: a page in a browser with everything the two share. */
  const copyAll = async () => {
    try {
      const { web } = await store.debtsLink(id);
      if (await copyLink(web, t.friend.linkText) === "copied") toast(t.split.linkCopied);
    } catch (error) {
      toast(explain(error));
    }
  };
  return (
    <div className="layer">
      <div className="scroll">
        <div className="hero friend garden">
          <Sky />
          <Header plain title={name}>
            <IconButton icon="edit" label={t.friend.rename} onClick={() => setRenaming(true)} />
          </Header>
          <div className="friend-scene">
            {/* Debts in several currencies are several debts, each as large as the next and joined by "and": a smaller one under a larger
                one read as the same money in another currency, and a plus between them read as money going the other way. */}
            <div className={set}>
              {ways.length === 0 && <p>{t.friend.settled}</p>}
              {ways.map(({ title, sums }) => (
                <Fragment key={title}>
                  <p>{title}</p>
                  {sums.map(([currency, amount], i) => <b key={currency}>{i > 0 && <><i>{t.friend.and}</i>{" "}</>}<Money amount={Math.abs(amount)} currency={currency} /></b>)}
                </Fragment>
              ))}
            </div>
            {/* Whose page it is: their cat, and nobody else's. With the user's own across from it and a coin between the two, which of
                them was the friend had to be worked out. The two meet on the sheet the key under the sky opens, where money goes from
                one to the other. */}
            <FriendCat id={id} name={name} asleep={ways.length === 0} />
          </div>
          <span className="hero-ground" />
        </div>
        <div className="split-page">
          <div className="friend-actions">
            <SettleKey onClick={() => setSettling(true)} />
            {!isGrey(id) && sums.some(([, amount]) => amount > 0) && (
              <Tap className="pixel-key quiet" onClick={() => void remind()}><span className="pixel-key-face"><Icon name="bell" size={20} />{t.friend.remind}</span></Tap>
            )}
          </div>
          {isGrey(id) && together[0] && (
            <div className="send-card">
              <p>{t.friend.inviteNote(name)}</p>
              <Button kind="quiet" icon="send" busy={share.busy} onClick={() => void share.send(together[0]!, id)}>{t.friend.invite}</Button>
              <Tap className="link" onClick={() => void copyAll()}><Icon name="link" size={18} />{t.friend.webLink}</Tap>
            </div>
          )}
          {/* Where to pay them, in their words, and what the user noted about them. */}
          <FriendPapers id={id} />
          <Section title={t.friend.together}>
            {together.length === 0 ? (
              <Empty picture={<Pic emoji="🧾" size={56} />} title={t.friend.nothing} note="">
                <Button kind="quiet" icon="plus" onClick={() => nav.open({ name: "compose", people: [id], flow: true })}>{t.compose.new}</Button>
              </Empty>
            ) : (
              <Long groups={all}>
                {(split: Split) => {
                  const moved = between(split.members, me, id);
                  const payback = split.kind === "payback";
                  return (
                    <Row left={<Tile emoji={split.emoji} unsent={state.unsent.get(split.id)} />} title={payback ? t.split.payback : split.title}
                      note={day(split.date)}
                      right={moved === 0 ? <small className="note">{t.split.even}</small> : (
                        <><small className="note">{payback ? (moved > 0 ? t.you : name) : moved > 0 ? t.split.youLent : t.split.youBorrowed}</small>
                          <Money amount={Math.abs(moved)} currency={split.currency} className={payback || moved > 0 ? "" : "minus"} /></>
                      )}
                      onClick={() => nav.open({ name: "split", id: split.id })} />
                  );
                }}
              </Long>
            )}
          </Section>
        </div>
      </div>
      <SettleSheet person={settling ? id : null} onClose={() => setSettling(false)} />
      <Sheet open={renaming} onClose={() => setRenaming(false)} title={t.friend.rename} typed>
        <Rename id={id} name={name} onClose={() => setRenaming(false)} onRemoved={() => nav.close()} />
      </Sheet>
    </div>
  );
}

/** The friend on the ground of their page. Tapped, they jump; with nothing owed they sleep. */
function FriendCat({ id, name, asleep }: { id: string; name: string; asleep: boolean }) {
  const cat = useRef<HTMLSpanElement>(null);
  return (
    <button type="button" className="friend-cat" aria-label={name} onClick={() => { haptic.tap(); hop(cat.current, 26, 420); }}>
      <span ref={cat}><Cat id={id} size={124} asleep={asleep} /></span>
    </button>
  );
}

/**
 * The way to pay back, or to note that the friend did: a key like the ones
 * amounts are typed with, and on it the coin that will be handed over. Now
 * and then the coin turns, and when the key is pressed it jumps out of it.
 */
export function SettleKey({ quiet = false, onClick }: { quiet?: boolean; onClick: () => void }) {
  const coin = useRef<HTMLSpanElement>(null);
  const toss = () => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      coin.current?.animate([
        { transform: "translateY(0) scaleX(1)", easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
        { transform: "translateY(-30px) scaleX(-1)", offset: 0.45, easing: "cubic-bezier(0.6, 0, 0.8, 0.4)" },
        { transform: "translateY(0) scaleX(1)" },
      ], { duration: 520 });
    }
    onClick();
  };
  return (
    <Tap className={quiet ? "pixel-key quiet settle-key" : "pixel-key main settle-key"} onClick={toss}>
      <span className="pixel-key-face"><span ref={coin} className="settle-key-coin"><Coin size={33} /></span>{t.friend.settle}</span>
    </Tap>
  );
}

/** What is on the sheet a friend is called something else on. It stays as it was when the sheet opened until the sheet is gone, whatever becomes of the friend meanwhile. */
function Rename({ id, name, onClose, onRemoved }: { id: string; name: string; onClose: () => void; onRemoved: () => void }) {
  const store = useStore();
  const [own] = useState(() => store.state.people.find((person) => person.id === id)?.own ?? false);
  const [text, setText] = useState(name);
  const save = async () => {
    onClose();
    if (!text.trim() || text.trim() === name) return;
    await store.renamePerson(id, text.trim()).catch((error) => toast(explain(error)));
  };
  const remove = async () => {
    try {
      await store.removePerson(id);
      haptic.success("drop");
      onClose();
      onRemoved();
      toast(t.friend.removed(name));
    } catch (error) {
      haptic.error();
      toast(error instanceof ApiFailure ? explain(error) : t.errors.internal);
    }
  };
  return (
    <form className="line-sheet" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="line-name">
        <input id="friend-name" value={text} maxLength={35} autoComplete="off" autoCapitalize="words" enterKeyHint="done" ref={typedInto} onChange={(event) => setText(event.target.value)} />
      </div>
      <Button submit>{t.save}</Button>
      {own && <Button kind="danger" icon="trash" onClick={() => void remove()}>{t.remove}</Button>}
    </form>
  );
}
