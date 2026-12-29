// The address the user's expenses are read at: turned on here, and given
// away from here. Most of whoever comes wants one thing, to ask the AI they
// have about their money, so that comes first and takes one tap: a text to
// send it, with the address in it. The rest is for whoever builds something:
// each address by itself, and what is seen there.

import { LogFullError } from "@nonbank/core";
import { ACCESS_SECRET_LENGTH, accessId } from "@nonbank/core/access";
import type { AccessLink } from "@nonbank/server";
import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { stamp } from "../lib/format.ts";
import { Header } from "../nav.tsx";
import { copyText, haptic } from "../telegram.ts";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Button, Confirm, Row, Section, Sheet } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { copierOf } from "./copier.ts";
import { ENDS, request } from "./request.ts";
import { Talk } from "./Talk.tsx";
import { a } from "./words.ts";
import "../exchange/exchange.css";
import "../pay/pay.css";
import "./access.css";

/** Whether the phone can hand a text over to another app by itself. A page within a page may not, and says so only when it is asked. */
const shares = typeof navigator.share === "function" && window.parent === window;
/** While the page is open, the server is asked this often whether somebody has read what is there; and whenever the user comes back to it. */
const LOOK_MS = 15_000;

const ICONS: Record<keyof typeof ENDS, IconName> = { today: "clock", month: "calendar", debts: "people", table: "table", data: "code", connector: "link" };

/** What is known of the address without asking: where it begins, when it was brought up to date, and when it was read. */
type Known = Omit<AccessLink, "id">;
/** As this phone remembers it from the last time, so that the page opens whole. */
const kept = {
  key: (me: string) => `nb-access-${me}`,
  get(me: string): Known {
    // The app and what the address leads to are at the same place.
    let [base, syncedAt, readAt] = [`${location.origin}/api/`, 0, 0];
    try { [base, syncedAt, readAt] = JSON.parse(localStorage.getItem(this.key(me)) ?? "") as [string, number, number]; } catch { /* nothing yet */ }
    return { base, syncedAt, readAt };
  },
  set(me: string, { base, syncedAt, readAt }: Known): void {
    try { localStorage.setItem(this.key(me), JSON.stringify([base, syncedAt, readAt])); } catch { /* it is asked for the next time */ }
  },
};

export function AccessScreen() {
  const store = useStore();
  const me = useApp((state) => state.me.id);
  /** Empty while there is no address. */
  const secret = useApp((state) => state.settings.access);
  const [link, setLink] = useState(() => kept.get(me));
  /** The copy couldn't be brought there the last time. */
  const [unsent, setUnsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  /** When it was read last as the server said before: what is later has happened while the page was open. */
  const heard = useRef<number | null>(null);

  const hear = useCallback((now: Known) => {
    if (heard.current !== null && now.readAt > heard.current) {
      haptic.success("tick");
      toast(a.heard);
    }
    heard.current = now.readAt;
    kept.set(me, now);
    setLink(now);
  }, [me]);
  const ask = useCallback(async () => {
    setUnsent(copierOf(store).trouble !== null);
    const now = await store.desk.api("access_link");
    // None: another device has taken it away. What keeps the copy finds that out as well, and says so in the settings.
    if (now) hear(now);
  }, [store, hear]);

  // Whoever opens the page is about to give the address away: what is there is from now.
  useEffect(() => {
    if (secret === "") return;
    let mounted = true;
    const look = () => { if (document.visibilityState === "visible") void ask().catch(() => { /* it is asked again */ }); };
    void copierOf(store).bring(true).then(() => { if (mounted) look(); });
    const timer = setInterval(look, LOOK_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      mounted = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [store, secret, ask]);

  /** Runs a change; what went wrong is said, not thrown. */
  const change = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  /** It holds on this phone at once. Should the cloud be out of reach, the user's other devices hear of it later. */
  const settle = (access: string) => store.saveSettings({ access }).catch((error: unknown) => { if (error instanceof LogFullError) throw error; });
  /** An address, or a new one in place of the one there was: that one the user is told of, there is nothing else to see it by. */
  const make = (said?: string) => change(async () => {
    const fresh = newId(ACCESS_SECRET_LENGTH);
    const made = await store.desk.api("access_link", { set: "on", id: await accessId(fresh) });
    heard.current = 0;
    hear(made!);
    haptic.success("magic");
    page.current?.scrollTo({ top: 0 });
    await settle(fresh);
    if (said) toast(said);
  });
  const end = () => change(async () => {
    await store.desk.api("access_link", { set: "off" });
    page.current?.scrollTo({ top: 0 });
    await settle("");
  });

  const address = `${link.base}${secret}`;
  const copy = async (text: string, what: string) => {
    await copyText(text);
    haptic.success("tick");
    toast(t.copied(what));
    store.desk.taken(text);
  };
  const share = async (text: string) => {
    try {
      await navigator.share({ text });
    } catch (error) {
      // Closed without picking anybody is an answer too. Anything else: this phone can't, and the clipboard can.
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy(text, a.text);
    }
  };
  const state = unsent ? a.unsent
    : link.syncedAt === 0 ? a.sending
    : [a.updated(stamp(link.syncedAt)), ...(link.readAt > 0 ? [a.opened(stamp(link.readAt))] : [])].join(" · ");

  return (
    <div className="layer">
      <div className="scroll" ref={page}>
        <div className="hero pay-hero">
          <Sky />
          <Header title={a.title} plain />
          <Talk />
          <span className="hero-ground" />
        </div>
        {secret === "" ? (
          <div className="pay-page" key="off">
            <h2>{a.head}</h2>
            <p>{a.note}</p>
            <p className="pay-only"><Icon name="link" /><span><b>{a.only[0]}</b>{a.only[1]}</span></p>
            <Button icon="robot" busy={busy} onClick={() => void make()}>{a.start}</Button>
            <ul className="pay-limits">{a.before.map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
        ) : (
          <div className="pay-page access-on" key="on">
            <h2>{a.head}</h2>
            <ol className="ask-steps pay-steps">
              <li>
                <b>{a.give}</b>
                <p>{a.giveNote}</p>
                <div className="ask-keys">
                  {shares && <Button icon="upload" onClick={() => void share(request(address))}>{a.share}</Button>}
                  <Button kind={shares ? "quiet" : "main"} icon="copy" onClick={() => void copy(request(address), a.text)}>{shares ? a.copyShort : a.copy}</Button>
                </div>
              </li>
              <li>
                <b>{a.ask}</b>
                <ul className="access-examples">{a.examples.map((line) => <li key={line}>{line}</li>)}</ul>
              </li>
            </ol>
            <Section>
              <div className="list">
                <Row left={<span className="tile"><Icon name="robot" /></span>} title={a.seen} note={state} right={<Icon name="next" size={18} />} onClick={() => setSeeing(true)} />
              </div>
            </Section>
            <Section title={a.addresses}>
              <div className="list">
                {(Object.keys(ENDS) as (keyof typeof ENDS)[]).map((one) => (
                  <Row key={one} left={<span className="tile"><Icon name={ICONS[one]} /></span>} title={a.each[one][0]} note={a.each[one][1]}
                    right={<Icon name="copy" size={18} />} onClick={() => void copy(`${address}${ENDS[one]}`, a.address)} />
                ))}
              </div>
            </Section>
            <ul className="pay-limits">{a.hints.map((line) => <li key={line}>{line}</li>)}</ul>
            <Section>
              <div className="list">
                <Row left={<span className="tile"><Icon name="repeat" /></span>} title={a.anew} note={a.anewNote} onClick={() => setRenewing(true)} />
                <Row className="danger" left={<span className="tile"><Icon name="trash" /></span>} title={a.off} onClick={() => setStopping(true)} />
              </div>
            </Section>
          </div>
        )}
      </div>
      <Sheet open={seeing} onClose={() => setSeeing(false)} title={a.seen} tall>
        <Seen secret={secret} onCopy={(text) => void copy(text, a.all)} onClose={() => setSeeing(false)} />
      </Sheet>
      <Confirm open={renewing} title={a.anewTitle} note={a.anewText} yes={a.anewYes} icon="repeat" onClose={() => setRenewing(false)}
        onYes={() => void make(a.made)} />
      <Confirm open={stopping} title={a.offTitle} note={a.offText} yes={a.offYes} onClose={() => setStopping(false)} onYes={() => void end()} />
    </div>
  );
}

/** What stands at the address, word for word. Until it is here, grey lines are in its place. */
function Seen({ secret, onCopy, onClose }: { secret: string; onCopy: (text: string) => void; onClose: () => void }) {
  const store = useStore();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        await copierOf(store).bring();
        const seen = await store.desk.api("access_read", { secret });
        if (mounted) setText(seen.text.trim());
      } catch (error) {
        if (!mounted) return;
        toast(explain(error));
        onClose();
      }
    })();
    return () => { mounted = false; };
    // Asked once for each time it is opened: what would close it is another function with every drawing of the page.
  }, []);
  return (
    <>
      <p className="leave-note access-note">{a.seenNote}</p>
      <div className="soft-ends access-seen">
        <div className="scroll" data-coming={text === null ? "" : undefined}>
          {text === null ? <Lines /> : <pre>{text}</pre>}
        </div>
      </div>
      <Button icon="copy" disabled={text === null} onClick={() => onCopy(text!)}>{a.whole}</Button>
    </>
  );
}

const Lines = () => <span className="access-lines" aria-hidden="true">{[82, 96, 64, 0, 48, 72, 58, 66, 0, 54, 88, 76, 80, 70].map((wide, at) => <i key={at} style={{ width: `${wide}%` }} />)}</span>;
