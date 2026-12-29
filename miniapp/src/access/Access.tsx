// Where an AI is let in to the user's expenses, and whatever they build:
// two halves of one page, with all there is to each of them in sight from
// the start.
//
// Nothing has to be turned on. What is given away, the prompt or a link,
// has a secret in it that is made as it is given away for the first time;
// from then on there is something to read by it, until the user deletes the
// link. So whoever only looks around here opens nothing.

import { LogFullError } from "@nonbank/core";
import { ACCESS_SECRET_LENGTH, accessId } from "@nonbank/core/access";
import type { AccessLink } from "@nonbank/server";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { newId } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { categoryTitle } from "../lib/categories.ts";
import { stamp } from "../lib/format.ts";
import { Header } from "../nav.tsx";
import { copyText, haptic, openPage } from "../telegram.ts";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Button, Confirm, Named, Row, Section, Segmented, Sheet, Tap } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { copierOf } from "./copier.ts";
import { CONNECTOR, ENDS, claudeWindow, formula, periods, request } from "./request.ts";
import { Talk, useTalk } from "./Talk.tsx";
import { a } from "./words.ts";
import "../exchange/exchange.css";
import "../pay/pay.css";
import "./access.css";

/** Whether the phone can hand a text over to another app by itself. A page within a page may not, and says so only when it is asked. */
const shares = typeof navigator.share === "function" && window.parent === window;
/** While the page is open, the server is asked this often whether somebody has read what is there; and whenever the user comes back to it. */
const LOOK_MS = 15_000;
/** And while Claude is waited for. */
const WAIT_MS = 4000;
/** So long the expenses may take to get there before Claude is opened. It asks for them only once it is asked something itself. */
const FIRST_MS = 3000;

/** What is known of the link without asking: where it begins, when the copy was brought up to date, when it was read, and who has connected. */
type Known = Omit<AccessLink, "id">;
/** As this phone remembers it from the last time, so that the page opens whole. */
const kept = {
  key: (me: string) => `nb-access-${me}`,
  /** `site`: where our server is. What the link leads to is there. */
  get(me: string, site: string): Known {
    let [base, syncedAt, readAt, linked] = [`${site}/api/`, 0, 0, {}];
    try { [base, syncedAt, readAt, linked = {}] = JSON.parse(localStorage.getItem(this.key(me)) ?? "") as [string, number, number, object?]; } catch { /* nothing yet */ }
    return { base, syncedAt, readAt, linked };
  },
  set(me: string, { base, syncedAt, readAt, linked }: Known): void {
    try { localStorage.setItem(this.key(me), JSON.stringify([base, syncedAt, readAt, linked])); } catch { /* it is asked for the next time */ }
  },
};

export function AccessScreen() {
  const store = useStore();
  const me = useApp((state) => state.me.id);
  /** Empty while nothing has been given away. */
  const secret = useApp((state) => state.settings.access);
  const [half, setHalf] = useState<"ai" | "api">("ai");
  const [link, setLink] = useState(() => kept.get(me, store.desk.site));
  /** The copy couldn't be brought there the last time. */
  const [unsent, setUnsent] = useState(false);
  const [open, setOpen] = useState<"claude" | "seen" | "anew" | "off" | null>(null);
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
    // None: another device has closed it. What keeps the copy finds that out as well, and says so in the settings.
    if (now) hear(now);
  }, [store, hear]);

  // Another device of the user's may have opened it a moment ago. Then there is a link already, and it is that one that is given away: a new one would close it.
  useEffect(() => {
    if (secret === "") void store.desk.api("access_link").then((now) => now && store.fresh(0)).catch(() => { /* the first use of it says so */ });
  }, [store, secret]);
  // Whoever opens the page is about to give the link away: what is there is from now.
  useEffect(() => {
    if (secret !== "") void copierOf(store).bring(true).then(() => ask()).catch(() => { /* it is asked again */ });
  }, [store, secret, ask]);
  const waits = open === "claude";
  useEffect(() => {
    if (secret === "") return;
    const look = () => { if (document.visibilityState === "visible") void ask().catch(() => { /* it is asked again */ }); };
    const timer = setInterval(look, waits ? WAIT_MS : LOOK_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [secret, ask, waits]);

  /** It holds on this phone at once. Should the cloud be out of reach, the user's other devices hear of it later. */
  const settle = (access: string) => store.saveSettings({ access }).catch((error: unknown) => { if (error instanceof LogFullError) throw error; });
  /** Something is to be read by the link with this secret from now on, and by no other. Resolves to whether it is; what went wrong has been said by then. */
  const make = async (one: string): Promise<boolean> => {
    try {
      const made = await store.desk.api("access_link", { set: "on", id: await accessId(one) });
      heard.current = 0;
      hear(made!);
      await settle(one);
      return true;
    } catch (error) {
      toast(explain(error));
      return false;
    }
  };
  /**
   * The secret that is about to be: made here, so that a link with it can be
   * taken along at once, while the user's tap is still being handled. It is
   * the same one for every try until the server has heard of it.
   */
  const next = useRef("");
  const making = useRef<Promise<boolean> | null>(null);
  useEffect(() => { if (secret !== "") next.current = ""; }, [secret]);
  const mine = `${link.base}${secret}`;
  const given = () => (secret === "" ? `${link.base}${next.current ||= newId(ACCESS_SECRET_LENGTH)}` : mine);
  const opened = () => (secret === "" ? making.current ??= make(next.current).finally(() => { making.current = null; }) : Promise.resolve(true));

  const copy = async (text: string, what: string) => {
    await copyText(text);
    haptic.success("tick");
    toast(t.copied(what));
  };
  /** Takes a text along with the link in it. */
  const take = async (text: string, what: string) => {
    const [there] = await Promise.all([opened(), copy(text, what)]);
    if (there) store.desk.taken(text);
  };
  const share = async (text: string) => {
    void opened();
    try {
      await navigator.share({ text });
    } catch (error) {
      // Closed without picking anybody is an answer too. Anything else: this phone can't, and the clipboard can.
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy(text, a.text);
    }
  };
  const renew = async () => { if (await make(newId(ACCESS_SECRET_LENGTH))) toast(a.made); };
  const end = async () => {
    try {
      await store.desk.api("access_link", { set: "off" });
      await settle("");
      kept.set(me, { ...link, syncedAt: 0, readAt: 0, linked: {} });
      setLink((was) => ({ ...was, syncedAt: 0, readAt: 0, linked: {} }));
    } catch (error) {
      toast(explain(error));
    }
  };

  const state = unsent ? a.unsent
    : link.syncedAt === 0 ? a.sending
    : link.readAt > 0 ? a.opened(stamp(link.readAt)) : a.unopened;
  const { claude, chatgpt, other } = link.linked;
  const others = Math.max(chatgpt ?? 0, other ?? 0);

  return (
    <div className="layer">
      <div className="scroll" ref={page}>
        <div className="hero pay-hero">
          <Sky />
          <Header title={a.title} plain />
          <Talk />
          <span className="hero-ground" />
        </div>
        <div className="pay-page access-page">
          <Segmented value={half} onChange={setHalf} label={a.halves.label} options={(["ai", "api"] as const).map((value) => ({ value, label: a.halves[value] }))} />
          {half === "ai" ? (
            <div className="access-half" key="ai">
              <h2>{a.head}</h2>
              <p>{a.note}</p>
              <div className="ask-keys">
                {shares && <Button icon="upload" onClick={() => void share(request(given()))}>{a.share}</Button>}
                <Button kind={shares ? "quiet" : "main"} icon="copy" onClick={() => void take(request(given()), a.text)}>{a.copy}</Button>
              </div>
              <Section title={a.connect}>
                <div className="list">
                  <Row left={<span className="tile"><Icon name="robot" /></span>} title={a.claude.name} note={claude ? a.linked(stamp(claude)) : a.claude.note}
                    right={<Icon name="next" size={18} />} onClick={() => setOpen("claude")} />
                  <Row left={<span className="tile"><Icon name="link" /></span>} title={a.others.name} note={others ? a.linked(stamp(others)) : a.others.note}
                    right={<Icon name="copy" size={18} />} onClick={() => void take(`${given()}${CONNECTOR}`, a.url)} />
                </div>
              </Section>
              <Hints lines={[a.chatgpt]} />
            </div>
          ) : (
            <ForApps key="api" base={link.base} onLink={(one) => void take(`${given()}${ENDS[one]}`, a.link)} onFormula={() => void take(formula(given()), a.formula)} />
          )}
          <Section title={a.access}>
            <p className={secret === "" ? "access-about access-closed" : "access-about"}>{secret === "" ? a.closed : a.about}</p>
            {secret !== "" && (
              <div className="list">
                <Row left={<span className="tile"><Icon name="file" /></span>} title={a.seen} note={state} right={<Icon name="next" size={18} />} onClick={() => setOpen("seen")} />
                <Row left={<span className="tile"><Icon name="repeat" /></span>} title={a.anew} note={a.anewNote} onClick={() => setOpen("anew")} />
                <Row className="danger" left={<span className="tile"><Icon name="trash" /></span>} title={a.off} onClick={() => setOpen("off")} />
              </div>
            )}
          </Section>
          <Hints lines={a.mind} />
        </div>
      </div>
      <Sheet open={open === "claude"} onClose={() => setOpen(null)} title={a.claude.title}>
        <ToClaude linked={link.linked} onCopy={() => void take(`${given()}${CONNECTOR}`, a.url)}
          onOpen={async () => {
            const at = claudeWindow(given());
            if (!(await opened())) return;
            await Promise.race([copierOf(store).bring(), new Promise((over) => { setTimeout(over, FIRST_MS); })]);
            (store.desk.visit ?? openPage)(at);
          }} />
      </Sheet>
      <Sheet open={open === "seen"} onClose={() => setOpen(null)} title={a.seenTitle} tall>
        <Seen secret={secret} onCopy={(text) => void copy(text, a.all)} onClose={() => setOpen(null)} />
      </Sheet>
      <Confirm open={open === "anew"} title={a.anewTitle} note={a.anewText} yes={a.anewYes} icon="repeat" onClose={() => setOpen(null)} onYes={() => void renew()} />
      <Confirm open={open === "off"} title={a.offTitle} note={a.offText} yes={a.offYes} onClose={() => setOpen(null)} onYes={() => void end()} />
    </div>
  );
}

/** What stands on the page in the place of the secret: a picture of the screen, sent to somebody, would give it away. */
const DOTS = "••••••";

/**
 * The second half: what goes into any app, and what is made for one of them,
 * each with what to do with it there. Every row shows what a tap on it
 * copies, as it is but for the secret; and at the end, what can be changed
 * in it. `base`: what all the links begin with.
 */
function ForApps({ base, onLink, onFormula }: { base: string; onLink: (one: keyof typeof ENDS) => void; onFormula: () => void }) {
  const { any, sheets, raw, narrow } = a.api;
  const [, , [, today]] = useTalk();
  const categories = useApp((state) => state.categories);
  const link = (one: keyof typeof ENDS, icon: IconName, title: string, note?: string) => (
    <Copied icon={icon} title={title} note={note} onClick={() => onLink(one)}>{base}<wbr /><i>{DOTS}</i><wbr /><b>{ENDS[one]}</b></Copied>
  );
  const [before, after] = formula(DOTS).split(DOTS) as [string, string];
  // Where it takes another line, its last part goes there whole.
  const last = after.lastIndexOf('"', after.length - 3);
  // An example that is one: with a category of theirs.
  const category = `category=${categoryTitle(categories.find(({ id }) => id === "food") ?? categories[0]!).toLowerCase().replace(/\s+/g, "+")}`;
  const search = `search=${narrow.word}`;
  const part = ([title, note]: readonly [string, string], example: ReactNode, more?: ReactNode) => (
    <div className="access-part"><b className="row-title">{title}</b><code>{example}</code><p><Named>{note}</Named></p>{more}</div>
  );
  return (
    <div className="access-half">
      <h2>{a.api.head}</h2>
      <p>{a.api.note}</p>
      <Section title={any.name}>
        <div className="list">
          {link("today", "clock", any.today, any.says(today))}
          {link("month", "calendar", ...any.month)}
          {link("debts", "people", ...any.debts)}
        </div>
      </Section>
      <Hints lines={[a.api.dots, any.how]} />
      <Section title={sheets.name}>
        <div className="list">
          <Copied icon="table" title={sheets.formula[0]} note={sheets.formula[1]} onClick={onFormula}><b>{before}</b>{base}<wbr /><i>{DOTS}</i><wbr />{after.slice(0, last)}<wbr />{after.slice(last)}</Copied>
        </div>
      </Section>
      <Section title={raw.name}>
        <div className="list">
          {link("table", "file", raw.table)}
          {link("data", "code", raw.data)}
        </div>
      </Section>
      <Section title={narrow.name}>
        <div className="list">
          {part(narrow.period, <>/expenses/<b>last-month</b></>, <p className="access-periods">{periods().map((one) => <code key={one}>{one}</code>)}</p>)}
          {part(narrow.category, <>/expenses/month<b>?{category}</b></>)}
          {part(narrow.search, <>/expenses/month<b>?{search}</b></>)}
        </div>
      </Section>
      <Hints lines={[narrow.how(`?${category}&${search}`)]} />
    </div>
  );
}

/** Something to take along, with all of it in sight under its name. Read out, its name is enough. */
function Copied({ icon, title, note, onClick, children }: { icon: IconName; title: string; note?: string | undefined; onClick: () => void; children: ReactNode }) {
  return (
    <Tap className="row access-copied" whileTap={{ scale: 0.985 }} onClick={onClick}>
      <span className="tile"><Icon name={icon} /></span>
      <span className="row-text"><span className="row-title">{title}</span>{note && <span className="row-note">{note}</span>}</span>
      <span className="access-field" aria-hidden="true"><code>{children}</code><Icon name="copy" size={18} /></span>
    </Tap>
  );
}

/** What there is to know, in small print. */
const Hints = ({ lines }: { lines: readonly string[] }): ReactNode => <ul className="pay-limits">{lines.map((line) => <li key={line}><Named>{line}</Named></li>)}</ul>;

/**
 * How Claude is connected: what to tap over there, with its window filled in
 * from here, and whether it has got through. That is what whoever asks it and
 * is told of no tools has to know first.
 */
function ToClaude({ linked, onOpen, onCopy }: { linked: AccessLink["linked"]; onOpen: () => Promise<void>; onCopy: () => void }) {
  const [busy, setBusy] = useState(false);
  /** Who has come only since the sheet is open is the one that was set up from it, whatever it calls itself. */
  const [before] = useState(linked);
  const came = linked.claude !== undefined || linked.other !== before.other;
  const [title, note] = came ? a.claude.came : a.claude.waits;
  const sign = useRef<HTMLDivElement>(null);
  const was = useRef(came);
  // On a small phone it is further down than one sees.
  useEffect(() => {
    if (came && !was.current) sign.current!.scrollIntoView({ block: "nearest", behavior: "smooth" });
    was.current = came;
  }, [came]);
  return (
    <div className="access-claude">
      <ol className="ask-steps pay-steps">
        {a.claude.steps.map(([step, about], at) => (
          <li key={step}>
            <b><Named>{step}</Named></b>
            <p><Named>{about}</Named></p>
            {at === 0 && (
              <div className="ask-keys">
                <Button icon="robot" busy={busy} onClick={() => { setBusy(true); void onOpen().finally(() => setBusy(false)); }}>{a.claude.open}</Button>
                <Button kind="quiet" icon="copy" className="access-url" onClick={onCopy}>{a.claude.copy[0]} <small>{a.claude.copy[1]}</small></Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="pay-heard" ref={sign} data-heard={came ? "trial" : ""} role="status">
        <span className="pay-heard-sign"><Icon name={came ? "check" : "robot"} size={22} /></span>
        <p><b>{title}</b><span>{note}</span></p>
      </div>
      <Hints lines={[a.claude.lost]} />
    </div>
  );
}

/** What is read by the link, word for word. Until it is here, grey lines are in its place. */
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
