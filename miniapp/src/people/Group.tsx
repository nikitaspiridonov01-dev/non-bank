// A group of friends: a flat, a trip, an office.
//
// Everyone in it sits around one fire. Under it is what the user would
// look up on the page of a friend, but for all of them, and only of what
// was shared in this group: who owes whom, and for what. A debt can be paid
// back from here, and is then paid in this group.
//
// It takes nothing away from elsewhere: what is owed in a group is in what
// the first page and the page of a friend say as well.
//
// The others see the group once they have come by its link, which goes to a
// chat from here: Join.tsx is what it opens for them.

import { type ByCurrency, type GroupRule, addSums, inCurrency } from "@nonbank/core";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Group, Split } from "../data/store.ts";
import { byValue, explain, nameOf, useApp, useStore } from "../data/view.ts";
import { day, money, plainAmount } from "../lib/format.ts";
import { fitting, standings, taken } from "../lib/groups.ts";
import { byDay } from "../lib/near.ts";
import { ALL_TIME, type Period, periodsOf, within } from "../lib/periods.ts";
import { Header, useNav } from "../nav.tsx";
import { SettleKey } from "../screens/FriendScreen.tsx";
import { useRanked } from "../screens/People.tsx";
import { SplitRow, Sums, standing } from "../screens/rows.tsx";
import { SettleSheet } from "../screens/Settle.tsx";
import { toChat } from "../screens/share.ts";
import { haptic, requestWriteAccess } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Avatar, Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, IconButton, Money, Row, Rows, Section, Sheet, Swipe, Tap, Tile } from "../ui/kit.tsx";
import { Long } from "../ui/Long.tsx";
import { hop } from "../ui/moves.ts";
import { Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { uncovered } from "../ui/splash.tsx";
import { toast } from "../ui/toast.tsx";
import { Campfire } from "./Campfire.tsx";
import { leap } from "./leap.ts";
import { When } from "./Period.tsx";
import { f } from "./words.ts";
import "../screens/friend.css";
import "../screens/split.css";
import "./group.css";

/** As many cats have a seat at the fire; the rest are a number. */
const SEATS = 6;
/** So many people are listed at once, whoever is owed or owes the most first: what they shared stands under them, and is to be in reach. */
const PEOPLE_FIRST = 6;
/** So many sums are said as they are at the top of the page. More of them are said as one, in the user's main currency. */
const SUMS_FIRST = 3;
/** More splits of before than this take a sheet as tall as the screen. */
const SHEET_FULL = 6;
const NOTHING: ByCurrency = {};
/** What the fire throws up when somebody comes to it. */
const SPARKS = ["#ff8a2b", "#ffc93f", "#fff1ae", "#e2562b"];
/** A group that isn't there any more is said to be gone after this long: whoever has left it themselves is on their way out by then. */
const GONE_MS = 700;
/** Whoever has just come into the group runs to the fire once the page itself is there, everyone stays awake for them this long, and Telegram's own question waits until ours has been read. */
const [PAGE_MS, AWAKE_MS, READ_MS] = [450, 4000, 1600];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function GroupScreen({ id, fresh }: { id: string; fresh?: number }) {
  const nav = useNav();
  const store = useStore();
  const state = useApp((s) => s);
  const { me, splits, settings, rates } = state;
  const now = state.groups.find((one) => one.id === id);
  /** The group as it was last: it stays on the screen while that slides away from a group the user has left. */
  const last = useRef(now);
  if (now) last.current = now;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    setGone(false);
    if (now) return;
    const soon = setTimeout(() => setGone(true), GONE_MS);
    return () => clearTimeout(soon);
  }, [now === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  const group = last.current;

  /** Whom the user settles with in this group; `asking`: there are several, and which of them is still to be said. */
  const [settling, setSettling] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [everyone, setEveryone] = useState(false);
  /** Splits of before are being picked, and there are so many of them that the sheet is as tall as the screen. It stays so while it goes. */
  const [bringing, setBringing] = useState(false);
  const [full, setFull] = useState(false);
  /** Which splits come into it by themselves is being said. */
  const [ruling, setRuling] = useState(false);
  const [inviting, setInviting] = useState(false);
  const ranked = useRanked();
  const shared = useMemo(() => splits.filter((split) => split.group === id), [splits, id]);
  // The stretch of time it is all seen of. There is one to choose once it goes over several months; one that has nothing in it any more is all of it again.
  const [chosen, setPeriod] = useState<Period>(ALL_TIME);
  const offered = useMemo(() => periodsOf(shared.map(({ date }) => date), Date.now() / 1000), [shared]);
  const period = offered.length > 0 && (chosen.kind === "days" || offered.some((one) => one.id === chosen.id)) ? chosen : ALL_TIME;
  const seen = useMemo(() => (period.kind === "all" ? shared : shared.filter(({ date }) => within(period, date))), [shared, period]);
  const days = useMemo(() => byDay(seen, ({ date }) => date), [seen]);
  /** What stands under the row of those stretches. A shorter stretch makes it shorter: it keeps the room it has on the screen, or the row would move under the finger that chose. */
  const under = useRef<HTMLDivElement>(null);
  const choose = (next: Period) => {
    const [block, box] = [under.current, under.current?.closest(".scroll")];
    if (block && box) block.style.minHeight = next.kind === "all" ? "" : `${Math.max(0, Math.round(box.getBoundingClientRect().bottom - block.getBoundingClientRect().top))}px`;
    setPeriod(next);
  };
  /** What the people of the group have shared among themselves before, or without saying that it is of this group. */
  const people = group?.people;
  const free = useMemo(() => (people ? fitting(splits, { people }, me.id) : []), [splits, people, me.id]);

  if (!group || gone) {
    return (
      <div className="layer">
        <Header />
        {gone && <Empty picture={<Cat id="p-gone" size={80} asleep />} title={f.groupGone} note={f.groupGoneNote} />}
      </div>
    );
  }
  const bring = () => { setFull(free.length > SHEET_FULL); setBringing(true); };
  const invite = async () => {
    setInviting(true);
    try {
      toChat(store, await store.inviteToGroup(id), f.groupInviteText(group.name));
    } catch (error) {
      toast(explain(error));
    } finally {
      setInviting(false);
    }
  };
  const welcome = async () => {
    toast(f.joined(fresh ?? 0));
    if (store.state.me.canWrite) return;
    // The bot can tell about changes only if it is allowed to write.
    await wait(READ_MS);
    await store.setCanWrite(await requestWriteAccess()).catch(() => {});
  };
  const name = (person: string) => nameOf(state, person);
  const worth = (sums: ByCurrency) => Math.abs(inCurrency(sums, settings.currency, rates).amount);
  // Whoever has something open here comes first, the largest first, also when they are no longer in the group: a debt doesn't leave with them.
  const open = [...(standings(state).get(id) ?? [])].sort(([, a], [, b]) => worth(b) - worth(a));
  const square = ranked.filter((person) => group.people.includes(person) && !open.some(([other]) => other === person));
  const all = [...open, ...square.map((person): [string, ByCurrency] => [person, NOTHING])];
  // One row that says "1 more" would take the place of that one.
  const listed = everyone || all.length <= PEOPLE_FIRST + 1 ? all : all.slice(0, PEOPLE_FIRST);
  const rest = all.length - listed.length;
  // The rule it has, in a word or two, by the heading of what it has taken. Somebody alone in a group shares nothing: there is no rule to say.
  const [first, ...others] = group.people;
  const pair = first !== undefined && others.length === 0;
  const rule = first === undefined ? null : group.rule === "marked" ? f.ruleShort.marked : pair ? f.ruleShort.pair(name(first)) : f.ruleShort[group.rule];
  const about = (person: string, sums: ByCurrency) =>
    [standing(sums), !group.people.includes(person) ? f.groupLeft : group.joined.length > 0 && !group.joined.includes(person) ? t.flow.people.notHere : ""].filter(Boolean).join(" · ");

  // What it all came to, and the user's part of it: in the currency it was in, or in their own when there are several.
  const spent = seen.filter((split) => split.kind === "expense" && split.date <= Date.now() / 1000);
  const total = spent.reduce<ByCurrency>((sums, { currency, total }) => addSums(sums, { [currency]: total }), {});
  const own = spent.reduce<ByCurrency>((sums, { currency, members }) => addSums(sums, { [currency]: members.find((member) => member.id === me.id)?.owed ?? 0 }), {});
  const only = Object.keys(total).length === 1 ? Object.keys(total)[0]! : settings.currency;
  const [cost, mine] = [inCurrency(total, only, rates), inCurrency(own, only, rates)];

  return (
    <div className="layer">
      <div className="scroll">
        <div className="hero friend camp">
          <Sky />
          <Header plain title={group.name}>
            <IconButton icon="edit" label={f.groupEdit(group.name)} onClick={() => nav.open({ name: "groupEdit", id })} />
          </Header>
          <div className="group-scene">
            <Head open={open.map(([, sums]) => sums)} />
            <Fireside people={[me.id, ...ranked.filter((person) => group.people.includes(person))]} awake={open.map(([person]) => person)} name={name} onArrived={fresh === undefined ? undefined : () => void welcome()} />
          </div>
          <span className="hero-ground" />
        </div>
        <div className="split-page">
          <div className="friend-actions">
            <Tap className="pixel-key main" onClick={() => nav.open({ name: "compose", people: group.people, group: id, flow: true })}>
              <span className="pixel-key-face"><Icon name="plus" size={20} />{t.compose.new}</span>
            </Tap>
            {open[0] && <SettleKey quiet onClick={() => (open.length === 1 ? setSettling(open[0]![0]) : setAsking(true))} />}
          </div>
          {/* Until somebody has come, that is what the group is waiting for. After that the way to invite more is by the heading of who is in it. */}
          {group.joined.length === 0 && (
            <div className="send-card">
              <p>{f.groupAlone}</p>
              <Button kind="quiet" icon="send" busy={inviting} onClick={() => void invite()}>{f.groupInvite}</Button>
            </div>
          )}
          {all.length > 0 && (
            <Section title={f.groupPeople} action={group.joined.length > 0 && <Tap className="link group-invite" disabled={inviting} onClick={() => void invite()}><Icon name="send" size={17} />{f.groupInvite}</Tap>}>
              <div className="list">
                {/* The user is one of them, and comes first, as at the fire. What is open between them and each of the others stands at those. */}
                <Row className="group-me" left={<Avatar id={me.id} />} title={name(me.id)} />
                {listed.map(([person, sums]) => {
                  const row = (
                    <Row key={person} left={<Avatar id={person} />} title={name(person)} note={about(person, sums)} right={sums === NOTHING ? undefined : <Sums sums={sums} />}
                      onClick={() => nav.open({ name: "friend", id: person })} />
                  );
                  return sums === NOTHING ? row : <Swipe key={person} label={t.friend.settle} icon="check" onSwipe={() => setSettling(person)}>{row}</Swipe>;
                })}
                {rest > 0 && (
                  <Row className="all-friends" left={<span className="tile all-friends-tile"><Icon name="people" /></span>} title={f.groupRest(rest)}
                    note={t.home.restOfFriends(Math.max(open.length - listed.length, 0), Math.min(rest, square.length))} right={<Icon name="down" size={18} />} onClick={() => setEveryone(true)} />
                )}
              </div>
            </Section>
          )}
          <Section title={t.friend.together} action={rule !== null && (
            <Tap className="link group-rule" aria-label={`${f.ruleTitle}: ${rule}`} onClick={() => setRuling(true)}><Icon name="sliders" size={17} /><span>{rule}</span></Tap>
          )}>
            {shared.length === 0 ? (
              <Empty picture={<Pic emoji="🧾" size={56} />} title={f.groupNone} note={f.groupNoneNote}>
                {free.length > 0 && <Button kind="quiet" icon="plus" onClick={bring}>{f.groupBringSome(free.length)}</Button>}
              </Empty>
            ) : (
              <>
                {offered.length > 0 && <When period={period} offered={offered} onChoose={choose} />}
                <div ref={under}>
                {cost.amount > 0 && (
                  <div className="group-spent">
                    <p>{offered.length > 0 ? f.groupSpent.net : f.groupSpent.about}{cost.missing.length > 0 && ` · ${t.notCounted(cost.missing.join(", "))}`}</p>
                    <span>{f.groupSpent.all}<b><Money amount={cost.amount} currency={only} /></b></span>
                    <span>{f.groupSpent.mine}<b><Money amount={mine.amount} currency={only} /></b></span>
                  </div>
                )}
                {seen.length === 0 && <p className="home-none">{f.periodNone}</p>}
                <Long groups={days} head={({ date }) => day(date)}>
                  {(split: Split) => <SplitRow split={split} onClick={() => nav.open({ name: "split", id: split.id })} />}
                </Long>
                {/* Where the list ends is where what came before it begins: of a stretch of it, that is somewhere else. */}
                {free.length > 0 && period.kind === "all" && <Tap className="link group-bring" onClick={bring}><Icon name="plus" size={18} />{f.groupBring(free.length)}</Tap>}
                </div>
              </>
            )}
          </Section>
        </div>
      </div>
      <Sheet open={asking} onClose={() => setAsking(false)} title={t.friend.settle}>
        <div className="list group-owing">
          {open.map(([person, sums]) => (
            <Row key={person} left={<Avatar id={person} />} title={name(person)} note={standing(sums)} right={<Sums sums={sums} />} onClick={() => { setAsking(false); setSettling(person); }} />
          ))}
        </div>
      </Sheet>
      <SettleSheet person={settling} group={group} onClose={() => setSettling(null)} />
      <Sheet open={bringing} onClose={() => setBringing(false)} title={f.groupBringTitle(group.name)} tall={full}>
        <Bring group={group} splits={free} name={name} onDone={() => setBringing(false)} />
      </Sheet>
      <Sheet open={ruling} onClose={() => setRuling(false)} title={f.ruleTitle}>
        <Rule group={group} friend={pair ? name(first) : null} onDone={() => setRuling(false)} />
      </Sheet>
    </div>
  );
}

/**
 * What the user gets back from the group, or owes in it, as the page of a
 * friend says it of one. What some owe the user and the user owes others
 * is one sum: that is what they are out of pocket by. Only where that is
 * nothing, though nobody is even yet, each of the two is said. A trip
 * through several countries leaves debts in the money of each: up to three
 * are said as they are, and more come to one sum at today's rates, as on
 * the first page. The list of the people has every one of them.
 */
function Head({ open }: { open: readonly ByCurrency[] }) {
  const state = useApp((s) => s);
  const add = (all: readonly ByCurrency[]) => byValue(all.reduce(addSums, {}), state);
  const side = (sign: number) => add(open.map((sums) => Object.fromEntries(Object.entries(sums).filter(([, amount]) => amount * sign > 0))));
  const each = add(open);
  const { currency: main } = state.settings;
  const one = each.length > SUMS_FIRST ? inCurrency(Object.fromEntries(each), main, state.rates) : null;
  const net: typeof each = one && one.amount !== 0 ? [[main, one.amount]] : each;
  const [back, owe] = net.length > 0 ? [net.filter(([, amount]) => amount > 0), net.filter(([, amount]) => amount < 0)] : [side(1), side(-1)];
  const ways = [{ title: t.home.getBack, sums: back }, { title: t.home.owe, sums: owe }].filter((way) => way.sums.length > 0)
    .sort((a, b) => net.indexOf(a.sums[0]!) - net.indexOf(b.sums[0]!));
  const sums = ways.flatMap((way) => way.sums);
  const longest = Math.max(0, ...sums.map(([currency, amount]) => money(Math.abs(amount), currency).length));
  const set = sums.length > 2 ? "friend-head smaller" : sums.length === 2 || longest > 14 ? "friend-head small" : "friend-head";
  return (
    <div className={set}>
      {ways.length === 0 && <p>{t.home.square}</p>}
      {ways.map(({ title, sums }) => (
        <Fragment key={title}>
          <p>{title}</p>
          {sums.map(([currency, amount], i) => <b key={currency}>{i > 0 && <><i>{t.friend.and}</i>{" "}</>}<Money amount={Math.abs(amount)} currency={currency} /></b>)}
        </Fragment>
      ))}
      {net !== each && one!.missing.length > 0 && <p className="group-missing">{t.notCounted(one!.missing.join(", "))}</p>}
    </div>
  );
}

/**
 * Everyone of the group at the fire, the user next to it. Who is even with
 * the user is asleep; the others are awake, and so is the user while there
 * is anything to settle. A cat that is tapped jumps. With `onArrived` the
 * user has only now come into the group: their cat leaps to its place over
 * whoever sits there, the fire throws sparks, and everyone is awake for it.
 */
function Fireside({ people, awake, name, onArrived }: { people: readonly string[]; awake: readonly string[]; name: (id: string) => string; onArrived?: () => void }) {
  const [me, ...others] = people as [string, ...string[]];
  const place = useRef<HTMLDivElement>(null);
  const [greeting, setGreeting] = useState(onArrived !== undefined);
  useLayoutEffect(() => {
    if (!onArrived) return;
    const around = place.current!;
    const [mine, fire] = [".group-mate.me", ".campfire"].map((each) => around.querySelector<HTMLElement>(each)!) as [HTMLElement, HTMLElement];
    let gone = false;
    const come = async () => {
      mine.style.visibility = "hidden";
      // Not under the picture the app opens with, nor while the page is still sliding in.
      await uncovered();
      await wait(PAGE_MS);
      mine.style.visibility = "";
      if (gone) return;
      // From beyond the edge of the screen, however far that is.
      await leap(mine, mine.getBoundingClientRect().right - around.getBoundingClientRect().left + 24);
      if (gone) return;
      haptic.success();
      const box = fire.getBoundingClientRect();
      burst(box.left + box.width / 2, box.top + box.height / 2, SPARKS, 36);
      around.querySelectorAll(".group-mate:not(.me) > span").forEach((cat, i) => setTimeout(hop, i * 90, cat, 14, 320));
      onArrived();
      await wait(AWAKE_MS);
      if (!gone) setGreeting(false);
    };
    void come();
    return () => { gone = true; };
    // Once, as they come.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = people.length > SEATS ? others.slice(0, SEATS - 2) : others;
  const half = Math.floor(shown.length / 2);
  const seat = (id: string, right: boolean) => (
    <Mate key={id} id={id} name={name(id)} side={id === me ? "me" : right ? "right" : ""} asleep={!greeting && (id === me ? awake.length === 0 : !awake.includes(id))} />
  );
  return (
    <div ref={place} className={people.length > 4 ? "group-fireside many" : "group-fireside"}>
      {shown.slice(0, half).map((id) => seat(id, false))}
      {seat(me, false)}
      <Campfire />
      {shown.slice(half).map((id) => seat(id, true))}
      {shown.length < others.length && <b className="group-more">+{others.length - shown.length}</b>}
    </div>
  );
}

function Mate({ id, name, side, asleep }: { id: string; name: string; side: "me" | "right" | ""; asleep: boolean }) {
  const cat = useRef<HTMLSpanElement>(null);
  return (
    <button type="button" className={`group-mate ${side}`} aria-label={name} onClick={() => { haptic.tap(); hop(cat.current, 18, 380); }}>
      <span ref={cat}><Cat id={id} size={60} asleep={asleep} /></span>
    </button>
  );
}

/**
 * Which splits come into the group by themselves: its rule, one of three.
 * Between the user and one `friend` the two that take anything are one,
 * and it is offered once. What the rule that is picked brings with it at
 * once, of the splits there are, stands on the button that saves it.
 */
function Rule({ group, friend, onDone }: { group: Group; friend: string | null; onDone: () => void }) {
  const store = useStore();
  const { splits, groups, me } = useApp((s) => s);
  // As it was when the sheet was opened: once it is saved, the sheet goes with what it said.
  const [before] = useState(group.rule);
  const [picked, setPicked] = useState(before);
  const [busy, setBusy] = useState(false);
  const offered: readonly GroupRule[] = friend === null ? ["marked", "exact", "inside"] : ["marked", before === "inside" ? "inside" : "exact"];
  const coming = useMemo(() => (picked === before ? 0 : taken(splits, groups, group, picked, me.id).length), [splits, groups, group, picked, before, me.id]);
  const save = async () => {
    if (picked === before) return onDone();
    setBusy(true);
    try {
      await store.changeGroup(group.id, { rule: picked });
      haptic.success();
      toast(coming > 0 ? f.groupBrought(coming) : f.ruleSaved);
      onDone();
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };
  return (
    <>
      <div className="list group-rules" role="radiogroup" aria-label={f.ruleTitle}>
        {offered.map((rule) => {
          const on = rule === picked;
          const { name, note } = friend !== null && rule !== "marked" ? { name: f.rulePair.name(friend), note: f.rulePair.note(friend) } : f.rules[rule];
          return (
            <Tap key={rule} className={on ? "row on" : "row"} role="radio" aria-checked={on} data-rule={rule} feel={on ? null : "select"} whileTap={{ scale: 0.985 }} onClick={() => setPicked(rule)}>
              <span className="row-text"><span className="row-title">{name}</span><span className="row-note">{note}</span></span>
              <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
            </Tap>
          );
        })}
      </div>
      <p className="leave-note">{f.ruleNote}</p>
      <Button busy={busy} onClick={() => void save()}>{picked === before ? t.done : f.ruleSave(coming)}</Button>
    </>
  );
}

/** Splits of before to put into the group: all of them, unless some are left out. */
function Bring({ group, splits, name, onDone }: { group: Group; splits: readonly Split[]; name: (id: string) => string; onDone: () => void }) {
  const store = useStore();
  const me = useApp((s) => s.me.id);
  // As they were when the sheet was opened: once they are in the group they are no longer among those that could be.
  const [offered] = useState(splits);
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const picked = offered.filter(({ id }) => !out.has(id));
  const toggle = (id: string) => setOut((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const bring = async () => {
    setBusy(true);
    try {
      await store.bringIntoGroup(group.id, picked.map(({ id }) => id));
      haptic.success();
      toast(f.groupBrought(picked.length));
      onDone();
    } catch (error) {
      haptic.error();
      toast(explain(error));
      setBusy(false);
    }
  };
  return (
    <>
      <p className="leave-note">{f.groupBringNote}</p>
      <Rows items={offered} tall={64} className="group-offered">
        {(split) => {
          const on = !out.has(split.id);
          const with_ = split.members.filter((member) => member.id !== me).map((member) => name(member.id));
          return (
            <Tap key={split.id} className={on ? "row on" : "row"} role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} onClick={() => toggle(split.id)}>
              <Tile emoji={split.emoji} />
              <span className="row-text">
                <span className="row-title">{split.kind === "payback" ? t.split.payback : split.title || t.compose.new}</span>
                {/* Under its name, where there is room for all of it: a sum of its own on the right left little of the name. */}
                <span className="row-note"><b data-copy={plainAmount(split.total, split.currency)}>{money(split.total, split.currency)}</b> · {day(split.date)} · {with_.join(", ")}</span>
              </span>
              <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
            </Tap>
          );
        }}
      </Rows>
      <Button busy={busy} disabled={picked.length === 0} onClick={() => void bring()}>{f.groupBringYes(picked.length)}</Button>
    </>
  );
}
