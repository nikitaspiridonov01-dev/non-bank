// A split by the items of a receipt that waits for its people to say what
// they had, each on their own phone: migration 0031, core's `Waiting`,
// `split_claim`.

import { beforeEach, describe, expect, it } from "vitest";
import { claimOnWeb, claimOnWebDebts, openWebDebtSplit, openWebDebts, openWebSplit } from "../src/index.ts";
import { type User, World, code, splitOf } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;

const ID = "wait0001";
const receipt = [
  { id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: ["u1"] },
  { id: "l2", name: "Beer", amount: 1000, kind: "item", assignees: [] as string[] },
  { id: "l3", name: "Salad", amount: 900, kind: "item", assignees: [] as string[] },
  { id: "l4", name: "Service", amount: 390, kind: "fee", assignees: [] as string[] },
];
const nobodyOwes = [{ id: "u1", paid: 4290, owed: 4290 }, { id: "u2", paid: 0, owed: 0 }, { id: "u3", paid: 0, owed: 0 }];

beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  // The three know each other: they share a split.
  const [borya, verochka] = [await anna.add("Borya"), await anna.add("Verochka")];
  await anna.split("first000", [["u1", 3000, 1000], [borya, 0, 1000], [verochka, 0, 1000]]);
  const { token } = await anna.call("invite_create", { split: "first000" });
  await boris.join(token, "Borya");
  await vera.join(token, "Verochka");
  await world.messages();
});

/** Anna has scanned the receipt and ticked her pizza; the other two are to say what was theirs. */
async function waiting(todo: string[] = ["u2", "u3"], lines: unknown[] = receipt): Promise<void> {
  await anna.split(ID, [["u1", 4290, 4290], ["u2", 0, 0], ["u3", 0, 0]], { mode: "items", lines, waiting: { todo } });
}
const had = async (user: User = anna) => Object.fromEntries((await user.call("split_get", { id: ID })).lines.map((line) => [line.id, line.assignees]));
const texts = async () => (await world.messages()).map((m) => [m.to, m.text, ...m.buttons.map((b) => `${b.text} → ${b.url?.split("startapp=")[1]}`)]);

describe("a split that waits", () => {
  it("is one in which nobody owes anybody, whatever the app said of shares", async () => {
    await anna.call("split_save", {
      id: ID, base: 0,
      split: splitOf(world, [["u1", 4290, 2000], ["u2", 0, 1290], ["u3", 0, 1000]], { mode: "items", lines: receipt, waiting: { todo: ["u2", "u3", "u2"] } }),
    });
    for (const user of [anna, boris, vera]) {
      const split = (await user.everything()).splits.find((each) => each.id === ID)!;
      expect(split).toMatchObject({ version: 1, mode: "items", total: 4290, members: nobodyOwes, waiting: { todo: ["u2", "u3"] }, hasLines: true });
    }
    expect(await anna.call("split_get", { id: ID })).toMatchObject({ members: nobodyOwes, waiting: { todo: ["u2", "u3"] } });
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: [], l4: [] });
  });

  it("asks those it waits for what was theirs, with a button that leads right to the ticking", async () => {
    await waiting(["u3"]);
    expect(await texts()).toEqual([
      [2, "🍕 <b>Anna</b> added you to “Dinner”, €42.90 in total. It waits for the others to tick their items.", "Open → s_wait0001"],
      [3, "🍕 <b>Anna</b> asks which items of “Dinner” were yours, €42.90 in total.", "Tick my items → m_wait0001"],
    ]);
  });

  it("can only be one by the items of a receipt, and only wait for its own people", async () => {
    const save = (more: Record<string, unknown>, people: [string, number, number][] = [["u1", 4290, 4290], ["u2", 0, 0]]) =>
      code(anna.call("split_save", { id: ID, base: 0, split: splitOf(world, people, more) }));
    expect(await save({ mode: "amounts", waiting: { todo: ["u2"] } })).toBe("bad_request: waiting");
    expect(await save({ mode: "items", lines: [receipt[3]], waiting: { todo: ["u2"] } })).toBe("bad_request: waiting");
    expect(await save({ mode: "items", lines: receipt, waiting: { todo: ["u3"] } })).toBe("bad_request: waiting.todo");
    expect(await save({ mode: "items", lines: receipt, waiting: { todo: "u2" } })).toBe("bad_request: todo");
    expect(await save({ mode: "items", lines: receipt, waiting: { todo: [] } })).toBe("ok");
  });

  it("is no receipt to learn from until all is said", async () => {
    await waiting();
    expect((await anna.call("split_habits")).receipts).toEqual([]);
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    await vera.call("split_claim", { id: ID, items: ["l3"] });
    expect((await anna.call("split_habits")).receipts.map((each) => each.lines.map((line) => line.name))).toEqual([["Pizza", "Beer", "Salad"]]);
  });

  it("is not what a plan makes, and no money paid back", async () => {
    await anna.call("plan_save", {
      id: "plan0001", base: 0, at: [world.now + 86_400], rule: null,
      split: splitOf(world, [["u1", 4290, 2000], ["u2", 0, 2290]], { mode: "items", lines: receipt.map((line) => ({ ...line, assignees: line.kind === "item" ? ["u1", "u2"] : [] })), waiting: { todo: ["u2"] } }),
    });
    world.wait(2 * 86_400);
    await world.messages();
    const made = (await anna.everything()).splits.find((each) => each.id !== "first000")!;
    expect(made.waiting).toBeUndefined();
    expect(made.members).toEqual([{ id: "u1", paid: 4290, owed: 2000 }, { id: "u2", paid: 0, owed: 2290 }]);
  });
});

describe("saying what was one's own", () => {
  beforeEach(async () => {
    await waiting();
    await world.messages();
  });

  it("puts the person into the items they name, and they are waited for no longer", async () => {
    const before = await vera.everything();
    expect(await boris.call("split_claim", { id: ID, items: ["l2", "l3"] })).toEqual({ version: 2, waiting: { todo: ["u3"] } });
    expect(await had()).toEqual({ l1: ["u1"], l2: ["u2"], l3: ["u2"], l4: [] });
    const split = await anna.call("split_get", { id: ID });
    expect(split).toMatchObject({ version: 2, members: nobodyOwes, waiting: { todo: ["u3"] } });
    expect(split.history[0]).toMatchObject({ version: 2, by: "u2", kind: "edited", changes: [["claimed", null, "u2"], ["waiting", 2, 1]] });
    // Everyone's app gets it with the next look.
    expect((await vera.look(before.cursor)).splits.map((each) => [each.id, each.version])).toContainEqual([ID, 2]);
  });

  it("tells whoever made the split, a little later, and nobody else", async () => {
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    expect(await texts()).toEqual([]);
    world.wait(41);
    expect(await texts()).toEqual([[1, "✅ <b>Boris</b> ticked their items in “Dinner”. Waiting for 1 more person.", "Open → s_wait0001"]]);
  });

  it("can be said again, differently, for as long as the split waits: the second thought is the same news", async () => {
    await boris.call("split_claim", { id: ID, items: ["l2", "l3"] });
    expect(await boris.call("split_claim", { id: ID, items: ["l3"] })).toEqual({ version: 3, waiting: { todo: ["u3"] } });
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: ["u2"], l4: [] });
    world.wait(41);
    expect((await texts()).map(([to]) => to)).toEqual([1]);
  });

  it("takes only items: a fee is nobody's to take, and a line that isn't there is not heard", async () => {
    await boris.call("split_claim", { id: ID, items: ["l2", "l4", "nope"] });
    expect(await had()).toEqual({ l1: ["u1"], l2: ["u2"], l3: [], l4: [] });
    expect(await code(boris.call("split_claim", { id: ID, items: "l2" }))).toBe("bad_request: items");
    expect(await code(boris.call("split_claim", { id: ID, items: [5] }))).toBe("bad_request: items.0");
  });

  it("lets whoever made it say theirs the same way, and that is no news to anybody", async () => {
    expect(await anna.call("split_claim", { id: ID, items: ["l1", "l3"] })).toEqual({ version: 2, waiting: { todo: ["u2", "u3"] } });
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: ["u1"], l4: [] });
    world.wait(41);
    expect(await texts()).toEqual([]);
  });

  it("is closed to those who are not in the split, and there is nothing to say once it waits no more", async () => {
    const dan = world.user(4, "Dan");
    await dan.call("sync");
    expect(await code(dan.call("split_claim", { id: ID, items: ["l2"] }))).toBe("not_found: split");
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    await vera.call("split_claim", { id: ID, items: ["l3"] });
    expect(await code(boris.call("split_claim", { id: ID, items: ["l3"] }))).toBe("conflict: not_waiting");
    await anna.call("split_delete", { id: ID, base: 3 });
    expect(await code(boris.call("split_claim", { id: ID, items: ["l3"] }))).toBe("conflict: not_waiting");
  });

  it("is not for someone who only made the split and is no part of it", async () => {
    await anna.split("wait0002", [["u2", 1900, 1900], ["u3", 0, 0]], { mode: "items", lines: receipt.slice(1, 3), waiting: { todo: ["u2", "u3"] } });
    expect(await code(anna.call("split_claim", { id: "wait0002", items: ["l2"] }))).toBe("not_found: member");
  });

  it("loses nobody's word when two say theirs at the same moment", async () => {
    // Vera's word arrives between Boris's reading of the split and his writing of it.
    const { db } = world;
    const batch = db.batch;
    let between = true;
    db.batch = async (statements) => {
      if (between && statements[0]!.sql.startsWith("UPDATE splits SET lines")) {
        between = false;
        await vera.call("split_claim", { id: ID, items: ["l3"] });
      }
      return batch(statements);
    };
    expect(await boris.call("split_claim", { id: ID, items: ["l2", "l3"] })).toEqual({ version: 3, waiting: null });
    db.batch = batch;
    expect(await had()).toEqual({ l1: ["u1"], l2: ["u2"], l3: ["u3", "u2"], l4: [] });
    expect((await anna.call("split_get", { id: ID })).history.map((entry) => [entry.version, entry.by])).toEqual([[3, "u2"], [2, "u3"], [1, "u1"]]);
  });
});

describe("the last word", () => {
  beforeEach(async () => {
    await waiting();
    await world.messages();
    await boris.call("split_claim", { id: ID, items: ["l2", "l3"] });
  });

  it("makes it a split like any other: the shares by the items, the fee along with them", async () => {
    expect(await vera.call("split_claim", { id: ID, items: ["l3"] })).toEqual({ version: 3, waiting: null });
    const members = [{ id: "u1", paid: 4290, owed: 2200 }, { id: "u2", paid: 0, owed: 1595 }, { id: "u3", paid: 0, owed: 495 }];
    for (const user of [anna, boris, vera]) {
      const split = (await user.everything()).splits.find((each) => each.id === ID)!;
      expect(split).toMatchObject({ version: 3, members });
      expect(split.waiting).toBeUndefined();
    }
    const split = await anna.call("split_get", { id: ID });
    expect(split.waiting).toBeUndefined();
    expect(split.history[0]).toMatchObject({
      by: "u3", kind: "edited",
      changes: [["claimed", null, "u3"], ["owed", ["u1", 4290], ["u1", 2200]], ["owed", ["u2", 0], ["u2", 1595]], ["owed", ["u3", 0], ["u3", 495]], ["waiting", 1, null]],
    });
  });

  it("tells everyone else what it comes to for them, at once, in place of the news of who has ticked", async () => {
    await vera.call("split_claim", { id: ID, items: ["l3"] });
    expect(await texts()).toEqual([
      [1, "🍕 Everyone ticked their items in “Dinner”, €42.90 in total.\nYou get back €20.90.", "Open → s_wait0001"],
      [2, "🍕 Everyone ticked their items in “Dinner”, €42.90 in total.\nYou owe €15.95.", "Open → s_wait0001"],
    ]);
    world.wait(41);
    expect(await texts()).toEqual([]);
  });

  it("leaves it waiting for nobody when an item is still nobody's, and whoever made it is told to share out the rest", async () => {
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    expect(await vera.call("split_claim", { id: ID, items: [] })).toEqual({ version: 4, waiting: { todo: [] } });
    expect(await anna.call("split_get", { id: ID })).toMatchObject({ members: nobodyOwes, waiting: { todo: [] } });
    world.wait(41);
    expect(await texts()).toEqual([
      [1, "🧾 Everyone ticked their items in “Dinner”, but 1 item is still nobody’s. Share it out, and the split is done.", "Finish the split → s_wait0001"],
    ]);
    // Whoever takes it after all finishes the split.
    expect(await boris.call("split_claim", { id: ID, items: ["l2", "l3"] })).toEqual({ version: 5, waiting: null });
    expect((await anna.call("split_get", { id: ID })).members.map((member) => member.owed)).toEqual([2200, 2090, 0]);
  });

  it("can be a hand's instead: whoever shares the rest out in the app finishes it, and the others hear what it comes to", async () => {
    const lines = receipt.map((line) => (line.id === "l2" ? { ...line, assignees: ["u2"] } : line.id === "l3" ? { ...line, assignees: ["u2", "u3"] } : line));
    await anna.call("split_save", {
      id: ID, base: 2,
      split: splitOf(world, [["u1", 4290, 2200], ["u2", 0, 1595], ["u3", 0, 495]], { mode: "items", lines }),
    });
    const split = await vera.call("split_get", { id: ID });
    expect(split.waiting).toBeUndefined();
    expect(split.members.map((member) => member.owed)).toEqual([2200, 1595, 495]);
    expect(split.history[0]!.changes).toContainEqual(["waiting", 1, null]);
    world.wait(41);
    expect(await texts()).toEqual([
      [2, "✏️ <b>Anna</b> changed “Dinner”: it is shared out now.\nYou owe €15.95.", "Open → s_wait0001"],
      [3, "✏️ <b>Anna</b> changed “Dinner”: it is shared out now.\nYou owe €4.95.", "Open → s_wait0001"],
    ]);
  });

  it("goes on waiting through a change that says so, and asks again those it waits for", async () => {
    await world.messages();
    world.wait(41);
    await world.messages();
    const lines = (await anna.call("split_get", { id: ID })).lines;
    await anna.call("split_save", {
      id: ID, base: 2,
      split: splitOf(world, [["u1", 4290, 4290], ["u2", 0, 0], ["u3", 0, 0]], { mode: "items", lines, title: "Supper", waiting: { todo: ["u3"] } }),
    });
    expect(await anna.call("split_get", { id: ID })).toMatchObject({ version: 3, title: "Supper", members: nobodyOwes, waiting: { todo: ["u3"] } });
    world.wait(41);
    expect(await texts()).toEqual([
      [2, "✏️ <b>Anna</b> changed “Supper”, it was “Dinner”.", "Open → s_wait0001"],
      [3, "🍕 <b>Anna</b> asks which items of “Supper” were yours, €42.90 in total.", "Tick my items → m_wait0001"],
    ]);
  });
});

describe("someone who came after the split was made", () => {
  it("says theirs under the name they were added by", async () => {
    const dan = world.user(4, "Dan");
    const person = await anna.add("Danny");
    await anna.split(ID, [["u1", 3000, 3000], [person, 0, 0]], { mode: "items", lines: receipt.slice(0, 2), waiting: { todo: [person] } });
    await dan.join((await anna.call("invite_create", { split: ID })).token, "Danny");
    await world.messages();
    expect(await dan.call("split_claim", { id: ID, items: ["l2"] })).toMatchObject({ waiting: null });
    const split = await anna.call("split_get", { id: ID });
    expect(split.lines.map((line) => line.assignees)).toEqual([["u1"], [person]]);
    expect(split.members).toEqual([{ id: "u1", paid: 3000, owed: 2000 }, { id: person, paid: 0, owed: 1000 }]);
    expect(await texts()).toEqual([[1, "🍕 Everyone ticked their items in “Dinner”, €30 in total.\nYou get back €10.", "Open → s_wait0001"]]);
  });
});

describe("in other languages", () => {
  it("asks and tells in the reader's own", async () => {
    anna.telegram.language_code = "ru";
    vera.telegram.language_code = "ru";
    await vera.call("sync");
    await waiting();
    expect((await texts()).filter(([to]) => to === 3)).toEqual([
      [3, "🍕 <b>Anna</b> просит отметить, что из чека «Dinner» ваше. Всего 42,90\u00a0€.", "Отметить своё → m_wait0001"],
    ]);
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    world.wait(41);
    expect(await texts()).toEqual([[1, "✅ <b>Boris</b>: своё в чеке «Dinner» отмечено. Ждём ещё 1 человека.", "Открыть → s_wait0001"]]);
    await vera.call("split_claim", { id: ID, items: [] });
    world.wait(41);
    expect(await texts()).toEqual([
      [1, "🧾 В чеке «Dinner» все отметили своё, но 1 позиция пока ничья. Раздайте её, и сплит будет посчитан.", "Завершить сплит → s_wait0001"],
    ]);
  });
});

describe("on its way to a chat", () => {
  it("is sent as the question of what was theirs, and as any other split once it is shared out", async () => {
    await waiting(["u2"]);
    const asked = await anna.call("split_share", { split: ID });
    expect(world.prepared).toMatchObject([{
      to: 1, text: "“Dinner” is in Non Bank. Tick which items were yours, and it works out who owes what.", button: { text: "Tick my items", url: asked.url },
    }]);
    await boris.call("split_claim", { id: ID, items: ["l2", "l3"] });
    await anna.call("split_share", { split: ID });
    expect(world.prepared[1]).toMatchObject({ text: "“Dinner” is split in Non Bank. Open it to see your share.", button: { text: "Open" } });
  });
});

describe("someone without Telegram", () => {
  let gleb: string;
  let token: string;
  beforeEach(async () => {
    gleb = await anna.add("Gleb");
    await anna.split(ID, [["u1", 4290, 4290], ["u2", 0, 0], [gleb, 0, 0]], { mode: "items", lines: receipt, waiting: { todo: ["u2", gleb] } });
    ({ token } = await anna.call("invite_create", { split: ID }));
    await world.messages();
  });

  it("is told by the invitation that nobody has a share of it yet, for as long as it waits", async () => {
    expect(await vera.call("invite_open", { token })).toMatchObject({ joined: false, split: { id: ID, waits: true }, people: [{ id: gleb, name: "Gleb", owed: 0 }] });
    // Shared out by a hand, it is an invitation to a split like any other.
    const lines = receipt.map((line) => ({ ...line, assignees: { l1: ["u1"], l2: ["u2"], l3: [gleb], l4: [] }[line.id] }));
    await anna.call("split_save", { id: ID, base: 1, split: splitOf(world, [["u1", 4290, 2200], ["u2", 0, 1100], [gleb, 0, 990]], { mode: "items", lines }) });
    const now = await vera.call("invite_open", { token });
    expect(now.split).not.toHaveProperty("waits");
    expect(now.people).toEqual([{ id: gleb, name: "Gleb", owed: 990 }]);
  });

  it("says theirs on the web page of the split, and whoever made it hears it by their name", async () => {
    expect(await openWebSplit(world.platform, token)).toMatchObject({ waiting: ["u2", gleb], people: [{ id: gleb, name: "Gleb", owed: 0, debts: [] }] });
    await claimOnWeb(world.platform, token, gleb, ["l3", "l4", "nothing"]);
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: [gleb], l4: [] });
    const split = await anna.call("split_get", { id: ID });
    expect(split).toMatchObject({ version: 2, members: [{ id: "u1", owed: 4290 }, { id: "u2", owed: 0 }, { id: gleb, owed: 0 }], waiting: { todo: ["u2"] } });
    // No account said it: the entry has the place they have in the split, and the name they go by.
    expect(split.history[0]).toMatchObject({ version: 2, by: "u0", kind: "edited", changes: [["claimed", null, gleb], ["web", "Gleb", gleb], ["waiting", 2, 1]] });
    expect((await openWebSplit(world.platform, token)).waiting).toEqual(["u2"]);
    world.wait(41);
    expect(await texts()).toEqual([[1, "✅ <b>Gleb</b> ticked their items in “Dinner”. Waiting for 1 more person.", "Open → s_wait0001"]]);
  });

  it("can have the last word: it is shared out, and everyone on Telegram hears what it comes to", async () => {
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    world.wait(41);
    await world.messages();
    await claimOnWeb(world.platform, token, gleb, ["l3"]);
    const view = await openWebSplit(world.platform, token);
    // Pizza 2000, beer 1000, salad 900, and the fee of 390 along with them.
    expect(view).toMatchObject({ waiting: null, members: [{ id: "u1", owed: 2200 }, { id: "u2", owed: 1100 }, { id: gleb, owed: 990 }] });
    expect(view.people[0]!.debts).toMatchObject([{ to: "u1", amount: 990, state: "open" }]);
    expect(await texts()).toEqual([
      [1, "🍕 Everyone ticked their items in “Dinner”, €42.90 in total.\nYou get back €20.90.", "Open → s_wait0001"],
      [2, "🍕 Everyone ticked their items in “Dinner”, €42.90 in total.\nYou owe €11.", "Open → s_wait0001"],
    ]);
    // There is nothing left to say then.
    expect(await code(claimOnWeb(world.platform, token, gleb, []))).toBe("conflict: not_waiting");
  });

  it("says it as well on the way from the link to everything they share with whoever made it", async () => {
    const { token: all } = await anna.call("debts_link", { person: gleb });
    // Nothing has moved by it yet, and the page says why.
    expect((await openWebDebts(world.platform, all)).splits).toEqual([expect.objectContaining({ id: ID, moved: 0, waits: true })]);
    expect((await openWebDebtSplit(world.platform, all, ID)).view).toMatchObject({ waiting: ["u2", gleb], people: [{ id: gleb }] });
    await claimOnWebDebts(world.platform, all, ID, ["l3"]);
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: [gleb], l4: [] });
    world.wait(41);
    expect(await texts()).toEqual([[1, "✅ <b>Gleb</b> ticked their items in “Dinner”. Waiting for 1 more person.", "Open → s_wait0001"]]);
    await boris.call("split_claim", { id: ID, items: ["l2"] });
    expect((await openWebDebts(world.platform, all)).splits).toEqual([{ id: ID, kind: "expense", title: "Dinner", emoji: "🍕", date: expect.any(Number), currency: "EUR", moved: 990 }]);
    expect(await code(claimOnWebDebts(world.platform, all, ID, []))).toBe("conflict: not_waiting");
    // Only of a split the friend is in, and only by their own link.
    expect(await code(claimOnWebDebts(world.platform, all, "first000", ["l1"]))).toBe("invite_expired");
    expect(await code(claimOnWebDebts(world.platform, token, ID, ["l1"]))).toBe("invite_expired");
  });

  it("is one of the names the page offers: nobody on Telegram, and nobody who isn't in it", async () => {
    const other = await anna.add("Somebody else");
    for (const person of ["u2", "u1", other, "", "p0000000"]) {
      expect(await code(claimOnWeb(world.platform, token, person, ["l2"])), person).toBe("not_found: person");
    }
    expect(await code(claimOnWeb(world.platform, "x".repeat(22), gleb, ["l2"]))).toBe("invite_expired");
    expect(await code(claimOnWeb(world.platform, token, gleb, [7]))).toBe("bad_request: items.0");
    expect(await had()).toEqual({ l1: ["u1"], l2: [], l3: [], l4: [] });
  });
});
