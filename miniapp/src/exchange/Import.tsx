// What a chosen file holds, before it is brought in: how much there is, who
// its people are here, and every row as it will be in the list, each with a
// tick to take away. The file is of another app for splitting expenses, or
// a table an AI of the user's has made (Ask.tsx): that one has what is the
// user's alone as well, says which of the names is theirs, and may have rows
// that need mending.

import { type ByCurrency, type Expense, GENERAL, categoryOf, position } from "@nonbank/core";
import { type Foreign, type Issue, type PlannedSplit, SERVICE_NAMES, categoryFor, nameKey, planImport, planOwn } from "@nonbank/core/exchange";
import { useMemo, useRef, useState } from "react";
import { type Store, newPersonId } from "../data/store.ts";
import { byValue, explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { categoryTitle, unnamedTitle } from "../lib/categories.ts";
import { day, list, listOrCount, money, percent, plainAmount } from "../lib/format.ts";
import { type Guess, guess, pastWith, told as calledBy } from "../lib/guess.ts";
import { byDay } from "../lib/near.ts";
import { CurrencySheet } from "../screens/Currencies.tsx";
import { copyText, haptic } from "../telegram.ts";
import { Avatar } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Money, Row, Sheet, Tap, Tile } from "../ui/kit.tsx";
import { Long } from "../ui/Long.tsx";
import { shakeHead } from "../ui/moves.ts";
import { toast } from "../ui/toast.tsx";
import { mending, why } from "./ask.ts";
import { type Dated, type FileRow, already, hereOf, rowsOf } from "./known.ts";
import { ME, guessed } from "./who.ts";
import { type Kind, x } from "./words.ts";
import "./exchange.css";

/** Splits in one call: what the server takes (import_file). */
const BATCH = 40;
/** The line of the user's log that remembers who the names of earlier files were: a name as `nameKey` has it, and "me" or the id of a friend. */
const WHO_KEY = "i:who";
/** As many names as it remembers: the latest ones. */
const REMEMBERED = 150;
/** As long as the server takes a friend's name. */
const MAX_NAME = 35;
/** Rows that need mending which are named one by one; the rest are counted. */
const NAMED = 3;

/** The picture a file gives an entry, where it is one: Settle Up and Cospend file under emoji. */
const picture = (emoji: string): string | null => (emoji.length <= 16 && /^[^\p{L}\p{N}\s]+$/u.test(emoji) ? emoji : null);

/** "May 1 – Jul 3, 2026". */
const period = (from: number, to: number) => new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short", year: "numeric" }).formatRange(from * 1000, to * 1000);

/** Brings the splits in: the friends who are new first, then the splits, forty at a time. */
async function bring(
  store: Store, friends: readonly { id: string; name: string }[], splits: readonly PlannedSplit[], progress: (part: number) => void,
): Promise<{ added: number; known: number; unseen: number }> {
  const { api } = store.desk;
  for (const { id, name } of friends) await api("person_save", { name: name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) || "?", as: id });
  const sum = { added: 0, known: 0, unseen: 0 };
  for (let at = 0; at < splits.length; at += BATCH) {
    const { added, known, unseen } = await api("import_file", { splits: splits.slice(at, at + BATCH) });
    sum.added += added;
    sum.known += known;
    sum.unseen += unseen;
    progress(Math.min(1, (at + BATCH) / splits.length));
  }
  return sum;
}

export function ForeignSheet({ foreign, onClose }: { foreign: Foreign | null; onClose: () => void }) {
  // What it held stays while it goes away.
  const last = useRef(foreign);
  if (foreign) last.current = foreign;
  const [busy, setBusy] = useState(false);
  const service = last.current?.service;
  return (
    <Sheet open={foreign !== null} onClose={() => { if (!busy) onClose(); }} held={busy} title={service === "ours" ? x.made : service && x.from(SERVICE_NAMES[service])}>
      {last.current && <Preview foreign={last.current} onBusy={setBusy} onClose={onClose} />}
    </Sheet>
  );
}

function Preview({ foreign, onBusy, onClose }: { foreign: Foreign; onBusy: (busy: boolean) => void; onClose: () => void }) {
  const store = useStore();
  const state = useApp((s) => s);
  const { me: self, people, categories, settings } = state;
  const { own = [], issues = [] } = foreign;
  const said = useMemo(() => store.desk.log.get<Record<string, string>>(WHO_KEY) ?? {}, [store]);
  const first = useMemo(() => guessed(foreign, people, self.name, said), [foreign]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cat shown next to a new friend is the one that stays theirs.
  const fresh = useMemo(() => foreign.people.map(() => newPersonId()), [foreign]);
  const [me, setMe] = useState(first.me);
  // What was said of each name. It is kept for the name the user calls theirs as well: calling another one theirs brings it back.
  const [told, setTold] = useState(first.who);
  /** Who each name is, as it counts: nobody for the user's own, and one friend for one name, the first that is said to be them. Several names may be the user. */
  const who = useMemo(() => {
    const seen = new Set<string>();
    return told.map((id, index) => {
      if (index === me || id === null || seen.has(id)) return null;
      if (id !== ME) seen.add(id);
      return id;
    });
  }, [told, me]);
  const [currency, setCurrency] = useState(settings.currency);
  const [asking, setAsking] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  /** The ticks the user has given and taken away. */
  const [picked, setPicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [progress, setProgress] = useState<number | null>(null);
  const chips = useRef<HTMLDivElement>(null);
  const busy = progress !== null;

  /** What a name says where the file is silent: what the user filed before, and the words everyone uses. The file is gone over again whenever something is said of it: a name is asked about once. */
  const byName = useMemo(() => {
    const past = pastWith(state.expenses, state.splits, categories);
    const asked = new Map<string, Guess | null>();
    return (title: string) => {
      if (!asked.has(title)) asked.set(title, calledBy(title, past) ?? guess(title));
      return asked.get(title)!;
    };
  }, [foreign]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => {
    /** A category of the user's own by its name, or what the other app's is here. "Other" says as little as nothing. */
    const filed = (theirs: string) => {
      const named = categories.find((category) => [categoryTitle(category), category.title].some((title) => nameKey(title) === nameKey(theirs)));
      return named && named.id !== GENERAL ? named.id : categoryFor(theirs);
    };
    const kindOf = ({ title, category: theirs, emoji = "" }: { title: string; category: string; emoji?: string }) => {
      // What it was filed under there says the category; what it is called says the picture, where the two agree: a flight is transport, with a plane.
      const there = filed(theirs);
      const named = there === null ? byName(title) : guess(title);
      const category = there ?? named?.category ?? GENERAL;
      return { category, emoji: picture(emoji) ?? (named?.category === category ? named.emoji : categoryOf(categories, category).emoji) };
    };
    const ids = foreign.people.map((_, index) => (index === me || who[index] === ME ? self.id : who[index] ?? fresh[index]!));
    const now = Math.floor(Date.now() / 1000);
    const shared = planImport(foreign, { who: ids, me: self.id, currency, kindOf, handed: x.handed, now });
    const alone = planOwn(own, { currency, kindOf, now });
    return { rows: rowsOf(shared.splits, alone.expenses), left: shared.left + alone.left };
  }, [foreign, me, who, currency, categories, self.id, fresh, byName]); // eslint-disable-line react-hooks/exhaustive-deps
  // As it was when the file was opened: what is being added from it is not there already.
  const here = useMemo(() => hereOf(state.splits, state.expenses), [foreign]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = useMemo(() => already(plan.rows, here), [plan, here]);
  const days = useMemo(() => byDay(plan.rows, (row) => row.date), [plan]);
  const sums = useMemo(() => {
    const spent: ByCurrency = {};
    for (const { way, currency: of, amount } of plan.rows) if (way === "out") spent[of] = (spent[of] ?? 0) + amount;
    return spent;
  }, [plan]);

  /** A row that looks like something that is here is without its tick, until the user gives it one. */
  const isOn = ({ id }: FileRow) => picked.get(id) ?? !known.has(id);
  const chosen = plan.rows.filter(isOn);
  const allKnown = plan.rows.length > 0 && known.size === plan.rows.length;
  const kindOfAll = (rows: readonly FileRow[]): Kind => (rows.every(({ split }) => split) ? "splits" : rows.every(({ own }) => own && !own.income) ? "expenses" : "all");

  /** Who a name of the file is here, in a word: a friend called otherwise is named. */
  const whoIs = (index: number) => {
    if (who[index] === ME) return t.you;
    const friend = people.find((person) => person.id === who[index]);
    return !friend ? x.fresh : nameKey(friend.name) === nameKey(foreign.people[index]!) ? x.known : friend.name;
  };
  const nameOf = (id: string) => (id === self.id ? t.you : people.find((person) => person.id === id)?.name ?? foreign.people[fresh.indexOf(id)] ?? t.someone);
  const paybacks = foreign.entries.filter((entry) => entry.payback).length;
  const incomes = own.filter((entry) => entry.income).length;
  const nameless = [...foreign.entries, ...own].some((entry) => entry.currency === null);
  // Which name is the user's is asked where the file doesn't say.
  const asks = typeof foreign.me !== "number" && foreign.people.length > 0;
  const others = foreign.people.flatMap((name, index) => (index === me ? [] : [{ name, index }]));
  const [newest, oldest] = [plan.rows[0], plan.rows.at(-1)];

  const add = async () => {
    if (busy) return;
    const splits = chosen.flatMap(({ split }) => split ?? []);
    if (me === null && splits.length > 0) {
      haptic.error();
      chips.current?.scrollIntoView({ block: "center" });
      shakeHead(chips.current);
      return;
    }
    setProgress(0);
    onBusy(true);
    try {
      const used = new Set(splits.flatMap((split) => split.members.map((member) => member.id)));
      const friends = others.flatMap(({ name, index }) => (who[index] === null && used.has(fresh[index]!) ? [{ id: fresh[index]!, name }] : []));
      const { added, known: were, unseen } = await bring(store, friends, splits, setProgress);
      const alone: Expense[] = chosen.flatMap(({ own }) => own ?? []);
      if (alone.length > 0) await store.saveExpense(...alone);
      if (foreign.people.length > 0) {
        // The next file of the same people needs no telling.
        const now = Object.fromEntries(foreign.people.map((name, index) => [nameKey(name), index === me ? ME : who[index] ?? fresh[index]!]));
        await store.note([[WHO_KEY, Object.fromEntries(Object.entries({ ...said, ...now }).slice(-REMEMBERED))]]).catch(() => {});
      }
      await store.sync().catch(() => {});
      haptic.success();
      const left = plan.rows.filter((row) => known.has(row.id) && !isOn(row)).length;
      toast(x.added(added + alone.length, kindOfAll(chosen), were + left, unseen));
      onClose();
    } catch (error) {
      haptic.error();
      toast(explain(error));
      // Friends who were added before it went wrong are here, and known by their names the next time.
      void store.sync().catch(() => {});
    } finally {
      setProgress(null);
      onBusy(false);
    }
  };

  return (
    <div className="foreign">
      <div className="scroll foreign-scroll">
        <div className="foreign-sum">
          <b>{x.holds(foreign.entries.length - paybacks + own.length - incomes, incomes, paybacks, own.length > 0 ? 0 : foreign.people.length)}</b>
          {newest && oldest && <span>{[period(oldest.date, newest.date), Object.keys(sums).length > 0 ? x.spent(list(byValue(sums, state).map(([of, amount]) => money(amount, of)))) : ""].filter(Boolean).join(" · ")}</span>}
          {foreign.skipped > 0 && <span>{foreign.service === "ours" ? x.theirs(foreign.skipped) : x.skipped(foreign.skipped + plan.left)}</span>}
          {plan.left > 0 && (foreign.service === "ours" || foreign.skipped === 0) && <span>{x.skipped(plan.left)}</span>}
          {foreign.unsure.length > 0 && <span>{x.unsure(foreign.unsure.length)}</span>}
        </div>
        {issues.length > 0 && <Wrong issues={issues} />}
        {asks && (
          <>
            <h3 className="foreign-head" id="foreign-me">{x.me}</h3>
            <div className="foreign-chips" role="radiogroup" aria-labelledby="foreign-me" ref={chips}>
              {foreign.people.map((name, index) => (
                <Tap key={index} className={index === me ? "chip on" : "chip"} role="radio" aria-checked={index === me} feel="select" disabled={busy}
                  onClick={() => setMe(index)}>{name}</Tap>
              ))}
            </div>
          </>
        )}
        {others.length > 0 && (
          <>
            <h3 className="foreign-head">{x.others}</h3>
            <div className="list foreign-others">
              {others.map(({ name, index }) => (
                <Row key={index} left={<Avatar id={who[index] === ME ? self.id : who[index] ?? fresh[index]!} />} title={name}
                  right={<><span className="foreign-who">{whoIs(index)}</span>{people.length > 0 && <Icon name="next" size={18} />}</>}
                  {...(people.length > 0 && !busy ? { onClick: () => setAsking(index) } : {})} />
              ))}
            </div>
          </>
        )}
        {nameless && (
          <div className="list foreign-currency">
            <Row left={<span className="tile"><Icon name="swap" /></span>} title={x.currency} note={x.currencyNote}
              right={<><b className="settings-value">{currency}</b><Icon name="next" size={18} /></>} {...(busy ? {} : { onClick: () => setChoosing(true) })} />
          </div>
        )}
        {plan.rows.length > 0 && (
          <div className="foreign-rows">
            <div className="foreign-rows-head">
              <h3 className="foreign-head">{x.rows}</h3>
              {/* All of them are all that are new: what is here already is brought once more only by its own tick. */}
              {plan.rows.length > 1 && !allKnown && (
                <Tap className="link" feel="select" disabled={busy}
                  onClick={() => setPicked(new Map(chosen.length === 0 ? [] : plan.rows.map(({ id }) => [id, false])))}>{chosen.length === 0 ? x.all : x.none}</Tap>
              )}
            </div>
            <Long groups={days} head={({ date }) => day(date)}>
              {(row) => <Brought row={row} on={isOn(row)} known={known.get(row.id)} nameOf={nameOf} disabled={busy} onTurn={() => setPicked(new Map(picked).set(row.id, !isOn(row)))} />}
            </Long>
          </div>
        )}
      </div>
      <div className="foreign-foot">
        <Button busy={busy} disabled={chosen.length === 0} onClick={() => void add()}>
          {!busy ? x.add(chosen.length, kindOfAll(chosen)) : x.adding(chosen.length > BATCH && progress > 0 ? percent(progress) : "").trim()}
        </Button>
        <p className="foreign-again">{chosen.length === 0 && allKnown ? x.allHere : x.again}</p>
      </div>
      <Sheet open={asking !== null} onClose={() => setAsking(null)} title={asking === null ? undefined : x.whoIs(foreign.people[asking]!)}>
        {asking !== null && (
          <div className="scroll foreign-scroll">
            <div className="list">
              {[
                { id: null, name: x.fresh, cat: fresh[asking]! },
                ...(foreign.service === "ours" ? [{ id: ME, name: x.self, cat: self.id }] : []),
                ...people.filter((person) => !who.some((id, other) => id === person.id && other !== asking)).map(({ id, name }) => ({ id, name, cat: id })),
              ].map(({ id, name, cat }) => (
                <Row key={id ?? ""} left={<Avatar id={cat} />} title={name} right={id === who[asking] && <Icon name="check" size={20} />}
                  onClick={() => { setTold(told.map((one, other) => (other === asking ? id : one))); setAsking(null); }} />
              ))}
            </div>
          </div>
        )}
      </Sheet>
      <CurrencySheet open={choosing} value={currency} onChoose={setCurrency} onClose={() => setChoosing(false)} />
    </div>
  );
}

/** Rows of the table that can't be read, with what is wrong with the first of them, and the way to have an AI mend them all. */
function Wrong({ issues }: { issues: readonly Issue[] }) {
  const copy = async () => {
    await copyText(mending(issues));
    haptic.success("tick");
    toast(t.copied(x.wrongCopied));
  };
  return (
    <div className="foreign-wrong" role="note">
      <b>{x.wrong(issues.length)}</b>
      <ul>
        {issues.slice(0, NAMED).map((issue) => (
          <li key={issue.row}><span>{[x.row(issue.row), issue.title].filter(Boolean).join(" · ")}</span>{why(issue)}</li>
        ))}
        {issues.length > NAMED && <li>{x.wrongMore(issues.length - NAMED)}</li>}
      </ul>
      <p>{x.wrongHow}</p>
      <Button kind="quiet" icon="copy" onClick={() => void copy()}>{x.wrongCopy}</Button>
    </div>
  );
}

/** A row of the file as it will be in the list. The sum is the whole one: that is what the user has in front of them to compare it with. */
function Brought({ row, on, known, nameOf, disabled, onTurn }: {
  row: FileRow; on: boolean; known: Dated | undefined; nameOf: (id: string) => string; disabled: boolean; onTurn: () => void;
}) {
  const { me, categories } = useApp((s) => s);
  const { split, own } = row;
  const kind = own && categoryOf(categories, own.category);
  const one = (side: "paid" | "owed") => nameOf(split?.members.find((member) => member[side] > 0)?.id ?? "");
  const title = split?.kind === "payback" ? t.split.paidBack(one("paid"), one("owed")) : row.title || (kind ? unnamedTitle(kind, own.income) : t.compose.new);
  const note = known && !on ? (known.title === "" || nameKey(known.title) === nameKey(row.title) ? x.hereSame : x.here(known.title))
    : split?.kind === "payback" ? t.split.payback
    : split ? listOrCount(split.members.map(({ id }) => nameOf(id)))
    : [categoryTitle(kind!), own?.note].filter(Boolean).join(" · ");
  const stand = split && split.kind !== "payback" ? position(split.members, me.id) : null;
  return (
    <Tap className={on ? "row brought on" : "row brought"} role="checkbox" aria-checked={on} feel="select" whileTap={{ scale: 0.985 }} disabled={disabled} onClick={onTurn}>
      <Tile emoji={split?.emoji ?? kind!.emoji} />
      <span className="row-text"><span className="row-title">{title}</span><span className="row-note">{note}</span></span>
      <span className="row-right">
        <Money amount={row.amount} currency={row.currency} sign={row.way === "in" ? "always" : "auto"} className={row.way === "in" ? "plus" : ""} />
        {stand && (stand.kind === "lent" || stand.kind === "borrowed"
          ? <small className={stand.kind === "lent" ? "note" : "note minus"} data-copy={plainAmount(stand.amount, row.currency)}>{(stand.kind === "lent" ? t.split.lent : t.split.owe)(money(stand.amount, row.currency))}</small>
          : <small className="note">{stand.kind === "even" ? t.split.even : t.split.notYours}</small>)}
      </span>
      <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
    </Tap>
  );
}
