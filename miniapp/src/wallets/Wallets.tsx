import { type Family, NETWORKS, recognise, walletId } from "@nonbank/core/chains";
import { Fragment, useState } from "react";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { BOOK } from "../lib/coin-book.ts";
import { money } from "../lib/format.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Empty, IconButton, Money, Section, Sheet, Tap, fit, typedInto } from "../ui/kit.tsx";
import { Drawn } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { CoinTile, WalletRow, coinOf, missingNote, useWatch, useWorth } from "./parts.tsx";
import { w } from "./words.ts";
import "./wallets.css";

/** How many wallets have a row on the first page. */
const NEAR = 3;
/** Whose addresses can be watched, each kind once: the best known first, as the networks are listed. */
const FAMILIES: readonly Family[] = [...new Set(NETWORKS.map(({ family }) => family))];

/** Every address the user watches, what they hold together, and the way to watch another. */
export function WalletsScreen() {
  const nav = useNav();
  const { picture } = useWatch();
  const me = useApp((state) => state.me.id);
  const [adding, setAdding] = useState(false);
  const { wallets } = picture;
  const { sum, currency, missing, known } = useWorth(wallets.flatMap(({ holdings }) => holdings));
  const total = money(sum, currency);
  return (
    <div className="layer">
      <Header title={w.title}>{wallets.length > 0 && <IconButton icon="plus" label={w.add} onClick={() => setAdding(true)} />}</Header>
      <div className="scroll wallets">
        {wallets.length === 0 ? (
          <Empty picture={<span className="wallets-first"><Cat id={me} size={80} /><Drawn art={BOOK.art("GRAM")} size={36} /></span>} title={w.emptyTitle} note={w.emptyNote}>
            <Button icon="plus" onClick={() => setAdding(true)}>{w.add}</Button>
          </Empty>
        ) : (
          <>
            {known && (
              <div className="wallets-total">
                <h2 style={{ fontSize: fit(total, 38) }}><Money amount={sum} currency={currency} /></h2>
                <p>{w.total(wallets.length)}</p>
                {missing.length > 0 && <p>{missingNote(missing)}</p>}
              </div>
            )}
            <Section>
              <div className="list">
                {wallets.map((seen) => <WalletRow key={seen.wallet.id} seen={seen} onClick={() => nav.open({ name: "wallets", wallet: seen.wallet.id })} />)}
              </div>
            </Section>
          </>
        )}
        <p className="wallets-note">{w.onlyLooks}</p>
      </div>
      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={w.add} typed>
      <AddForm onClose={onClose} />
    </Sheet>
  );
}

/** An address is pasted, and what it is of is said at once: nothing is asked that the address tells by itself. */
function AddForm({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const nav = useNav();
  const { watcher, picture } = useWatch();
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const found = recognise(text);
  const id = found ? walletId(found.family, found.address) : null;
  const watched = picture.wallets.some(({ wallet }) => wallet.id === id);
  const { samples } = store.desk;

  const add = async () => {
    if (!found || !id || saving) return;
    if (watched) {
      onClose();
      nav.open({ name: "wallets", wallet: id });
      return;
    }
    setSaving(true);
    try {
      await watcher.add(found.family, found.address, name);
      haptic.success();
      onClose();
      nav.open({ name: "wallets", wallet: id });
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="settings-sheet name-form wallet-form" onSubmit={(event) => { event.preventDefault(); void add(); }}>
      <input id="wallet-address" className="wallet-address" value={text} placeholder={w.addressHint} aria-label={w.address} ref={typedInto} autoComplete="off"
        autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="next" onChange={(event) => setText(event.target.value)} />
      {/* What the address is of, or that it isn't one: the lines keep their room, so that nothing under them moves as it is typed. */}
      <div className="wallet-found" aria-live="polite">
        {found ? (
          <>
            <CoinTile code={coinOf(found.family)} size={24} />
            <p><b>{w.family[found.family]}</b><span>{watched ? w.watched : w.about[found.family]}</span></p>
          </>
        ) : text.trim() !== "" ? <p className="warn"><span>{w.unknown}</span></p> : <Kinds samples={samples} onPick={setText} />}
      </div>
      {/* Always there: a field that came and went with the address would move the sheet under the finger. It asks for the same keyboard as the
          address, without the bar of suggestions: with it the keys were taller here, and the sheet went up and down between the two fields. */}
      <input id="wallet-name" value={name} maxLength={32} placeholder={found ? w.unnamed(found.family) : w.name} aria-label={w.name} autoComplete="off"
        autoCorrect="off" spellCheck={false} enterKeyHint="done"
        disabled={watched} onChange={(event) => setName(event.target.value)} />
      <Button submit busy={saving} disabled={!found}>{watched ? w.open : t.add}</Button>
    </form>
  );
}

/**
 * Whose addresses can be watched, before there is one: the coins, and the
 * names of their networks. In the demo, where nobody has an address at
 * hand, some of the coins are one to try.
 */
function Kinds({ samples, onPick }: { samples: readonly string[]; onPick: (address: string) => void }) {
  const sampleOf = new Map(samples.map((address) => [recognise(address)?.family, address]));
  const names = (families: readonly Family[]) => families.map((family) => w.family[family]).join(", ");
  return (
    <div className="wallet-kinds">
      <span>
        {FAMILIES.map((family) => {
          const [coin, sample] = [<CoinTile code={coinOf(family)} size={24} />, sampleOf.get(family)];
          return sample === undefined ? <Fragment key={family}>{coin}</Fragment>
            : <Tap key={family} className="wallet-kind" aria-label={w.family[family]} feel="select" onClick={() => onPick(sample)}>{coin}</Tap>;
        })}
      </span>
      <small>{samples.length > 0 ? `${w.samples}: ${names(FAMILIES.filter((family) => sampleOf.has(family)))}` : names(FAMILIES)}</small>
    </div>
  );
}

/** On the first page: the wallets the user watches, under the friends. Nothing for someone who watches none. */
export function HomeWallets() {
  const nav = useNav();
  const { picture: { wallets } } = useWatch();
  if (wallets.length === 0) return null;
  return (
    <Section title={w.title} action={<Tap className="link" onClick={() => nav.open({ name: "wallets" })}>{wallets.length > NEAR ? w.all(wallets.length) : w.manage}</Tap>}>
      <div className="list">
        {wallets.slice(0, NEAR).map((seen) => <WalletRow key={seen.wallet.id} seen={seen} onClick={() => nav.open({ name: "wallets", wallet: seen.wallet.id })} />)}
      </div>
    </Section>
  );
}
