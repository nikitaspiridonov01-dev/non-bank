// Purchases that add themselves: how that is set up, and what there is to it
// once it works.
//
// The iPhone tells of a payment because its owner has told it to, in an app
// of Apple's that we can't reach into. So this is a list of what to tap over
// there, with the one thing to take along, the address; and in the meantime
// it listens. As soon as the phone has got through, that is said here.

import type { Expense } from "@nonbank/core";
import type { PayLink } from "@nonbank/server";
import { useCallback, useEffect, useRef, useState } from "react";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { paidByPhone } from "../lib/feed.ts";
import { dayAndTime } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { Failed } from "../screens/Failed.tsx";
import { ExpenseRow } from "../screens/rows.tsx";
import { copyText, haptic, requestWriteAccess } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Confirm, Row, Section, Segmented, Switch } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import { Till } from "./Till.tsx";
import { type PayWords, p } from "./words.ts";
import "../exchange/exchange.css";
import "./pay.css";

type Step = keyof PayWords["steps"];
type Version = keyof PayWords["versions"];
/** What there is to do, in this order. Up to iOS 26 an automation is made by itself and runs a shortcut; since iOS 27 it is a part of the shortcut. */
const WAYS: Record<Version, readonly Step[]> = {
  earlier: ["copy", "automation", "cards", "fetch", "open", "fields", "run"],
  latest: ["copy", "shortcut", "fetch", "open", "fields", "locked", "run"],
};
/** While the steps are on the screen, the server is asked this often whether the phone has got through; and less often once it has been a while. */
const ASK_MS = 3000;
const ASK_LATER_MS = 15_000;
const A_WHILE = 100;
/** How many of the purchases that came by themselves are shown here. */
const SHOWN = 3;

/** A line of text that names what stands in another app: those names are looked for over there, and stand out. */
function Named({ children }: { children: string }) {
  return children.split("*").map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

export function PayScreen() {
  const store = useStore();
  const me = useApp((state) => state.me);
  const expenses = useApp((state) => state.expenses);
  /** The user's address and what came to it; null when they have none, undefined until that is known. */
  const [link, setLink] = useState<PayLink | null | undefined>(undefined);
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  /** The steps once more, though it works: for another phone. What has come before that is no answer to them. */
  const [again, setAgain] = useState<{ since: number } | null>(null);
  const [version, setVersion] = useState<Version>("earlier");
  const [stopping, setStopping] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const before = useRef<PayLink | null | undefined>(undefined);

  /** What the server says of the address. What is new in it since the last time is said with more than words. */
  const hear = useCallback((now: PayLink | null) => {
    const was = before.current;
    before.current = now;
    setLink(now);
    if (!was || !now?.heard || now.heardAt === was.heardAt) return;
    if (now.heard === "bare") return haptic.warning();
    if (now.heard === "trial") return haptic.success("tick");
    // It works: the purchase itself is on its way into the list.
    haptic.success();
    setAgain(null);
    page.current?.scrollTo({ top: 0 });
    burst(innerWidth / 2, innerHeight * 0.3);
    void store.sync(true);
  }, [store]);
  const ask = useCallback(async (input: { set?: "on" | "off"; quiet?: boolean } = {}) => hear(await store.desk.api("pay_link", input)), [store, hear]);
  /** Makes the address, or finds the one there is. */
  const open = useCallback(() => {
    setFailed(null);
    ask({ set: "on" }).catch((error: unknown) => setFailed({ error }));
  }, [ask]);
  useEffect(open, [open]);

  const works = link != null && link.paidAt > 0 && again === null;
  const listens = link != null && !works;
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
    if (!link) return;
    await copyText(link.url);
    haptic.success("tick");
    toast(t.copied(p.address));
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
  const heard = link && link.heardAt > (again?.since ?? 0) ? link.heard : null;
  const came = expenses.filter(({ id }) => paidByPhone(id)).sort((a, b) => b.date - a.date).slice(0, SHOWN);

  return (
    <div className="layer">
      <div className="scroll" ref={page}>
        <div className="hero pay-hero">
          <Sky />
          <Header title={p.title} plain />
          <Till me={me.id} />
          <span className="hero-ground" />
        </div>
        {failed ? <Failed error={failed.error} again={open} /> : link !== undefined && (
          <div className="pay-page">
            <h2>{works ? p.on : p.head}</h2>
            <p>{p.note}</p>
            {link === null ? <Button icon="phone" onClick={open}>{p.start}</Button>
              : works ? <Works link={link} came={came} tells={writes && !link.quiet} onTell={(on) => change(() => tell(on))} onCopy={() => void copy()}
                onAgain={() => { setAgain({ since: link.heardAt }); page.current?.scrollTo({ top: 0 }); }} onStop={() => setStopping(true)} />
              : (
                <>
                  <p>{p.once}</p>
                  <Segmented value={version} onChange={setVersion} label={p.which}
                    options={(["earlier", "latest"] as const).map((value) => ({ value, label: p.versions[value] }))} />
                  <Steps version={version} url={link.url} onCopy={() => void copy()} />
                </>
              )}
            <ul className="pay-limits">{p.limits.map((line) => <li key={line}><Named>{line}</Named></li>)}</ul>
          </div>
        )}
      </div>
      {listens && !failed && <Heard heard={heard} />}
      <Confirm open={stopping} title={p.offTitle} note={p.offNote} yes={p.offYes} onClose={() => setStopping(false)}
        onYes={() => change(async () => { await ask({ set: "off" }); setAgain(null); page.current?.scrollTo({ top: 0 }); })} />
    </div>
  );
}

function Steps({ version, url, onCopy }: { version: Version; url: string; onCopy: () => void }) {
  return (
    <ol className="ask-steps pay-steps">
      {WAYS[version].map((step) => (
        <li key={step}>
          <b><Named>{p.steps[step][0]}</Named></b>
          <p><Named>{p.steps[step][1]}</Named></p>
          {step === "copy" && <Button icon="copy" onClick={onCopy}>{p.copy}</Button>}
          {step === "fields" && <Action url={url} />}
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
      <p>{get} <u>{url.replace(/^https:\/\//, "")}</u></p>
      <dl>
        <div><dt>{method}</dt><dd>POST</dd></div>
        <div><dt>{body}</dt><dd>JSON</dd></div>
        <div className="pay-field"><dt>shop</dt><dd><i>{shop}</i></dd></div>
        <div className="pay-field"><dt>sum</dt><dd><i>{sum}</i></dd></div>
      </dl>
    </div>
  );
}

/** Whether the phone has got through, always in sight under the steps. */
function Heard({ heard }: { heard: PayLink["heard"] }) {
  const [title, note] = heard === "trial" ? [p.works, p.worksNote] : heard === "bare" ? [p.bare, p.bareNote] : [p.waiting, p.waitingNote];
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
function Works({ link, came, tells, onTell, onCopy, onAgain, onStop }: {
  link: PayLink; came: readonly Expense[]; tells: boolean; onTell: (on: boolean) => void; onCopy: () => void; onAgain: () => void; onStop: () => void;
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
          {came.length === 0 && <Row left={<span className="tile"><Icon name="check" /></span>} title={dayAndTime(link.paidAt)} />}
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
