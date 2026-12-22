import { type IosImport, NotAnIosBackup, importIos } from "@nonbank/core";
import { classifyKind } from "@nonbank/core/receipt";
import { useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { percent } from "../lib/format.ts";
import { Header } from "../nav.tsx";
import { haptic, requestWriteAccess } from "../telegram.ts";
import { Avatar, Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Row, Section, Sheet, Switch, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { CurrencySheet } from "./Currencies.tsx";
import "./settings.css";

export function Settings() {
  const store = useStore();
  const { me, settings, cloudUsed } = useApp((s) => s);
  const [choosing, setChoosing] = useState(false);
  const setMessages = async (on: boolean) => {
    const allowed = on && (await requestWriteAccess());
    await store.setCanWrite(allowed).catch((error) => toast(explain(error)));
  };
  return (
    <div className="layer">
      <Header title={t.settings.title} />
      <div className="scroll settings">
        <div className="settings-me"><Cat id={me.id} size={70} /><b>{me.name}</b></div>
        <Section>
          <div className="list">
            <Row left={<span className="tile"><Icon name="swap" /></span>} title={t.settings.currency} note={t.settings.currencyNote}
              right={<b className="settings-value">{settings.currency}</b>} onClick={() => setChoosing(true)} />
            <Row left={<span className="tile"><Icon name="send" /></span>} title={t.settings.messages} note={t.settings.messagesNote}
              right={<Switch on={me.canWrite} label={t.settings.messages} onChange={(on) => void setMessages(on)} />} />
            <Row left={<span className="tile"><Icon name="bell" /></span>} title={t.settings.remind}
              right={<Switch on={settings.remind && me.canWrite} label={t.settings.remind} onChange={(on) => { void store.saveSettings({ remind: on }); if (on && !me.canWrite) void setMessages(true); }} />} />
          </div>
        </Section>
        <Section>
          <div className="list">
            <ImportRow />
            <Row left={<span className="tile"><Icon name="cloud" /></span>} title={t.settings.storage} note={t.settings.storageNote(percent(cloudUsed))}
              right={<span className="meter"><i style={{ width: `${Math.max(cloudUsed * 100, 3)}%` }} /></span>} />
          </div>
        </Section>
      </div>
      <CurrencySheet open={choosing} value={settings.currency} onChoose={(currency) => void store.saveSettings({ currency })} onClose={() => setChoosing(false)} />
    </div>
  );
}

type Question = { title: string; people: { id: string; name: string }[]; answer: (person: string) => void };

/** Reads the JSON export of the iPhone app and brings everything in it here. */
function ImportRow() {
  const store = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);

  const load = async (file: File) => {
    setProgress(0);
    try {
      let data: IosImport;
      try {
        data = importIos(JSON.parse(await file.text()), { kindOf: classifyKind });
      } catch (error) {
        haptic.error();
        toast(error instanceof NotAnIosBackup || error instanceof SyntaxError ? t.settings.notBackup : explain(error));
        return;
      }
      await store.importIos(data, (asked) => new Promise((resolve) => {
        setQuestion({ ...asked, answer: (person) => { setQuestion(null); resolve(person); } });
      }), setProgress);
      haptic.success();
      toast(data.adjusted.length > 0 ? t.settings.adjusted(data.adjusted.slice(0, 3).join(", ")) : t.settings.imported(data.splits.length, data.expenses.length));
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setProgress(null);
    }
  };
  return (
    <>
      <Row left={<span className="tile"><Icon name="file" /></span>} title={progress === null ? t.settings.import : t.settings.importing}
        note={progress === null ? t.settings.importNote : percent(progress)} right={progress === null ? <Icon name="next" size={18} /> : <span className="spinner" />}
        onClick={() => { if (progress === null) input.current?.click(); }} />
      <input ref={input} id="ios-backup" className="sr" type="file" accept=".json,application/json" tabIndex={-1} aria-hidden="true"
        onChange={(event) => { const [file] = event.target.files ?? []; event.target.value = ""; if (file) void load(file); }} />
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
