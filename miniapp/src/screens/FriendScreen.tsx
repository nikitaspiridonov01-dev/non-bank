import { between } from "@nonbank/core";
import { animate, motion, useMotionValue } from "motion/react";
import { Fragment, useState } from "react";
import { t } from "../i18n/index.ts";
import { ApiFailure } from "../data/api.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { copyLink, haptic } from "../telegram.ts";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Row, Section, Sheet, Tap, Tile, typedInto } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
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
  const jump = useMotionValue(0);

  const name = nameOf(state, id);
  const me = state.me.id;
  const sums = byValue(state.debts.get(id) ?? {}, state);
  // The two ways stay apart: which one is larger may take a rate that isn't there.
  const ways = [
    { title: t.friend.owesYou(name), sums: sums.filter(([, amount]) => amount > 0) },
    { title: t.friend.youOwe(name), sums: sums.filter(([, amount]) => amount < 0) },
  ].filter((way) => way.sums.length > 0).sort((a, b) => sums.indexOf(a.sums[0]!) - sums.indexOf(b.sums[0]!));
  const together = state.splits.filter((split) => split.members.some((m) => m.id === id));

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
        <div className="hero friend">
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
          <motion.button type="button" className="friend-cat" aria-label={name} style={{ y: jump }} initial={{ x: 90, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 160, damping: 17 }}
            onClick={() => { haptic.tap(); void animate(jump, [0, -44, 0, -14, 0], { duration: 0.7, ease: "easeOut" }); }}>
            <Cat id={id} size={90} asleep={ways.length === 0} />
          </motion.button>
        </div>
        <div className="split-page">
          <div className="friend-actions">
            <Button icon="check" onClick={() => setSettling(true)}>{t.friend.settle}</Button>
            {!isGrey(id) && sums.some(([, amount]) => amount > 0) && <Button kind="quiet" icon="bell" onClick={() => void remind()}>{t.friend.remind}</Button>}
          </div>
          {isGrey(id) && together[0] && (
            <div className="send-card">
              <p>{t.friend.inviteNote(name)}</p>
              <Button kind="quiet" icon="send" busy={share.busy} onClick={() => void share.send(together[0]!)}>{t.friend.invite}</Button>
              <Tap className="link" onClick={() => void copyAll()}><Icon name="link" size={18} />{t.friend.webLink}</Tap>
            </div>
          )}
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
                          <Money amount={Math.abs(moved)} currency={split.currency} className={payback ? "" : moved > 0 ? "plus" : "minus"} /></>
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
