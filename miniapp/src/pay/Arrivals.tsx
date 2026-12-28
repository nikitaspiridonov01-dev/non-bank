import { type Expense, categoryOf } from "@nonbank/core";
import { useEffect, useRef, useState } from "react";
import type { Split, Store } from "../data/store.ts";
import { useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { unnamedTitle } from "../lib/categories.ts";
import { dayAndTime, money } from "../lib/format.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Button, Money, Row, Sheet, Tile } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { type Same, same } from "./same.ts";
import { take } from "./take.ts";
import { p } from "./words.ts";
import "./pay.css";

/** The list has changed: so long after that it is looked through for something that is in it twice. An expense that becomes a split is in it as both for a moment. */
const SETTLED_MS = 1500;

/** The purchase the bot's message is about, on its way to be split: nothing needs to be said about it. */
let opening = "";
export const opens = (id: string): void => { opening = id; };

/** What has just come into the list by itself is said over the bottom of the app; and of a single one, the next thing to do is one tap away. */
export function tell(store: Store, nav: ReturnType<typeof useNav>, expenses: readonly Expense[]): void {
  const news = expenses.filter(({ id }) => id !== opening);
  const [one] = news;
  if (!one) return;
  haptic.success("coin");
  if (news.length > 1) return toast(p.many(news.length));
  const priced = one.amount > 0;
  const name = one.title || unnamedTitle(categoryOf(store.state.categories, one.category), false);
  toast(priced ? `${name} · ${money(one.amount, one.currency)}` : name, {
    label: priced ? p.split : t.howMuch,
    // As it is by then: its kind may have been worked out since.
    run: () => nav.open({ name: "compose", expense: store.state.expenses.find(({ id }) => id === one.id) ?? one, flow: priced }),
  });
}

/** Takes the user's payments into their list, for as long as the app is open, and looks after it that none is in there twice. */
export function Arrivals() {
  const store = useStore();
  const nav = useNav();
  const bought = useApp((state) => state.bought);
  const expenses = useApp((state) => state.expenses);
  const splits = useApp((state) => state.splits);
  // Without a connection nothing is lost: the next look for news brings them again.
  useEffect(() => { void take(store, bought, (fresh) => tell(store, nav, fresh)).catch(() => {}); }, [store, nav, bought]);

  const [twice, setTwice] = useState<Same | null>(null);
  const [open, setOpen] = useState(false);
  /** What was there from the start, and what was asked about since. */
  const known = useRef<Set<string> | null>(null);
  known.current ??= new Set([...expenses, ...splits].map(({ id }) => id));
  useEffect(() => {
    if (open) return;
    let timer = 0;
    const look = () => {
      const now = store.state;
      const found = same(now.expenses, now.splits, now.me.id, known.current!);
      if (!found) return;
      // Not while something is being written, or another question is being asked: this one can wait.
      if (document.querySelector(".compose, .sheet")) return void (timer = window.setTimeout(look, SETTLED_MS));
      setTwice(found);
      setOpen(true);
    };
    timer = window.setTimeout(look, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [store, expenses, splits, open]);
  const answer = (one: boolean) => {
    setOpen(false);
    if (!twice) return;
    known.current!.add(twice.paid.id).add(twice.own.id);
    if (!one) return;
    haptic.success("drop");
    void store.deleteExpense(twice.paid.id).catch(() => {});
    toast(t.expenses.deleted, { label: t.undo, run: () => void store.saveExpense(twice.paid).catch(() => {}) });
  };
  return (
    <Sheet open={open} onClose={() => answer(false)} title={p.twice}>
      {twice && (
        <div className="pay-twice">
          <p>{p.twiceNote}</p>
          <div className="list">
            <Half one={twice.paid} paid={twice.paid} />
            <Half one={twice.own} paid={twice.paid} />
          </div>
          <div className="leave-buttons">
            <Button onClick={() => answer(true)}>{p.keepOne}</Button>
            <Button kind="quiet" onClick={() => answer(false)}>{p.keepBoth}</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** One of the two: when it was, who is in it, and the sum they have in common, which of a split is what the user has paid. */
function Half({ one, paid }: { one: Expense | Split; paid: Expense }) {
  const categories = useApp((state) => state.categories);
  const shared = "members" in one;
  const kind = categoryOf(categories, one.category);
  return (
    <Row left={<Tile emoji={shared ? one.emoji : kind.emoji} came={one === paid && "phone"} />} title={one.title || unnamedTitle(kind, false)}
      note={shared ? `${dayAndTime(one.date)} · ${t.people(one.members.length)}` : dayAndTime(one.date)}
      right={<Money amount={paid.amount} currency={paid.currency} />} />
  );
}
