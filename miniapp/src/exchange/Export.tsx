// The user's splits as a file other apps for splitting expenses take in:
// the table Splitwise writes, which most of them read, or the bills of
// IHateMoney. The bot sends it to the user's chat, like any export.

import { categoryOf } from "@nonbank/core";
import { dayOf, toWrite, writeBills, writeTable } from "@nonbank/core/exchange";
import { useMemo, useState } from "react";
import { ApiFailure } from "../data/api.ts";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { categoryTitle } from "../lib/categories.ts";
import { useGroups } from "../lib/groups.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Row, Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { x } from "./words.ts";
import "./exchange.css";

type Kind = "table" | "bills";

/** `allow` asks Telegram to let the bot write to the user; `onSent` is called once the file is on its way. */
export function OtherAppSheet({ open, onClose, onSent, allow }: { open: boolean; onClose: () => void; onSent: () => void; allow: () => Promise<boolean> }) {
  const store = useStore();
  const { me, people, splits, categories } = useApp((s) => s);
  const groups = useGroups();
  /** Whose splits: "" for everyone's, a group's id, or a friend's. */
  const [scope, setScope] = useState("");
  const [sending, setSending] = useState<Kind | null>(null);

  // Only those there is something to write about.
  const friends = useMemo(() => {
    const met = new Set(splits.flatMap((split) => split.members.map((member) => member.id)));
    return people.filter((person) => met.has(person.id));
  }, [people, splits]);
  const written = useMemo(() => {
    // Of a group, what was shared in it: also with someone who isn't in it any more, and nothing its people shared elsewhere.
    const group = groups.some((one) => one.id === scope);
    const only = scope === "" || group ? null : new Set([me.id, scope]);
    return toWrite(group ? splits.filter((split) => split.group === scope) : splits, { only, me: me.id, categoryTitle: (id) => categoryTitle(categoryOf(categories, id)) });
  }, [splits, groups, scope, me.id, categories]);

  const send = async (kind: Kind) => {
    if (sending !== null) return;
    if (written.entries.length === 0) {
      haptic.error();
      toast(x.count(0));
      return;
    }
    const names = written.people.map((id) => (id === me.id ? me.name : people.find((person) => person.id === id)?.name ?? t.someone));
    const now = Math.floor(Date.now() / 1000);
    const text = kind === "table" ? writeTable(names, written.entries, now) : writeBills(names, written.entries);
    const file = () => store.desk.api("file_send", { name: `non-bank-${kind === "table" ? "splitwise" : "bills"}-${dayOf(now)}.csv`, kind: "other", file: text });
    setSending(kind);
    try {
      try {
        await file();
      } catch (error) {
        // The bot may not write yet: Telegram asks, and with a yes the file goes after all.
        if (!(error instanceof ApiFailure) || error.code !== "cant_write" || !(await allow())) throw error;
        await file();
      }
      haptic.success();
      toast(t.settings.exported);
      onSent();
    } catch (error) {
      haptic.error();
      toast(error instanceof ApiFailure && error.code === "too_often" ? t.settings.oneAtATime : explain(error));
    } finally {
      setSending(null);
    }
  };
  const mark = (kind: Kind) => (sending === kind ? <span className="spinner" /> : <Icon name="next" size={18} />);
  const chip = (id: string, label: string, picture?: React.ReactNode) => (
    <Tap key={id} className={scope === id ? "chip on" : "chip"} role="radio" aria-checked={scope === id} feel="select" onClick={() => setScope(id)}>{picture}{label}</Tap>
  );
  return (
    <Sheet open={open} onClose={onClose} title={x.other}>
      <div className="settings-sheet other-app">
        <p className="leave-note">{x.otherHow}</p>
        {(friends.length > 0 || groups.length > 0) && (
          <div className="chips other-app-chips" role="radiogroup" aria-label={x.whose}>
            {chip("", x.everyone)}
            {groups.filter((group) => splits.some((split) => split.group === group.id)).map((group) => chip(group.id, group.name, <Icon name="people" size={16} />))}
            {friends.map((person) => chip(person.id, person.name, <span className="chip-cat"><Cat id={person.id} size={20} /></span>))}
          </div>
        )}
        <p className="other-app-count">{x.count(written.entries.length)}</p>
        <div className="list">
          <Row left={<span className="tile"><Icon name="table" /></span>} title={x.table} note={x.tableNote} right={mark("table")} onClick={() => void send("table")} />
          <Row left={<span className="tile"><Icon name="file" /></span>} title={x.bills} note={x.billsNote} right={mark("bills")} onClick={() => void send("bills")} />
        </div>
      </div>
    </Sheet>
  );
}
