// Where to tap over there, shown and not only said: a piece of an iPhone, and
// the paw of the user's own cat that goes through a step in it tap by tap,
// again and again. What is to be found is written as it is there (`p.there`),
// and all the rest are grey lines: nothing else asks to be read.
//
// Only one of them plays at a time, the one that is looked at. The others
// stand still and show where to begin; one that has just been looked at
// stays as it is until it is out of sight, or it would jump there while
// the page is being scrolled.

import { pixelCat } from "@nonbank/core";
import { type CSSProperties, type ReactNode, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { between } from "../ui/idle.ts";
import { type PayWords, p } from "./words.ts";
import "./show.css";

type Step = keyof PayWords["steps"];

interface Scene {
  /** How many taps there are to it. */
  taps: number;
  /** Those of them that are no taps: the finger stays down until what it is on answers. */
  holds?: readonly number[];
  /** The end of the iPhone that is seen. At the other one it goes softly into the page. */
  end: "top" | "bottom";
  /** How tall it is where it is `WIDE` wide. */
  tall: number;
  /** What is on the screen when `at` of the taps are done. What is tapped next bears its number, `data-tap`, counted from 0. */
  Screen: (props: { at: number; me: string }) => ReactNode;
}

/** How wide a picture is in its own measure, `em`: on most phones that makes ten dots each. */
const WIDE = 31.3;

/* ---- What an iPhone is made of ---- */

/** Something nobody has to read. */
const Line = ({ long }: { long: number }) => <i className="show-line" style={{ width: `${long}em` }} />;
/** A name as it stands there; its place, where Apple's own word for it isn't known. */
const Word = ({ is, long = 8 }: { is: string; long?: number }) => (is ? <span>{is}</span> : <Line long={long} />);

const SIGNS = {
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.7h.01",
  share: "M12 14.5v-11M8.2 7L12 3.3 15.8 7M8.5 10H5.2v10.7h13.6V10h-3.3",
  redo: "M16 5l4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3",
  voice: "M12 3.5a2.6 2.6 0 0 1 2.6 2.6v5.4a2.6 2.6 0 0 1-5.2 0V6.1A2.6 2.6 0 0 1 12 3.5zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5",
  card: "M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-14a1.5 1.5 0 0 1-1.5-1.5zM3.5 9h17M3.5 12h5c.6 2 2 3 3.5 3s2.9-1 3.5-3h5",
  coins: "M12 9c4 0 6.5-1.1 6.5-2.6S16 3.8 12 3.8 5.5 4.9 5.5 6.4 8 9 12 9zM5.5 6.4v11.2c0 1.5 2.5 2.6 6.5 2.6s6.5-1.1 6.5-2.6V6.4M5.5 12c0 1.5 2.5 2.6 6.5 2.6s6.5-1.1 6.5-2.6",
  get: "M8 9H5.5v11h13V9H16M12 3.5V14.5M8.5 11L12 14.5 15.5 11",
  later: "M20 12.5A8.5 8.5 0 1 0 12.5 20.5M12 7v5l3 2",
} as const;
const Sign = ({ name }: { name: keyof typeof SIGNS }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={SIGNS[name]} /></svg>
);
const Play = () => <svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 5.2v13.6c0 .8.8 1.2 1.5.8l11.2-6.8c.6-.4.6-1.3 0-1.7L8.5 4.4C7.8 4 7 4.4 7 5.2z" /></svg>;

/** The picture the shortcut goes by, after the app it opens things with. */
const Compass = () => (
  <svg className="show-app" viewBox="0 0 24 24">
    <rect x="0.25" y="0.25" width="23.5" height="23.5" rx="5.3" fill="#fff" stroke="#000" strokeOpacity="0.16" strokeWidth="0.5" /><circle cx="12" cy="12" r="9.4" fill="#1d8bf8" />
    <path fill="#fff" d="M6.5 17.5l4.2-6.8 2.6 2.6z" /><path fill="#ff4a3d" d="M17.5 6.5l-6.8 4.2 2.6 2.6z" />
  </svg>
);
const Toggle = ({ on, tap }: { on: boolean; tap?: number }) => <i className="show-toggle" data-on={on} data-tap={tap} />;

/** A page of theirs, there while as many taps are done as `from` to `to` says. It comes from the side over the one before it; "below": as a sheet, and what it lies over grows dark; "low": as one that leaves more of that in sight, and that is only pulled down once it has shown what was chosen in it; "under": at once, behind a sheet that goes; "over": in the place of the one before it; "far": another app opens. */
const Page = ({ at, from = 0, to = Infinity, comes, children }: { at: number; from?: number; to?: number; comes?: "below" | "low" | "under" | "over" | "far"; children: ReactNode }) => {
  const is = at < from ? "next" : at > to ? "past" : undefined;
  return (
    <>
      {(comes === "below" || comes === "low") && <i className="show-shade" data-comes={comes} data-is={is} />}
      <div className="show-page" data-comes={comes} data-is={is}>{children}</div>
    </>
  );
};

/**
 * All the shortcuts there are. What stands in the corner of each runs it:
 * nothing on it opens it. A finger held on it does, by the first row of the
 * menu that this brings. `ours`: one of them is ours, with the number of
 * the tap that is held on it, or just added; `held`: its menu is there;
 * `edit`: the number of the tap on that row.
 */
const Library = ({ ours, plus, held = false, edit }: { ours?: number | "new" | undefined; plus?: number; held?: boolean; edit?: number }) => (
  <>
    <div className="show-title" data-dim={held || undefined}><Line long={11} /></div>
    <div className="show-tiles" data-held={held || undefined}>
      {ours !== undefined && <div className="show-tile" data-ours data-new={ours === "new" || undefined} data-tap={ours === "new" ? undefined : ours} data-low><Compass /><i className="show-runs"><Play /></i><span>Non Bank</span></div>}
      {[7, 5, 8, 6].slice(ours === undefined ? 0 : 1).map((long) => <div key={long} className="show-tile"><i className="show-app" /><i className="show-runs"><Play /></i><Line long={long} /></div>)}
    </div>
    {/* What begins a new one floats over them, in the middle of the lower edge: a piece of the iPhone that ends above it has it where it ends. */}
    {plus !== undefined && <i className="show-new" data-tap={plus}><Icon name="plus" /></i>}
    {edit !== undefined && (
      <div className="show-held" data-shown={held || undefined}>
        <div data-tap={edit}><Icon name="more" /><span>{p.there.edit}</span></div>
        {[9, 8, 6, 7].map((long) => <div key={long}><i className="show-app" /><Line long={long} /></div>)}
      </div>
    )}
  </>
);

/** Over a shortcut that is open: the way back, and what it is called. */
const Head = () => (
  <div className="show-head"><i className="show-round"><Icon name="back" /></i><Compass /><span>Non Bank</span><i className="show-round"><Icon name="down" /></i></div>
);

/** A block of a shortcut: what it does, in a sentence, with what can be changed in it in blue. `more`: what else there is to it, in rows, as many of which are unfolded under it as `rows` says; `off`: what is said over it while it is switched off, or nothing of the kind. */
const Block = ({ sign, rows = 0, off, more, children }: { sign: keyof typeof SIGNS; rows?: number; off?: ReactNode; more?: ReactNode; children: ReactNode }) => (
  <div className="show-block" data-sign={sign} data-off={Boolean(off) || undefined} data-open={rows > 0 || undefined} style={{ "--rows": rows } as CSSProperties}>
    {sign === "card" && <div className="show-off"><div><Sign name="later" />{off}</div></div>}
    <div className="show-says"><i className="show-sign"><Sign name={sign} /></i>{children}<i className="show-gone"><Icon name="close" /></i></div>
    {more && <div className="show-more">{more}</div>}
  </div>
);
const Arrow = ({ tap }: { tap?: number }) => <i className="show-arrow" data-tap={tap}><Icon name="next" /></i>;

/** The block that starts the shortcut: a card held to a terminal. */
const Trigger = ({ off = false, open = false, arrow, toggle }: { off?: boolean; open?: boolean; arrow?: number; toggle?: number }) => (
  <Block sign="card" off={off && <Word is={p.there.off} long={13} />} rows={!open ? 0 : off ? 3 : 4} more={toggle !== undefined && (
    <>
      <div><Line long={7} /><Line long={9} /></div>
      <div><Line long={6} /><Line long={8} /></div>
      <div><Word is={p.there.on} /><Toggle on={!off} tap={toggle} /></div>
      <div><Word is={p.there.notify} long={7} /><Toggle on={false} /></div>
    </>
  )}>
    <Word is={p.there.before} long={9} /> <u>{p.there.card}</u> <Word is={p.there.after} long={6} /> <Arrow tap={arrow} />
  </Block>
);

/** Two more blocks, for what stands around: nobody has to know them. */
const Rest = () => (
  <>
    <Block sign="coins"><Line long={6} /> <u className="show-blank" /></Block>
    <Block sign="get"><Line long={12} /> <u className="show-blank" /></Block>
  </>
);

/** What a shortcut is worked with, always at the bottom. */
const Panel = ({ find, info, play }: { find?: number; info?: number; play?: number }) => (
  <div className="show-panel">
    <div className="show-find"><Icon name="search" /><i data-tap={find}><Line long={6} /></i><Sign name="voice" /></div>
    <div className="show-tools"><Icon name="undo" /><Sign name="redo" /><i data-tap={info}><Sign name="info" /></i><Sign name="share" /><i data-tap={play}><Play /></i></div>
  </div>
);

/**
 * The iPhone asks whether the shortcut may. Since iOS 27: no or yes, side by
 * side. Before that, `stacked`: never, this time, or always, and that is the
 * lowest. `long`: how much it says, which the second of two questions does
 * less of.
 */
const Ask = ({ shown, tap, stacked = false, long = 17 }: { shown: boolean; tap: number; stacked?: boolean; long?: number }) => (
  <div className="show-ask" data-shown={shown || undefined}>
    <div>
      <Line long={long} /><Line long={long - 6} />
      {stacked
        ? <><i><Line long={7} /></i><i className="show-yes"><Line long={9} /></i><i className="show-yes" data-tap={tap}>{p.there.always}</i></>
        : <span><i><Line long={6} /></i><i className="show-yes" data-tap={tap}>{p.there.allow}</i></span>}
    </div>
  </div>
);

/** A list of theirs in which one row is the one, with a sign of its own. */
const List = ({ sign, name, tap, above, below }: { sign?: keyof typeof SIGNS; name: string; tap: number; above: readonly number[]; below: readonly number[] }) => (
  <div className="show-list">
    {above.map((long) => <div key={long}>{sign && <i className="show-app" />}<Line long={long} /></div>)}
    <div data-tap={tap}>{sign && <i className="show-app" data-sign={sign}><Sign name={sign} /></i>}<Word is={name} long={12} /><Icon name="next" /></div>
    {below.map((long) => <div key={long}>{sign && <i className="show-app" />}<Line long={long} /></div>)}
  </div>
);

/** Something that is sent along: what it is called, and what is in it, or that there is nothing in it yet. `types`: its name is just being typed. */
const Field = ({ name, is, sign, tap, shown = true, types = false, late = false }: { name: string; is?: string | null; sign?: keyof typeof SIGNS | undefined; tap?: number | undefined; shown?: boolean; types?: boolean; late?: boolean }) => (
  <div className="show-field" data-shown={shown || undefined}>
    <i className="show-round" data-sign="minus"><Icon name="minus" /></i>
    <strong data-types={(shown && types) || undefined}>{name}</strong>
    <span data-late={late || undefined}>{is == null ? <em data-tap={tap}>{p.there.text}</em> : <u data-tap={tap}>{sign && <Sign name={sign} />}{is || <Line long={9} />}</u>}</span>
  </div>
);
/** The last row under them, with which there is one more. `other`: the same for something nobody needs here. */
const Add = ({ tap, other = false }: { tap?: number; other?: boolean }) => (
  <div className="show-add" data-other={other || undefined}><i className="show-round" data-sign="plus" data-tap={tap}><Icon name="plus" /></i><Word is={other ? "" : p.there.field} long={12} /></div>
);

/** The keys: two rows of them, as one drawing. */
const LETTERS = [10, 9].map((count, row) => Array.from({ length: count }, (_, i) => `M${(10 - count) * 5 + i * 10 + 1.9} ${row * 15 + 0.5}h6.2q1.4 0 1.4 1.4v9.2q0 1.4-1.4 1.4h-6.2q-1.4 0-1.4-1.4v-9.2q0-1.4 1.4-1.4z`).join("")).join("");
/** They come from below, and over them stands what can be put in instead of letters. */
const Keys = ({ shown, children }: { shown: boolean; children: ReactNode }) => (
  <div className="show-keys" data-shown={shown || undefined}>
    <div className="show-bar"><div>{children}</div><i className="show-round"><Icon name="close" /></i></div>
    <div className="show-letters"><svg viewBox="0 0 100 30"><path d={LETTERS} /></svg></div>
  </div>
);

/**
 * What the iPhone knows of a payment is put into a field: the most that is
 * to be done by hand, tap by tap. Since iOS 27 it is chosen from the whole
 * shortcut, where it stands under the first block; before that, `straight`,
 * it stands over the keys itself.
 */
const Fill = ({ at, straight = false }: { at: number; straight?: boolean }) => {
  /** As far as it is on the longer way, and the number that a tap of that has here. */
  const now = straight && at > 1 ? at + 1 : at;
  const nth = (tap: number) => (straight && tap > 1 ? tap - 1 : tap);
  const [name, sign] = straight ? [p.there.input] : [p.there.payment, "card"] as const;
  const types = now === 1 || now === 3;
  return (
    <>
      <Page at={at}>
        <Head />
        <div className="show-blocks">
          <Block sign="get" rows={4} more={(
            <>
              <div><span>{p.action.body}</span><u>JSON</u></div>
              <Field name="shop" sign={sign} is={now > 4 ? p.action.shop : now > 2 ? name : null} tap={nth(now < 3 ? 0 : 3)} />
              <Field name="sum" sign={sign} is={now > 4 ? p.action.sum : null} late />
              <Add />
            </>
          )}><span>{p.action.get}</span> <u className="show-blank" /></Block>
        </div>
        <Keys shown={types}>{straight ? <><Line long={3} /><strong data-tap={1}>{name}</strong></> : <><strong data-tap={1}>{p.there.variable}</strong><Line long={6} /></>}</Keys>
      </Page>
      {!straight && (
        <Page at={at} from={2} to={2} comes="over">
          <div className="show-head" data-asks><i className="show-round"><Icon name="back" /></i><span>{p.there.variable}</span><i className="show-round"><Icon name="close" /></i></div>
          <div className="show-blocks"><Trigger /><div className="show-given"><u data-tap={2}><Sign name="card" />{name}</u></div><Rest /></div>
        </Page>
      )}
      <Page at={now} from={4} to={4} comes="low">
        <div className="show-title">{sign && <Sign name={sign} />}<strong>{name}</strong></div>
        <div className="show-list">
          <div><Line long={11} /></div>
          <div data-tap={nth(4)}><span>{p.action.shop}</span><i className="show-tick" data-on={now > 4}><Icon name="check" /></i></div>
          <div><span>{p.action.sum}</span></div>
          <div><Line long={6} /></div>
        </div>
      </Page>
    </>
  );
};

/** Where all of it leads: back here, and the iPhone is heard. */
const Ours = ({ me }: { me: string }) => (
  <div className="show-ours">
    <Line long={16} /><Line long={20} /><Line long={13} />
    <i className="show-cat"><Cat id={me} size={50} /></i>
    <div><i><Icon name="check" /></i><span>{p.works}</span></div>
  </div>
);

/** The address over there. Whose it is stays out of a picture. */
const ADDRESS = "non-bank.app/pay/…";

/** It is run once by hand, and the iPhone asks whether it may: as many times as `asks` says, and before iOS 27, `stacked`, with three answers to each. */
const run = (asks: 1 | 2, stacked = false): Scene => ({
  taps: asks + 1, end: "bottom", tall: 22,
  Screen: ({ at, me }) => (
    <>
      <Page at={at} to={99}>
        <div className="show-blocks" data-foot><Rest /></div><Panel play={0} />
        <Ask shown={at === 1} tap={1} stacked={stacked} />
        {asks > 1 && <Ask shown={at === 2} tap={2} long={14} />}
      </Page>
      <Page at={at} from={asks + 1} comes="far"><Ours me={me} /></Page>
    </>
  ),
});

/** What there is to tap at each step. The ones that aren't here say it all in words, or have the picture of what is to be filled in. */
const SCENES: Partial<Record<Step, Scene>> = {
  ready: {
    taps: 2, end: "top", tall: 22,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={1} comes="under"><div className="show-offer"><Compass /><span>Non Bank</span><Line long={12} /><i data-tap={0}>{p.there.get}</i><Line long={18} /><Line long={14} /></div></Page>
        <Page at={at} from={2} comes="under"><Library ours={at > 1 ? "new" : undefined} /></Page>
        <Page at={at} from={1} to={1} comes="below"><div className="show-offer"><Compass /><span>Non Bank</span><Line long={16} /><i className="show-big" data-tap={1}>{p.there.add}</i></div></Page>
      </>
    ),
  },
  switch: {
    taps: 5, holds: [0], end: "top", tall: 27,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={1}><Library ours={0} held={at === 1} edit={1} /></Page>
        <Page at={at} from={2}>
          <Head />
          <div className="show-blocks"><Trigger off={at < 4} open={at > 2} arrow={2} toggle={3} /><Rest /></div>
          <Ask shown={at === 4} tap={4} />
        </Page>
      </>
    ),
  },
  locked: {
    taps: 3, end: "bottom", tall: 22,
    Screen: ({ at }) => (
      <>
        <Page at={at}><div className="show-blocks" data-foot><Rest /></div><Panel info={0} /></Page>
        <Page at={at} from={1} comes="below">
          <div className="show-title"><Line long={9} /></div>
          <List name={p.there.privacy} tap={1} above={[11, 14]} below={[9]} />
          <Page at={at} from={2}>
            <div className="show-head"><i className="show-round"><Icon name="back" /></i><span>{p.there.privacy}</span></div>
            <div className="show-list"><div><Word is={p.there.locked} long={15} /><Toggle on={at > 2} tap={2} /></div></div>
          </Page>
        </Page>
      </>
    ),
  },
  // The ready shortcut asks twice: whether it may reach the server, and whether it may open Telegram.
  join: run(2),
  launch: run(1),
  run: run(1, true),
  shortcut: {
    taps: 3, end: "top", tall: 22,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={0}><Library plus={0} /></Page>
        <Page at={at} from={1} to={1}><div className="show-title"><i className="show-round"><Icon name="back" /></i><Line long={10} /></div><List sign="later" name={p.there.automation} tap={1} above={[10]} below={[13, 8]} /></Page>
        <Page at={at} from={2} to={2}><div className="show-title"><i className="show-round"><Icon name="back" /></i><Line long={9} /></div><List sign="card" name={p.there.wallet} tap={2} above={[9, 12]} below={[7]} /></Page>
        <Page at={at} from={3}><Head /><div className="show-blocks"><Trigger /></div></Page>
      </>
    ),
  },
  fetch: {
    taps: 3, end: "bottom", tall: 22,
    Screen: ({ at }) => (
      <>
        <Page at={at}>
          <div className="show-blocks" data-foot>
            <Block sign="card"><Line long={9} /> <u className="show-blank" /></Block>
            {at > 1 && <Block sign="get"><span>{p.action.get}</span> <u className="show-address" data-tap={2}>{at > 2 ? ADDRESS : "URL"}</u></Block>}
          </div>
          <Panel find={0} />
        </Page>
        <Page at={at} from={1} to={1} comes="below">
          <div className="show-find"><Icon name="search" /><span className="show-typed">URL</span></div>
          <List sign="get" name={p.there.fetch} tap={1} above={[]} below={[12, 9, 14]} />
        </Page>
      </>
    ),
  },
  open: {
    taps: 3, end: "top", tall: 25,
    Screen: ({ at }) => (
      <Page at={at}>
        <Head />
        <div className="show-blocks">
          <Block sign="get" rows={at > 2 ? 2 : at > 0 ? 1 : 0} more={(
            <>
              <div><span>{p.action.method}</span><u data-tap={1}>{at > 2 ? "POST" : "GET"}</u></div>
              <div className="show-body" data-shown={at > 2 || undefined}><span>{p.action.body}</span><u>JSON</u></div>
            </>
          )}><span>{p.action.get}</span> <u className="show-address">{ADDRESS}</u> <Arrow tap={0} /></Block>
        </div>
        <div className="show-menu" data-shown={at === 2 || undefined}><span>GET</span><span data-tap={2}>POST</span><Line long={4} /><Line long={6} /></div>
      </Page>
    ),
  },
  names: {
    taps: 4, end: "top", tall: 28,
    Screen: ({ at }) => (
      <Page at={at}>
        <Head />
        <div className="show-blocks">
          <Block sign="get" rows={at > 3 ? 5 : at > 1 ? 4 : 3} more={(
            <>
              <Add other />
              <div><span>{p.action.body}</span><u>JSON</u></div>
              <Field name="shop" shown={at > 1} types />
              <Field name="sum" shown={at > 3} types />
              <Add tap={at < 2 ? 0 : 2} />
            </>
          )}><span>{p.action.get}</span> <u className="show-blank" /></Block>
        </div>
        <div className="show-menu" data-of={at < 2 ? 1 : 2} data-shown={at === 1 || at === 3 || undefined}><span data-tap={at < 2 ? 1 : 3}>{p.there.text}</span><Line long={6} /><Line long={5} /><Line long={7} /></div>
      </Page>
    ),
  },
  payment: { taps: 5, end: "top", tall: 28, Screen: ({ at }) => <Fill at={at} /> },
  fields: { taps: 4, end: "top", tall: 28, Screen: ({ at }) => <Fill at={at} straight /> },
  automation: {
    taps: 3, end: "bottom", tall: 22,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={0} comes="under"><Library /></Page>
        <Page at={at} from={1} comes="under"><div className="show-offer" data-foot><Line long={14} /><Line long={10} /><i data-tap={1}>{p.there.start}</i></div></Page>
        <div className="show-tabs" data-at={at > 0 || undefined}><i><i className="show-app" /><Line long={5} /></i><i data-tap={0} data-low><Sign name="later" /><span>{p.there.automation}</span></i><i><i className="show-app" /><Line long={4} /></i></div>
        <Page at={at} from={2} comes="below">
          <div className="show-title"><Line long={9} /></div>
          <List sign="card" name={p.there.wallet} tap={2} above={[10, 7]} below={[9]} />
          <Page at={at} from={3}><Cards ticked={false} now={false} /></Page>
        </Page>
      </>
    ),
  },
  cards: {
    taps: 3, end: "top", tall: 24,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={2}><Cards ticked={at > 0} now={at > 1} tick={0} run={1} next={2} /></Page>
        <Page at={at} from={3}><div className="show-title"><i className="show-round"><Icon name="back" /></i><Line long={10} /></div><div className="show-list"><div data-found><i className="show-app" data-sign="new"><Icon name="plus" /></i><Word is={p.there.make} long={13} /></div><div><i className="show-app" /><Line long={11} /></div></div></Page>
      </>
    ),
  },
};

/** Up to iOS 26 the cards are chosen when the automation is made, and that it runs without asking. */
function Cards({ ticked, now, tick, run, next }: { ticked: boolean; now: boolean; tick?: number; run?: number; next?: number }) {
  return (
    <>
      <div className="show-title"><i className="show-round"><Icon name="back" /></i><Line long={8} /><span className="show-next" data-tap={next}>{p.there.next}</span></div>
      <div className="show-list">
        {[8, 10].map((long, i) => <div key={long} data-tap={i === 0 ? tick : undefined}><i className="show-card" data-other={i > 0 || undefined} /><Line long={long} /><i className="show-tick" data-on={i > 0 || ticked}><Icon name="check" /></i></div>)}
      </div>
      <div className="show-list">
        <div><Line long={12} /></div>
        <div data-tap={run}><Word is={p.there.now} long={9} /><i className="show-tick" data-on={now}><Icon name="check" /></i></div>
      </div>
    </>
  );
}

/* ---- The paw, and how it goes ---- */

/** Seen from above: a light foot with its toes, and the leg in the cat's own fur, with dark stripes. */
const PAW = [
  "....OO.OO....",
  "..OOSSOSSOO..",
  ".OSOSSOSSOSO.",
  "OSSOSSOSSOSSO",
  "OSSSOSSSOSSSO",
  "OSSSSSSSSSSSO",
  "OSSSSSSSSSSSO",
  ".OSSSSSSSSSO.",
  ".OSFSFSFSFSO.",
  "..OFFFFFFFO..",
  "..OFFFFFFFO..",
  "..OOFFFFFOO..",
  "..OFFFFFFFO..",
  "..OFFFFFFFO..",
  ".OFFFFFFFFFO.",
  ".OOOFFFFFOOO.",
  ".OFFFFFFFFFO.",
  ".OFFFFFFFFFO.",
  ".OFFFFFFFFFO.",
  ".OOOFFFFFOOO.",
  ".OFFFFFFFFFO.",
];
/** The leg goes on as far as it takes to come from outside of the picture. */
const LEG = 100;

const Paw = memo(function Paw({ me }: { me: string }) {
  const { fur, grid } = pixelCat(me, isGrey(me));
  const pixels = grid.flat();
  const colors: Record<string, string> = { F: fur, O: pixels.find((pixel) => pixel?.part === "whisker")!.color, S: grid[6]![4]!.color };
  const path = (letter: string) => PAW.flatMap((row, y) => [...row].map((one, x) => (one === letter ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg className="show-paw" viewBox={`0 0 13 ${LEG}`} shapeRendering="crispEdges">
      {Object.entries(colors).map(([letter, color]) => <path key={letter} fill={color} d={path(letter) + (letter === "O" ? `M1 ${PAW.length}h11V${LEG}h-11z` : "")} />)}
      <path fill={fur} d={`M2 ${PAW.length}h9V${LEG}h-9z`} />
    </svg>
  );
});

/** How long the paw is on its way, takes aim, and is down; how long one can see what came of it; and how long all of it stands at the end. */
const GLIDE_MS = 620;
const AIM_MS = 280;
const DOWN_MS = 300;
/** And how long it is down where it holds on, before what it is on answers. */
const HOLD_MS = 800;
const SEEN_MS = 1200;
const END_MS = 2600;
/** One round goes, and the next one comes. */
const CUT_MS = 180;
/** So far the paw goes out of the way after a tap, for what came of it to be seen, in dots. */
const ASIDE = 46;
/** What is wider than this is tapped near its end, or the paw would lie on what is written there: in tenths of the picture's width. */
const WIDE_TAP = 3;

/** So much of the page lies under the buttons at the top, and goes softly out of sight at the bottom. */
const OVER = 80;
const UNDER = 30;

/** A place in a picture, from its corner, in dots. */
type Spot = readonly [x: number, y: number];
const shift = ([x, y]: Spot) => `translate(${x}px, ${y}px)`;

/** Stops the one that plays. */
let stop: (() => void) | null = null;

/** Whether there is a picture of what to tap at this step. */
export const isShown = (step: Step): boolean => step in SCENES;

export const Show = memo(function Show({ step, me }: { step: Step; me: string }) {
  const { taps, holds, end, tall, Screen } = SCENES[step]!;
  const root = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  /** Only its place is there at first: the page is to open without waiting for this. */
  const [drawn, setDrawn] = useState(false);
  /** How many taps are done, and of which round: each begins with everything as it was. */
  const [{ at, round }, set] = useState({ at: 0, round: 0 });
  /** It goes from its beginning each time this changes; 0: it stands still. */
  const [playing, play] = useState(0);
  const turns = useRef(0);
  /** It has played since it was as it is at first: with nothing tapped, and the paw where it begins. */
  const used = useRef(false);
  const spot = useRef<Spot>([0, 0]);
  const going = useRef<Animation | null>(null);

  useEffect(() => between(() => { setDrawn(true); return false; }), []);

  /** Where a tap goes, from the corner of the picture, in its own dots: a screen that is just coming may be drawn smaller for a moment. */
  const place = (tap: number): Spot | null => {
    const mark = root.current!.querySelector<HTMLElement>(`[data-tap="${tap}"]`);
    const own = root.current!.getBoundingClientRect();
    if (!mark || own.width === 0) return null;
    const it = mark.getBoundingClientRect();
    const dot = own.width / root.current!.offsetWidth;
    const x = it.width * 10 > own.width * WIDE_TAP ? it.right - own.width * 0.13 : it.left + it.width / 2;
    const y = it.top + it.height * ("low" in mark.dataset ? 0.75 : 0.5);
    return [Math.round((x - own.left) / dot), Math.round((y - own.top) / dot)];
  };
  /** The paw goes there: at once, or in as many ms from where it is seen now. */
  const put = (where: Spot | null, ms = 0, easing = "cubic-bezier(0.45, 0, 0.2, 1)") => {
    if (!where) return;
    const paw = hand.current!;
    const { m41, m42 } = new DOMMatrixReadOnly(ms > 0 ? getComputedStyle(paw).transform : undefined);
    going.current?.cancel();
    going.current = ms > 0 ? paw.animate({ transform: [shift([m41, m42]), shift(where)] }, { duration: ms, easing, fill: "backwards" }) : null;
    paw.style.transform = shift(where);
    spot.current = where;
  };

  // As large as its place is, and the paw where it begins.
  useLayoutEffect(() => {
    if (!drawn) return;
    const own = root.current!;
    const fit = () => {
      own.style.fontSize = `${own.offsetWidth / WIDE}px`;
      if (!used.current) put(place(0));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(own);
    return () => watch.disconnect();
  }, [drawn]);

  const start = () => {
    if (stop !== still) stop?.();
    stop = still;
    turns.current += 1;
    play(turns.current);
  };
  /** As it is, for as long as one can see it: what is on it and the paw stay where they are. */
  const [still] = useState(() => () => { stop = null; turns.current += 1; play(0); });
  /** And back at its beginning as soon as nobody sees that. */
  const rewind = () => {
    // The browser may still say that it went out of sight after the whole page has gone: then there is nothing left to rewind.
    const paw = hand.current;
    if (!used.current || !paw) return;
    used.current = false;
    paw.dataset.is = "there";
    set((now) => ({ at: 0, round: now.round + 1 }));
  };

  // The one that has come into sight last plays: whole, from under what lies over the page at the top and at the bottom. It goes on until another one does, or it is out of sight.
  useEffect(() => {
    if (!drawn) return;
    const own = root.current!;
    const box = own.closest(".scroll")!;
    // In a window too low for that, as much of it as there is place for.
    const whole = Math.min(0.95, Math.max(0.1, ((box.clientHeight - OVER - UNDER) / (own.offsetHeight || 1)) * 0.9));
    // Of those that are there from the first, the first plays.
    let first = true;
    const comes = new IntersectionObserver((seen) => {
      // It is told once, just as it gets there, and the browser's numbers are rounded: a hair less counts as well.
      if (seen.at(-1)!.intersectionRatio > whole - 0.0001 && stop !== still && !(first && stop)) start();
      first = false;
    }, { root: box, rootMargin: `-${OVER}px 0px -${UNDER}px`, threshold: whole });
    const goes = new IntersectionObserver((seen) => {
      if (seen.at(-1)!.isIntersecting) return;
      if (stop === still) still();
      rewind();
    }, { root: box });
    comes.observe(own);
    goes.observe(own);
    return () => {
      comes.disconnect();
      goes.disconnect();
      if (stop === still) stop = null;
    };
  }, [drawn]);

  useEffect(() => {
    if (playing === 0) return;
    const [own, over] = [root.current!, hand.current!];
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;
    // Once it is stopped, nobody waits any more.
    const wait = (ms: number) => new Promise<void>((go) => { timer = window.setTimeout(() => { if (turns.current === playing) go(); }, ms); });
    const go = (where: Spot | null, ms: number, easing?: string) => put(where, calm ? 0 : ms, easing);
    const aside = (by: number, ms: number) => go([spot.current[0], spot.current[1] + by], ms, "ease-out");
    const again = async () => {
      screen.current!.toggleAttribute("data-cut", true);
      await wait(CUT_MS);
      set((now) => ({ at: 0, round: now.round + 1 }));
      await wait(CUT_MS);
      screen.current!.toggleAttribute("data-cut", false);
    };
    void (async () => {
      let first = !used.current;
      used.current = true;
      for (;;) {
        if (!first) await again();
        for (let tap = 0; tap < taps; tap += 1) {
          // Another screen lies over this one, or the user is in the other app, doing what is shown.
          while (document.hidden || own.closest("[inert]")) await wait(500);
          if (!first) {
            go(place(tap), GLIDE_MS);
            await wait(calm ? 0 : GLIDE_MS);
          }
          first = false;
          over.dataset.is = "there";
          await wait(tap === 0 ? AIM_MS * 2 : AIM_MS);
          over.dataset.is = "down";
          // Which of the taps it is down for: held on, the next one is counted before the paw is up again.
          over.dataset.on = String(tap);
          // Held on, it is answered while the paw is still down, and then the paw goes further out of the way: what has come is under it.
          const held = holds?.includes(tap) ?? false;
          if (held) {
            over.toggleAttribute("data-held", true);
            await wait(HOLD_MS);
            set((now) => ({ ...now, at: tap + 1 }));
          }
          await wait(DOWN_MS);
          over.toggleAttribute("data-held", false);
          over.dataset.is = "up";
          if (!held) set((now) => ({ ...now, at: tap + 1 }));
          aside(held ? ASIDE * 3 : ASIDE, DOWN_MS);
          await wait(SEEN_MS);
        }
        aside(own.offsetHeight, GLIDE_MS);
        await wait(END_MS);
      }
    })();
    return () => {
      clearTimeout(timer);
      if (over.dataset.is === "down") over.dataset.is = "there";
      over.toggleAttribute("data-held", false);
      screen.current?.toggleAttribute("data-cut", false);
    };
  }, [playing]);
  // At its beginning, it shows where that is.
  useLayoutEffect(() => { if (drawn && !used.current) put(place(0)); }, [round]);

  return (
    <div ref={root} className="show" data-end={end} data-at={at} data-plays={playing > 0 || undefined} style={{ aspectRatio: `${WIDE} / ${tall}` }} aria-hidden="true" onClick={start}>
      {drawn && (
        <>
          <div className="show-phone"><div className="show-screen"><div className="show-all" ref={screen}><Screen key={round} at={at} me={me} /></div></div></div>
          <div className="show-reach"><div className="show-hand" ref={hand} data-is="there"><i className="show-ring" /><Paw me={me} /></div></div>
        </>
      )}
    </div>
  );
});
