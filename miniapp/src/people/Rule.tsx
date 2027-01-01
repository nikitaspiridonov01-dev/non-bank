// Which splits a group takes by itself.
//
// A group has a rule (rules.ts of core), one for everyone who sees it. The
// app calls it adding by itself: off, as every group begins; every split of
// all its people; or every split among any of them. It says which splits
// are in the group, and holds at every moment: with another rule, splits
// come into the group and leave it, for everyone in it, and the bot tells
// the others who has set it. So the group is the same list for all of
// them, and what two of them owe each other in it is the same sum for both.
// A key under the name of the group says which rule it has and opens the
// choice; a group that is only being made has the same key under the field
// of its name.

import type { GroupRule } from "@nonbank/core";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, Tap } from "../ui/kit.tsx";
import { f } from "./words.ts";

/**
 * The key that says the rule in a few words, and opens the choice. Between
 * the user and one `friend` the two rules that take anything are one, and
 * are said by the name of that friend where the language can.
 */
export function RuleKey({ rule, friend, onClick }: { rule: GroupRule; friend: string | null; onClick: () => void }) {
  return (
    <Tap className="group-rule" onClick={onClick}>
      <Icon name="sliders" size={15} />
      <span>{rule === "marked" ? f.ruleKey.marked : friend === null ? f.ruleKey[rule] : f.ruleKey.pair(friend)}</span>
      <Icon name="next" size={13} />
    </Tap>
  );
}

/**
 * The choice itself, in a sheet. Between the user and one `friend` the two
 * rules that take anything are offered once. With `moving` the group is
 * there: the button says how many of the splits there are come into it or
 * leave it with what is picked, and `onSave` saves it. Without, the group
 * is only being made, and `onSave` is given what was picked.
 */
export function Rule({ before, friend, moving, onSave }: {
  before: GroupRule; friend: string | null;
  moving?: ((rule: GroupRule) => { coming: number; going: number }) | undefined; onSave: (rule: GroupRule, moved: { coming: number; going: number }) => unknown;
}) {
  const [picked, setPicked] = useState(before);
  const [busy, setBusy] = useState(false);
  const offered: readonly GroupRule[] = friend === null ? ["marked", "exact", "inside"] : ["marked", before === "inside" ? "inside" : "exact"];
  const count = useMemo(() => (picked === before || !moving ? { coming: 0, going: 0 } : moving(picked)), [picked, before, moving]);
  const save = async () => {
    setBusy(true);
    try {
      await onSave(picked, count);
    } finally {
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
      <Button busy={busy} onClick={() => void save()}>{picked === before || !moving ? t.done : f.ruleSave(count.coming, count.going)}</Button>
    </>
  );
}
