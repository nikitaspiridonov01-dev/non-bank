// Where to pay someone.
//
// A user writes it once, in their own words: a phone number, a card, an
// account, whatever works for them. The server keeps it with their name
// (packages/server/src/account.ts), and everyone they split with sees it
// on their page and where a debt to them is paid. Nobody is asked for it
// out of the blue: the hint comes on a split, where money is about to be
// owed one way or the other, and is put away for good by a tap. Once it is
// written, each split a friend adds the user to asks in a line whether it
// is still right: an account that has changed is found out before a friend
// pays into the old one.
//
// A friend who isn't in the app has written nothing: for them, and for
// anything else worth remembering, the user keeps a note of their own
// (packages/core/src/friends.ts). That one stays in the user's Telegram
// cloud and nobody else reads it.

import { MAX_NOTE, cleanNote, noteAbout, noteLines } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import type { Split } from "../data/store.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { MAX_DETAILS, cleanDetails, firstLine, payWord } from "../lib/details.ts";
import { day } from "../lib/format.ts";
import { copyText, haptic } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Fit, Sheet, Tap, typedInto } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { FriendGroups } from "./Groups.tsx";
import { SimpleNote } from "./Simple.tsx";
import { f } from "./words.ts";
import "./details.css";

async function copy(text: string, what: string): Promise<void> {
  try {
    await copyText(text);
    haptic.success("tick");
    toast(t.copied(what));
  } catch {
    // No clipboard here: the text is on the screen to be read.
  }
}

/** The user's note about a friend, kept under whichever id they have had, and the way to write another. */
export function useNote(id: string): [note: string, save: (text: string) => Promise<void>] {
  const store = useStore();
  // Read anew whenever the user's log may have changed.
  useApp((state) => state.personal);
  const person = useApp((state) => state.people.find((one) => one.id === id)) ?? { id, aliases: [] };
  const { log } = store.desk;
  return [noteAbout((key) => log.get(key), person), (text) => {
    const { put, gone } = noteLines(person, text);
    return store.note(put, gone);
  }];
}

/**
 * On the page of a friend, under the keys: a row of chips, which are the
 * groups the friend is in, the way into another and, while there is no
 * note, the way to write one. Under them, where to pay the friend, if
 * they have said so, and the user's own note. Each can be copied whole by
 * its key, or in part: both are plain text, which a finger held on it
 * selects as anywhere on the phone (on a button it would not).
 */
export function FriendPapers({ id }: { id: string }) {
  const state = useApp((s) => s);
  const name = nameOf(state, id);
  const person = state.people.find((one) => one.id === id);
  const [note, saveNote] = useNote(id);
  const [writing, setWriting] = useState(false);
  return (
    <div className="about">
      {/* Their sum counts what the plan of a group has changed: the splits below don't add up to it. */}
      <SimpleNote id={id} />
      {/* The groups they are in, and next to them the way to a note while there is none. */}
      <FriendGroups id={id}>
        {!note && <Tap className="chip about-add" aria-label={f.noteAdd} onClick={() => setWriting(true)}><Icon name="plus" size={16} />{f.noteShort}</Tap>}
      </FriendGroups>
      {person?.details && (
        <div className="about-card">
          <div className="about-head">
            <Pic emoji="💳" size={28} bare />
            <b>{t.friend.pay(name)}</b>
            <Tap className="link" aria-label={f.copy} onClick={() => void copy(person.details!, t.friend.payCopied)}><Icon name="copy" size={17} /><span>{f.copy}</span></Tap>
          </div>
          <p className="about-text">{person.details}</p>
          {person.detailsAt ? <small>{f.checked(name, day(person.detailsAt))}</small> : null}
        </div>
      )}
      {/* It is written under the sheet that is on its way out: what stands below makes room for it, and doesn't jump. */}
      <AnimatePresence initial={false}>
        {note && (
          <motion.div key="note" className="about-room" initial={{ height: 28, marginTop: -20, opacity: 0 }} animate={{ height: "auto", marginTop: -8, opacity: 1 }}
            exit={{ height: 28, marginTop: -20, opacity: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
            <div className="about-card mine">
              <div className="about-head">
                <Pic emoji="📝" size={28} bare />
                <b>{t.friend.note}</b>
                <Tap className="about-key" aria-label={t.edit} onClick={() => setWriting(true)}><Icon name="edit" size={19} /></Tap>
                <Tap className="about-key" aria-label={f.copy} onClick={() => void copy(note, t.friend.noteCopied)}><Icon name="copy" size={19} /></Tap>
              </div>
              <Fit><p className="about-text">{note}</p></Fit>
              <small>{f.noteOnly}</small>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Sheet open={writing} onClose={() => setWriting(false)} title={f.noteTitle(name)} typed>
        <Written id="friend-note" now={note} hint={f.noteHint} under={f.noteOnly} max={MAX_NOTE} clean={cleanNote} onClose={() => setWriting(false)} onSave={saveNote} />
      </Sheet>
    </div>
  );
}

/**
 * What is on a sheet with a few lines to write: what was there is changed,
 * or taken away by saving it empty or by the button for that.
 *
 * It goes by what was there when the sheet opened, until the sheet is gone.
 * The words are kept while it still stands, and with every one of its parts
 * made anew for them it fell off its keyboard and came up again, taller by
 * a button, only to leave.
 */
function Written({ id, now, hint, under, max, clean, onClose, onSave }: {
  id: string; now: string; hint: string; under: string; max: number;
  /** The text as it will be kept. */
  clean: (text: string) => string;
  onClose: () => void; onSave: (text: string) => Promise<void>;
}) {
  const [was] = useState(now);
  const [text, setText] = useState(was);
  const [busy, setBusy] = useState(false);
  const save = async (next: string) => {
    if (next === was) return onClose();
    setBusy(true);
    try {
      await onSave(next);
      haptic.success();
      onClose();
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="line-sheet written" onSubmit={(event) => { event.preventDefault(); void save(clean(text)); }}>
      <textarea id={id} value={text} rows={4} maxLength={max} placeholder={hint} autoComplete="off" autoCapitalize="sentences" ref={typedInto}
        onChange={(event) => setText(event.target.value)} />
      <p className="leave-note">{under}</p>
      <Button submit busy={busy}>{t.save}</Button>
      {was && <Button kind="danger" icon="trash" disabled={busy} onClick={() => void save("")}>{f.remove}</Button>}
    </form>
  );
}

/** Where to pay the user: the sheet they write it on. */
export function DetailsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const details = useApp((state) => state.me.details) ?? "";
  return (
    <Sheet open={open} onClose={onClose} title={f.mine} typed>
      <Written id="pay-details" now={details} hint={f.mineHint} under={f.mineSeen} max={MAX_DETAILS} clean={cleanDetails} onClose={onClose}
        onSave={async (text) => {
          await store.saveDetails({ details: text });
          toast(text ? f.saved : f.removed);
        }} />
    </Sheet>
  );
}

/**
 * On the card of a split, over its button. With nothing written yet: the
 * hint to say where friends can pay the user, until it is followed or put
 * away for good. With something written, on a split a friend made after it
 * was last looked at: that friend sees it, is it still right? One tap
 * answers, for that split and every one before it. Neither is there on
 * what was only paid back, and the hint keeps `quiet` while the card has
 * something more pressing to say in that place.
 */
export function DetailsTip({ split, quiet = false }: { split: Split; quiet?: boolean }) {
  const store = useStore();
  const state = useApp((s) => s);
  const { me, settings } = state;
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const kind = payWord(split, me, settings.payTip, quiet);
  const answer = async () => {
    setBusy(true);
    try {
      await store.saveDetails({ checked: true });
      haptic.success();
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <AnimatePresence initial={false}>
        {kind && (
          <motion.div key={kind} className="pay-tip-room" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}>
            <div className="pay-tip" data-kind={kind} role="note">
              <Pic emoji="💳" size={32} bare />
              {kind === "tip" ? (
                <>
                  <p><b>{f.tip}</b></p>
                  <Tap className="chip on" onClick={() => setWriting(true)}>{f.tipAdd}</Tap>
                  <Tap className="pay-tip-key" aria-label={f.tipLater} onClick={() => void store.saveSettings({ payTip: false })}><Icon name="close" size={17} /></Tap>
                </>
              ) : (
                <>
                  <p><b>{firstLine(me.details ?? "")}</b><span>{f.ask(nameOf(state, split.createdBy))}</span></p>
                  <Tap className="pay-tip-key" aria-label={f.change} disabled={busy} onClick={() => setWriting(true)}><Icon name="edit" size={17} /></Tap>
                  <Tap className="chip on" disabled={busy} onClick={() => void answer()}><Icon name="check" size={16} />{f.yes}</Tap>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <DetailsSheet open={writing} onClose={() => setWriting(false)} />
    </>
  );
}
