import { rankPeople } from "@nonbank/core";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { explain, nameOf, useApp, useStore } from "../data/view.ts";
import { haptic } from "../telegram.ts";
import { Avatar, Cat, isGrey } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Money, Sheet, Tap, spring } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import "./people.css";

/** The user first, then friends: those they split with most often lead. */
export function useRanked(added: readonly string[] = []): string[] {
  const { me, people, splits } = useApp((s) => s);
  return useMemo(() => {
    const past = splits.filter((s) => s.kind === "expense").map((s) => ({ people: s.members.map((m) => m.id), date: s.date }));
    return [me.id, ...rankPeople(people, past, added).map(({ id }) => id)];
  }, [me, people, splits, added]);
}

/**
 * Everyone who can take part, as cats in a row. A tap takes a cat in or
 * out; the amount under it is tapped to type another one.
 */
export function Strip({ people, picked, amounts, currency, focus, onToggle, onAmount, onAdd }: {
  people: readonly string[]; picked: readonly string[]; amounts: ReadonlyMap<string, number>; currency: string;
  focus: string | null; onToggle: (id: string) => void; onAmount?: (id: string) => void; onAdd: () => void;
}) {
  const state = useApp((s) => s);
  return (
    <div className="strip">
      {people.map((id) => {
        const on = picked.includes(id);
        const name = nameOf(state, id);
        return (
          <div key={id} className={on ? "strip-one on" : "strip-one"}>
            <button type="button" aria-pressed={on} aria-label={name} onClick={() => { haptic.tap(); onToggle(id); }}>
              <motion.span initial={false} animate={on ? { y: [0, -16, 0], scale: 1, opacity: 1 } : { y: 0, scale: 0.84, opacity: 0.38 }}
                transition={{ duration: 0.36, ease: "easeOut" }}>
                <Cat id={id} size={50} />
              </motion.span>
              <span className="strip-name">{name}</span>
            </button>
            {on && (
              <Tap className={focus === id ? "strip-amount focus" : "strip-amount"} feel="select" disabled={!onAmount} aria-label={`${name}, ${t.edit}`}
                onClick={() => onAmount?.(id)}>
                <Money amount={amounts.get(id) ?? 0} currency={currency} />
              </Tap>
            )}
          </div>
        );
      })}
      <div className="strip-one">
        <button type="button" onClick={() => { haptic.tap(); onAdd(); }}>
          <span className="strip-add"><Icon name="plus" /></span>
          <span className="strip-name">{t.compose.addFriend}</span>
        </button>
      </div>
    </div>
  );
}

/** Everyone in one place, and the way to add someone new. */
export function PeopleSheet({ open, picked, onToggle, onAdded, onClose }: {
  open: boolean; picked: readonly string[]; onToggle: (id: string) => void; onAdded: (id: string) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={t.people_.title} tall>
      {open && <Everyone picked={picked} onToggle={onToggle} onAdded={onAdded} onClose={onClose} />}
    </Sheet>
  );
}

function Everyone({ picked, onToggle, onAdded, onClose }: {
  picked: readonly string[]; onToggle: (id: string) => void; onAdded: (id: string) => void; onClose: () => void;
}) {
  const store = useStore();
  const state = useApp((s) => s);
  const [added, setAdded] = useState<string[]>([]);
  const ranked = useRanked(added);
  return (
    <>
      <NewPerson onAdded={(id) => { setAdded((now) => [id, ...now]); onAdded(id); }} add={(name) => store.addPerson(name)} />
      <div className="scroll people">
        <AnimatePresence initial={false}>
          {ranked.map((id) => (
            <motion.div key={id} layout transition={spring.quick} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
              <Tap className="row" role="checkbox" aria-checked={picked.includes(id)} whileTap={{ scale: 0.985 }} onClick={() => onToggle(id)}>
                <Avatar id={id} />
                <span className="row-text">
                  <span className="row-title">{nameOf(state, id)}</span>
                  {isGrey(id) && <span className="row-note">{t.people_.notHere}</span>}
                </span>
                <span className={picked.includes(id) ? "check on" : "check"}><Icon name="check" size={16} /></span>
              </Tap>
            </motion.div>
          ))}
        </AnimatePresence>
        <p className="people-note">{t.people_.note}</p>
      </div>
      <div className="people-done"><Button onClick={onClose}>{t.done}</Button></div>
    </>
  );
}

export function NewPerson({ add, onAdded }: { add: (name: string) => Promise<string>; onAdded: (id: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      onAdded(await add(name.trim()));
      setName("");
      haptic.success();
    } catch (error) {
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="new-person" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <Cat id={name.trim() ? `p-${name.trim()}` : "p"} size={40} />
      <input id="new-person" value={name} maxLength={35} placeholder={t.people_.newName} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      <Button submit className="small" busy={busy} disabled={!name.trim()}>{t.add}</Button>
    </form>
  );
}

/** Who paid: one person with one tap. */
export function PayerSheet({ open, people, value, onChoose, onSeveral, onClose }: {
  open: boolean; people: readonly string[]; value: string | null; onChoose: (id: string) => void; onSeveral: () => void; onClose: () => void;
}) {
  const state = useApp((s) => s);
  return (
    <Sheet open={open} onClose={onClose} title={t.compose.paidBy}>
      <div className="payers">
        {people.map((id) => (
          <Tap key={id} className={id === value ? "payer on" : "payer"} feel="select" onClick={() => { onChoose(id); onClose(); }}>
            <Cat id={id} size={50} />
            <span>{nameOf(state, id)}</span>
          </Tap>
        ))}
      </div>
      <Button kind="quiet" icon="people" onClick={() => { onSeveral(); onClose(); }}>{t.compose.several}</Button>
    </Sheet>
  );
}
