// Where a split counts, when more than one group would have it.
//
// A split stands in one group (lib/place.ts): the one whose rule names its
// people most closely. Where the rules of several take it, its card says so
// with a key, and this sheet lets a hand say which one it is. That holds
// from then on, whatever the rules come to be, as long as someone of that
// group is in the split; picked again, the group that the rules give it
// takes back what a hand has said.

import { fitsRule } from "@nonbank/core";
import { useState } from "react";
import type { Split } from "../data/store.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { crowdOf, placeAmong, withMe } from "../lib/place.ts";
import { haptic } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { f } from "./words.ts";
import "./among.css";

export function AmongSheet({ split, open, onClose }: { split: Split; open: boolean; onClose: () => void }) {
  const store = useStore();
  const groups = useApp((state) => state.groups);
  const me = useApp((state) => state.me.id);
  const [busy, setBusy] = useState(false);
  const rules = withMe(groups, me);
  const place = placeAmong({ ...split, group: split.marked }, rules, me);
  const crowd = new Set(crowdOf(split));
  const choose = async (id: string, name: string) => {
    if (busy) return;
    if (id === place.group) return onClose();
    setBusy(true);
    try {
      await store.placeSplit(split.id, id);
      haptic.success();
      toast(f.amongDone(name));
      onClose();
    } catch (error) {
      haptic.error();
      toast(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={f.amongTitle}>
      <p className="among-note">{f.amongNote}</p>
      <div className="list among" role="radiogroup" aria-label={f.amongTitle}>
        {place.among.map((id) => {
          const group = rules.find((one) => one.id === id);
          const name = groups.find((one) => one.id === id)?.name;
          if (!group || name === undefined) return null;
          const on = id === place.group;
          const size = new Set(group.people).size;
          // How much of the group is in it says why one stands before another. One that no rule would have it in is there by a hand.
          const note = !fitsRule(crowd, group) ? f.among.hand : crowd.size === size ? f.among.whole : f.among.part(crowd.size, size);
          return (
            <Tap key={id} className={on ? "row on" : "row"} role="radio" aria-checked={on} feel={on ? null : "select"} whileTap={{ scale: 0.985 }} onClick={() => void choose(id, name)}>
              <span className="among-icon"><Icon name="people" size={18} /></span>
              <span className="row-text"><span className="row-title">{name}</span><span className="row-note">{note}</span></span>
              <span className={on ? "check on" : "check"}><Icon name="check" size={16} /></span>
            </Tap>
          );
        })}
      </div>
    </Sheet>
  );
}
