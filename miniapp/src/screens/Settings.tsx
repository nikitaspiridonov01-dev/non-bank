import { BACKUP_APP, type Backup, type IosImport, NotABackup, readBackup } from "@nonbank/core";
// By its own door: through the common one it would come with the start of the app, where nothing needs it.
import { NotAnIosBackup, importIos } from "@nonbank/core/ios";
import type { Foreign } from "@nonbank/core/exchange";
import { classifyKind } from "@nonbank/core/receipt";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { LANGUAGES, languageFor, spoken, t } from "../i18n/index.ts";
import { ApiFailure } from "../data/api.ts";
import type { Store } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { x } from "../exchange/words.ts";
import { accessPart } from "../lib/access.ts";
import { walletsPart } from "../lib/chain.ts";
import { feed, table } from "../lib/feed.ts";
import { fullDate, percent } from "../lib/format.ts";
import { BALLOON } from "../lib/balloon.ts";
import { later, useLater, usePart } from "../lib/later.ts";
import { payPart } from "../lib/pay.ts";
import { setSounds, sound } from "../lib/sound.ts";
import { STAR } from "../lib/star.ts";
import { pointOf } from "../lib/typed.ts";
import { Header, useNav } from "../nav.tsx";
import { closeApp, haptic, language, openPage, phone, requestWriteAccess } from "../telegram.ts";
import { Avatar, Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Row, Section, Sheet, Switch, Tap, typedInto } from "../ui/kit.tsx";
import { Drawn, Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { categoryTitle } from "../lib/categories.ts";
import { firstLine } from "../lib/details.ts";
import { DetailsSheet } from "../people/Details.tsx";
import { f } from "../people/words.ts";
import { CurrencySheet } from "./Currencies.tsx";
import { TipSheet } from "./Tip.tsx";
import { more } from "./settings-words.ts";
import { toChat } from "./share.ts";
import "./settings.css";

/** What reads the files of other apps for splitting expenses, and writes files for them: fetched when it is asked for (exchange/). */
const exchange = later(() => import("../exchange/index.ts"));
/** The stickers with the user's own cat, pictures and all: fetched when their row is tapped (stickers/). */
const stickers = later(() => import("../stickers/index.ts"));

/** Asks Telegram to let the bot write to the user, and remembers a yes. */
async function allowWriting(store: Store): Promise<boolean> {
  const allowed = await requestWriteAccess();
  if (allowed) await store.setCanWrite(true);
  return allowed;
}

/** All of a row with a switch turns it, not only the switch at its end. */
function flip({ target }: MouseEvent) {
  if (target instanceof Element && !target.closest("button")) target.closest(".row")?.querySelector<HTMLElement>('[role="switch"]')?.click();
}

/** Sends the app to somebody: the bot makes an invitation ready, and the user picks the chat it goes to. */
function ShareRow() {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { text, ...sent } = await store.inviteToApp();
      toChat(store, sent, text);
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row left={<span className="tile"><Drawn art={BALLOON} size={24} /></span>} title={more.share} note={more.shareNote}
      right={<Icon name="send" size={18} />} onClick={() => void share()} />
  );
}

export function Settings() {
  const store = useStore();
  const nav = useNav();
  const { me, settings, cloudUsed } = useApp((s) => s);
  const [choosing, setChoosing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [thanking, setThanking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  // Each has a row here, and a file of its own: by the time a row is tapped its page is here, and opens whole.
  useEffect(() => { for (const part of [walletsPart, accessPart, ...(phone === "android" ? [] : [payPart])]) void part.load().catch(() => {}); }, []);
  /** Runs a change of a switch; what went wrong is said, not thrown. */
  const change = (work: () => Promise<unknown>) => void work().catch((error) => toast(explain(error)));
  // Two things have to agree before the bot writes: Telegram, and the user's own switch here.
  const messages = me.canWrite && !me.muted;
  const setMessages = async (on: boolean) => {
    if (on && !me.canWrite && !(await allowWriting(store))) return;
    await store.setMuted(!on);
  };
  return (
    <div className="layer">
      <Header title={t.settings.title} />
      <div className="scroll settings">
        <div className="settings-me">
          <Cat id={me.id} size={70} />
          <Tap className="settings-name" aria-label={t.account.name} onClick={() => setNaming(true)}><b>{me.name}</b><Icon name="edit" size={16} /></Tap>
        </div>
        <Section>
          <div className="list" onClick={flip}>
            <Row left={<span className="tile"><Icon name="swap" /></span>} title={t.settings.currency} note={t.settings.currencyNote}
              right={<b className="settings-value">{settings.currency}</b>} onClick={() => setChoosing(true)} />
            <Row left={<span className="tile"><Icon name="globe" /></span>} title={t.settings.language}
              right={<b className="settings-value">{LANGUAGES[spoken()]!.name}</b>} onClick={() => setSpeaking(true)} />
            <Row left={<span className="tile"><Icon name="friend" /></span>} title={f.mine} note={me.details ? firstLine(me.details) : f.mineNone}
              right={<Icon name="next" size={18} />} onClick={() => setPaying(true)} />
            <Row left={<span className="tile"><Icon name="tag" /></span>} title={t.category.title} note={t.category.settingsNote}
              right={<Icon name="next" size={18} />} onClick={() => nav.open({ name: "categories" })} />
            <Row left={<span className="tile"><Icon name="wallet" /></span>} title={more.wallets} note={more.walletsNote}
              right={<Icon name="next" size={18} />} onClick={() => nav.open({ name: "wallets" })} />
            {/* It is Apple's phone that tells of a payment: an Android has nobody to do that. */}
            {phone !== "android" && (
              <Row left={<span className="tile"><Icon name="phone" /></span>} title={more.pay} note={more.payNote}
                right={<Icon name="next" size={18} />} onClick={() => nav.open({ name: "pay" })} />
            )}
            <Row left={<span className="tile"><Icon name="calendar" /></span>} title={more.receiptDate} note={more.receiptDateNote}
              right={<Switch on={settings.receiptDate} label={more.receiptDate} onChange={(on) => change(() => store.saveSettings({ receiptDate: on }))} />} />
            <Row left={<span className="tile"><Icon name="send" /></span>} title={t.settings.messages} note={t.settings.messagesNote}
              right={<Switch on={messages} label={t.settings.messages} onChange={(on) => change(() => setMessages(on))} />} />
            <Row left={<span className="tile"><Icon name="bell" /></span>} title={t.settings.remind}
              right={<Switch on={settings.remind && messages} label={t.settings.remind}
                onChange={(on) => change(() => Promise.all([store.saveSettings({ remind: on }), on && !messages ? setMessages(true) : null]))} />} />
            <Row left={<span className="tile"><Icon name="sound" /></span>} title={t.settings.sounds}
              right={<Switch on={settings.sounds} label={t.settings.sounds} onChange={(on) => {
                // Heard at once, turned on: what the switch is for.
                setSounds(on);
                sound("done");
                change(() => store.saveSettings({ sounds: on }));
              }} />} />
          </div>
        </Section>
        <Section>
          <div className="list" onClick={flip}>
            <Row left={<span className="tile"><Icon name="upload" /></span>} title={t.settings.export} note={t.settings.exportNote}
              right={<Icon name="next" size={18} />} onClick={() => setExporting(true)} />
            <Row left={<span className="tile"><Icon name="box" /></span>} title={t.settings.copies} note={t.settings.copiesNote}
              right={<Switch on={settings.copies && me.canWrite} label={t.settings.copies}
                onChange={(on) => change(() => Promise.all([store.saveSettings({ copies: on }), on && !me.canWrite ? allowWriting(store) : null]))} />} />
            <ImportRow />
            <Row left={<span className="tile"><Icon name="robot" /></span>} title={more.access} note={more.accessNote}
              right={<Icon name="next" size={18} />} onClick={() => nav.open({ name: "access" })} />
            <Row left={<span className="tile"><Icon name="cloud" /></span>} title={t.settings.storage} note={t.settings.storageNote(percent(cloudUsed))}
              right={<span className="meter"><i style={{ width: `${Math.max(cloudUsed * 100, 3)}%` }} /></span>} />
          </div>
        </Section>
        <Section>
          <div className="list">
            <ShareRow />
            <StickersRow />
            <Row left={<span className="tile"><Drawn art={STAR} size={24} /></span>} title={t.tip.row} note={t.tip.rowNote}
              right={<Icon name="next" size={18} />} onClick={() => setThanking(true)} />
            <Row left={<span className="tile"><Icon name="help" /></span>} title={t.account.support} note={t.account.supportNote}
              right={<Icon name="next" size={18} />} onClick={() => openPage(SUPPORT)} />
            <Row className="danger" left={<span className="tile"><Icon name="trash" /></span>} title={t.account.delete} onClick={() => setDeleting(true)} />
          </div>
        </Section>
      </div>
      <CurrencySheet open={choosing} value={settings.currency} onChoose={(currency) => void store.saveSettings({ currency })} onClose={() => setChoosing(false)} />
      <ExportSheet open={exporting} onClose={() => setExporting(false)} />
      <Sheet open={naming} onClose={() => setNaming(false)} title={t.account.name} typed>
        <NameForm onClose={() => setNaming(false)} />
      </Sheet>
      <DeleteSheet open={deleting} onClose={() => setDeleting(false)} />
      <TipSheet open={thanking} onClose={() => setThanking(false)} />
      <DetailsSheet open={paying} onClose={() => setPaying(false)} />
      <Sheet open={speaking} onClose={() => setSpeaking(false)} title={t.settings.language}>
        <div className="settings-sheet">
          <div className="list">
            {/* Each under its own name: whoever looks for theirs reads it at once, whatever the app speaks now. */}
            {["", ...Object.keys(LANGUAGES)].map((code) => (
              <Row key={code} title={code ? LANGUAGES[code]!.name : t.settings.languageAuto} note={code ? undefined : LANGUAGES[languageFor(language)]!.name}
                right={settings.language === code && <Icon name="check" size={20} />}
                onClick={() => { setSpeaking(false); change(() => store.saveSettings({ language: code })); }} />
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/** The stickers with the user's own cat: what they look like, and the way to a set of them at Telegram. */
function StickersRow() {
  const store = useStore();
  const me = useApp((s) => s.me.id);
  const [open, setOpen] = useState(false);
  const { here: part, failed, again } = usePart(stickers, open);
  // Their file didn't come, with no connection most likely: that is said, and the next tap asks for it again.
  useEffect(() => {
    if (!failed) return;
    toast(t.errors.offline);
    setOpen(false);
    again();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);
  return (
    <>
      <Row left={<span className="tile"><Cat id={me} size={30} /></span>} title={more.stickers} note={more.stickersNote}
        right={open && !part ? <span className="spinner" /> : <Icon name="next" size={18} />} onClick={() => setOpen(true)} />
      {part && <part.StickersSheet open={open} onClose={() => setOpen(false)} allow={() => allowWriting(store)} />}
    </>
  );
}

/** The site's page with the address to write to. */
const SUPPORT = "https://non-bank.app/support";

/** The name friends see. Empty means the one from Telegram. */
function NameForm({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const me = useApp((s) => s.me);
  // Telegram's own name isn't typed in: the field is empty while that is the one in use.
  const [name, setName] = useState(me.named ? me.name : "");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await store.rename(name.trim());
      haptic.success();
      onClose();
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="settings-sheet name-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <input id="my-name" value={name} maxLength={35} placeholder={me.named ? t.account.nameHint : me.name} autoComplete="off" ref={typedInto} enterKeyHint="done"
        onChange={(event) => setName(event.target.value)} />
      <p className="leave-note">{t.account.nameNote}</p>
      <Button submit busy={saving}>{t.save}</Button>
    </form>
  );
}

/** Says what goes and what stays, and deletes the account after a clear yes. */
function DeleteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [half, setHalf] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await store.deleteAccount();
      haptic.success("drop");
      // Telegram closes the app; in a browser the last screen says what happened.
      closeApp();
    } catch (error) {
      haptic.error();
      // The server said yes, and then the Telegram cloud didn't answer.
      if (!(error instanceof ApiFailure)) setHalf(true);
      else toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }} title={t.account.deleteTitle}>
      <div className="settings-sheet">
        {half ? <p className="leave-note warn">{t.account.deleteHalf}</p> : (
          <>
            <p className="leave-note">{t.account.deleteOwn}</p>
            <p className="leave-note">{t.account.deleteSplits}</p>
            <p className="leave-note">{t.account.deleteFiles}</p>
          </>
        )}
        <div className="leave-buttons">
          <Button kind="danger" busy={busy} onClick={() => void remove()}>{t.account.deleteYes}</Button>
          <Button disabled={busy} onClick={onClose}>{t.cancel}</Button>
        </div>
      </div>
    </Sheet>
  );
}

/** The user's data as a file that the bot sends to their chat: everything, or a table for a spreadsheet. */
function ExportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const [sending, setSending] = useState<"all" | "table" | null>(null);
  const [other, setOther] = useState(false);
  // Here by the time its row is tapped, as a rule.
  const part = useLater(exchange, open || other);

  const send = async (what: "all" | "table") => {
    if (sending !== null) return;
    const { expenses, repeats, splits, categories, me } = store.state;
    const rows = table(feed(expenses, splits, me.id, categories, Math.floor(Date.now() / 1000)), categories, categoryTitle);
    if (what === "table" ? rows.length === 0 : expenses.length + repeats.length + splits.length === 0) {
      toast(t.settings.exportEmpty);
      return;
    }
    const file = () => (what === "all" ? store.sendCopy() : store.sendTable(rows, pointOf(t.locale)));
    setSending(what);
    try {
      try {
        await file();
      } catch (error) {
        // The bot may not write yet: Telegram asks, and with a yes the file goes after all.
        if (!(error instanceof ApiFailure) || error.code !== "cant_write" || !(await allowWriting(store))) throw error;
        await file();
      }
      haptic.success();
      toast(t.settings.exported);
      onClose();
    } catch (error) {
      haptic.error();
      toast(error instanceof ApiFailure && error.code === "too_often" ? t.settings.oneAtATime : explain(error));
    } finally {
      setSending(null);
    }
  };
  const mark = (what: "all" | "table") => (sending === what ? <span className="spinner" /> : <Icon name="next" size={18} />);
  return (
    <Sheet open={open} onClose={onClose} title={t.settings.export}>
      <div className="settings-sheet">
        <p className="leave-note">{t.settings.exportHow}</p>
        <div className="list">
          <Row left={<span className="tile"><Icon name="box" /></span>} title={t.settings.exportAll} note={t.settings.exportAllNote} right={mark("all")} onClick={() => void send("all")} />
          <Row left={<span className="tile"><Icon name="table" /></span>} title={t.settings.exportTable} note={t.settings.exportTableNote} right={mark("table")} onClick={() => void send("table")} />
          <Row left={<span className="tile"><Icon name="swap" /></span>} title={x.other} note={x.otherNote}
            right={other && !part ? <span className="spinner" /> : <Icon name="next" size={18} />} onClick={() => { if (sending === null) setOther(true); }} />
        </div>
      </div>
      {part && <part.OtherAppSheet open={other} onClose={() => setOther(false)} onSent={() => { setOther(false); onClose(); }} allow={() => allowWriting(store)} />}
    </Sheet>
  );
}

/** What a file the user chose turned out to be. */
type Chosen = { copy: Backup } | { ios: IosImport } | { foreign: Foreign } | { trouble: string };

/** A copy made by Export, the export of the iPhone app, or the file of another app: whichever reads it first, in this order. */
async function recognise(bytes: ArrayBuffer): Promise<Chosen> {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    // Not JSON: a table, then, if anything.
  }
  if (typeof value === "object" && value !== null && "app" in value && value.app === BACKUP_APP) {
    try {
      return { copy: readBackup(value) };
    } catch (error) {
      if (error instanceof NotABackup) return { trouble: x.unknown };
      throw error;
    }
  }
  if (value !== undefined) {
    try {
      return { ios: importIos(value, { kindOf: classifyKind }) };
    } catch (error) {
      if (!(error instanceof NotAnIosBackup)) throw error;
    }
  }
  const read = (await exchange.load()).readFile(bytes);
  return "trouble" in read ? { trouble: x[read.trouble] } : read;
}

type Question = { title: string; people: { id: string; name: string }[]; answer: (person: string) => void };

/**
 * Reads a copy made by Export, the JSON export of the iPhone app, or the
 * file of another app for splitting expenses, and brings what is in it
 * here. A tap shows where a file can be from; any of those opens the
 * device's files, and what is chosen there is told apart by itself. What
 * none of those apps has made, an AI of the user's makes a table of: over
 * the others is the way to that (exchange/Ask.tsx), and a file nothing
 * here can read leads there too.
 */
function ImportRow() {
  const store = useStore();
  const me = useApp((s) => s.me);
  const input = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [foreign, setForeign] = useState<Foreign | null>(null);
  // What reads other apps' files comes while the user looks for theirs.
  const part = useLater(exchange, choosing || asking || foreign !== null);
  const { files } = store.desk;
  const [progress, setProgress] = useState<number | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [copy, setCopy] = useState<Backup | null>(null);
  const [restoring, setRestoring] = useState(false);

  /** Whether there was something in it. Where there wasn't, the sheet the user was on stays, or the one that can help comes. */
  const load = async (bytes: ArrayBuffer | Promise<ArrayBuffer>): Promise<boolean> => {
    setChoosing(false);
    setProgress(0);
    try {
      const chosen = await recognise(await bytes);
      if ("trouble" in chosen) {
        haptic.error();
        toast(asking && chosen.trouble === x.unknown ? x.asks.none : chosen.trouble);
        if (chosen.trouble === x.unknown) setAsking(true);
        return false;
      }
      setAsking(false);
      // A copy replaces expenses that are here, and another app's file adds splits: the user sees what it is before it does.
      if ("copy" in chosen) setCopy(chosen.copy);
      if ("foreign" in chosen) setForeign(chosen.foreign);
      if (!("ios" in chosen)) return true;
      const data = chosen.ios;
      await store.importIos(data, (asked) => new Promise((resolve) => {
        setQuestion({ ...asked, answer: (person) => { setQuestion(null); resolve(person); } });
      }), setProgress);
      haptic.success();
      toast(data.adjusted.length > 0 ? t.settings.adjusted(data.adjusted.slice(0, 3).join(", ")) : t.settings.imported(data.splits.length, data.expenses.length));
      return true;
    } catch (error) {
      haptic.error();
      toast(explain(error));
      return false;
    } finally {
      setProgress(null);
    }
  };
  const loadText = (text: string) => load(new TextEncoder().encode(text).buffer as ArrayBuffer);
  const restore = async (backup: Backup) => {
    setRestoring(true);
    try {
      await store.restore(backup);
      haptic.success();
      toast(t.settings.restored(backup.expenses.length));
      setCopy(null);
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setRestoring(false);
    }
  };
  return (
    <>
      <Row left={<span className="tile"><Icon name="file" /></span>} title={progress === null ? t.settings.import : t.settings.importing}
        note={progress === null ? t.settings.importNote : percent(progress)} right={progress === null ? <Icon name="next" size={18} /> : <span className="spinner" />}
        onClick={() => { if (progress === null) setChoosing(true); }} />
      <input ref={input} id="ios-backup" className="sr" type="file" tabIndex={-1} aria-hidden="true"
        accept=".json,.csv,.tsv,.txt,.md,application/json,text/csv,text/comma-separated-values,text/tab-separated-values,text/plain,text/markdown,application/vnd.ms-excel"
        onChange={(event) => { const [file] = event.target.files ?? []; event.target.value = ""; if (file) void load(file.arrayBuffer()); }} />
      <Sheet open={choosing} onClose={() => setChoosing(false)} title={t.settings.import}>
        <div className="soft-ends">
          <div className="settings-sheet import-from">
            <Tap className="import-ai" onClick={() => setAsking(true)}>
              <Pic emoji="🤖" size={44} bare />
              <span><b>{x.ai}</b>{x.aiNote}</span>
              <Icon name="next" size={18} />
            </Tap>
            <div className="list">
              {x.sources.map(([name, note]) => (
                <Row key={name} title={name} note={note} right={<Icon name="next" size={18} />} onClick={() => input.current?.click()} />
              ))}
            </div>
            {files.length > 0 && (
              <p className="import-samples">
                <span>{x.samples}</span>
                {files.map(({ name, text }) => <Tap key={name} className="chip" onClick={() => void loadText(text)}>{name}</Tap>)}
              </p>
            )}
          </div>
        </div>
      </Sheet>
      {part && <part.AskSheet open={asking} onClose={() => setAsking(false)} onFile={() => input.current?.click()} onText={loadText} />}
      {part && <part.ForeignSheet foreign={foreign} onClose={() => setForeign(null)} />}
      <Sheet open={copy !== null} onClose={() => { if (!restoring) setCopy(null); }} title={t.settings.restore}>
        {copy && (
          <>
            <p className="leave-note">{t.settings.restoreNote(copy.madeAt > 0 ? fullDate(copy.madeAt) : "", copy.expenses.length, copy.repeats.length)} {t.settings.restoreHow}</p>
            {copy.me.id !== "" && copy.me.id !== me.id && <p className="leave-note">{t.settings.restoreOther(copy.me.name)}</p>}
            <div className="leave-buttons">
              <Button busy={restoring} onClick={() => void restore(copy)}>{t.settings.restoreYes}</Button>
              <Button kind="quiet" disabled={restoring} onClick={() => setCopy(null)}>{t.cancel}</Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={question !== null} onClose={() => question?.answer(question.people[0]!.id)} title={t.settings.whoAreYou}>
        {question && (
          <>
            <p className="leave-note">{t.settings.whoAreYouNote(question.title)}</p>
            <div className="list">
              {question.people.map(({ id, name }) => (
                <Tap key={id} className="row" onClick={() => question.answer(id)}><Avatar id={id} /><span className="row-text"><span className="row-title">{name}</span></span></Tap>
              ))}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}
