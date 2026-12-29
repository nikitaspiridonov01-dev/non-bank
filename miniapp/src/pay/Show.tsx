// Where to tap over there, shown and not only said: a piece of an iPhone, and
// the paw of the user's own cat that goes through a step in it tap by tap,
// again and again. What is to be found is written as it is there (`p.there`),
// and all the rest are grey lines: nothing else asks to be read.
//
// Only one of them plays at a time, the one that is looked at. The others
// stand still and show where to begin.

import { pixelCat } from "@nonbank/core";
import { type ReactNode, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { between } from "../ui/idle.ts";
import { type PayWords, p } from "./words.ts";
import "./show.css";

type Step = keyof PayWords["steps"];

interface Scene {
  /** How many taps there are to it. */
  taps: number;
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
    <rect width="24" height="24" rx="5.5" fill="#fff" /><circle cx="12" cy="12" r="9.4" fill="#1d8bf8" />
    <path fill="#fff" d="M6.5 17.5l4.2-6.8 2.6 2.6z" /><path fill="#ff4a3d" d="M17.5 6.5l-6.8 4.2 2.6 2.6z" />
  </svg>
);
const Toggle = ({ on, tap }: { on: boolean; tap?: number }) => <i className="show-toggle" data-on={on} data-tap={tap} />;

/** A page of theirs, there while as many taps are done as `from` to `to` says. It comes from the side over the one before it; "below": as a sheet; "under": at once, behind a sheet that goes; "far": another app opens. */
const Page = ({ at, from = 0, to = Infinity, comes, children }: { at: number; from?: number; to?: number; comes?: "below" | "under" | "far"; children: ReactNode }) => (
  <div className="show-page" data-comes={comes} data-is={at < from ? "next" : at > to ? "past" : undefined}>{children}</div>
);

/** All the shortcuts there are. `ours`: one of them is, with the number of the tap on its dots, or just added. */
const Library = ({ ours, plus }: { ours?: number | "new" | undefined; plus?: number }) => (
  <>
    <div className="show-title"><Line long={11} />{plus !== undefined && <i className="show-round" data-tap={plus}><Icon name="plus" /></i>}</div>
    <div className="show-tiles">
      {ours !== undefined && <div className="show-tile" data-new={ours === "new" || undefined}><Compass /><i className="show-dots" data-tap={ours}><Icon name="more" /></i><span>Non Bank</span></div>}
      {[7, 5, 8, 6].slice(ours === undefined ? 0 : 1).map((long) => <div key={long} className="show-tile"><i className="show-app" /><i className="show-dots" /><Line long={long} /></div>)}
    </div>
  </>
);

/** Over a shortcut that is open: the way back, and what it is called. */
const Head = () => (
  <div className="show-head"><i className="show-round"><Icon name="back" /></i><Compass /><span>Non Bank</span><i className="show-round"><Icon name="down" /></i></div>
);

/** A block of a shortcut: what it does, in a sentence, with what can be changed in it in blue. `open`: what else there is to it is unfolded under it; `off`: what is said over it while it is switched off, or nothing of the kind. */
const Block = ({ sign, open = false, off, more, children }: { sign: keyof typeof SIGNS; open?: boolean; off?: ReactNode; more?: ReactNode; children: ReactNode }) => (
  <div className="show-block" data-sign={sign} data-off={Boolean(off) || undefined} data-open={open || undefined}>
    {sign === "card" && <div className="show-off"><div><Sign name="later" />{off}</div></div>}
    <div className="show-says"><i className="show-sign"><Sign name={sign} /></i>{children}<i className="show-gone"><Icon name="close" /></i></div>
    {more && <div className="show-more">{more}</div>}
  </div>
);
const Arrow = ({ tap }: { tap?: number }) => <i className="show-arrow" data-tap={tap}><Icon name="next" /></i>;

/** The block that starts the shortcut: a card held to a terminal. */
const Trigger = ({ off = false, open = false, arrow, toggle }: { off?: boolean; open?: boolean; arrow?: number; toggle?: number }) => (
  <Block sign="card" off={off && <Word is={p.there.off} long={13} />} open={open} more={toggle !== undefined && (
    <>
      <div><Line long={7} /><Line long={9} /></div>
      <div><Line long={6} /><Line long={8} /></div>
      <div><Word is={p.there.on} /><Toggle on={!off} tap={toggle} /></div>
      <div className="show-notify"><Word is={p.there.notify} long={7} /><Toggle on={false} /></div>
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

/** The iPhone asks whether the shortcut may: never, this time, or always, and that is the lowest. */
const Ask = ({ shown, tap }: { shown: boolean; tap: number }) => (
  <div className="show-ask" data-shown={shown || undefined}>
    <div>
      <Line long={17} /><Line long={11} />
      <i><Line long={7} /></i><i className="show-yes"><Line long={9} /></i><i className="show-yes" data-tap={tap}>{p.there.always}</i>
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

const run: Scene = {
  taps: 2, end: "bottom", tall: 22,
  Screen: ({ at, me }) => (
    <>
      <Page at={at} to={99}><div className="show-blocks" data-foot><Rest /></div><Panel play={0} /><Ask shown={at === 1} tap={1} /></Page>
      <Page at={at} from={2} comes="far"><Ours me={me} /></Page>
    </>
  ),
};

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
    taps: 4, end: "top", tall: 27,
    Screen: ({ at }) => (
      <>
        <Page at={at} to={0}><Library ours={0} /></Page>
        <Page at={at} from={1}>
          <Head />
          <div className="show-blocks"><Trigger off={at < 3} open={at > 1} arrow={1} toggle={2} /><Rest /></div>
          <Ask shown={at === 3} tap={3} />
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
  join: run,
  run,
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
          <Block sign="get" open={at > 0} more={(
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

/** Stops the one that plays. */
let stop: (() => void) | null = null;

/** Whether there is a picture of what to tap at this step. */
export const isShown = (step: Step): boolean => step in SCENES;

export const Show = memo(function Show({ step, me }: { step: Step; me: string }) {
  const { taps, end, tall, Screen } = SCENES[step]!;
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

  useEffect(() => between(() => { setDrawn(true); return false; }), []);

  /** Where a tap goes, from the corner of the picture, in its own dots: a screen that is just coming may be drawn smaller for a moment. */
  const place = (tap: number): string | null => {
    const mark = root.current!.querySelector<HTMLElement>(`[data-tap="${tap}"]`);
    const own = root.current!.getBoundingClientRect();
    if (!mark || own.width === 0) return null;
    const it = mark.getBoundingClientRect();
    const dot = own.width / root.current!.offsetWidth;
    const x = it.width * 10 > own.width * WIDE_TAP ? it.right - own.width * 0.13 : it.left + it.width / 2;
    const y = it.top + it.height * ("low" in mark.dataset ? 0.75 : 0.5);
    return `translate(${Math.round((x - own.left) / dot)}px, ${Math.round((y - own.top) / dot)}px)`;
  };
  const put = (where: string | null) => { if (where) hand.current!.style.transform = where; };

  // As large as its place is, and the paw where it begins.
  useLayoutEffect(() => {
    if (!drawn) return;
    const own = root.current!;
    const fit = () => {
      own.style.fontSize = `${own.offsetWidth / WIDE}px`;
      put(place(0));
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
  const [still] = useState(() => () => { stop = null; play(0); });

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
    const goes = new IntersectionObserver((seen) => { if (!seen.at(-1)!.isIntersecting && stop === still) still(); }, { root: box });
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
    const wait = (ms: number) => new Promise<void>((go) => { timer = window.setTimeout(go, ms); });
    const go = (to: string, ms: number, easing = "cubic-bezier(0.45, 0, 0.2, 1)") => {
      if (!calm) over.animate({ transform: [over.style.transform, to] }, { duration: ms, easing, fill: "backwards" });
      over.style.transform = to;
    };
    const aside = (by: number, ms: number) => go(`${over.style.transform} translateY(${by}px)`, ms, "ease-out");
    const again = async () => {
      screen.current!.toggleAttribute("data-cut", true);
      await wait(CUT_MS);
      set((now) => ({ at: 0, round: now.round + 1 }));
      await wait(CUT_MS);
      screen.current!.toggleAttribute("data-cut", false);
    };
    void (async () => {
      let first = own.dataset.at === "0";
      for (;;) {
        if (!first) await again();
        for (let tap = 0; tap < taps; tap += 1) {
          // Another screen lies over this one, or the user is in the other app, doing what is shown.
          while (document.hidden || own.closest("[inert]")) await wait(500);
          if (!first) {
            const to = place(tap);
            if (to) go(to, GLIDE_MS);
            await wait(calm ? 0 : GLIDE_MS);
          }
          first = false;
          over.dataset.is = "there";
          await wait(tap === 0 ? AIM_MS * 2 : AIM_MS);
          over.dataset.is = "down";
          await wait(DOWN_MS);
          over.dataset.is = "up";
          set((now) => ({ ...now, at: tap + 1 }));
          aside(ASIDE, DOWN_MS);
          await wait(SEEN_MS);
        }
        aside(own.offsetHeight, GLIDE_MS);
        await wait(END_MS);
      }
    })();
    return () => {
      clearTimeout(timer);
      over.dataset.is = "there";
      screen.current?.toggleAttribute("data-cut", false);
      set((now) => (now.at === 0 ? now : { at: 0, round: now.round + 1 }));
    };
  }, [playing]);
  // Standing still, it shows where to begin.
  useLayoutEffect(() => { if (drawn && playing === 0) put(place(0)); }, [playing, round]);

  return (
    <div ref={root} className="show" data-end={end} data-at={at} data-plays={playing > 0 || undefined} style={{ aspectRatio: `${WIDE} / ${tall}` }} aria-hidden="true" onClick={start}>
      {drawn && (
        <>
          <div className="show-phone"><div className="show-screen"><div className="show-all" ref={screen}><Screen key={round} at={at} me={me} /></div></div></div>
          <div className="show-hand" ref={hand} data-is="there"><i className="show-ring" /><Paw me={me} /></div>
        </>
      )}
    </div>
  );
});
