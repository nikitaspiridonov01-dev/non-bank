// A receipt everyone ticks their own items of (core `Waiting`), in the app's
// store against the real server code: what the demo's button asks, the ticks
// themselves, and the hand that shares out what they leave over.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Store } from "../src/data/store.ts";
import { ASKED, RECEIPT, receiptLines } from "../src/demo/receipt.ts";
import { fill } from "../src/demo/story.ts";
import { type BotMessage, CAST, World } from "../src/demo/world.ts";
import { type Draft, draftProblem, fromSplit, toSplit, waits } from "../src/lib/draft.ts";

let world: World;
let messages: BotMessage[];

beforeEach(async () => {
  world = await World.create(async (w) => { await fill(w); });
  world.latency = 0;
  messages = [];
  world.messages.on((message) => void messages.push(message));
});

afterEach(() => world.close());

const open = async (who: "alex" | "boris" | "dan") => {
  const store = world.store(who);
  await store.start();
  return store;
};
const [ALEX, MILA, BORIS] = [`u${CAST.alex.id}`, `u${CAST.mila.id}`, `u${CAST.boris.id}`];
const sushi = (store: Store) => store.state.splits.find((split) => split.title === ASKED.store)!;
const said = () => messages.splice(0).map((message) => [message.to, message.html.replace(/<\/?b>/g, ""), ...message.buttons.map((button) => `${button.text} → ${button.url?.split("startapp=")[1]}`)]);
const owed = (store: Store) => Object.fromEntries(sushi(store).members.map((member) => [member.id, member.owed]));

describe("a friend asks what was theirs", () => {
  it("is a split that waits for the reader alone, and the bot asks with a button that opens the ticking", async () => {
    const alex = await open("alex");
    await world.askToTick("alex");
    await alex.refresh();
    const split = sushi(alex);
    expect(split).toMatchObject({ mode: "items", total: 5560, waiting: { todo: [ALEX] }, hasLines: true, createdBy: BORIS });
    // Nobody owes anybody yet: Boris, who paid, has all of it.
    expect(owed(alex)).toEqual({ [BORIS]: 5560, [ALEX]: 0, [MILA]: 0 });
    expect(said()).toEqual([["alex", `🍣 Boris asks which items of “${ASKED.store}” were yours, €55.60 in total.`, `Tick my items → m_${split.id}`]]);
    // What Boris and Mila have ticked is there to see; two lines are nobody's yet.
    const { lines } = await alex.details(split.id);
    expect(lines.filter((line) => line.assignees.length === 0).map((line) => line.name)).toEqual(["California roll", "Mochi"]);
    expect(lines.some((line) => line.assignees.includes(ALEX))).toBe(false);
  });

  it("asks Boris when it is Boris who looks, and Alex is the one who paid", async () => {
    const boris = await open("boris");
    await world.askToTick("boris");
    await boris.refresh();
    expect(sushi(boris)).toMatchObject({ waiting: { todo: [BORIS] }, createdBy: ALEX });
    expect(said().map(([to]) => to)).toEqual(["boris"]);
  });
});

describe("the ticks", () => {
  let alex: Store;
  let boris: Store;
  let id: string;
  beforeEach(async () => {
    [alex, boris] = [await open("alex"), await open("boris")];
    await world.askToTick("alex");
    await Promise.all([alex.refresh(), boris.refresh()]);
    id = sushi(alex).id;
    messages = [];
  });

  it("share it out when they are the last ones and every item is somebody's", async () => {
    expect(await alex.claim(id, ["a0", "a1", "a3", "a6"])).toBe(true);
    expect(sushi(alex).waiting).toBeFalsy();
    // Nigiri 780 by two, the roll and the mochi alone, the soup by three: 390 + 890 + 360 + 540.
    expect(owed(alex)).toEqual({ [BORIS]: 1970, [ALEX]: 2180, [MILA]: 1410 });
    expect(alex.state.debts.get(BORIS)).toMatchObject({ EUR: expect.any(Number) });
    await boris.refresh();
    expect(sushi(boris).waiting).toBeFalsy();
    expect(said()).toEqual([["boris", `🍣 Everyone ticked their items in “${ASKED.store}”, €55.60 in total.\nYou get back €35.90.`, `Open → s_${id}`]]);
    // There is nothing more to say then: the app is told so, and shows the split as it is.
    await expect(alex.claim(id, [])).rejects.toMatchObject({ code: "conflict" });
    expect(owed(alex)).toEqual({ [BORIS]: 1970, [ALEX]: 2180, [MILA]: 1410 });
  });

  it("leave it waiting for a hand when something is still nobody's, and that hand finishes it", async () => {
    expect(await alex.claim(id, ["a1", "a3"])).toBe(false);
    expect(sushi(alex)).toMatchObject({ waiting: { todo: [] } });
    expect(owed(alex)).toEqual({ [BORIS]: 5560, [ALEX]: 0, [MILA]: 0 });
    await boris.refresh();
    expect(said()).toEqual([[
      "boris", `🧾 Everyone ticked their items in “${ASKED.store}”, but 1 item is still nobody’s. Share it out, and the split is done.`, `Finish the split → s_${id}`,
    ]]);
    // Said again, differently, for as long as it waits.
    expect(await alex.claim(id, ["a1"])).toBe(false);
    await boris.refresh();
    messages = [];
    // Boris opens it to share out the rest: it still waits, and may be left so.
    const split = sushi(boris);
    const draft = fromSplit(split, (await boris.details(id)).lines);
    expect([waits(draft), draftProblem(draft)]).toEqual([true, null]);
    // The mochi goes to Mila: nothing is left over, and it is a split like any other.
    const given: Draft = { ...draft, lines: draft.lines.map((line) => (line.name === "Mochi" ? { ...line, assignees: [MILA] } : line)) };
    expect(waits(given)).toBe(false);
    const { data, lines } = toSplit(given, split.date);
    await boris.saveSplit(id, split.version, data, lines, { wait: false });
    expect(sushi(boris).waiting).toBeFalsy();
    expect(Object.values(owed(boris)).reduce((sum, each) => sum + each, 0)).toBe(5560);
    expect(owed(boris)[ALEX]).toBe(890);
    await alex.refresh();
    expect(sushi(alex).waiting).toBeFalsy();
    // The others hear what it comes to for them, as after any change.
    expect(said()).toEqual([["alex", `✏️ Boris changed “${ASKED.store}”: it is shared out now.\nYou owe €8.90.`, `Open → s_${id}`]]);
  });
});

describe("handing a receipt over on the way", () => {
  it("saves it to wait for the friends, who see it at once and are asked by the bot", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    const people = [ALEX, MILA, BORIS];
    // Alex has ticked their own on the sample receipt, and leaves the rest to the two friends.
    const read = receiptLines();
    const lines = read.map((line, i) => (line.kind === "item" && i < 2 ? { ...line, assignees: [ALEX] } : line));
    const draft: Draft = {
      title: RECEIPT.store, emoji: "🍕", category: "food", note: "", currency: RECEIPT.currency, date: 1_798_700_000, mode: "items", total: "",
      people, owed: {}, paid: ALEX, lines, waiting: { todo: [MILA, BORIS] },
    };
    expect([waits(draft), draftProblem(draft)]).toEqual([true, null]);
    const { data, lines: kept } = toSplit(draft, 1_798_700_000);
    const id = world.newId();
    await alex.saveSplit(id, 0, data, kept, { wait: false });
    expect(alex.state.splits.find((split) => split.id === id)).toMatchObject({ waiting: { todo: [MILA, BORIS] } });
    await boris.refresh();
    const theirs = boris.state.splits.find((split) => split.id === id)!;
    expect(theirs).toMatchObject({ waiting: { todo: [MILA, BORIS] } });
    expect(theirs.members.find((member) => member.id === BORIS)).toMatchObject({ owed: 0 });
    expect(said()).toEqual([["boris", `🍕 Alex asks which items of “${RECEIPT.store}” were yours, €${(data.total / 100).toFixed(2)} in total.`, `Tick my items → m_${id}`]]);
    // Boris ticks: Mila is still waited for, and Alex, who made it, hears of it.
    const item = kept.find((line) => line.kind === "item" && line.assignees.length === 0)!;
    expect(await boris.claim(id, [item.id])).toBe(false);
    expect(boris.state.splits.find((split) => split.id === id)).toMatchObject({ waiting: { todo: [MILA] } });
    expect(said()).toEqual([["alex", `✅ Boris ticked their items in “${RECEIPT.store}”. Waiting for 1 more person.`, `Open → s_${id}`]]);
    await alex.refresh();
    expect(alex.state.splits.find((split) => split.id === id)).toMatchObject({ waiting: { todo: [MILA] } });
    expect((await alex.details(id)).lines.find((line) => line.id === item.id)!.assignees).toEqual([BORIS]);
  });
});
