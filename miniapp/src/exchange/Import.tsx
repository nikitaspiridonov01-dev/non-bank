// The file of another app for splitting expenses, before it is brought in:
// what it holds, and who its people are here. The user says which of the
// names is theirs; the others are friends they have, or become new ones.

import { GENERAL, categoryOf } from "@nonbank/core";
import { type Foreign, type ForeignEntry, type PlannedSplit, SERVICE_NAMES, categoryFor, nameKey, planImport } from "@nonbank/core/exchange";
import { animate } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { type Store, newPersonId } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { percent } from "../lib/format.ts";
import { type Guess, guess, pastWith, told as calledBy } from "../lib/guess.ts";
import { CurrencySheet } from "../screens/Currencies.tsx";
import { haptic } from "../telegram.ts";
import { Avatar } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Row, Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { ME, guessed } from "./who.ts";
import { x } from "./words.ts";
import "./exchange.css";

/** Splits in one call: what the server takes (import_file). */
const BATCH = 40;
/** The line of the user's log that remembers who the names of earlier files were: a name as `nameKey` has it, and "me" or the id of a friend. */
const WHO_KEY = "i:who";
/** As many names as it remembers: the latest ones. */
const REMEMBERED = 150;
/** As long as the server takes a friend's name. */
const MAX_NAME = 35;

/** The picture a file gives an entry, where it is one: Settle Up and Cospend file under emoji. */
const picture = (emoji: string): string | null => (emoji.length <= 16 && /^[^\p{L}\p{N}\s]+$/u.test(emoji) ? emoji : null);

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
  return (
    <Sheet open={foreign !== null} onClose={() => { if (!busy) onClose(); }} held={busy} title={last.current ? x.from(SERVICE_NAMES[last.current.service]) : undefined}>
      {last.current && <Preview foreign={last.current} onBusy={setBusy} onClose={onClose} />}
    </Sheet>
  );
}

function Preview({ foreign, onBusy, onClose }: { foreign: Foreign; onBusy: (busy: boolean) => void; onClose: () => void }) {
  const store = useStore();
  const { me: self, people, categories, settings, expenses, splits } = useApp((s) => s);
  const said = useMemo(() => store.desk.log.get<Record<string, string>>(WHO_KEY) ?? {}, [store]);
  const first = useMemo(() => guessed(foreign, people, self.name, said), [foreign]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cat shown next to a new friend is the one that stays theirs.
  const fresh = useMemo(() => foreign.people.map(() => newPersonId()), [foreign]);
  const [me, setMe] = useState(first.me);
  // What was said of each name. It is kept for the name the user calls theirs as well: calling another one theirs brings it back.
  const [told, setTold] = useState(first.who);
  /** Who each name is, as it counts: nobody for the user's own, and one friend for one name, the first that is said to be them. */
  const who = useMemo(() => {
    const seen = new Set<string>();
    return told.map((id, index) => {
      if (index === me || id === null || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
  }, [told, me]);
  const [currency, setCurrency] = useState(settings.currency);
  const [asking, setAsking] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const chips = useRef<HTMLDivElement>(null);

  /** What a name says where the file is silent: what the user filed before, and the words everyone uses. The file is gone over again whenever something is said of it: a name is asked about once. */
  const byName = useMemo(() => {
    const past = pastWith(expenses, splits, categories);
    const asked = new Map<string, Guess | null>();
    return (title: string) => {
      if (!asked.has(title)) asked.set(title, calledBy(title, past) ?? guess(title));
      return asked.get(title)!;
    };
  }, [foreign]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => {
    const kindOf = (entry: ForeignEntry) => {
      // What the other app filed it under says the category; what it is called says the picture, where the two agree: a flight is transport, with a plane.
      const theirs = categoryFor(entry.category);
      const named = theirs === null ? byName(entry.title) : guess(entry.title);
      const category = theirs ?? named?.category ?? GENERAL;
      return { category, emoji: picture(entry.emoji) ?? (named?.category === category ? named.emoji : categoryOf(categories, category).emoji) };
    };
    const ids = foreign.people.map((_, index) => (index === me ? self.id : who[index] ?? fresh[index]!));
    return planImport(foreign, { who: ids, me: self.id, currency, kindOf, handed: x.handed, now: Math.floor(Date.now() / 1000) });
  }, [foreign, me, who, currency, categories, self.id, fresh, byName]);

  /** Who a name of the file is here, in a word: a friend called otherwise is named. */
  const here = (index: number) => {
    const friend = people.find((person) => person.id === who[index]);
    return !friend ? x.fresh : nameKey(friend.name) === nameKey(foreign.people[index]!) ? x.known : friend.name;
  };
  const paybacks = foreign.entries.filter((entry) => entry.payback).length;
  const nameless = foreign.entries.some((entry) => entry.currency === null);
  const left = foreign.skipped + plan.left;
  const busy = progress !== null;

  const add = async () => {
    if (busy) return;
    if (me === null) {
      haptic.error();
      if (chips.current) void animate(chips.current, { x: [0, -9, 8, -6, 4, 0] }, { duration: 0.35 });
      return;
    }
    setProgress(0);
    onBusy(true);
    try {
      const used = new Set(plan.splits.flatMap((split) => split.members.map((member) => member.id)));
      const friends = foreign.people.flatMap((name, index) => (index !== me && who[index] === null && used.has(fresh[index]!) ? [{ id: fresh[index]!, name }] : []));
      const { added, known, unseen } = await bring(store, friends, plan.splits, setProgress);
      // The next file of the same people needs no telling.
      const now = Object.fromEntries(foreign.people.map((name, index) => [nameKey(name), index === me ? ME : who[index] ?? fresh[index]!]));
      await store.note([[WHO_KEY, Object.fromEntries(Object.entries({ ...said, ...now }).slice(-REMEMBERED))]]).catch(() => {});
      await store.sync().catch(() => {});
      haptic.success();
      toast(x.added(added, known, unseen));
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
      <div className="foreign-scroll">
        <p className="leave-note">
          {x.holds(foreign.entries.length - paybacks, paybacks, foreign.people.length)}
          {left > 0 && <> {x.skipped(left)}</>}
          {foreign.unsure.length > 0 && <> {x.unsure(foreign.unsure.length)}</>}
        </p>
        <h3 className="foreign-head" id="foreign-me">{x.me}</h3>
        <div className="foreign-chips" role="radiogroup" aria-labelledby="foreign-me" ref={chips}>
          {foreign.people.map((name, index) => (
            <Tap key={index} className={index === me ? "chip on" : "chip"} role="radio" aria-checked={index === me} feel="select" disabled={busy}
              onClick={() => setMe(index)}>{name}</Tap>
          ))}
        </div>
        {foreign.people.length > (me === null ? 0 : 1) && (
          <>
            <h3 className="foreign-head">{x.others}</h3>
            <div className="list foreign-others">
              {foreign.people.map((name, index) => index !== me && (
                <Row key={index} left={<Avatar id={who[index] ?? fresh[index]!} />} title={name}
                  right={<><span className="foreign-who">{here(index)}</span>{people.length > 0 && <Icon name="next" size={18} />}</>}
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
      </div>
      <div className="foreign-foot">
        <Button busy={busy} disabled={plan.splits.length === 0} onClick={() => void add()}>{busy ? x.adding(percent(progress)) : x.add(plan.splits.length)}</Button>
        <p className="foreign-again">{x.again}</p>
      </div>
      <Sheet open={asking !== null} onClose={() => setAsking(null)} title={asking === null ? undefined : x.whoIs(foreign.people[asking]!)}>
        {asking !== null && (
          <div className="foreign-scroll">
            <div className="list">
              {[null, ...people.filter((person) => !who.some((id, other) => id === person.id && other !== asking))].map((person) => (
                <Row key={person?.id ?? ""} left={<Avatar id={person?.id ?? fresh[asking]!} />} title={person?.name ?? x.fresh}
                  right={(person?.id ?? null) === who[asking] && <Icon name="check" size={20} />}
                  onClick={() => { setTold(told.map((id, other) => (other === asking ? person?.id ?? null : id))); setAsking(null); }} />
              ))}
            </div>
          </div>
        )}
      </Sheet>
      <CurrencySheet open={choosing} value={currency} onChoose={setCurrency} onClose={() => setChoosing(false)} />
    </div>
  );
}
