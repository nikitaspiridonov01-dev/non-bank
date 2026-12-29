import { type Minor, convert, handDrawn } from "@nonbank/core";
import { memo, useMemo } from "react";
import type { State } from "../data/store.ts";
import { overview, nameOf, useApp } from "../data/view.ts";
import { categoryTitle } from "../lib/categories.ts";
import { feed } from "../lib/feed.ts";
import { daysFromToday, money, month } from "../lib/format.ts";
import { Cat } from "../ui/Cat.tsx";
import { Drawn } from "../ui/Pic.tsx";
import { a } from "./words.ts";
import "./talk.css";

/** The one who answers. */
const ROBOT = handDrawn([
  "......YY......",
  "......VV......",
  ".WWWWWWWWWWWW.",
  ".WDDDDDDDDDDW.",
  "VWDCCDDDDCCDWV",
  "VWDCCDDDDCCDWV",
  "VWDDDDDDDDDDWV",
  ".WDDCDDDDCDDW.",
  ".WDDDCCCCDDDW.",
  ".WWWWWWWWWWWW.",
  "..VVWWWWWWVV..",
  "..VVWYWWPWVV..",
  "....WWWWWW....",
  "....VV..VV....",
], { W: "#efe6ff", V: "#a98be0", D: "#2f2144", C: "#7df0c2", Y: "#ffc233", P: "#e8736a" });

/** A question and what it is answered with. */
type Talked = readonly [question: string, answer: string];

/**
 * What the user's own expenses answer: what went on what they spend the most
 * on, who owes them, and what went today. The month is this one, or the last
 * one while this one has nothing yet.
 */
export function talkOf(state: Pick<State, "me" | "people" | "expenses" | "splits" | "categories" | "settings" | "rates" | "debts">, now = Math.floor(Date.now() / 1000)): [kind: Talked, owe: Talked, today: Talked] {
  const { settings: { currency }, rates, categories } = state;
  const spent = feed(state.expenses, state.splits, state.me.id, categories, now).filter(({ income }) => !income);
  const sum = (entries: typeof spent) => entries.reduce((all, { amount, currency: of }) => all + (convert(amount, of, currency, rates) ?? 0), 0);
  const [today, before] = [new Date(now * 1000), new Date(now * 1000)];
  before.setDate(0);
  const of = ({ date }: { date: number }, when: Date) => { const at = new Date(date * 1000); return at.getMonth() === when.getMonth() && at.getFullYear() === when.getFullYear(); };
  const when = spent.some((entry) => of(entry, today)) || !spent.some((entry) => of(entry, before)) ? today : before;
  const kinds = new Map<string, Minor>();
  for (const entry of spent) if (of(entry, when)) kinds.set(entry.category, (kinds.get(entry.category) ?? 0) + sum([entry]));
  const [most] = [...kinds].sort(([, one], [, other]) => other - one);
  const category = categories.find(({ id }) => id === most?.[0]) ?? categories[0]!;
  const { open, currency: owed } = overview(state);
  const debtor = open.find(({ amount }) => amount > 0);
  return [
    [a.scene.kind(categoryTitle(category), month(when.getTime() / 1000)), money(most?.[1] ?? 0, currency)],
    [a.scene.owe, debtor ? `${nameOf(state, debtor.id)}: ${money(debtor.amount, owed)}` : a.scene.nobody],
    [a.scene.today, money(sum(spent.filter(({ date }) => daysFromToday(date, now * 1000) === 0)), currency)],
  ];
}

export function useTalk(): ReturnType<typeof talkOf> {
  const { me, people, expenses, splits, categories, settings, rates, debts } = useApp((now) => now);
  return useMemo(() => talkOf({ me, people, expenses, splits, categories, settings, rates, debts }), [me, people, expenses, splits, categories, settings, rates, debts]);
}

/**
 * What it is about, at a glance: the user's cat asks, and the machine across
 * from it answers with the user's own numbers. Where nothing is to move, the
 * first question has been answered.
 */
export const Talk = memo(function Talk() {
  const me = useApp((state) => state.me.id);
  const talk = useTalk();
  return (
    <div className="talk" aria-hidden="true">
      {talk.map(([question, answer], at) => (
        <div key={at} className="talk-turn" data-at={at}>
          <p className="talk-asks"><span>{question}</span></p>
          <p className="talk-says"><span>{answer}</span></p>
        </div>
      ))}
      <i className="talk-cat"><Cat id={me} size={70} /></i>
      <i className="talk-robot"><Drawn art={ROBOT} size={64} /></i>
    </div>
  );
});
