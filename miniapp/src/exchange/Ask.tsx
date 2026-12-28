// Bringing in what no other app has a file of: notes, a chat, a bank's
// list, photos. An AI of the user's turns it into a table this app reads.
// Here they get the words to ask it with, and give what it answers: a file,
// or just the text. Nothing is sent anywhere by the app itself.

import { useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { copyText, haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Sheet, typedInto } from "../ui/kit.tsx";
import { Pic } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { answerIn, request } from "./ask.ts";
import { x } from "./words.ts";
import "./exchange.css";

/** Whether the phone can hand the request over to another app by itself. A page within a page may not, and says so only when it is asked. */
const shares = typeof navigator.share === "function" && window.parent === window;

/** What there may be, one after another on its way into the machine. */
const HEAP = ["🧾", "📷", "📝"] as const;

/** What it is about, at a glance: whatever there is goes into the machine, and a neat page comes out of it for the user's cat. */
function Machine({ me }: { me: string }) {
  return (
    <div className="ask-scene" aria-hidden="true">
      {HEAP.map((emoji, i) => <i key={emoji} className="ask-thing" data-at={i}><Pic emoji={emoji} size={32} bare /></i>)}
      <i className="ask-robot"><Pic emoji="🤖" size={64} bare /></i>
      <i className="ask-page"><Pic emoji="📄" size={32} bare /></i>
      <i className="ask-cat"><Cat id={me} size={50} /></i>
    </div>
  );
}

/**
 * Three steps, all in sight: the request, what the user adds to it, and the
 * answer. `onText` reads what was pasted, and says whether there was a table
 * in it: where there wasn't, the sheet stays for another try.
 */
export function AskSheet({ open, onClose, onFile, onText }: { open: boolean; onClose: () => void; onFile: () => void; onText: (text: string) => Promise<boolean> }) {
  return (
    <Sheet open={open} onClose={onClose} title={x.asks.title}>
      <div className="soft-ends"><Steps onFile={onFile} onText={onText} /></div>
    </Sheet>
  );
}

function Steps({ onFile, onText }: { onFile: () => void; onText: (text: string) => Promise<boolean> }) {
  const { me, categories, settings } = useApp((s) => s);
  /** Once the request is on its way, what comes next is the answer. */
  const [given, setGiven] = useState(false);
  const [pasting, setPasting] = useState(false);
  const words = () => request(categories, settings.currency, Math.floor(Date.now() / 1000));

  const copy = async () => {
    await copyText(words());
    haptic.success("tick");
    toast(t.copied(x.asks.copied));
    setGiven(true);
  };
  const share = async () => {
    try {
      await navigator.share({ text: words() });
      setGiven(true);
    } catch (error) {
      // Closed without picking anybody is an answer too. Anything else: this phone can't, and the clipboard can.
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy();
    }
  };
  const read = async (text: string): Promise<boolean> => {
    const answer = answerIn(text);
    if (answer.trim() !== "") return onText(answer);
    haptic.error();
    toast(x.asks.same);
    return false;
  };
  const paste = async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // The app may not look there by itself: the user puts it in with their own hand.
    }
    if (text.trim() === "") setPasting(true);
    else await read(text);
  };
  const give = given ? "quiet" : "main";
  const bring = given ? "main" : "quiet";
  return (
    <div className="scroll ask">
      <Machine me={me.id} />
      <ol className="ask-steps">
        <li>
          <b>{x.asks.give}</b>
          <p>{x.asks.giveNote}</p>
          <div className="ask-keys">
            {shares && <Button kind={give} icon="upload" onClick={() => void share()}>{x.asks.share}</Button>}
            <Button kind={shares ? "quiet" : give} icon={given && !shares ? "check" : "copy"} onClick={() => void copy()}>{shares ? x.asks.copyShort : x.asks.copy}</Button>
          </div>
        </li>
        <li>
          <b>{x.asks.add}</b>
          <p>{x.asks.addNote}</p>
        </li>
        <li>
          <b>{x.asks.bring}</b>
          <p>{x.asks.bringNote}</p>
          <div className="ask-keys">
            <Button kind={bring} icon="paste" onClick={() => void paste()}>{x.asks.paste}</Button>
            <Button kind="quiet" icon="file" onClick={onFile}>{x.asks.file}</Button>
          </div>
        </li>
      </ol>
      <Sheet open={pasting} onClose={() => setPasting(false)} title={x.asks.pasteTitle} typed>
        <Pasted onText={async (text) => { if (await read(text)) setPasting(false); }} />
      </Sheet>
    </div>
  );
}

/** A field for the answer. What is pasted into it is read at once; what comes some other way, by the button. */
function Pasted({ onText }: { onText: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  return (
    <form className="line-sheet written" onSubmit={(event) => { event.preventDefault(); void onText(text); }}>
      <textarea id="ai-answer" value={text} rows={5} placeholder={x.asks.pasteHint} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} ref={typedInto}
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text/plain");
          if (pasted.trim() !== "" && text.trim() === "") void onText(pasted);
        }} />
      <Button submit disabled={text.trim() === ""}>{x.asks.check}</Button>
    </form>
  );
}
