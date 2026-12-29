// Purchases that add themselves: how that is set up, and what there is to it
// once it works.
//
// The iPhone tells of a payment because its owner has told it to, in an app
// of Apple's that we can't reach into. So this is a list of what to tap over
// there, with the one thing to take along, the address; and in the meantime
// it listens. As soon as the phone has got through, that is said here.
//
// Where a ready shortcut can be given along (ready.ts), hardly anything is
// left of that list, and there is nothing to take along. That one opens the
// app by itself when it is run by hand, and is connected here to whoever is
// signed in: `phone`.

import type { Expense } from "@nonbank/core";
import type { PayLink } from "@nonbank/server";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { paidByPhone } from "../lib/feed.ts";
import { dayAndTime } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { Failed } from "../screens/Failed.tsx";
import { ExpenseRow } from "../screens/rows.tsx";
import { copyText, haptic, openPage, requestWriteAccess } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Row, Section, Segmented, Switch, Tap } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { uncovered } from "../ui/splash.tsx";
import { toast } from "../ui/toast.tsx";
import { READY } from "./ready.ts";
import { Till } from "./Till.tsx";
import { type PayWords, p } from "./words.ts";
import "../exchange/exchange.css";
import "./pay.css";

type Step = keyof PayWords["steps"];
type Version = keyof PayWords["versions"];
/**
 * What there is to do, in this order. Up to iOS 26 an automation is made by
 * itself and runs a shortcut; since iOS 27 it is a part of the shortcut, and
 * comes with it when the shortcut is given along ready-made.
 */
const WAYS: Record<Version | "ready", readonly Step[]> = {
  earlier: ["copy", "automation", "cards", "fetch", "open", "fields", "run"],
  latest: ["copy", "shortcut", "fetch", "open", "payment", "locked", "run"],
  ready: ["ready", "switch", "locked", "join"],
};
/** Those of the ready shortcut that are done for certain once it has got through. Whether its automation is on, nobody can tell from here. */
const DONE: readonly Step[] = ["ready", "join"];
/** The version this iPhone has. It no longer says so itself, but there is something its pages can do only since iOS 27. */
const thisOne = (): Version => (CSS.supports("width", "stretch") ? "latest" : "earlier");
/** While the steps are on the screen, the server is asked this often whether the phone has got through; and less often once it has been a while. */
const ASK_MS = 3000;
const ASK_LATER_MS = 15_000;
const A_WHILE = 100;
/** How many of the purchases that came by themselves are shown here. */
const SHOWN = 3;

/**
 * What the server said last of the user's address, as this phone remembers
 * it, all but the address itself. By that the page knows which of its two
 * faces to open with, and stands there whole while the server is asked: the
 * answer fills in the address and confirms the rest.
 */
const kept = {
  key: (me: string) => `nb-pay-${me}`,
  /** `last`: when the newest purchase came that is in the list. One newer than what is remembered says that it has worked since. */
  get(me: string, last: number): PayLink {
    let [paidAt, quiet, at] = [0, false, 0];
    try { [paidAt, quiet, at] = JSON.parse(localStorage.getItem(this.key(me)) ?? "[0,false,0]") as [number, boolean, number]; } catch { /* it opens with the steps then */ }
    return { url: "", heard: null, heardAt: 0, paidAt: last > at ? last : paidAt, quiet };
  },
  set(me: string, link: PayLink | null): void {
    try { localStorage.setItem(this.key(me), JSON.stringify([link?.paidAt ?? 0, link?.quiet ?? false, Math.floor(Date.now() / 1000)])); } catch { /* the same */ }
  },
};

/**
 * When the user went to add the ready shortcut from here. A phone that opens
 * the app soon after that is the one they are at, and is connected without a
 * word. Any other is asked about: a link to do the same with somebody else's
 * phone could come from anybody.
 */
const went = {
  SOON_MS: 3_600_000,
  key: (me: string) => `nb-pay-went-${me}`,
  /** Until that is over: a phone that comes later is asked about again. */
  set(me: string, at: number): void {
    try { localStorage.setItem(this.key(me), String(at)); } catch { /* it is asked about at once then */ }
  },
  lately(me: string): boolean {
    try { return Date.now() - Number(localStorage.getItem(this.key(me))) < this.SOON_MS; } catch { return false; }
  },
};

/** A line of text that names what stands in another app: those names are looked for over there, and stand out. */
function Named({ children }: { children: string }) {
  return children.split("*").map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

/** `phone`: what the iPhone goes by that has just opened the app, with the ready shortcut run by hand on it. Null: the user is only looking. */
export function PayScreen({ phone }: { phone: string | null }) {
  const store = useStore();
  const me = useApp((state) => state.me);
  const expenses = useApp((state) => state.expenses);
  /** The purchases that came by themselves, the latest first. */
  const came = useMemo(() => expenses.filter(({ id }) => paidByPhone(id)).sort((a, b) => b.date - a.date), [expenses]);
  /** The user's address and what came to it, as the server says; null when they have none, undefined until it has answered. */
  const [link, setLink] = useState<PayLink | null | undefined>(undefined);
  /** The same until then, by what is known here. */
  const [guess] = useState(() => kept.get(me.id, came[0]?.date ?? 0));
  const shown = link === undefined ? guess : link;
  /** The same phone for as long as there is something to find out about it: once it is connected, the page is as any other time. */
  const calls = useRef(phone);
  /** Whose it is, once the server has said: the user's, somebody else's, or nobody's yet, and then they are asked. */
  const [whose, setWhose] = useState<PayLink["phone"] | null>(null);
  /** The address was asked for before it was here. */
  const [wanted, setWanted] = useState(false);
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  /** The steps once more, though it works: for another phone. What has come before that is no answer to them. */
  const [again, setAgain] = useState<{ since: number } | null>(null);
  const [version, setVersion] = useState(thisOne);
  /** Whoever would rather see everything there is in it makes the shortcut themselves. */
  const [byHand, setByHand] = useState(false);
  const { shortcut } = store.desk;
  /** There is a ready one to go for. */
  const offered = READY !== null || shortcut !== null;
  /** The steps are those of the ready one. Whoever was brought here by it has it already, wherever they got it. */
  const given = version === "latest" && (offered || phone !== null);
  /** The other list instead. It is asked for from under the end of this one: where that is far down, the new one is shown from its beginning. */
  const swap = () => {
    flushSync(() => setByHand(!byHand));
    const list = page.current!.querySelector(".pay-steps")!;
    if (list.getBoundingClientRect().top < page.current!.getBoundingClientRect().top) list.scrollIntoView();
  };
  const [stopping, setStopping] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const before = useRef<PayLink | null | undefined>(undefined);

  /** What the server says of the address. What is new in it since the last time is said with more than words. */
  const hear = useCallback((now: PayLink | null) => {
    const was = before.current;
    before.current = now;
    kept.set(me.id, now);
    setLink(now);
    if (now?.phone) {
      setWhose(now.phone);
      if (now.phone !== "mine") return;
      calls.current = null;
      went.set(me.id, 0);
      // Connected. The app may have been opened just for this, and its picture is still over it.
      return void uncovered().then(() => {
        haptic.success();
        burst(innerWidth / 2, innerHeight * 0.3);
        // Where another phone of theirs has brought something before, nothing else on the page would say so.
        if (now.paidAt > 0) toast(p.works);
      });
    }
    // By the second: two things may have come in one.
    if (!was || !now?.heard || (now.heardAt === was.heardAt && now.heard === was.heard)) return;
    if (now.heard === "bare") return haptic.warning();
    if (now.heard === "trial") return haptic.success("tick");
    // It works: the purchase itself is on its way into the list.
    haptic.success();
    setAgain(null);
    page.current?.scrollTo({ top: 0 });
    burst(innerWidth / 2, innerHeight * 0.3);
    void store.sync(true);
  }, [store, me.id]);
  const ask = useCallback(async (input: { set?: "on" | "off"; quiet?: boolean; phone?: string; join?: true } = {}) => hear(await store.desk.api("pay_link", input)), [store, hear]);
  /** Makes the address, or finds the one there is; and connects the phone that has opened the app, or finds out whose it is. */
  const open = useCallback((join: boolean) => {
    setFailed(null);
    ask({ set: "on", ...(calls.current !== null && { phone: calls.current, ...(join && { join }) }) }).catch((error: unknown) => setFailed({ error }));
  }, [ask]);
  const begin = useCallback(() => open(went.lately(me.id)), [open, me.id]);
  useEffect(begin, [begin]);

  const works = shown !== null && shown.paidAt > 0 && again === null;
  const teaches = shown !== null && !works;
  const listens = teaches && link != null;
  useEffect(() => {
    if (!listens) return;
    let times = 0;
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      times += 1;
      const next = () => { timer = window.setTimeout(look, times < A_WHILE ? ASK_MS : ASK_LATER_MS); };
      // In the other app, setting it up: it is asked as soon as they are back.
      if (document.visibilityState !== "visible") return next();
      void ask().then(next, next);
    };
    timer = window.setTimeout(look, ASK_MS);
    const back = () => { if (document.visibilityState === "visible") look(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [listens, ask]);

  /** Runs a change; what went wrong is said, not thrown. */
  const change = (work: () => Promise<unknown>) => void work().catch((error: unknown) => toast(explain(error)));
  const copy = async () => {
    if (!link) return setWanted(true);
    await copyText(link.url);
    haptic.success("tick");
    toast(t.copied(p.address));
  };
  /** To the shortcut that is ready. */
  const add = () => {
    went.set(me.id, Date.now());
    if (shortcut) shortcut();
    else openPage(READY!);
  };
  // Two things have to agree before the bot writes at all, as in the settings.
  const writes = me.canWrite && !me.muted;
  const tell = async (on: boolean) => {
    if (on && !me.canWrite) {
      if (!(await requestWriteAccess())) return;
      await store.setCanWrite(true);
    }
    if (on && me.muted) await store.setMuted(false);
    await ask({ quiet: !on });
  };
  const heard = whose === "other" ? whose : link && link.heardAt > (again?.since ?? 0) ? link.heard : null;
  const way = given && !byHand ? "ready" : version;

  return (
    <div className="layer">
      <div className="scroll" ref={page}>
        <div className="hero pay-hero">
          <Sky />
          <Header title={p.title} plain />
          <Till me={me.id} />
          <span className="hero-ground" />
        </div>
        {failed ? <Failed error={failed.error} again={begin} /> : (
          <div className="pay-page">
            <h2>{works ? p.on : p.head}</h2>
            <p>{p.note}</p>
            <p className="pay-only"><Icon name="phone" /><span><b>{p.only[0]}</b>{p.only[1]}</span></p>
            {shown === null ? <Button icon="phone" onClick={begin}>{p.start}</Button>
              : works ? <Works paidAt={shown.paidAt} came={came.slice(0, SHOWN)} tells={writes && !shown.quiet} onTell={(on) => change(() => tell(on))} onCopy={() => void copy()}
                // Before the server has answered, nobody knows what came last: what comes from here on couldn't be told from it.
                onAgain={() => { if (!link) return; setAgain({ since: link.heardAt }); page.current?.scrollTo({ top: 0 }); }} onStop={() => setStopping(true)} />
              : (
                <>
                  <p>{p.once}</p>
                  <Segmented value={version} onChange={setVersion} label={p.which}
                    options={(["earlier", "latest"] as const).map((value) => ({ value, label: p.versions[value] }))} />
                  <Steps way={way} url={shown.url} waits={wanted && !shown.url} through={heard === "trial"} onCopy={() => void copy()} onAdd={offered ? add : null} />
                  {given && <Tap className="link pay-by-hand" onClick={swap}>{byHand ? p.given : p.byHand}</Tap>}
                </>
              )}
            <ul className="pay-limits">{p.limits.map((line) => <li key={line}><Named>{line}</Named></li>)}</ul>
          </div>
        )}
      </div>
      {(teaches || whose === "other") && !failed && <Heard heard={heard} way={way} />}
      <Confirm open={whose === "new"} kind="main" icon="phone" title={p.joinAsk} note={p.joinNote} yes={p.joinYes} onClose={() => setWhose(null)} onYes={() => open(true)} />
      <Confirm open={stopping} title={p.offTitle} note={p.offNote} yes={p.offYes} onClose={() => setStopping(false)}
        onYes={() => change(async () => { await ask({ set: "off" }); setAgain(null); page.current?.scrollTo({ top: 0 }); })} />
    </div>
  );
}

/** `url` is empty until it is known; `waits`: somebody has tapped to copy it, and it is on its way; `through`: the phone has got through, with nothing paid yet. */
function Steps({ way, url, waits, through, onCopy, onAdd }: {
  way: keyof typeof WAYS; url: string; waits: boolean; through: boolean; onCopy: () => void; onAdd: (() => void) | null;
}) {
  const done = (step: Step) => through && way === "ready" && DONE.includes(step);
  return (
    <ol className="ask-steps pay-steps">
      {WAYS[way].map((step) => (
        <li key={step} data-done={done(step) || undefined}>
          {done(step) && <span className="pay-done"><Icon name="check" size={18} /></span>}
          <b><Named>{p.steps[step][0]}</Named></b>
          <p><Named>{p.steps[step][1]}</Named></p>
          {step === "copy" && <Button icon="copy" busy={waits} onClick={onCopy}>{p.copy}</Button>}
          {step === "ready" && onAdd && <Button icon="plus" kind={done(step) ? "quiet" : "main"} onClick={onAdd}>{p.add}</Button>}
          {(step === "fields" || step === "payment") && <Action url={url} />}
        </li>
      ))}
    </ol>
  );
}

/** The action as it looks over there when everything in it is right: to be held against the real one. */
function Action({ url }: { url: string }) {
  const { get, method, body, shop, sum } = p.action;
  return (
    <div className="pay-action">
      <p>{get} {url ? <u>{url.replace(/^https:\/\//, "")}</u> : <span className="pay-coming" />}</p>
      <dl>
        <div><dt>{method}</dt><dd>POST</dd></div>
        <div><dt>{body}</dt><dd>JSON</dd></div>
        <div className="pay-field"><dt>shop</dt><dd><i>{shop}</i></dd></div>
        <div className="pay-field"><dt>sum</dt><dd><i>{sum}</i></dd></div>
      </dl>
    </div>
  );
}

/** Whether the phone has got through, always in sight under the steps. "other": it is connected to somebody else. */
function Heard({ heard, way }: { heard: PayLink["heard"] | "other"; way: keyof typeof WAYS }) {
  const [title, note] = heard === "trial" ? [p.works, way === "ready" ? p.joinedNote : p.worksNote]
    : heard === "bare" ? [p.bare, p.bareNote] : heard === "other" ? [p.other, p.otherNote] : [p.waiting, p.waitingNote];
  return (
    <div className="footer">
      <div className="pay-heard" data-heard={heard ?? ""} role="status">
        <span className="pay-heard-sign"><Icon name={heard === "trial" ? "check" : "phone"} size={22} /></span>
        <p><b>{title}</b><span>{note}</span></p>
      </div>
    </div>
  );
}

/** Set up, and it has brought something: what came last, and what else there is to say about it. */
function Works({ paidAt, came, tells, onTell, onCopy, onAgain, onStop }: {
  paidAt: number; came: readonly Expense[]; tells: boolean; onTell: (on: boolean) => void; onCopy: () => void; onAgain: () => void; onStop: () => void;
}) {
  const nav = useNav();
  return (
    <>
      <Section title={p.last}>
        <div className="list">
          {came.map((expense) => (
            <ExpenseRow key={expense.id} expense={expense} onClick={() => nav.open(expense.amount === 0 ? { name: "compose", expense } : { name: "expense", id: expense.id })} />
          ))}
          {/* Everything that came is a split by now, or was deleted. */}
          {came.length === 0 && <Row left={<span className="tile"><Icon name="check" /></span>} title={dayAndTime(paidAt)} />}
        </div>
      </Section>
      <Section>
        <div className="list">
          <Row left={<span className="tile"><Icon name="send" /></span>} title={p.tell} note={p.tellNote} right={<Switch on={tells} label={p.tell} onChange={onTell} />} />
          <Row left={<span className="tile"><Icon name="copy" /></span>} title={p.copy} onClick={onCopy} />
          <Row left={<span className="tile"><Icon name="help" /></span>} title={p.again} note={p.againNote} right={<Icon name="next" size={18} />} onClick={onAgain} />
          <Row className="danger" left={<span className="tile"><Icon name="trash" /></span>} title={p.off} onClick={onStop} />
        </div>
      </Section>
    </>
  );
}
