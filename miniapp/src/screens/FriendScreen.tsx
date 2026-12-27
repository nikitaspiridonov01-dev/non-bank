import { between } from "@nonbank/core";
import { Fragment, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { ApiFailure } from "../data/api.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { copyLink, haptic } from "../telegram.ts";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Row, Section, Sheet, Tap, Tile, typedInto } from "../ui/kit.tsx";
import { hop } from "../ui/moves.ts";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { FriendPapers } from "../people/Details.tsx";
import { Coin, SettleSheet } from "./Settle.tsx";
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
    { title: t.friend.owesYou(name), mine: false, sums: sums.filter(([, amount]) => amount > 0) },
    { title: t.friend.youOwe(name), mine: true, sums: sums.filter(([, amount]) => amount < 0) },
  ].filter((way) => way.sums.length > 0).sort((a, b) => sums.indexOf(a.sums[0]!) - sums.indexOf(b.sums[0]!));
  const together = state.splits.filter((split) => split.members.some((m) => m.id === id));
  /**
   * Who stands on the left: whoever owes, and so whoever has the coin. Money goes from left to right here: on the seesaw of the first
   * page the friends who owe sit on the left of the user and the ones the user owes on the right, and the sheet that settles has who
   * pays on its left. With a debt each way it is the larger one that says. Once nothing is owed the two stay where they stood: the
   * coin is gone, and nobody changes places in front of the user for it.
   */
  const [friendFirst, setFriendFirst] = useState(ways[0] ? !ways[0].mine : false);
  if (ways[0] && friendFirst === ways[0].mine) setFriendFirst(!ways[0].mine);
  const standing = (mine: boolean, side: "left" | "right") => (
    <Standing key={side} id={mine ? me : id} label={mine ? t.you : name} from={side} asleep={ways.length === 0} />
  );
  /** A tap on the coin opens the sheet where it is moved; the way there with a name is the key under the sky. */
  const coin = (mine: boolean, side: "left" | "right") => ways.some((way) => way.mine === mine) && (
    <Tap key={`coin ${side}`} className={`friend-coin ${side}`} aria-hidden="true" tabIndex={-1} onClick={() => setSettling(true)}>
      <span><Coin size={33} /></span>
    </Tap>
  );

  const remind = async () => {
    try {
      await store.nudge(id);
      haptic.success();
      toast(t.friend.reminded(name));
    } catch (error) {
      haptic.warning();
      toast(explain(error));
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
          {/* Debts in several currencies are several debts, each as large as the next and joined by "and": a smaller one under a larger
              one read as the same money in another currency, and a plus between them read as money going the other way. */}
          <div className={sums.length > 2 ? "friend-head many" : sums.length === 2 ? "friend-head two" : "friend-head"}>
            {ways.length === 0 && <p>{t.friend.settled}</p>}
            {ways.map(({ title, sums }) => (
              <Fragment key={title}>
                <p>{title}</p>
                {sums.map(([currency, amount], i) => <b key={currency}>{i > 0 && <><i>{t.friend.and}</i>{" "}</>}<Money amount={Math.abs(amount)} currency={currency} /></b>)}
              </Fragment>
            ))}
          </div>
          {/* The two of them on the ground the page begins with, and the money that hasn't moved yet: a coin at the feet of whoever
              owes it, tossed now and then. Arrows that ran from it to the other cat looked like something to pull, and pulled it did
              nothing; lying still it was no clearer. The coin is moved on the sheet the key under the sky opens, between the same
              two, the same way. */}
          <div className="friend-scene">
            {standing(!friendFirst, "left")}
            {coin(!friendFirst, "left")}
            {coin(friendFirst, "right")}
            {standing(friendFirst, "right")}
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
              <Button kind="quiet" icon="send" busy={share.busy} onClick={() => void share.send(together[0]!)}>{t.friend.invite}</Button>
              <Tap className="link" onClick={() => void copyAll()}><Icon name="link" size={18} />{t.friend.webLink}</Tap>
            </div>
          )}
          {/* Where to pay them, in their words, and what the user noted about them. */}
          <FriendPapers id={id} />
          <Section title={t.friend.together}>
            {together.length === 0 ? (
              <Empty picture={<Cat id={me} size={60} />} title={t.friend.nothing} note="">
                <Button kind="quiet" icon="plus" onClick={() => nav.open({ name: "compose", people: [id], flow: true })}>{t.compose.new}</Button>
              </Empty>
            ) : (
              <div className="list">
                {together.map((split) => {
                  const moved = between(split.members, me, id);
                  const payback = split.kind === "payback";
                  return (
                    <Row key={split.id} left={<Tile emoji={split.emoji} unsent={state.unsent.get(split.id)} />} title={payback ? t.split.payback : split.title}
                      note={day(split.date)}
                      right={moved === 0 ? <small className="note">{t.split.even}</small> : (
                        <><small className="note">{payback ? (moved > 0 ? t.you : name) : moved > 0 ? t.split.youLent : t.split.youBorrowed}</small>
                          <Money amount={Math.abs(moved)} currency={split.currency} className={payback || moved > 0 ? "" : "minus"} /></>
                      )}
                      onClick={() => nav.open({ name: "split", id: split.id })} />
                  );
                })}
              </div>
            )}
          </Section>
        </div>
      </div>
      <SettleSheet person={settling ? id : null} onClose={() => setSettling(false)} />
      <Rename key={name} open={renaming} id={id} name={name} onClose={() => setRenaming(false)} onRemoved={() => nav.close()} />
    </div>
  );
}

/** A cat of the two, on the ground of the page. Tapped, it jumps. */
function Standing({ id, label, from, asleep }: { id: string; label: string; from: "left" | "right"; asleep: boolean }) {
  const cat = useRef<HTMLSpanElement>(null);
  return (
    <button type="button" className={`friend-cat ${from}`} aria-label={label} onClick={() => { haptic.tap(); hop(cat.current, 40, 460); }}>
      <span ref={cat}><Cat id={id} size={70} asleep={asleep} /></span>
    </button>
  );
}

/**
 * The way to pay back, or to note that the friend did: a key like the ones
 * amounts are typed with, and on it the coin that will be handed over. Now
 * and then the coin turns, and when the key is pressed it jumps out of it.
 */
function SettleKey({ onClick }: { onClick: () => void }) {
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
    <Tap className="pixel-key main settle-key" onClick={toss}>
      <span className="pixel-key-face"><span ref={coin} className="settle-key-coin"><Coin size={33} /></span>{t.friend.settle}</span>
    </Tap>
  );
}

function Rename({ open, id, name, onClose, onRemoved }: { open: boolean; id: string; name: string; onClose: () => void; onRemoved: () => void }) {
  const store = useStore();
  const own = useApp((s) => s.people.find((person) => person.id === id)?.own ?? false);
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
    <Sheet open={open} onClose={onClose} title={t.friend.rename} typed>
      <form className="line-sheet" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="line-name">
          <input id="friend-name" value={text} maxLength={35} autoComplete="off" autoCapitalize="words" enterKeyHint="done" ref={typedInto} onChange={(event) => setText(event.target.value)} />
        </div>
        <Button submit>{t.save}</Button>
        {own && <Button kind="danger" icon="trash" onClick={() => void remove()}>{t.remove}</Button>}
      </form>
    </Sheet>
  );
}
