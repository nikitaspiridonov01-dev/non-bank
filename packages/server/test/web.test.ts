import { beforeEach, describe, expect, it } from "vitest";
import { balances, mergeMembers } from "../../core/src/index.ts";
import { markPaidOnWeb, openWebSplit } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
/** Anna's friend without Telegram, and the link Anna sent them. */
let borya: string;
let token: string;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
  await anna.call("sync");
  borya = await anna.add("Borya");
  await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
  ({ token } = await anna.call("invite_create", { split: "split001" }));
});

const open = (link = token) => openWebSplit(world.platform, link);
const pay = (person = borya, to = "u1", link = token) => markPaidOnWeb(world.platform, link, person, to);
/** What the page says about the first debt of the first person. */
const debt = async (link = token) => (await open(link)).people[0]!.debts[0]!;

/** What a fresh app of this user shows as balances: person's name → sums. */
async function debts(user: User): Promise<Record<string, Record<string, number>>> {
  const { splits, people } = await user.everything();
  const ids = new Map(people.flatMap((p) => p.aliases.map((alias) => [alias, p.id] as const)));
  const names = new Map(people.map((p) => [p.id, p.name]));
  const current = splits.map((s) => ({ ...s, members: mergeMembers(s.members, (id) => ids.get(id) ?? id) }));
  return Object.fromEntries([...balances(current, user.id, world.now)].map(([id, sums]) => [names.get(id) ?? id, sums]));
}

/** Presses "That's wrong" under the bot's message. */
async function takeBack(user: User, payback: string): Promise<void> {
  await world.update({ callback_query: { id: "1", from: user.telegram, data: `undo ${payback}` } });
}

describe("the web page of a split", () => {
  it("says where to pay whoever of its people has said so, in their words", async () => {
    // A friend of Anna's who paid, and came to Telegram after the split was made: they are in it under the name they had then.
    const bob = await anna.add("Bob");
    await anna.split("split009", [["u1", 0, 1000], [bob, 3000, 1000], [borya, 0, 1000]]);
    const link = (await anna.call("invite_create", { split: "split009" })).token;
    await boris.join(link, "Bob");
    const pays = async () => (await open(link)).members.map(({ id, pay }) => [id, pay]);
    expect(await pays()).toEqual([["u1", undefined], ["u2", undefined], [borya, undefined]]);
    await boris.call("details_save", { details: "+49 000 0000000" });
    await anna.call("details_save", { details: "Card 0000" });
    expect(await pays()).toEqual([["u1", "Card 0000"], ["u2", "+49 000 0000000"], [borya, undefined]]);
  });

  it("has its own link next to the one for Telegram", async () => {
    expect(await anna.call("invite_create", { split: "split001" })).toEqual({
      token, url: `https://t.me/test_bot?startapp=i_${token}`, web: `https://site.test/s/${token}`,
    });
  });

  it("shows the split and what each friend without Telegram owes", async () => {
    world.queries = 0;
    expect(await open()).toEqual({
      id: "split001", kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", total: 3000, currency: "EUR", date: world.now - 60,
      from: "Anna", lang: "en", version: 1, bot: "test_bot",
      members: [{ id: "u1", name: "Anna", paid: 3000, owed: 1000 }, { id: borya, name: "Borya", paid: 0, owed: 2000 }],
      transfers: [{ from: borya, to: "u1", amount: 2000 }],
      lines: [], bought: null, waiting: null,
      people: [{
        id: borya, name: "Borya", owed: 2000, paid: 0,
        debts: [{ to: "u1", amount: 2000, state: "open", left: 2000, paid: 0, paidAt: null, canMark: true }],
      }],
    });
    expect(world.queries).toBeLessThanOrEqual(4);
  });

  it("calls people what the one who sent the link calls them", async () => {
    const vera = await anna.add("Verochka");
    await anna.split("split002", [["u1", 900, 300], [borya, 0, 300], [vera, 0, 300]]);
    await boris.join(token, "Borya");
    const second = (await anna.call("invite_create", { split: "split002" })).token;
    const view = await open(second);
    expect(view.members.map(({ id, name }) => [id, name])).toEqual([["u1", "Anna"], ["u2", "Borya"], [vera, "Verochka"]]);
    // Boris is on Telegram now: the page is for those who aren't.
    expect(view.people.map(({ name }) => name)).toEqual(["Verochka"]);
    expect((await open()).people).toEqual([]);
  });

  it("shows who had which line of the receipt", async () => {
    const lines = [
      { id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: [borya] },
      { id: "l2", name: "Salad", amount: 1000, kind: "item", assignees: ["u1"] },
    ];
    await anna.split("split003", [["u1", 3000, 1000], [borya, 0, 2000]], { mode: "items", lines, bought: "2026-12-24T19:42" });
    const link = (await anna.call("invite_create", { split: "split003" })).token;
    expect(await open(link)).toMatchObject({ mode: "items", lines, bought: "2026-12-24T19:42" });
  });

  it("has the receipt of a split that was shared another way, and says so", async () => {
    const lines = [
      { id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: [] },
      { id: "l2", name: "Service", amount: 1000, kind: "fee", assignees: [] },
    ];
    await anna.split("split004", [["u1", 3000, 1500], [borya, 0, 1500]], { mode: "equal", lines });
    const link = (await anna.call("invite_create", { split: "split004" })).token;
    expect(await open(link)).toMatchObject({ mode: "equal", lines, bought: null });
  });

  it("doesn't open by a link that is wrong, too old, or to a split that is gone", async () => {
    expect(await code(open("x".repeat(22)))).toBe("invite_expired");
    expect(await code(open("../../etc"))).toBe("invite_expired");
    world.wait(31 * 86_400);
    expect(await code(open())).toBe("invite_expired");
    const fresh = (await anna.call("invite_create", { split: "split001" })).token;
    expect((await open(fresh)).title).toBe("Dinner");
    await anna.call("split_delete", { id: "split001", base: 1 });
    expect(await code(open(fresh))).toBe("invite_expired");
    expect(await code(pay(borya, "u1", fresh))).toBe("invite_expired");
  });
});

describe("“I paid” on the web page", () => {
  it("counts at once, and tells the one who gets the money", async () => {
    await world.messages();
    world.wait(30);
    const { marked, view } = await pay();
    expect(marked).toBe(true);
    expect(view.people[0]!.debts).toEqual([
      { to: "u1", amount: 2000, state: "paid", left: 0, paid: 2000, paidAt: world.now, canMark: false },
    ]);
    expect(await debts(anna)).toEqual({ Borya: {} });

    const [payback] = (await anna.everything()).splits.filter((split) => split.kind === "payback");
    expect(payback).toMatchObject({
      mode: "amounts", currency: "EUR", total: 2000, createdBy: "u0", date: world.now,
      members: [{ id: borya, paid: 2000, owed: 0 }, { id: "u1", paid: 0, owed: 2000 }],
      note: "Borya marked this as paid on the web page of “Dinner”.",
    });
    expect((await anna.call("split_get", { id: payback!.id })).history).toEqual([
      { version: 1, at: world.now, by: "u0", kind: "created", changes: [["web", null, borya]] },
    ]);
    expect(await world.messages()).toEqual([{
      to: 1, text: "💸 <b>Borya</b> marked €20 as paid back for “Dinner”, on its web page.",
      buttons: [
        { text: "Open", url: `https://t.me/test_bot?startapp=s_${payback!.id}` },
        { text: "That’s wrong", callback_data: `undo ${payback!.id}` },
      ],
    }]);
  });

  it("changes nothing the second time", async () => {
    await pay();
    await world.messages();
    world.queries = 0;
    expect((await pay()).marked).toBe(false);
    expect(world.queries).toBeLessThanOrEqual(4);
    expect(await world.messages()).toEqual([]);
    expect(world.rows("SELECT id FROM splits WHERE kind = 'payback'")).toHaveLength(1);
  });

  it("is only for someone in the split who owes the other", async () => {
    const vera = await anna.add("Vera");
    expect(await code(pay(vera))).toBe("not_found: person");
    expect(await code(pay("u1"))).toBe("not_found: person");
    expect(await code(pay(borya, borya))).toBe("not_found: person");
    expect(await code(pay(borya, "u2"))).toBe("not_found: person");
    expect(world.rows("SELECT id FROM splits WHERE kind = 'payback'")).toEqual([]);
  });

  it("can be taken back by the one who gets the money, and then marked again a few times", async () => {
    for (const round of [1, 2, 3]) {
      expect((await pay()).marked, `round ${round}`).toBe(true);
      const [payback] = world.rows<{ id: string }>("SELECT id FROM splits WHERE kind = 'payback'");
      expect(await world.messages()).toHaveLength(1);
      await takeBack(anna, payback!.id);
      expect(await debts(anna)).toEqual({ Borya: { EUR: 2000 } });
      expect(await debt()).toMatchObject({ state: "cancelled", left: 2000, paid: 0, canMark: round < 3 });
    }
    // After that the two have to sort it out themselves: Anna can mark it in the app.
    expect((await pay()).marked).toBe(false);
    expect(world.rows("SELECT id FROM splits WHERE kind = 'payback'")).toHaveLength(1);
  });

  it("has nothing to mark once the debt was settled in the app", async () => {
    await anna.split("payback1", [[borya, 2000, 0], ["u1", 0, 2000]], { kind: "payback", title: "" });
    expect(await debt()).toMatchObject({ state: "settled", left: 0, canMark: false });
    expect((await pay()).marked).toBe(false);
    expect(await debts(anna)).toEqual({ Borya: {} });
  });

  it("marks only what is still open between the two", async () => {
    await anna.split("payback1", [[borya, 500, 0], ["u1", 0, 500]], { kind: "payback", title: "" });
    expect(await debt()).toMatchObject({ state: "open", amount: 2000, left: 1500 });
    await pay();
    expect(await debt()).toMatchObject({ state: "paid", paid: 1500, left: 0 });
    expect(await debts(anna)).toEqual({ Borya: {} });
  });

  it("is about this split: what the two owe each other elsewhere stays", async () => {
    await anna.split("split002", [["u1", 700, 0], [borya, 0, 700]]);
    await anna.split("split003", [["u1", 900, 0], [borya, 0, 900]], { currency: "RSD" });
    expect(await debt()).toMatchObject({ state: "open", left: 2000 });
    await pay();
    expect(await debt()).toMatchObject({ state: "paid", paid: 2000, left: 0, canMark: false });
    expect(await debts(anna)).toEqual({ Borya: { EUR: 700, RSD: 900 } });
  });

  it("can add what a later change of the split made them owe", async () => {
    await pay();
    await world.messages();
    await anna.call("split_save", {
      id: "split001", base: 1,
      split: { kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR",
        total: 3000, date: world.now - 60, members: [{ id: "u1", paid: 3000, owed: 500 }, { id: borya, paid: 0, owed: 2500 }] },
    });
    expect(await debt()).toMatchObject({ state: "paid", amount: 2500, paid: 2000, left: 500, canMark: true });
    expect((await pay()).marked).toBe(true);
    expect(await debt()).toMatchObject({ state: "paid", paid: 2500, left: 0 });
    expect(await debts(anna)).toEqual({ Borya: {} });
    expect((await world.messages()).map(({ text }) => text)).toEqual([
      "💸 <b>Borya</b> marked €25 as paid back for “Dinner”, on its web page.",
    ]);
    expect(world.rows("SELECT id FROM splits WHERE kind = 'payback'")).toHaveLength(1);
  });

  it("works for a split dated ahead", async () => {
    await anna.split("split004", [["u1", 400, 0], [borya, 0, 400]], { date: world.now + 3 * 86_400 });
    const link = (await anna.call("invite_create", { split: "split004" })).token;
    expect(await debt(link)).toMatchObject({ state: "open", left: 400, canMark: true });
  });

  it("goes to whoever paid, when that is not the one who sent the link", async () => {
    await boris.join(token, "Borya");
    const vera = await anna.add("Vera");
    await anna.split("split005", [["u2", 600, 300], [vera, 0, 300]]);
    const link = (await anna.call("invite_create", { split: "split005" })).token;
    await world.messages();
    expect((await pay(vera, "u2", link)).marked).toBe(true);
    const [message] = await world.messages();
    expect(message).toMatchObject({ to: 2, text: "💸 <b>Vera</b> marked €3 as paid back for “Dinner”, on its web page." });
    // Boris sees it in his app and can take it back; Anna is not part of it.
    expect((await boris.everything()).splits.filter((split) => split.kind === "payback")).toHaveLength(1);
    expect((await anna.everything()).splits.filter((split) => split.kind === "payback")).toEqual([]);
    await takeBack(boris, message!.buttons[1]!.callback_data!.split(" ")[1]!);
    expect(await debt(link)).toMatchObject({ state: "cancelled", left: 300 });
  });

  it("is seen by the one who sent the link when the money goes to someone without Telegram", async () => {
    const vera = await anna.add("Vera");
    await anna.split("split006", [[vera, 900, 300], [borya, 0, 300], ["u1", 0, 300]]);
    const link = (await anna.call("invite_create", { split: "split006" })).token;
    await world.messages();
    const { view } = await pay(borya, vera, link);
    expect(view.people.map(({ name, debts: owed }) => [name, owed.map(({ state }) => state)])).toEqual([
      ["Vera", []], ["Borya", ["paid"]],
    ]);
    const [message] = await world.messages();
    expect(message).toMatchObject({
      to: 1, text: "💸 <b>Borya</b> marked €3 as paid back to <b>Vera</b> for “Dinner”, on its web page.",
    });
    await takeBack(anna, message!.buttons[1]!.callback_data!.split(" ")[1]!);
    expect((await open(link)).people[1]!.debts[0]).toMatchObject({ state: "cancelled", left: 300 });
  });

  it("stays theirs when they join Telegram later", async () => {
    await pay();
    await boris.join(token, "Borya");
    expect((await boris.everything()).splits.map((split) => split.kind).sort()).toEqual(["expense", "payback"]);
    expect(await debts(boris)).toEqual({ Anna: {} });
  });
});
