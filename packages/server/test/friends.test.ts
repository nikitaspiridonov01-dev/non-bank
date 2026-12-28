import { beforeEach, describe, expect, it } from "vitest";
import { balances, mergeMembers } from "../../core/src/index.ts";
import { BotError } from "../src/index.ts";
import { type User, World, code, splitOf } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;
beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
});

/** What a fresh app of this user shows as balances: person's name → sums. */
async function debts(user: User): Promise<Record<string, Record<string, number>>> {
  const { splits, people } = await user.everything();
  const ids = new Map(people.flatMap((p) => p.aliases.map((alias) => [alias, p.id] as const)));
  const names = new Map(people.map((p) => [p.id, p.name]));
  const current = splits.map((s) => ({ ...s, members: mergeMembers(s.members, (id) => ids.get(id) ?? id) }));
  return Object.fromEntries([...balances(current, user.id, world.now)].map(([id, sums]) => [names.get(id) ?? id, sums]));
}

describe("a friend's @username in Telegram", () => {
  const usernameOf = async (user: User, id: string) => (await user.everything()).people.find((p) => p.id === id)?.username;

  it("comes with a friend who is on Telegram, and follows what Telegram says", async () => {
    const dan = world.user(4, "Dan", { username: "dan_k" });
    const person = await anna.add("Danny");
    await anna.split("split001", [["u1", 3000, 1000], [person, 0, 2000]]);
    // Not on Telegram yet: a name, and nothing to send money to.
    expect((await anna.everything()).people.find((p) => p.id === person)).not.toHaveProperty("username");

    const { token } = await anna.call("invite_create", { split: "split001" });
    await dan.join(token);
    expect((await anna.everything()).people.find((p) => p.id === "u4")).toMatchObject({ name: "Danny", telegram: true, username: "dan_k" });
    // And the other way round, once Anna has one.
    expect(await usernameOf(dan, "u1")).toBeUndefined();
    anna.telegram.username = "anna";
    await anna.call("sync");
    expect(await usernameOf(dan, "u1")).toBe("anna");

    // They took another one in Telegram: their next visit brings it.
    dan.telegram.username = "dan_the_man";
    await dan.call("sync");
    expect(await usernameOf(anna, "u4")).toBe("dan_the_man");
    // And then gave it up.
    delete dan.telegram.username;
    await dan.call("sync");
    expect((await anna.everything()).people.find((p) => p.id === "u4")).not.toHaveProperty("username");
  });

  it("is never anything but a username: it ends up in a link", async () => {
    const dan = world.user(4, "Dan");
    await anna.split("split001", [["u1", 3000, 1000], [await anna.add("Dan"), 0, 2000]]);
    await dan.join((await anna.call("invite_create", { split: "split001" })).token);
    for (const odd of ["abc", "dan k", "dan&amount=999", "@dan_k", "дан_дан", "", "x".repeat(33), 12345 as unknown as string]) {
      dan.telegram.username = odd;
      await dan.call("sync");
      expect(await usernameOf(anna, "u4")).toBeUndefined();
    }
    for (const fine of ["dank", "Dan_K_2", "x".repeat(32)]) {
      dan.telegram.username = fine;
      await dan.call("sync");
      expect(await usernameOf(anna, "u4")).toBe(fine);
    }
  });

  it("is told by a message to the bot as well, and goes with the account", async () => {
    const dan = world.user(4, "Dan");
    await anna.split("split001", [["u1", 3000, 1000], [await anna.add("Dan"), 0, 2000]]);
    await dan.join((await anna.call("invite_create", { split: "split001" })).token);
    await world.update({ message: { from: { ...dan.telegram, username: "dan_k" }, chat: { id: 4, type: "private" }, text: "/start" } });
    expect(await usernameOf(anna, "u4")).toBe("dan_k");
    await dan.call("me_delete", { confirm: true });
    expect(world.rows("SELECT username FROM users WHERE id = 4")).toEqual([]);
    expect((await anna.everything()).people.filter((p) => p.username !== undefined)).toEqual([]);
  });
});

describe("invites", () => {
  it("let a friend say which name is theirs, and show them every shared split", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 3000, 1000], [person, 0, 2000]]);
    await anna.split("split002", [["u1", 0, 500], [person, 1000, 500]], { currency: "RSD" });
    const { token } = await anna.call("invite_create", { split: "split001" });
    expect(token).toMatch(/^[0-9A-Za-z]{22}$/);

    expect(await boris.call("invite_open", { token })).toEqual({
      joined: false, from: "Anna",
      split: { id: "split001", title: "Dinner", emoji: "🍕", total: 3000, currency: "EUR", date: world.now - 60 },
      people: [{ id: person, name: "Borya", owed: 2000 }],
    });
    expect((await boris.everything()).splits).toEqual([]);
    expect(await boris.call("invite_accept", { token, person })).toEqual({ split: "split001" });
    expect((await boris.everything()).splits.map((s) => s.id).sort()).toEqual(["split001", "split002"]);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2000, RSD: -500 } });
    expect(await debts(boris)).toEqual({ Anna: { EUR: -2000, RSD: 500 } });
    expect((await boris.call("invite_open", { token })).joined).toBe(true);
  });

  it("work before whoever sent them has ever synced", async () => {
    const goran = world.user(77, "Goran");
    const name = await goran.add("Vera");
    await goran.split("split900", [[goran.id, 1000, 500], [name, 0, 500]]);
    const { token } = await goran.call("invite_create", { split: "split900" });
    expect(await world.user(78, "Vera").call("invite_open", { token })).toMatchObject({ from: "Goran", people: [{ id: name }] });
  });

  it("reuse a link for a while, and stop working when it is too old", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    const { token, url } = await anna.call("invite_create", { split: "split001" });
    expect(url).toBe(`https://t.me/test_bot?startapp=i_${token}`);
    world.wait(86_400);
    expect(await anna.call("invite_create", { split: "split001" })).toMatchObject({ token, url });
    world.wait(25 * 86_400);
    expect((await anna.call("invite_create", { split: "split001" })).token).not.toBe(token);
    world.wait(5 * 86_400);
    expect(await code(boris.call("invite_open", { token }))).toBe("invite_expired");
    expect(await code(boris.call("invite_open", { token: "x".repeat(22) }))).toBe("invite_expired");
  });

  it("don't work for a deleted split", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    await anna.call("split_delete", { id: "split001", base: 1 });
    expect(await code(boris.call("invite_open", { token }))).toBe("invite_expired");
  });

  it("give a name to the first one who takes it", async () => {
    const [b, v] = [await anna.add("Borya"), await anna.add("Vera")];
    await anna.split("split001", [["u1", 300, 100], [b, 0, 100], [v, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    await boris.join(token, "Borya");
    expect((await vera.call("invite_open", { token })).people.map((p) => p.name)).toEqual(["Vera"]);
    expect(await code(vera.call("invite_accept", { token, person: b }))).toBe("taken");
    expect(await code(vera.call("invite_accept", { token, person: "u1" }))).toBe("taken");
    await vera.join(token, "Vera");
    expect(await debts(anna)).toEqual({ Borya: { EUR: 100 }, Vera: { EUR: 100 } });
    // They met in this split, but owe each other nothing.
    expect(await debts(vera)).toEqual({ Anna: { EUR: -100 }, Boris: {} });
  });

  it("give a name to only one of two people who take it at the same moment", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    const results = await Promise.all([boris, vera].map((user) => code(user.call("invite_accept", { token, person }))));
    expect(results.sort()).toEqual(["ok", "taken"]);
    const seen = [await boris.everything(), await vera.everything()].map(({ splits }) => splits.length);
    expect(seen.sort()).toEqual([0, 1]);
  });

  it("don't let one person take two names in a split", async () => {
    const [b, v] = [await anna.add("Borya"), await anna.add("Vera")];
    await anna.split("split001", [["u1", 300, 100], [b, 0, 100], [v, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    await boris.join(token, "Borya");
    expect(await boris.call("invite_accept", { token, person: v })).toEqual({ split: "split001" });
    expect((await vera.call("invite_open", { token })).people.map((p) => p.name)).toEqual(["Vera"]);
  });

  it("count two names of the same friend as one person", async () => {
    const [first, second] = [await anna.add("Borya"), await anna.add("Boris (work)")];
    await anna.split("split001", [["u1", 100, 0], [first, 0, 100]]);
    await anna.split("split002", [["u1", 200, 0], [second, 0, 200]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    await boris.join((await anna.call("invite_create", { split: "split002" })).token);
    const { people } = await anna.everything();
    expect(people.filter((p) => p.id === "u2")).toHaveLength(1);
    expect(people.find((p) => p.id === "u2")!.aliases.sort()).toEqual([first, second].sort());
    expect(Object.values(await debts(anna))).toEqual([{ EUR: 300 }]);
    expect(await debts(boris)).toEqual({ Anna: { EUR: -300 } });
  });
});

describe("the wrong person joined", () => {
  it("can be undone: they lose the splits, old and new, and the name is free again", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    await vera.join(token);
    await anna.split("split002", [["u1", 300, 0], ["u3", 0, 300]], {
      lines: [{ id: "l1", name: "Tea", amount: 300, kind: "item", assignees: ["u3"] }],
    });
    world.wait(60);
    const { cursor } = await vera.everything();
    world.wait(60);

    await anna.call("person_unlink", { id: "u3" });
    expect((await vera.call("sync", { cursor })).gone.sort()).toEqual(["split001", "split002"]);
    expect((await vera.everything()).splits).toEqual([]);
    expect(await code(vera.call("split_get", { id: "split002" }))).toBe("not_found: split");
    expect(await debts(anna)).toEqual({ Borya: { EUR: 400 } });
    expect((await anna.call("split_get", { id: "split002" })).lines[0]!.assignees).toEqual([person]);

    await boris.join(token);
    expect(await debts(boris)).toEqual({ Anna: { EUR: -400 } });
  });

  it("can only be undone by whoever added the name", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    expect(await code(vera.call("person_unlink", { id: person }))).toBe("not_found: person");
    expect(await code(boris.call("person_unlink", { id: "u1" }))).toBe("not_found: person");
  });
});

describe("a link opened by someone it wasn't meant for", () => {
  it("is given back by them: the name is free again, and nobody hears they were there", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    const { token } = await anna.call("invite_create", { split: "split001" });
    await vera.call("invite_accept", { token, person });
    const { cursor } = await vera.everything();
    world.wait(1);
    expect(await vera.call("invite_refuse", { person })).toEqual({});
    expect((await vera.call("sync", { cursor })).gone).toEqual(["split001"]);
    expect((await vera.everything()).splits).toEqual([]);
    expect(await world.messages()).toEqual([]);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 100 } });
    // The one it was meant for opens it after all.
    expect((await boris.call("invite_open", { token })).people.map((p) => p.name)).toEqual(["Borya"]);
    await boris.join(token);
    expect(await debts(boris)).toEqual({ Anna: { EUR: -100 } });
    expect((await world.messages()).map((message) => message.text)).toEqual(["👋 <b>Boris</b> joined as Borya and now sees the splits you share."]);
  });

  it("can only be given back by whoever has the name, and only a name somebody else gave them", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    expect(await code(boris.call("invite_refuse", { person }))).toBe("not_found: person");
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    expect(await code(vera.call("invite_refuse", { person }))).toBe("not_found: person");
    expect(await code(anna.call("invite_refuse", { person }))).toBe("not_found: person");
    expect(await debts(boris)).toEqual({ Anna: { EUR: -100 } });
  });

  it("takes nothing from them that is theirs by another name of the same friend", async () => {
    const [v, b] = [await anna.add("Vera"), await anna.add("Borya")];
    await anna.split("split001", [["u1", 100, 0], [v, 0, 100]]);
    await vera.join((await anna.call("invite_create", { split: "split001" })).token);
    // This one carries who she is on Telegram, not a name.
    await anna.split("split002", [["u1", 300, 0], ["u3", 0, 300]]);
    await anna.split("split003", [["u1", 700, 0], [b, 0, 700]]);
    await vera.call("invite_accept", { token: (await anna.call("invite_create", { split: "split003" })).token, person: b });
    expect(await debts(vera)).toEqual({ Anna: { EUR: -1100 } });
    await vera.call("invite_refuse", { person: b });
    expect((await vera.everything()).splits.map((split) => split.id).sort()).toEqual(["split001", "split002"]);
    expect(await debts(vera)).toEqual({ Anna: { EUR: -400 } });
    expect(await debts(anna)).toEqual({ Vera: { EUR: 400 }, Borya: { EUR: 700 } });
  });
});

describe("messages", () => {
  async function connect(): Promise<string> {
    const person = await anna.add("Borya");
    await anna.split("first000", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "first000" })).token);
    return person;
  }
  const lines = async () => (await world.messages()).map((m) => `${m.to}: ${m.text}`);

  it("tell when a friend joined, with a way back", async () => {
    const person = await connect();
    const [message, ...rest] = await world.messages();
    expect(rest).toEqual([]);
    expect(message!.to).toBe(1);
    expect(message!.text).toBe("👋 <b>Boris</b> joined as Borya and now sees the splits you share.");
    expect(message!.buttons).toEqual([
      { text: "Open", url: "https://t.me/test_bot?startapp=home" },
      { text: "That’s not them", callback_data: `unlink ${person}` },
    ]);
    await world.update({ callback_query: { id: "q", from: anna.telegram, data: `unlink ${person}` } });
    expect((await boris.everything()).splits).toEqual([]);
  });

  it("don't say a name twice when the friend goes by it themselves", async () => {
    const person = await anna.add("Boris");
    await anna.split("first000", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "first000" })).token);
    expect(await lines()).toEqual(["1: 👋 <b>Boris</b> joined and now sees the splits you share."]);
  });

  it("tell about a new split and what it means for the reader", async () => {
    await connect();
    await world.messages();
    await anna.split("split002", [["u1", 4500, 2250], ["u2", 0, 2250]], { title: "Taxi <3 & co" });
    await boris.split("split003", [["u2", 0, 700], ["u1", 1000, 300]], { currency: "RSD" });
    expect(await lines()).toEqual([
      "2: 🍕 <b>Anna</b> added you to “Taxi &lt;3 &amp; co”, €45 in total.\nYou owe €22.50.",
      "1: 🍕 <b>Boris</b> added you to “Dinner”, RSD\u00a010 in total.\nYou get back RSD\u00a07.",
    ]);
  });

  it("write a split in coins the way coins are written", async () => {
    await connect();
    await world.messages();
    await anna.split("split004", [["u1", 2500, 1250], ["u2", 0, 1250]], { currency: "USDT" });
    // Bitcoin is kept to its eighth decimal, and written as long as the amount is.
    await boris.split("split005", [["u2", 420000, 210000], ["u1", 0, 210000]], { currency: "BTC" });
    expect(await lines()).toEqual([
      "2: 🍕 <b>Anna</b> added you to “Dinner”, USDT\u00a025 in total.\nYou owe USDT\u00a012.50.",
      "1: 🍕 <b>Boris</b> added you to “Dinner”, BTC\u00a00.0042 in total.\nYou owe BTC\u00a00.0021.",
    ]);
    // What is no money at all is still refused.
    expect(await code(anna.call("split_save", { id: "split006", base: 0, split: splitOf(world, [["u1", 100, 50], ["u2", 0, 50]], { currency: "NOPE" }) }))).toBe("bad_request: currency");
  });

  it("join quick edits into one, and stay silent about a split deleted at once", async () => {
    await connect();
    await world.messages();
    const edit = async (base: number, total: number) => {
      await anna.call("split_save", { id: "first000", base, split: splitOf(world, [["u1", total, 1000], ["u2", 0, total - 1000]]) });
      world.wait(5);
    };
    await edit(1, 4000);
    await edit(2, 5000);
    expect(await lines()).toEqual([]);
    world.wait(60);
    expect(await lines()).toEqual(["2: ✏️ <b>Anna</b> changed “Dinner”: €40 → €50.\nYou owe €40."]);

    await anna.split("split002", [["u1", 500, 0], ["u2", 0, 500]]);
    await anna.call("split_delete", { id: "split002", base: 1 });
    expect(await lines()).toEqual(["2: 🗑 <b>Anna</b> deleted “Dinner”."]);
  });

  it("tell about money paid back, and the receiver can say it's wrong", async () => {
    await connect();
    await world.messages();
    await boris.split("payback1", [["u2", 2000, 0], ["u1", 0, 2000]], { kind: "payback", title: "", emoji: "💸" });
    expect(await debts(anna)).toEqual({ Borya: {} });
    const [message] = await world.messages();
    expect(message).toMatchObject({ to: 1, text: "💸 <b>Boris</b> paid you back €20." });
    await world.update({ callback_query: { id: "q", from: anna.telegram, data: message!.buttons[1]!.callback_data! } });
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2000 } });
    expect(await debts(boris)).toEqual({ Anna: { EUR: -2000 } });
    // Who had marked it learns that it was taken back, in words about a payback, and is led to the friend it was with: its card is gone.
    const [taken, ...more] = await world.messages();
    expect(more).toEqual([]);
    expect(taken).toMatchObject({ to: 2, text: "↩️ <b>Anna</b> cancelled the payback of €20. The debt is as it was before." });
    expect(taken!.buttons).toEqual([{ text: "Open", url: "https://t.me/test_bot?startapp=p_u1" }]);
  });

  it("tell about a payback that was changed in words about a payback, from where the reader stands", async () => {
    await connect();
    await world.messages();
    const payback = (from: string, to: string, total: number, more: object = {}) => splitOf(world, [[from, total, 0], [to, 0, total]], { kind: "payback", title: "", emoji: "💸", ...more });
    await boris.call("split_save", { id: "payback1", base: 0, split: payback("u2", "u1", 2000) });
    await world.messages();
    // Another amount: the one who got it reads what was paid to them, and nothing about owing it.
    await boris.call("split_save", { id: "payback1", base: 1, split: payback("u2", "u1", 1500) });
    world.wait(60);
    expect(await lines()).toEqual(["1: ✏️ <b>Boris</b> changed what was paid back to you: €20 → €15."]);
    // Changed by the one who got it: the other reads what they paid.
    await anna.call("split_save", { id: "payback1", base: 2, split: payback("u2", "u1", 1800) });
    world.wait(60);
    expect(await lines()).toEqual(["2: ✏️ <b>Anna</b> changed what you paid back: €15 → €18."]);
    // In another currency: the amount before is said in the currency it was in.
    await anna.call("split_save", { id: "payback1", base: 3, split: payback("u2", "u1", 2100, { currency: "USD" }) });
    world.wait(60);
    expect(await lines()).toEqual(["2: ✏️ <b>Anna</b> changed what you paid back: €18 → $21."]);
    // The other way round.
    await anna.call("split_save", { id: "payback1", base: 4, split: payback("u1", "u2", 2100, { currency: "USD" }) });
    world.wait(60);
    expect(await lines()).toEqual(["2: ✏️ <b>Anna</b> turned a payback around: $21 now counts as paid to you."]);
    // Only its day.
    await boris.call("split_save", { id: "payback1", base: 5, split: payback("u1", "u2", 2100, { currency: "USD", date: world.now - 86_400 }) });
    world.wait(60);
    expect(await lines()).toEqual(["1: ✏️ <b>Boris</b> changed the day of the $21 you paid back."]);
    expect(await debts(anna)).toEqual({ Borya: { EUR: 2000, USD: 2100 } });

    // Taken back from the app and brought back again.
    await boris.call("split_delete", { id: "payback1", base: 6 });
    expect(await lines()).toEqual(["1: ↩️ <b>Boris</b> cancelled the payback of $21. The debt is as it was before."]);
    await boris.call("split_restore", { id: "payback1", base: 7 });
    expect(await lines()).toEqual(["1: ↩️ <b>Boris</b> brought the payback of $21 back. It counts again."]);
  });

  it("aren't sent to someone who didn't allow them", async () => {
    const shy = world.user(4, "Shy", { allows_write_to_pm: undefined });
    const person = await anna.add("Shy");
    await anna.split("split001", [["u1", 100, 0], [person, 0, 100]]);
    await shy.join((await anna.call("invite_create", { split: "split001" })).token);
    await world.messages();
    await anna.split("split002", [["u1", 100, 0], ["u4", 0, 100]]);
    expect(await lines()).toEqual([]);
    expect(world.rows("SELECT * FROM outbox")).toEqual([]);

    await shy.call("me_save", { canWrite: true });
    await anna.split("split003", [["u1", 100, 0], ["u4", 0, 100]]);
    expect(await lines()).toHaveLength(1);
  });

  it("stop for someone who turned them off, and stay off whatever Telegram allows", async () => {
    await connect();
    await world.messages();
    await boris.call("me_save", { muted: true });
    await anna.split("split002", [["u1", 100, 0], ["u2", 0, 100]]);
    expect(await lines()).toEqual([]);
    expect(world.rows("SELECT * FROM outbox")).toEqual([]);
    // Telegram goes on saying that the bot may write. That is not what was turned off.
    expect((await boris.call("sync")).me).toMatchObject({ canWrite: true, muted: true });
    await world.update({ message: { from: boris.telegram, chat: { id: 2, type: "private" }, text: "/help" } });
    await anna.split("split003", [["u1", 100, 0], ["u2", 0, 100]]);
    expect(await lines()).toEqual([]);
    // A file they ask for themselves still comes.
    expect(await boris.call("file_send", { name: "copy.json", kind: "export", file: "{}" })).toEqual({});
    expect(world.files).toHaveLength(1);

    await boris.call("me_save", { muted: false });
    expect((await boris.call("sync")).me).toMatchObject({ canWrite: true, muted: false });
    await anna.split("split004", [["u1", 100, 0], ["u2", 0, 100]]);
    // From here on, and nothing of what was missed.
    expect(await lines()).toHaveLength(1);
  });

  it("stop when the bot is blocked, and come back when it isn't", async () => {
    await connect();
    await world.messages();
    world.refuse = new BotError(403, "Forbidden: bot was blocked by the user");
    await anna.split("split002", [["u1", 100, 0], ["u2", 0, 100]]);
    expect(await lines()).toEqual([]);
    expect((await boris.everything()).me.canWrite).toBe(true); // Telegram says it is allowed again.
    await world.update({ my_chat_member: { from: boris.telegram, chat: { type: "private" }, new_chat_member: { status: "kicked" } } });
    await anna.split("split003", [["u1", 100, 0], ["u2", 0, 100]]);
    expect(await lines()).toEqual([]);
    await world.update({ my_chat_member: { from: boris.telegram, chat: { type: "private" }, new_chat_member: { status: "member" } } });
    await anna.split("split004", [["u1", 100, 0], ["u2", 0, 100]]);
    expect(await lines()).toHaveLength(1);
  });

  it("wait when Telegram asks to, retry after a failure, and give up in the end", async () => {
    await connect();
    await world.messages();
    await anna.split("split002", [["u1", 100, 0], ["u2", 0, 100]]);
    world.refuse = new BotError(429, "Too Many Requests", 30);
    expect(await lines()).toEqual([]);
    world.wait(29);
    expect(await lines()).toEqual([]);
    world.wait(2);
    expect(await lines()).toHaveLength(1);

    await anna.split("split003", [["u1", 100, 0], ["u2", 0, 100]]);
    for (let i = 0; i < 5; i++) {
      world.refuse = new BotError(502, "Bad Gateway");
      expect(await lines()).toEqual([]);
      world.wait(86_400);
    }
    world.refuse = null;
    expect(await lines()).toEqual([]);
    expect(world.rows("SELECT * FROM outbox")).toEqual([]);
  });

  it("go out once even when two runs overlap", async () => {
    await connect();
    await world.messages();
    await anna.split("split002", [["u1", 100, 0], ["u2", 0, 100]]);
    world.sent = [];
    const { deliver } = await import("../src/index.ts");
    await Promise.all([deliver(world.platform, world.bot), deliver(world.platform, world.bot)]);
    expect(world.sent).toHaveLength(1);
  });
});

describe("nudges", () => {
  it("remind a debtor, not too often, and nobody else", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 3000, 1000], [person, 0, 2000]]);
    await anna.split("split002", [["u1", 500, 0], [person, 0, 500]], { currency: "USD" });
    expect(await code(anna.call("nudge", { person }))).toBe("bad_request: person");
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    await world.messages();

    await anna.call("nudge", { person: "u2" });
    const [message] = await world.messages();
    expect(message).toMatchObject({ to: 2, text: "👋 <b>Anna</b> reminds you: you owe €20 and $5." });
    expect(message!.buttons[0]!.url).toBe("https://t.me/test_bot?startapp=p_u1");
    expect(await code(anna.call("nudge", { person: "u2" }))).toBe("too_often");
    expect(await code(boris.call("nudge", { person: "u1" }))).toBe("bad_request: person");
    expect(await code(vera.call("nudge", { person: "u1" }))).toBe("bad_request: person");
    world.wait(3 * 86_400);
    expect(await code(anna.call("nudge", { person: "u2" }))).toBe("ok");
  });
});

describe("a save interrupted halfway", () => {
  it("never leaves debts or access wrong where there are no transactions", async () => {
    const person = await anna.add("Borya");
    for (let steps = 0; steps < 7; steps++) {
      const id = `broken0${steps}`;
      world.stopBatchAfter = steps;
      await anna.split(id, [["u1", 100, 0], [person, 0, 100]]).catch(() => {});
      // The app retries with the same id and gets either a success or a clear answer.
      const again = await code(anna.split(id, [["u1", 100, 0], [person, 0, 100]]));
      expect(["ok", "conflict"]).toContain(again);
      const { splits } = await anna.everything();
      expect(splits.filter((s) => s.id === id).length).toBe(again === "ok" ? 1 : 0);
    }
  });
});
