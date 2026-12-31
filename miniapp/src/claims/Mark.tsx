import { claimed } from "@nonbank/core";
import { useEffect, useState } from "react";
import { ApiFailure } from "../data/api.ts";
import type { SplitDetails } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header, useNav } from "../nav.tsx";
import { ItemsStep } from "../screens/flow/Items.tsx";
import "../screens/flow/flow.css";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Empty } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { c } from "./words.ts";

/**
 * One person ticks their own on a receipt that waits for everyone's: the
 * step of the walk through the people that is theirs, on a screen of its
 * own. Who else has a line is shown on it, and what they have ticked since
 * this was opened comes in by itself; nothing but the reader's own ticks is
 * changed here, and they are said to the server as a whole. `card`: it was
 * opened from the split's card, and leads back to it. From a link of the
 * bot there is no card under it: it gives way to one.
 */
export function Mark({ id, card = false }: { id: string; card?: boolean }) {
  const store = useStore();
  const nav = useNav();
  const me = useApp((s) => s.me.id);
  const split = useApp((s) => s.splits.find((one) => one.id === id));
  const [details, setDetails] = useState<SplitDetails | null>(null);
  /** What is ticked here, once anything was touched: until then, what the receipt has for this person. */
  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const version = split?.version;
  useEffect(() => {
    if (version === undefined) return;
    let current = true;
    store.details(id).then((next) => current && setDetails(next), (error: unknown) => current && toast(explain(error)));
    return () => { current = false; };
  }, [store, id, version]);
  /** Nothing to tick here: it was shared out meanwhile, by somebody's last tick or by a hand, or the reader has no part in it. Its card says how it stands. */
  const over = split !== undefined && (!split.waiting || !split.members.some((member) => member.id === me));
  const leave = () => (card ? nav.close() : nav.replace({ name: "split", id }));
  useEffect(() => {
    if (!over || busy) return;
    toast(c.mark.late);
    leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is over
  }, [over, busy]);

  if (!split) {
    return (
      <div className="layer">
        <Header />
        <Empty picture={<Cat id="p-gone" size={80} asleep />} title={t.split.gone} note={t.split.goneNote} />
      </div>
    );
  }
  if (!details || over) return <div className="layer" data-coming=""><Header /></div>;

  const people = split.members.map((member) => member.id);
  const own = (lines: SplitDetails["lines"]) => new Set(lines.filter((line) => line.kind === "item" && line.assignees.includes(me)).map((line) => line.id));
  const mine = ticked ?? own(details.lines);
  const done = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const counted = await store.claim(id, [...mine]);
      haptic.success();
      toast(counted ? c.mark.counted : c.mark.saved);
      leave();
    } catch (error) {
      haptic.error();
      setBusy(false);
      // Shared out a moment ago: the store has it as it is now, and this screen says so as it leaves.
      if (!(error instanceof ApiFailure && error.code === "conflict")) toast(explain(error));
    }
  };
  return (
    <div className="layer mark">
      <ItemsStep lines={claimed(details.lines, me, mine)} people={people} at={people.indexOf(me)} currency={split.currency} live
        solo={{ top: split.title || t.compose.new, done: (count) => (count === 0 ? c.mark.none : c.mark.done(count)), busy }}
        onChange={(next) => setTicked(own(next))} onNext={() => void done()} />
    </div>
  );
}
