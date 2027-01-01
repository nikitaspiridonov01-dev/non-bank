import { describe, expect, it } from "vitest";
import {
  type Books, type Member, type SplitOfGroup, type Taker,
  SIMPLE_FROM, addSums, balances, groupBalances, planOf, simplify, takingPart,
} from "../src/index.ts";
import { seeded } from "./random.ts";

type Debt = [from: string, to: string, amount: number];

const said = (debts: Debt[]) => simplify(debts).map(({ from, to, amount }) => `${from}>${to} ${amount}`);
/** What everyone gets on the whole: below zero, what they pay. */
const nets = (debts: Iterable<readonly [string, string, number]>) => {
  const sums = new Map<string, number>();
  for (const [from, to, amount] of debts) {
    sums.set(from, (sums.get(from) ?? 0) - amount);
    sums.set(to, (sums.get(to) ?? 0) + amount);
  }
  return Object.fromEntries([...sums].filter(([, sum]) => sum !== 0).sort());
};

describe("simplify", () => {
  it("takes the one in the middle out", () => {
    expect(said([["ann", "bob", 10], ["bob", "cy", 10]])).toEqual(["ann>cy 10"]);
    // As far as it goes: what is left stays between the two it was between.
    expect(said([["ann", "bob", 10], ["bob", "cy", 4]])).toEqual(["ann>bob 6", "ann>cy 4"]);
    expect(said([["ann", "bob", 4], ["bob", "cy", 10]])).toEqual(["ann>cy 4", "bob>cy 6"]);
    // A longer way is one transfer as well.
    expect(said([["ann", "bob", 10], ["bob", "cy", 10], ["cy", "dee", 10]])).toEqual(["ann>dee 10"]);
  });

  it("is nothing where everyone owes the next one round a circle", () => {
    expect(said([["ann", "bob", 10], ["bob", "cy", 10], ["cy", "ann", 10]])).toEqual([]);
    expect(said([["ann", "bob", 10], ["bob", "cy", 10], ["cy", "ann", 4]])).toEqual(["ann>cy 6"]);
  });

  it("sets what two owe each other against each other", () => {
    expect(said([["ann", "bob", 10], ["bob", "ann", 4]])).toEqual(["ann>bob 6"]);
    expect(said([["ann", "bob", 10], ["bob", "ann", 10]])).toEqual([]);
    expect(said([["ann", "bob", -10]])).toEqual(["bob>ann 10"]);
    expect(said([["ann", "bob", 0], ["ann", "ann", 5]])).toEqual([]);
  });

  it("leaves alone what cannot be fewer", () => {
    // Nobody is sent to pay a stranger where that saves nothing.
    expect(said([["ann", "cy", 10], ["bob", "dee", 10]])).toEqual(["ann>cy 10", "bob>dee 10"]);
    expect(said([["cy", "ann", 30], ["dee", "ann", 20]])).toEqual(["cy>ann 30", "dee>ann 20"]);
    expect(said([])).toEqual([]);
  });

  it("makes three transfers of four where two people each pay the same two", () => {
    expect(said([["cy", "ann", 10], ["cy", "bob", 20], ["dee", "ann", 20], ["dee", "bob", 10]])).toEqual(["cy>bob 30", "dee>ann 30"]);
    // Where the sums don't come out even, three are left: the smallest of the four is gone.
    const trip: Debt[] = [["cy", "ann", 12], ["cy", "bob", 23], ["dee", "ann", 28], ["dee", "bob", 2]];
    expect(said(trip)).toEqual(["cy>ann 10", "cy>bob 25", "dee>ann 30"]);
    expect(nets(simplify(trip).map(({ from, to, amount }) => [from, to, amount] as const))).toEqual(nets(trip));
  });

  it("is a trip of four as anyone would settle it", () => {
    // Ann paid the dinner for all, Bob the house; what Ann owes Bob for the house is more than he owes her for the dinner.
    const trip: Debt[] = [["bob", "ann", 10], ["cy", "ann", 10], ["dee", "ann", 10], ["ann", "bob", 20], ["cy", "bob", 20], ["dee", "bob", 20]];
    expect(said(trip)).toEqual(["cy>bob 30", "dee>ann 10", "dee>bob 20"]);
  });

  it("gives everyone the same sum as before, in no more transfers, whatever the order they are told in", () => {
    const random = seeded(7);
    const ids = ["u1", "u2", "u3", "p4", "p5", "u6", "p7"];
    for (let round = 0; round < 600; round++) {
      const people = ids.slice(0, 2 + Math.floor(random() * (ids.length - 1)));
      const debts: Debt[] = Array.from({ length: Math.floor(random() * 14) }, () => {
        const from = people[Math.floor(random() * people.length)]!;
        const to = people.filter((id) => id !== from)[Math.floor(random() * (people.length - 1))]!;
        return [from, to, 1 + Math.floor(random() * (random() < 0.3 ? 5 : 900))];
      });
      const plan = simplify(debts);
      const moves = plan.map(({ from, to, amount }) => [from, to, amount] as const);
      expect(nets(moves)).toEqual(nets(debts));
      // Nobody both pays and gets, and nothing is listed for nothing or twice.
      const [paying, getting] = [new Set(plan.map(({ from }) => from)), new Set(plan.map(({ to }) => to))];
      expect([...paying].filter((id) => getting.has(id))).toEqual([]);
      expect(plan.every(({ amount }) => amount > 0 && Number.isInteger(amount))).toBe(true);
      expect(new Set(plan.map(({ from, to }) => `${from} ${to}`)).size).toBe(plan.length);
      expect(plan.length).toBeLessThanOrEqual(Math.max(paying.size + getting.size - 1, 0));
      // No more of them than there were between pairs, and no more money on the way.
      const pairs = new Map<string, number>();
      for (const [from, to, amount] of debts) {
        const [a, b] = from < to ? [from, to] : [to, from];
        pairs.set(`${a} ${b}`, (pairs.get(`${a} ${b}`) ?? 0) + (from === a ? amount : -amount));
      }
      const before = [...pairs.values()].filter((sum) => sum !== 0);
      expect(plan.length).toBeLessThanOrEqual(before.length);
      expect(plan.reduce((sum, { amount }) => sum + amount, 0)).toBeLessThanOrEqual(before.reduce((sum, amount) => sum + Math.abs(amount), 0));
      expect(simplify([...debts].reverse())).toEqual(plan);
      // What is simple stays as it is.
      expect(simplify(moves)).toEqual(plan);
    }
  });
});

describe("takingPart", () => {
  it("is whoever sees the group, and friends without Telegram", () => {
    expect(takingPart(["u2", "u3", "p4", "9f3k"], ["u2"])).toEqual(["u2", "p4", "9f3k"]);
    expect(takingPart([], [])).toEqual([]);
    expect(SIMPLE_FROM).toBe(3);
  });
});

describe("planOf", () => {
  const books = (mine: Books["mine"], others: Books["others"] = []): Books => ({ mine, others });
  const moves = (takers: Taker[]) => planOf(takers).moves.map(([from, to, currency, amount]) => `${from}>${to} ${amount} ${currency}`);
  const shifts = (takers: Taker[], me: string) => Object.fromEntries(planOf(takers).shifts(me).map(([person, currency, amount]) => [`${person} ${currency}`, amount]));
  // Ann owes Bob 10, Bob owes Cy 10, as each of them has it.
  const chain: Taker[] = [
    { id: "u1", books: books([["u2", "EUR", -10]]) },
    { id: "u2", books: books([["u1", "EUR", 10], ["u3", "EUR", -10]]) },
    { id: "u3", books: books([["u2", "EUR", 10]]) },
  ];

  it("makes one plan of what everyone says, and tells each what it changes for them", () => {
    expect(moves(chain)).toEqual(["u1>u3 10 EUR"]);
    // Added to what each app has itself: Ann owes Bob nothing and Cy 10, Bob is out of it, Cy gets it from Ann.
    expect(shifts(chain, "u1")).toEqual({ "u2 EUR": 10, "u3 EUR": -10 });
    expect(shifts(chain, "u2")).toEqual({ "u1 EUR": -10, "u3 EUR": 10 });
    expect(shifts(chain, "u3")).toEqual({ "u1 EUR": 10, "u2 EUR": -10 });
    expect(shifts(chain, "u9")).toEqual({});
  });

  it("changes nothing where there is nothing to shorten", () => {
    const plain: Taker[] = [{ id: "u1", books: books([["u2", "EUR", -10], ["u3", "EUR", -5]]) }, { id: "u2", books: null }, { id: "u3", books: null }];
    expect(moves(plain)).toEqual(["u1>u2 10 EUR", "u1>u3 5 EUR"]);
    expect(shifts(plain, "u1")).toEqual({});
    expect(moves([])).toEqual([]);
    expect(moves([{ id: "u1", books: null }, { id: "u2", books: null }, { id: "p3" }])).toEqual([]);
  });

  it("takes only what two apps both say, and leaves the rest owed as it was", () => {
    // Bob has not looked for news: Ann owes him 25 by now, he knows of 10.
    const ahead: Taker[] = [{ ...chain[0]!, books: books([["u2", "EUR", -25]]) }, chain[1]!, chain[2]!];
    expect(moves(ahead)).toEqual(["u1>u3 10 EUR"]);
    // For Ann: 25 to Bob as her app has it, less 10 that go to Cy. Fifteen stay owed to Bob.
    expect(shifts(ahead, "u1")).toEqual({ "u2 EUR": 10, "u3 EUR": -10 });
    // One says the other way round: nothing of it is sure.
    const apart: Taker[] = [{ ...chain[0]!, books: books([["u2", "EUR", 10]]) }, chain[1]!, chain[2]!];
    expect(moves(apart)).toEqual(["u2>u3 10 EUR"]);
    expect(shifts(apart, "u1")).toEqual({});
    // One says nothing of the other any more: it was paid, and the other has not heard.
    const paid: Taker[] = [{ ...chain[0]!, books: books([]) }, chain[1]!, chain[2]!];
    expect(moves(paid)).toEqual(["u2>u3 10 EUR"]);
  });

  it("takes someone whose app has said nothing yet to agree", () => {
    const quiet: Taker[] = [chain[0]!, { id: "u2", books: null }, chain[2]!];
    expect(moves(quiet)).toEqual(["u1>u3 10 EUR"]);
    expect(shifts(quiet, "u2")).toEqual({ "u1 EUR": -10, "u3 EUR": 10 });
    const alone: Taker[] = [{ id: "u1", books: books([["u2", "EUR", -10], ["u3", "EUR", 10]]) }, { id: "u2", books: null }, { id: "u3", books: null }];
    expect(moves(alone)).toEqual(["u3>u2 10 EUR"]);
    expect(shifts(alone, "u1")).toEqual({ "u2 EUR": 10, "u3 EUR": -10 });
  });

  it("has friends without Telegram spoken for by those who keep their debts", () => {
    // Dan owes Ann 10, Ann owes Vera 10; Dan owes Vera 7 by a split Ann made, and 2 by one of Bob's.
    const trip: Taker[] = [
      { id: "u1", books: books([["dan", "EUR", 10], ["vera", "EUR", -10]], [["dan", "vera", "EUR", 7]]) },
      { id: "u2", books: books([], [["dan", "vera", "EUR", 2], ["vera", "dan", "EUR", 1]]) },
      { id: "dan" }, { id: "vera" },
    ];
    expect(moves(trip)).toEqual(["dan>vera 18 EUR"]);
    expect(shifts(trip, "u1")).toEqual({ "dan EUR": -10, "vera EUR": 10 });
    expect(shifts(trip, "u2")).toEqual({});
    // What a friend without Telegram is said to owe is not asked of them again.
    expect(moves([{ id: "u1", books: books([["dan", "EUR", 10]]) }, { id: "dan", books: undefined }, { id: "vera" }])).toEqual(["dan>u1 10 EUR"]);
  });

  it("keeps currencies apart, and leaves out whoever does not take part", () => {
    const mixed: Taker[] = [
      { id: "u1", books: books([["u2", "EUR", -10], ["u2", "RSD", 500], ["u7", "EUR", -99], ["u1", "EUR", 5]]) },
      { id: "u2", books: books([["u1", "EUR", 10], ["u1", "RSD", -500], ["u3", "EUR", -10], ["u3", "RSD", 500]]) },
      { id: "u3", books: books([["u2", "EUR", 10], ["u2", "RSD", -500]], [["u7", "u1", "EUR", 3]]) },
    ];
    expect(moves(mixed)).toEqual(["u1>u3 10 EUR", "u3>u1 500 RSD"]);
    expect(shifts(mixed, "u1")).toEqual({ "u2 EUR": 10, "u3 EUR": -10, "u2 RSD": -500, "u3 RSD": 500 });
  });

  it("comes to nothing in sum for everyone, and to the plan for those whose apps agree", () => {
    const random = seeded(11);
    const ids = ["u1", "u2", "u3", "u4", "dan", "vera"];
    for (let round = 0; round < 300; round++) {
      const people = ids.filter((_, i) => i < 2 || random() < 0.7);
      /** What stands between each two, as it really is. */
      const real = new Map<string, number>();
      for (const a of people) for (const b of people) if (a < b && random() < 0.6) real.set(`${a} ${b}`, Math.floor(random() * 200) - 100);
      const owed = (a: string, b: string) => (a < b ? real.get(`${a} ${b}`) ?? 0 : -(real.get(`${b} ${a}`) ?? 0));
      const apps = people.filter((id) => id.startsWith("u"));
      const takers: Taker[] = people.map((id) => {
        if (!id.startsWith("u")) return { id };
        if (random() < 0.15) return { id, books: null };
        // Some are behind: they say what was, not what is.
        const behind = random() < 0.25;
        return {
          id,
          books: {
            mine: people.filter((other) => other !== id).map((other): Books["mine"][number] => [other, "EUR", owed(id, other) + (behind ? Math.floor(random() * 40) - 20 : 0)]),
            others: id === apps[0] ? [["dan", "vera", "EUR", -owed("dan", "vera")]] : [],
          },
        };
      });
      const plan = planOf(takers);
      for (const id of people) {
        const mine = plan.shifts(id);
        expect(mine.reduce((sum, [, , amount]) => sum + amount, 0)).toBe(0);
        // The same seen from the other side.
        for (const [person, currency, amount] of mine) expect(plan.shifts(person)).toContainEqual([id, currency, -amount]);
      }
      // Everyone gets or pays on the whole what their app says, with its shifts: the plan plus what did not go into it.
      for (const taker of takers) {
        if (!taker.books) continue;
        const shown = new Map(taker.books.mine.map(([person, , amount]) => [person, amount]));
        for (const [person, , amount] of plan.shifts(taker.id)) shown.set(person, (shown.get(person) ?? 0) + amount);
        const told = taker.books.mine.reduce((sum, [, , amount]) => sum + amount, 0);
        expect([...shown.values()].reduce((sum, amount) => sum + amount, 0)).toBe(told);
      }
    }
  });
});

describe("balances by group, where a group's debts are simplified", () => {
  const NOW = 1_718_452_800;
  let days = 0;
  const thing = (kind: "expense" | "payback", rows: [string, number, number][], group?: string | null, currency = "USD"): SplitOfGroup => {
    days += 1;
    const members: Member[] = rows.map(([id, paid, owed]) => ({ id, paid, owed }));
    return { id: `s${String(days).padStart(5, "0")}`, kind, group, currency, date: NOW - (100_000 - days) * 3600, members };
  };
  const owes = (person: string, amount: number, group?: string | null) => thing("expense", [["me", amount, 0], [person, 0, amount]], group);
  const iOwe = (person: string, amount: number, group?: string | null) => thing("expense", [["me", 0, amount], [person, amount, 0]], group);
  const paysMe = (person: string, amount: number, group?: string | null) => thing("payback", [[person, amount, 0], ["me", 0, amount]], group);
  const iPay = (person: string, amount: number, group?: string | null) => thing("payback", [["me", amount, 0], [person, 0, amount]], group);
  const trip = new Map([["trip", new Set(["A", "B"])]]);
  const parts = (splits: SplitOfGroup[], simplified = trip) =>
    Object.fromEntries([...groupBalances(splits, "me", NOW, simplified)].map(([group, people]) => [group || "outside", Object.fromEntries([...people].map(([id, sums]) => [id, sums.USD]))]));

  it("are the sums of what is in the group", () => {
    expect(parts([owes("A", 50, "trip"), iOwe("B", 20, "trip"), owes("A", 7)])).toEqual({ trip: { A: 50, B: -20 }, outside: { A: 7 } });
    expect(parts([owes("A", 50, "trip"), iOwe("A", 50, "trip")])).toEqual({});
  });

  it("keep money handed over in the group there, also where nothing is owed between the two in it", () => {
    // The plan of the group says so, and the payment is for that: it must not pay what is open elsewhere.
    expect(parts([iOwe("A", 5), iPay("A", 10, "trip")])).toEqual({ trip: { A: 10 }, outside: { A: -5 } });
    expect(parts([owes("A", 50, "trip"), owes("A", 7), paysMe("A", 60, "trip")])).toEqual({ trip: { A: -10 }, outside: { A: 7 } });
    // Without the group being simplified it pays what else is open, as ever.
    expect(parts([iOwe("A", 5), iPay("A", 10, "trip")], new Map())).toEqual({ trip: { A: 5 } });
  });

  it("have money handed over elsewhere pay what is open outside first, and the rest count in the group", () => {
    expect(parts([iOwe("A", 5), iPay("A", 15)])).toEqual({ trip: { A: 10 } });
    expect(parts([iOwe("A", 5), iPay("A", 5)])).toEqual({});
    expect(parts([iOwe("A", 5), iPay("A", 3)])).toEqual({ outside: { A: -2 } });
    // What is owed in the group is paid by what is left, whenever it came to be owed.
    expect(parts([iOwe("A", 30, "trip"), iOwe("A", 5), iPay("A", 35)])).toEqual({});
    expect(parts([iOwe("A", 30, "trip"), iOwe("A", 5, "flat"), iPay("A", 20)])).toEqual({ trip: { A: -15 } });
    // Nothing is ahead outside for what comes later: it stands in the group.
    expect(parts([iPay("A", 10), iOwe("A", 4)])).toEqual({ trip: { A: 10 }, outside: { A: -4 } });
    expect(parts([iPay("A", 10), iOwe("A", 4)], new Map())).toEqual({ outside: { A: 6 } });
  });

  it("are as ever with someone who does not take part", () => {
    expect(parts([owes("C", 50, "trip"), owes("C", 7), paysMe("C", 60, "trip")])).toEqual({ trip: { C: -3 } });
    expect(parts([iOwe("C", 5), iPay("C", 15)])).toEqual({ outside: { C: 10 } });
  });

  it("count what is left in the first of several groups the two share, the same one for both of them", () => {
    const two = new Map([["trip", new Set(["A"])], ["flat", new Set(["A", "B"])]]);
    expect(parts([iPay("A", 10)], two)).toEqual({ flat: { A: 10 } });
    expect(parts([iPay("B", 10)], two)).toEqual({ flat: { B: 10 } });
  });

  it("add up to the balance with each person, and are the same from the other side", () => {
    const random = seeded(31);
    const ids = ["me", "A", "B", "C"];
    const groups = ["trip", "flat", "office", null, undefined];
    const one = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
    /** Who takes part in which group: C in none of them. */
    const inside: Record<string, string[]> = { trip: ["me", "A", "B"], flat: ["me", "A"] };
    const seenBy = (id: string) => new Map(Object.entries(inside).filter(([, people]) => people.includes(id)).map(([group, people]) => [group, new Set(people.filter((other) => other !== id))]));
    for (let round = 0; round < 400; round++) {
      const splits = Array.from({ length: 1 + Math.floor(random() * 14) }, (): SplitOfGroup => {
        const amount = 1 + Math.floor(random() * 60);
        const from = one(ids);
        const to = one(ids.filter((id) => id !== from));
        if (random() < 0.4) return thing("payback", [[from, amount, 0], [to, 0, amount]], one(groups), one(["USD", "EUR"]));
        const people = [from, ...ids.filter((id) => id !== from && random() < 0.6)];
        return thing("expense", people.map((id, i) => [id, i === 0 ? amount * people.length : 0, amount]), one(groups), one(["USD", "EUR"]));
      });
      const whole = balances(splits, "me", NOW);
      const mine = groupBalances(splits, "me", NOW, seenBy("me"));
      const sums = new Map(ids.slice(1).map((id) => [id, [...mine.values()].reduce((all, people) => addSums(all, people.get(id) ?? {}), {})]));
      for (const [id, sum] of sums) expect(sum).toEqual(whole.get(id) ?? {});
      for (const id of ids.slice(1)) {
        const theirs = groupBalances(splits, id, NOW, seenBy(id));
        for (const group of new Set([...mine.keys(), ...theirs.keys()])) {
          expect(addSums(mine.get(group)?.get(id) ?? {}, theirs.get(group)?.get("me") ?? {})).toEqual({});
        }
      }
      for (const people of mine.values()) for (const sum of people.values()) expect(Object.values(sum).every((amount) => amount !== 0) && Object.keys(sum).length > 0).toBe(true);
    }
  });
});
