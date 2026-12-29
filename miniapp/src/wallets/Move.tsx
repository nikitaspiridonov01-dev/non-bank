import { type Category, categoryOf, convert } from "@nonbank/core";
import { type Known, type Shown, alike, networkOf } from "@nonbank/core/chains";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { explain, useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { categoryTitle } from "../lib/categories.ts";
import { BOOK } from "../lib/coin-book.ts";
import { finder } from "../lib/find.ts";
import { dayAndTime, money, plainAmount } from "../lib/format.ts";
import { Header, useNav } from "../nav.tsx";
import { CardHead } from "../screens/CardHead.tsx";
import { CategoryField } from "../screens/Field.tsx";
import { copyText, haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { restKeys } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Empty, Money, Row, Section, Sheet, Switch, Tap, fit, typedInto } from "../ui/kit.tsx";
import { Drawn, Pic } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { Step } from "../ui/Step.tsx";
import { toast } from "../ui/toast.tsx";
import { useWatch, walletName } from "./parts.tsx";
import { short, titleOf, w } from "./words.ts";
import "./wallets.css";

/** A cat for an address nobody has a name for: always a grey one, and always the same one for the same address. */
const strangerCat = (address: string) => `x-${address}`;

/**
 * One transfer, to look at and to say what it was: who is at the other end,
 * whether it counts, of what kind it is. What is said about the other end
 * holds for every transfer with that address.
 */
export function MoveScreen({ id }: { id: string }) {
  const nav = useNav();
  const { watcher, picture } = useWatch();
  const state = useApp((s) => s);
  const shown = picture.byId.get(id);
  /** The address that is being asked about, the sheet that is open. */
  const [asking, setAsking] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"kind" | "words" | null>(null);
  /** A kind is being looked up by its name, in the field of them: while its sheet leaves as well, and no more when that is opened the next time. */
  const [looking, setLooking] = useState(false);
  // The address stays in its sheet while that leaves.
  const asked = useRef("");
  if (asking) asked.current = asking;
  if (!shown) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-gone" size={80} asleep />} title={w.gone} note={w.goneNote} />
      </div>
    );
  }
  const { move, net, kind, why, who, others, note } = shown;
  const { own, known } = picture;
  const me = state.me.id;
  const main = state.settings.currency;
  const category = categoryOf(state.categories, shown.category);
  const off = kind === "skip";
  const title = titleOf(shown);
  const network = networkOf(move.network);
  const say = (action: Promise<unknown>) => void action.catch((error: unknown) => { haptic.error(); toast(explain(error)); });
  // Whether it counts is said of every transfer that goes the same way with the same address: the switch says so, and how many more it was.
  const way = net > 0 ? "in" as const : "out" as const;
  const more = who === undefined ? 0 : picture.moves.filter((other) => other.move.id !== id && alike(shown, other)).length;
  const count = (on: boolean) => {
    say(watcher.mark(id, { counts: on }));
    if (more > 0) toast(w.countsAlike(more));
  };
  const ofKind = (chosen: Category) => { setSheet(null); say(watcher.mark(id, { category: chosen.id })); };
  /** As on a new expense, one that isn't among them is made on the spot, and is what the transfer was. */
  const newKind = (title = "") => { setSheet(null); nav.open({ name: "category", title, onSaved: ofKind }); };

  /** What an address is called: by the user, as a friend, as a wallet of theirs, by the network's index; or written short. */
  const called = (address: string): string => {
    const wallet = picture.wallets.find((seen) => seen.wallet.address === address)?.wallet;
    if (wallet) return walletName(wallet);
    const said = known.get(address);
    return said?.name || state.people.find(({ id: friend }) => friend === said?.friend)?.name || move.names?.[address] || short(move.network, address);
  };
  const catOf = (address: string): string => (own.has(address) ? me : state.people.find(({ id: friend }) => friend === known.get(address)?.friend)?.id ?? strangerCat(address));
  // Who gave stands on the left, as wherever money changes hands here: it goes from left to right.
  const giver = move.from.find(({ address }) => own.has(address))?.address ?? (net > 0 ? who : undefined) ?? move.from[0]?.address;
  const taker = net < 0 ? who ?? move.to[0]?.address : move.to.find(({ address }) => own.has(address))?.address ?? move.to[0]?.address;
  // From one of the user's addresses to another: the two are told apart by what they are called.
  const inner = giver !== undefined && taker !== undefined && own.has(giver) && own.has(taker);
  // Nothing was spent there: what is worth saying is how much went across, not the nothing it came to. What a network gives back to whoever paid didn't go anywhere.
  const across = !inner || !off ? 0 : move.to.reduce((sum, { address, amount }) => (move.from.some((side) => side.address === address) ? sum : sum + amount), 0);
  const sum = across || net;
  const sign = across > 0 ? "never" as const : "always" as const;
  const worth = convert(Math.abs(sum), move.currency, main, state.rates);
  const text = money(sum, move.currency, sign);
  const end = (address: string | undefined): End => (
    // Nobody at the other end: what was paid went to the network.
    address === undefined ? { cat: strangerCat(move.network), name: network.name }
      : { cat: catOf(address), name: own.has(address) && !inner ? t.you : called(address) }
  );
  const from = end(giver);
  const to = end(taker);

  /** A watched wallet is the user's whatever is said; anything else can be told to be theirs, or not after all. */
  const said = (address: string) => known.get(address)?.mine === true && !picture.wallets.some(({ wallet }) => wallet.address === address);
  // With the user at both ends nobody is left to ask about, but for the one that is theirs by their own word: that can be taken back, here as where it was said.
  const claimed = who !== undefined ? undefined : [move.from, move.to].flatMap((list) => (list.length === 1 ? list : [])).find(({ address }) => said(address))?.address;
  const sides = (list: Shown["move"]["from"]) => list.map(({ address, amount }) => {
    const asked = !own.has(address) || said(address);
    // The address written short is its name while it has no other: then it isn't said twice.
    const written = short(move.network, address);
    const named = called(address) !== written;
    return (
      <Row key={address} className="move-side" left={<span className="tile"><Cat id={catOf(address)} size={30} /></span>} title={called(address)}
        note={[named ? written : "", own.has(address) ? w.yours : ""].filter(Boolean).join(" · ")}
        right={<><Money amount={amount} currency={move.currency} />{asked && <Icon name="next" size={18} />}</>}
        {...(asked ? { onClick: () => setAsking(address) } : {})} />
    );
  });

  return (
    <div className="layer move">
      <div className="scroll">
        <div className="hero">
          <Sky />
          <Header plain />
          <CardHead emoji={category.emoji} title={title} kind={off ? undefined : category} when={move.pending ? w.pending : dayAndTime(move.time)} />
          <p className={net > 0 && !off ? "card-amount plus" : "card-amount"} style={{ fontSize: fit(text, 48) }}>
            <Money amount={sum} currency={move.currency} sign={sign} />
          </p>
          <p className="wallet-worth"><span data-copy={worth !== null && worth > 0 ? plainAmount(worth, main) : undefined}>{worth !== null && worth > 0 ? w.atTodaysRate(money(worth, main)) : "\u00a0"}</span></p>
          <Toss from={from} to={to} coin={move.currency} />
          <span className="hero-ground" />
        </div>

        <div className="split-page">
          <div className="list move-facts">
            {who && (
              <Row className="move-who" left={<span className="tile"><Icon name="friend" size={20} /></span>}
                title={called(who) === short(move.network, who) ? w.whoTitle : called(who)}
                note={others.length > 1 ? `${short(move.network, who)} ${w.several(others.length - 1)}` : short(move.network, who)}
                right={<Icon name="next" size={18} />} onClick={() => setAsking(who)} />
            )}
            {claimed && (
              <Row className="move-who" left={<span className="tile"><Cat id={me} size={30} /></span>} title={w.whoMine} note={short(move.network, claimed)}
                right={<Icon name="next" size={18} />} onClick={() => setAsking(claimed)} />
            )}
            {net !== 0 && (
              <Row className="move-counts" left={<span className="tile"><Icon name={off ? "minus" : "check"} size={20} /></span>}
                title={net < 0 ? w.counts.expense : w.counts.income}
                note={[why ? w.countsNote[why] : "", who === undefined ? "" : w.countsAll[way]].filter(Boolean).join(" ") || undefined}
                right={<Switch on={!off} label={net < 0 ? w.counts.expense : w.counts.income} onChange={count} />} />
            )}
            {/* What doesn't count has no category: its line folds away rather than drop out. */}
            <AnimatePresence initial={false}>
              {!off && (
                <motion.div key="kind" className="move-fold" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}>
                  <Row className="move-kind" left={<span className="tile"><Pic emoji={category.emoji} size={28} /></span>} title={w.category}
                    right={<>{categoryTitle(category)}<Icon name="next" size={18} /></>} onClick={() => { setLooking(false); setSheet("kind"); }} />
                </motion.div>
              )}
            </AnimatePresence>
            <Row className="move-words" left={<span className="tile"><Icon name="edit" size={20} /></span>} title={w.titleAndNote}
              right={<Icon name="next" size={18} />} onClick={() => setSheet("words")} />
          </div>
          {note && <Section><p className="split-note">{note}</p></Section>}

          {/* Bitcoin and its kin pay several at once, and give the change back to an address of the wallet's that isn't this one: each is here to be named. */}
          {move.to.length > 1 && (
            <Section title={w.received}>
              <div className="list">{sides(move.to)}</div>
              {net < 0 && others.length > 1 && <p className="wallet-says">{w.changeHint}</p>}
            </Section>
          )}
          {move.from.length > 1 && <Section title={w.sent}><div className="list">{sides(move.from)}</div></Section>}

          <Section title={w.details}>
            <div className="list expense-facts move-details">
              <Row title={w.network} right={network.name} />
              {move.fee && move.fee.amount > 0 && (
                <Row title={w.fee} note={move.fee.from && !own.has(move.fee.from) ? w.feeTheirs : undefined} right={<Money amount={move.fee.amount} currency={move.fee.currency} />} />
              )}
              {move.comment && <Row className="move-comment" title={w.comment} right={move.comment} />}
              <Row className="move-hash" title={w.hash} right={<>{`${move.hash.slice(0, 6)}…${move.hash.slice(-4)}`}<Icon name="link" size={16} /></>}
                onClick={() => { void copyText(move.hash); haptic.success("tick"); toast(t.copied(w.hashCopied)); }} />
            </div>
          </Section>
        </div>
      </div>

      <Sheet open={asking !== null} onClose={() => setAsking(null)} title={w.whoTitle} tall>
        <Who key={asked.current} address={short(move.network, asked.current)} said={known.get(asked.current) ?? {}} people={state.people}
          onSay={(said) => { setAsking(null); say(watcher.know(asked.current, said)); }} />
      </Sheet>
      <Sheet open={sheet === "kind"} onClose={() => setSheet(null)} title={w.category} tall>
        <div className="move-kinds">
          <CategoryField value={category.id} looking={looking} onChoose={ofKind} onNew={newKind} onLook={setLooking} />
        </div>
      </Sheet>
      <Sheet open={sheet === "words"} onClose={() => setSheet(null)} title={w.titleAndNote} typed>
        <WordsForm title={picture.marks.get(id)?.title ?? ""} hint={title} note={note}
          onSave={(words) => { setSheet(null); say(watcher.mark(id, words)); }} />
      </Sheet>
    </div>
  );
}

interface End { cat: string; name: string }

/**
 * The transfer played out on the ground the card's sky ends with, the way
 * money that was paid back is on the card of a split: who sent tosses the
 * coin, which is the coin it was in, and it lands by whoever got it. Tapped,
 * it is played again.
 */
function Toss({ from, to, coin }: { from: End; to: End; coin: string }) {
  const [run, setRun] = useState(0);
  const landing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);
  // Played again, it is a new button: whoever pressed it with a keyboard is still on it.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (run > 0) button.current?.focus({ preventScroll: true }); }, [run]);
  const again = () => {
    haptic.tap();
    clearTimeout(landing.current);
    landing.current = setTimeout(() => haptic.thud("coin"), 660);
    setRun((n) => n + 1);
  };
  return (
    <button key={run} ref={button} type="button" className={run > 0 ? "handover again" : "handover"} aria-label={`${from.name} → ${to.name}`} onClick={again}>
      <span className="handover-cat from"><b>{from.name}</b><i><span><Cat id={from.cat} size={64} /></span></i></span>
      <span className="handover-cat to"><b>{to.name}</b><i><span><Cat id={to.cat} size={64} /></span></i></span>
      <span className="handover-way"><Step /><Step /><Step /></span>
      <span className="handover-toss"><span className="handover-arc"><span className="handover-coin"><Drawn art={BOOK.art(coin)} size={33} /></span></span></span>
      <span className="handover-sparks"><i /><i /><i /><i /><i /><i /></span>
    </button>
  );
}

/**
 * Who is behind an address: one of the user's friends, the user, or a name
 * typed for whoever it is. Each is picked with one tap. The friends come
 * first, and nothing is typed until the field is asked for: a keyboard that
 * came along with the sheet stood in front of them.
 */
function Who({ address, said, people, onSay }: {
  address: string; said: Known; people: readonly { id: string; name: string }[]; onSay: (said: Known) => void;
}) {
  const me = useApp((state) => state.me.id);
  const [typed, setTyped] = useState("");
  const name = typed.trim();
  const found = finder(typed);
  const friends = found ? people.filter((person) => found(person.name)) : people;
  const nobody: Known = { ...said, name: "", friend: "", mine: false };
  const row = (key: string, picture: ReactNode, title: string, note: string | undefined, who: Known, on = false) => (
    <Row key={key} className={on ? "on" : ""} left={<span className="tile">{picture}</span>} title={title} note={note} right={on && <Icon name="check" size={20} />}
      onClick={() => { haptic.select(); onSay(who); }} />
  );
  const byName = name && row("name", <Icon name="tag" size={20} />, name, w.whoCall, { ...nobody, name });
  /** The key that ends the typing takes what stands first. */
  const enter = () => {
    if (name) onSay(friends[0] ? { ...nobody, friend: friends[0].id } : { ...nobody, name });
    else restKeys();
  };
  return (
    <>
      <p className="leave-note who-note"><b>{address}</b> {w.whoNote}</p>
      <label className="search who-find">
        <Icon name="edit" size={18} />
        <input id="who-name" value={typed} maxLength={40} placeholder={w.whoName} aria-label={w.whoName} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
          onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); enter(); } }} />
        {typed !== "" && <Tap className="search-clear" aria-label={t.erase} feel={null} onClick={() => setTyped("")}><Icon name="close" size={18} /></Tap>}
      </label>
      {/* A finger that moves the list has no use for the keys. */}
      <div className="scroll who-list" data-rests-keys="">
        <div className="list">
          {!name && said.name && !said.mine && row("said", <Icon name="tag" size={20} />, said.name, undefined, said, true)}
          {!name && row("me", <Cat id={me} size={30} />, w.whoMine, w.whoMineNote, { ...nobody, mine: true }, said.mine === true)}
          {friends.map((person) => row(person.id, <Cat id={person.id} size={30} />, person.name, undefined, { ...nobody, friend: person.id }, !said.mine && !said.name && said.friend === person.id))}
          {byName}
        </div>
        {!name && (said.name || said.friend || said.mine) && <Tap className="link who-forget" onClick={() => onSay(nobody)}>{said.mine ? w.whoNotMine : w.whoForget}</Tap>}
      </div>
    </>
  );
}

/** What it was, in the user's words: over what the address is called. */
function WordsForm({ title, hint, note, onSave }: { title: string; hint: string; note: string; onSave: (words: { title: string | undefined; note: string }) => void }) {
  const [text, setText] = useState(title);
  const [more, setMore] = useState(note);
  return (
    <form className="settings-sheet name-form" onSubmit={(event) => { event.preventDefault(); onSave({ title: text.trim() || undefined, note: more.trim() }); }}>
      <input id="move-title" value={text} maxLength={60} placeholder={hint || w.titleHint} aria-label={w.titleHint} ref={typedInto} autoComplete="off" enterKeyHint="next"
        onChange={(event) => setText(event.target.value)} />
      <input id="move-note" value={more} maxLength={200} placeholder={w.noteHint} aria-label={w.noteHint} autoComplete="off" enterKeyHint="done"
        onChange={(event) => setMore(event.target.value)} />
      <Button submit>{t.save}</Button>
    </form>
  );
}
