import { beforeEach, describe, expect, it } from "vitest";
import { balances, mergeMembers } from "../../core/src/index.ts";
import { markDebtsPaidOnWeb, markPaidOnWeb, openWebDebtSplit, openWebDebts, openWebSplit } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
/** Anna's friend without Telegram, and the link to everything they share. */
let borya: string;
let token: string;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
  await anna.call("sync");
  borya = await anna.add("Borya");
  await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
  world.wait(60);
  await anna.split("split002", [["u1", 900, 300], [borya, 0, 600]], { title: "Taxi", emoji: "🚕" });
  ({ token } = await anna.call("debts_link", { person: borya }));
});

const open = (link = token) => openWebDebts(world.platform, link);
const pay = (currency = "EUR", asked = 2600, link = token) => markDebtsPaidOnWeb(world.platform, link, currency, asked);
const paybacks = async (user: User = anna) => (await user.everything()).splits.filter((split) => split.kind === "payback");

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

describe("the link to everything shared with a friend", () => {
  it("is one for a friend, with an address for a browser and one for the app", async () => {
    expect(await anna.call("debts_link", { person: borya })).toEqual({
      token, url: `https://t.me/test_bot?startapp=i_${token}`, web: `https://site.test/d/${token}`,
    });
    // Another friend has another one.
    const vera = await anna.add("Vera");
    expect((await anna.call("debts_link", { person: vera })).token).not.toBe(token);
    // It lasts three months; asked for again near its end, there is a fresh one, and the old one works until it runs out.
    world.wait(80 * 86_400);
    const fresh = (await anna.call("debts_link", { person: borya })).token;
    expect(fresh).not.toBe(token);
    expect((await open()).name).toBe("Borya");
    world.wait(11 * 86_400);
    expect(await code(open())).toBe("invite_expired");
    expect((await open(fresh)).name).toBe("Borya");
  });

  it("is only for someone the user added by name, who isn't on Telegram", async () => {
    expect(await code(anna.call("debts_link", { person: "u2" }))).toBe("not_found: person");
    expect(await code(anna.call("debts_link", { person: "p000000000000" }))).toBe("not_found: person");
    // Somebody else's friend.
    expect(await code(boris.call("debts_link", { person: borya }))).toBe("not_found: person");
    await boris.join((await anna.call("invite_create", { split: "split001" })).token, "Borya");
    expect(await code(anna.call("debts_link", { person: borya }))).toBe("not_found: person");
  });

  it("is not the link of a split, and the link of a split is not it", async () => {
    expect(await code(openWebSplit(world.platform, token))).toBe("invite_expired");
    const split = (await anna.call("invite_create", { split: "split001" })).token;
    expect(await code(open(split))).toBe("invite_expired");
    expect(await code(pay("EUR", 2600, split))).toBe("invite_expired");
    for (const wrong of ["", "x", "x".repeat(22), `${token}x`]) expect(await code(open(wrong)), wrong).toBe("invite_expired");
  });

  it("goes with the friend when they are removed, and with the account", async () => {
    const vera = await anna.add("Vera");
    const link = (await anna.call("debts_link", { person: vera })).token;
    expect((await open(link)).name).toBe("Vera");
    await anna.call("person_delete", { id: vera });
    expect(await code(open(link))).toBe("invite_expired");
    expect(world.rows("SELECT token FROM invites WHERE person IS NOT NULL")).toEqual([{ token }]);
    await anna.call("me_delete", { confirm: true });
    expect(await code(open())).toBe("invite_expired");
    expect(world.rows("SELECT token FROM invites")).toEqual([]);
  });
});

describe("the web page of everything shared", () => {
  it("shows what stands between the two, and what it comes from", async () => {
    world.queries = 0;
    expect(await open()).toEqual({
      from: "Anna", lang: "en", changed: world.ms, name: "Borya", owner: "u1", person: borya, bot: "test_bot", pay: "", joined: false,
      sums: [{ currency: "EUR", amount: 2600, canMark: true, last: null }], groups: [],
      splits: [
        { id: "split002", kind: "expense", title: "Taxi", emoji: "🚕", date: world.now - 60, currency: "EUR", moved: 600 },
        { id: "split001", kind: "expense", title: "Dinner", emoji: "🍕", date: world.now - 120, currency: "EUR", moved: 2000 },
      ],
      more: 0,
    });
    // The link, what the two share, and the groups of the one who sent it: their plans may move a debt.
    expect(world.queries).toBeLessThanOrEqual(3);
  });

  it("says where to pay the one who sent the link, once they have said so themselves", async () => {
    expect((await open()).pay).toBe("");
    await anna.call("details_save", { details: "Revolut @anna\nIBAN DE00 0000" });
    expect((await open()).pay).toBe("Revolut @anna\nIBAN DE00 0000");
    // On the page of one of the splits as well, with the one who is owed.
    const { view } = await openWebDebtSplit(world.platform, token, "split002");
    expect(view.members).toEqual([
      { id: "u1", name: "Anna", paid: 900, owed: 300, pay: "Revolut @anna\nIBAN DE00 0000" }, { id: borya, name: "Borya", paid: 0, owed: 600 },
    ]);
    // A page that has nothing to show says nothing of it either.
    await boris.join(token);
    expect((await open()).pay).toBe("");
  });

  it("is what the app says, a currency at a time, with what was paid back in it", async () => {
    world.wait(60);
    await anna.split("split003", [[borya, 5000, 0], ["u1", 0, 5000]], { currency: "RSD", title: "Burek" });
    await anna.split("payback1", [[borya, 600, 0], ["u1", 0, 600]], { kind: "payback", title: "" });
    const view = await open();
    expect(view.sums).toEqual([
      { currency: "EUR", amount: 2000, canMark: true, last: null },
      { currency: "RSD", amount: -5000, canMark: false, last: null },
    ]);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2000, RSD: -5000 } });
    expect(view.splits.map(({ id, kind, moved }) => [id, kind, moved])).toEqual([
      ["split003", "expense", -5000], ["payback1", "payback", -600], ["split002", "expense", 600], ["split001", "expense", 2000],
    ]);
  });

  it("is about the two: what others owe or are owed, and what is still ahead, is not in it", async () => {
    const vera = await anna.add("Vera");
    // Vera paid for Borya; Anna only wrote it down. And a dinner where Borya owes both.
    await anna.split("split003", [[vera, 1000, 0], [borya, 0, 1000]], { title: "Tickets" });
    await anna.split("split004", [["u1", 600, 0], [vera, 600, 0], [borya, 0, 1200]], { title: "Lunch" });
    await anna.split("split005", [["u1", 700, 0], [borya, 0, 700]], { title: "Next week", date: world.now + 7 * 86_400 });
    await anna.split("split006", [["u1", 100, 0], [borya, 0, 100]], { title: "Deleted" });
    await anna.call("split_delete", { id: "split006", base: 1 });
    const view = await open();
    expect(view.sums).toEqual([{ currency: "EUR", amount: 3200, canMark: true, last: null }]);
    expect(view.splits.map(({ title, moved }) => [title, moved])).toEqual([["Lunch", 600], ["Taxi", 600], ["Dinner", 2000]]);
    expect((await debts(anna)).Borya).toEqual({ EUR: 3200 });
  });

  it("lists the newest splits and counts all of them", async () => {
    for (let i = 0; i < 64; i++) {
      world.wait(60);
      await anna.split(`manysplits${String(i).padStart(3, "0")}`, [["u1", 100, 0], [borya, 0, 100]], { title: `Coffee ${i}` });
    }
    const view = await open();
    expect(view.splits).toHaveLength(60);
    expect(view.splits[0]!.title).toBe("Coffee 63");
    expect(view.more).toBe(6);
    expect(view.sums).toEqual([{ currency: "EUR", amount: 2600 + 6400, canMark: true, last: null }]);
  });

  it("has nothing to show once the friend is on Telegram: it is all in their app", async () => {
    await boris.join(token);
    expect(await open()).toEqual({
      from: "Anna", lang: "en", changed: 0, name: "Borya", owner: "u1", person: borya, bot: "test_bot", pay: "", joined: true, sums: [], groups: [], splits: [], more: 0,
    });
    expect((await pay()).marked).toBe(false);
    expect(await code(openWebDebtSplit(world.platform, token, "split001"))).toBe("invite_expired");
    // The wrong person, and the name is a name again: the page is back.
    await anna.call("person_unlink", { id: "u2" });
    expect((await open()).sums).toEqual([{ currency: "EUR", amount: 2600, canMark: true, last: null }]);
  });

  it("opens each of its splits to read, with the visitor's share and nobody to pick", async () => {
    const vera = await anna.add("Vera");
    const lines = [
      { id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: [borya] },
      { id: "l2", name: "Salad", amount: 1000, kind: "item", assignees: [vera] },
    ];
    await anna.split("split003", [["u1", 3000, 0], [borya, 0, 2000], [vera, 0, 1000]], { mode: "items", lines, title: "Pizzeria" });
    const { view, debts: above } = await openWebDebtSplit(world.platform, token, "split003");
    expect(view).toMatchObject({ id: "split003", title: "Pizzeria", mode: "items", from: "Anna", lines });
    // Vera is in the split and has no Telegram either, but this is Borya's page.
    expect(view.people.map(({ id, owed }) => [id, owed])).toEqual([[borya, 2000]]);
    expect(above.name).toBe("Borya");

    // Only what the friend is in, and only what is there.
    await anna.split("split004", [["u1", 500, 0], [vera, 0, 500]], { title: "Not Borya's" });
    await anna.call("split_delete", { id: "split001", base: 1 });
    await anna.split("payback1", [[borya, 100, 0], ["u1", 0, 100]], { kind: "payback", title: "" });
    for (const id of ["split004", "split001", "payback1", "nosuchsplit1", "x"]) {
      expect(await code(openWebDebtSplit(world.platform, token, id)), id).toBe("invite_expired");
    }
  });
});

describe("“I paid” for everything", () => {
  it("counts at once, and tells the one who gets the money", async () => {
    await world.messages();
    world.wait(30);
    const { marked, view } = await pay();
    expect(marked).toBe(true);
    expect(view.sums).toEqual([{ currency: "EUR", amount: 0, canMark: false, last: { amount: 2600, at: world.now, state: "paid" } }]);
    expect(await debts(anna)).toEqual({ Borya: {} });

    const [payback, ...more] = await paybacks();
    expect(more).toEqual([]);
    expect(payback).toMatchObject({
      mode: "amounts", currency: "EUR", total: 2600, createdBy: "u0", date: world.now,
      members: [{ id: borya, paid: 2600, owed: 0 }, { id: "u1", paid: 0, owed: 2600 }],
      note: "Borya marked this as paid on the web page of everything you share.",
    });
    expect((await anna.call("split_get", { id: payback!.id })).history).toEqual([
      { version: 1, at: world.now, by: "u0", kind: "created", changes: [["web", null, borya]] },
    ]);
    expect(await world.messages()).toEqual([{
      to: 1, text: "💸 <b>Borya</b> marked €26 as paid back, on the web page of everything you share.",
      buttons: [
        { text: "Open", url: `https://t.me/test_bot?startapp=s_${payback!.id}` },
        { text: "That’s wrong", callback_data: `undo ${payback!.id}` },
      ],
    }]);
    // It is among what the two share, as what it is.
    expect(view.splits[0]).toEqual({ id: payback!.id, kind: "payback", title: "", emoji: "💸", date: world.now, currency: "EUR", moved: -2600 });
  });

  it("reaches the app of the one who gets the money with their next look", async () => {
    world.wait(60);
    const { cursor } = await anna.call("sync");
    expect((await anna.look(cursor)).people).toBeNull();
    world.wait(30);
    await pay();
    const news = await anna.look(cursor);
    expect(news.splits.map(({ kind, total }) => [kind, total])).toEqual([["payback", 2600]]);
    expect(news.people).not.toBeNull();
  });

  it("changes nothing the second time, or sent from two windows at once", async () => {
    const [first, second] = await Promise.all([pay(), pay()]);
    expect([first.marked, second.marked].sort()).toEqual([false, true]);
    expect((await pay()).marked).toBe(false);
    expect(await paybacks()).toHaveLength(1);
    expect(await world.messages()).toHaveLength(1);
    expect(await debts(anna)).toEqual({ Borya: {} });
  });

  it("is never more than what is open, and not more than the button said", async () => {
    // The page was open while Anna added a coffee: the button still said 26.
    await anna.split("split003", [["u1", 400, 0], [borya, 0, 400]], { title: "Coffee" });
    expect((await pay("EUR", 2600)).view.sums).toEqual([{ currency: "EUR", amount: 400, canMark: true, last: null }]);
    expect((await paybacks()).map(({ total }) => total)).toEqual([2600]);
    // More than is open, by an old page or by hand: what is open, and no more. At once, too: the clock hasn't moved.
    expect((await pay("EUR", 999_999)).marked).toBe(true);
    expect((await paybacks()).map(({ total }) => total).sort()).toEqual([2600, 400]);
    expect(await debts(anna)).toEqual({ Borya: {} });
    for (const asked of [0, -5, 1.5, Number.NaN]) expect((await pay("EUR", asked)).marked, String(asked)).toBe(false);
  });

  it("is for what the visitor owes: not for another currency, nor for what they are owed", async () => {
    await anna.split("split003", [[borya, 5000, 0], ["u1", 0, 5000]], { currency: "RSD" });
    expect((await pay("RSD", 5000)).marked).toBe(false);
    expect((await pay("USD", 100)).marked).toBe(false);
    expect((await pay("", 100)).marked).toBe(false);
    expect(await paybacks()).toEqual([]);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2600, RSD: -5000 } });
  });

  it("can be taken back by the one who gets the money, and then marked again", async () => {
    await pay();
    const [first] = await paybacks();
    world.wait(3600);
    await takeBack(anna, first!.id);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2600 } });
    expect((await open()).sums).toEqual([
      { currency: "EUR", amount: 2600, canMark: true, last: { amount: 2600, at: world.now, state: "cancelled" } },
    ]);
    // A payback of its own each time: what was taken back stays taken back.
    world.wait(60);
    expect((await pay()).marked).toBe(true);
    const [second] = await paybacks();
    expect(second!.id).not.toBe(first!.id);
    expect((await open()).sums[0]).toMatchObject({ amount: 0, last: { state: "paid" } });
    expect(await debts(anna)).toEqual({ Borya: {} });
  });

  it("stops after three that were taken back within a month: then only the app can", async () => {
    for (let i = 0; i < 3; i++) {
      world.wait(60);
      expect((await pay()).marked, String(i)).toBe(true);
      const live = (await paybacks())[0]!;
      world.wait(60);
      await takeBack(anna, live.id);
    }
    expect((await open()).sums[0]).toMatchObject({ amount: 2600, canMark: false, last: { state: "cancelled" } });
    expect((await pay()).marked).toBe(false);
    // A month on, it is possible again.
    world.wait(31 * 86_400);
    expect((await open()).sums).toEqual([{ currency: "EUR", amount: 2600, canMark: true, last: null }]);
    expect((await pay()).marked).toBe(true);
  });

  it("says that a payment was taken back only until the debt is paid another way", async () => {
    await pay();
    world.wait(60);
    await takeBack(anna, (await paybacks())[0]!.id);
    world.wait(60);
    // Anna adds a coffee: the debt that came back is still open, and the page still says why.
    await anna.split("split003", [["u1", 400, 0], [borya, 0, 400]], { title: "Coffee" });
    expect((await open()).sums[0]).toMatchObject({ amount: 3000, last: { state: "cancelled", amount: 2600 } });
    // Borya hands the money over and Anna writes it down: nothing to explain any more, also for what comes later.
    world.wait(60);
    await anna.split("payback1", [[borya, 3000, 0], ["u1", 0, 3000]], { kind: "payback", title: "" });
    expect((await open()).sums).toEqual([]);
    world.wait(60);
    await anna.split("split004", [["u1", 500, 0], [borya, 0, 500]], { title: "Tea" });
    expect((await open()).sums).toEqual([{ currency: "EUR", amount: 500, canMark: true, last: null }]);
  });

  it("says “you marked it” only while that is the last thing that happened", async () => {
    await pay();
    expect((await open()).sums[0]).toMatchObject({ amount: 0, last: { state: "paid" } });
    // A lunch and its payback later the two are even again, but not by what was marked here.
    world.wait(60);
    await anna.split("split003", [["u1", 400, 0], [borya, 0, 400]], { title: "Lunch" });
    expect((await open()).sums).toEqual([{ currency: "EUR", amount: 400, canMark: true, last: null }]);
    world.wait(60);
    await anna.split("payback1", [[borya, 400, 0], ["u1", 0, 400]], { kind: "payback", title: "" });
    expect((await open()).sums).toEqual([]);
  });

  it("closes what the pages of single splits say is open, and counts what was marked on them", async () => {
    const split = (await anna.call("invite_create", { split: "split001" })).token;
    // Borya marks the dinner on its own page first: the rest is the taxi.
    await markPaidOnWeb(world.platform, split, borya, "u1");
    expect((await open()).sums).toEqual([{ currency: "EUR", amount: 600, canMark: true, last: null }]);
    world.wait(60);
    expect((await pay("EUR", 600)).marked).toBe(true);
    expect(await debts(anna)).toEqual({ Borya: {} });
    const taxi = (await anna.call("invite_create", { split: "split002" })).token;
    expect((await openWebSplit(world.platform, taxi)).people[0]!.debts[0]).toMatchObject({ state: "settled", left: 0, canMark: false });
  });
});

describe("the same link in the app", () => {
  it("lets the friend say “that’s me” and brings everything they share", async () => {
    const preview = await boris.call("invite_open", { token });
    expect(preview).toMatchObject({ joined: false, from: "Anna", split: { id: "split002", title: "Taxi" }, people: [{ id: borya, name: "Borya", owed: 600 }] });
    expect(await boris.join(token)).toBe("split002");
    expect((await boris.everything()).splits.map(({ id }) => id).sort()).toEqual(["split001", "split002"]);
    expect(await debts(boris)).toEqual({ Anna: { EUR: -2600 } });
    // Opened again, by them or by the one who made it: they are in.
    expect((await boris.call("invite_open", { token })).joined).toBe(true);
    expect((await anna.call("invite_open", { token })).joined).toBe(true);
  });

  it("offers only the friend it was made for", async () => {
    const vera = await anna.add("Vera");
    world.wait(60);
    await anna.split("split003", [["u1", 900, 300], [borya, 0, 300], [vera, 0, 300]], { title: "Three of us" });
    const preview = await boris.call("invite_open", { token });
    expect(preview.split.id).toBe("split003");
    expect(preview.people.map(({ name }) => name)).toEqual(["Borya"]);
    expect(await code(boris.call("invite_accept", { token, person: vera }))).toBe("taken");
    // Taken by someone: nobody else can be Borya by this link.
    await boris.join(token);
    const carol = world.user(3, "Carol");
    expect((await carol.call("invite_open", { token })).people).toEqual([]);
    expect(await code(carol.call("invite_accept", { token, person: borya }))).toBe("taken");
  });

  it("has nothing to open when nothing is shared yet", async () => {
    const vera = await anna.add("Vera");
    const link = (await anna.call("debts_link", { person: vera })).token;
    expect(await open(link)).toMatchObject({ name: "Vera", sums: [], splits: [] });
    expect(await code(boris.call("invite_open", { token: link }))).toBe("invite_expired");
  });
});
