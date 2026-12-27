import { balances, mergeMembers } from "@nonbank/core";
import { beforeEach, describe, expect, it } from "vitest";
import { type User, World, code, splitOf } from "./world.ts";

/** One payback as the app sends it: who pays whom, and how much. */
const payback = (world: World, id: string, from: string, to: string, amount: number, currency: string) =>
  ({ id, split: splitOf(world, [[from, amount, 0], [to, 0, amount]], { kind: "payback", title: "", emoji: "💸", category: "payback", currency }) });

/** What stands between a user and the others, as their app works it out: a friend who has joined is one person under all their ids. */
async function owed(user: User): Promise<Record<string, Record<string, number>>> {
  const { splits, people } = await user.everything();
  const now = new Map(people.flatMap(({ id, aliases }) => aliases.map((alias) => [alias, id] as const)));
  const all = balances(splits.map((split) => ({ ...split, members: mergeMembers(split.members, (id) => now.get(id) ?? id) })), user.id);
  return Object.fromEntries([...all].filter(([, sums]) => Object.keys(sums).length > 0).map(([person, sums]) => [person, { ...sums }]));
}

describe("all debts closed at once", () => {
  let world: World;
  let anna: User;
  let boris: User;
  const said = async () => (await world.messages()).map((m) => `${m.to}: ${m.text} [${m.buttons.map((b) => `${b.text} → ${b.callback_data ?? b.url?.split("startapp=")[1]}`).join(" | ")}]`);
  const press = (user: User, data: string) => world.update({ callback_query: { id: "1", from: user.telegram, data, message: { chat: { id: user.telegram.id }, message_id: 7 } } });

  beforeEach(async () => {
    world = new World();
    [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
    const person = await anna.add("Borya");
    await anna.split("first000", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "first000" })).token);
    // Boris owes Anna €20 and RSD 1,200; she owes him CHF 40.
    await anna.split("second00", [["u1", 240000, 120000], ["u2", 0, 120000]], { currency: "RSD" });
    await boris.split("third000", [["u2", 8000, 4000], ["u1", 0, 4000]], { currency: "CHF" });
    await world.messages();
  });

  it("is a payback in each currency, in the direction of that debt, and one message", async () => {
    expect(await owed(anna)).toEqual({ u2: { EUR: 2000, RSD: 120000, CHF: -4000 } });
    const paybacks = [
      payback(world, "settle01-1", "u1", "u2", 4000, "CHF"), payback(world, "settle01-2", "u2", "u1", 2000, "EUR"), payback(world, "settle01-3", "u2", "u1", 120000, "RSD"),
    ];
    // What she owes is more than what he does: she hands over the difference, in euros.
    const input = { id: "settle01", paybacks, paid: { from: "u1", currency: "EUR", amount: 1087 } };
    expect(await anna.call("settle_all", input)).toEqual({ version: 1 });
    expect([await owed(anna), await owed(boris)]).toEqual([{}, {}]);
    const news = "2: 🤝 <b>Anna</b> settled everything between you: CHF\u00a040, €20, and RSD\u00a01,200.\nPaid to you for all of it: €10.87. [Open → p_u1 | That’s wrong → undoall settle01]";
    expect(await said()).toEqual([news]);
    // Each is a payback like any other, with a history of its own.
    expect(await boris.call("split_get", { id: "settle01-2" })).toMatchObject({ kind: "payback", total: 2000, createdBy: "u1", history: [{ version: 1, by: "u1", kind: "created" }] });
    // Sent once more, because the answer was lost on the way: nothing is counted twice, and nobody is told again.
    expect(await anna.call("settle_all", input)).toEqual({ version: 1 });
    expect([await owed(anna), await said()]).toEqual([{}, []]);
  });

  it("is told to the one who owed from where they stand, and without a sum where none was handed over", async () => {
    const all = (id: string) => [payback(world, `${id}-1`, "u1", "u2", 4000, "CHF"), payback(world, `${id}-2`, "u2", "u1", 2000, "EUR")];
    await anna.call("settle_all", { id: "settle01", paybacks: all("settle01"), paid: { from: "u2", currency: "EUR", amount: 5 } });
    expect((await said())[0]).toContain("CHF\u00a040 and €20.\nPaid by you for all of it: €0.05. [");
    for (const [i, paid] of [undefined, { from: "u2", currency: "EUR", amount: 0 }].entries()) {
      await anna.call("settle_all", { id: `settle1${i}`, paybacks: all(`settle1${i}`), ...(paid ? { paid } : {}) });
      expect((await said())[0]).toContain("CHF\u00a040 and €20. [");
    }
  });

  it("is taken back as a whole by the button under the message, and the other side is told once", async () => {
    await anna.call("settle_all", { id: "settle01", paybacks: [payback(world, "settle01-1", "u1", "u2", 4000, "CHF"), payback(world, "settle01-2", "u2", "u1", 2000, "EUR")] });
    await world.messages();
    const { cursor } = await anna.everything();
    world.wait(60);
    await press(boris, "undoall settle01");
    expect([await owed(anna), await owed(boris)]).toEqual([{ u2: { EUR: 2000, RSD: 120000, CHF: -4000 } }, { u1: { EUR: -2000, RSD: -120000, CHF: 4000 } }]);
    expect((await anna.look(cursor)).gone.sort()).toEqual(["settle01-1", "settle01-2"]);
    expect(await said()).toEqual(["1: ↩️ <b>Boris</b> cancelled the payback of CHF\u00a040 and €20. The debts are as they were before. [Open → p_u2]"]);
    expect((await anna.call("split_get", { id: "settle01-1" })).history.map((h) => [h.kind, h.by])).toEqual([["deleted", "u2"], ["created", "u1"]]);
    // Pressed again there is nothing left to take back, and nobody hears of it.
    await press(boris, "undoall settle01");
    expect([await owed(anna), await said()]).toEqual([{ u2: { EUR: 2000, RSD: 120000, CHF: -4000 } }, []]);
  });

  it("takes back only what still stands, and only for someone who is in it", async () => {
    await anna.call("settle_all", { id: "settle01", paybacks: [payback(world, "settle01-1", "u1", "u2", 4000, "CHF"), payback(world, "settle01-2", "u2", "u1", 2000, "EUR")] });
    // Another one whose id begins the same, but isn't of these.
    await anna.split("settle012-1", [["u1", 100, 0], ["u2", 0, 100]], { kind: "payback" });
    await world.messages();
    await anna.call("split_delete", { id: "settle01-1", base: 1 });
    await world.messages();
    const vera = world.user(3, "Vera");
    await vera.call("sync");
    await press(vera, "undoall settle01");
    expect(await owed(anna)).toEqual({ u2: { EUR: 100, RSD: 120000, CHF: -4000 } });
    await press(boris, "undoall settle01");
    expect(await owed(anna)).toEqual({ u2: { EUR: 2100, RSD: 120000, CHF: -4000 } });
    expect(await said()).toEqual(["1: ↩️ <b>Boris</b> cancelled the payback of €20. The debts are as they were before. [Open → p_u2]"]);
  });

  it("works with a friend who isn't on Telegram, whom nobody can write to", async () => {
    const lena = await anna.add("Lena");
    await anna.split("lena0001", [["u1", 3000, 0], [lena, 0, 3000]]);
    await anna.split("lena0002", [["u1", 5000, 0], [lena, 0, 5000]], { currency: "USD" });
    await anna.call("settle_all", {
      id: "settle01", paybacks: [payback(world, "settle01-1", lena, "u1", 3000, "EUR"), payback(world, "settle01-2", lena, "u1", 5000, "USD")], paid: { from: lena, currency: "EUR", amount: 7300 },
    });
    expect((await owed(anna))[lena]).toBeUndefined();
    expect(await said()).toEqual([]);
  });

  it("is refused where it isn't between the user and one friend, or is no payback", async () => {
    const vera = await anna.add("Vera");
    const one = payback(world, "settle01-1", "u1", "u2", 4000, "CHF");
    const all = (paybacks: unknown[], more = {}) => code(anna.call("settle_all", { id: "settle01", paybacks, ...more }));
    expect(await all([])).toBe("bad_request: paybacks");
    expect(await all([payback(world, "settle02-1", "u1", "u2", 4000, "CHF")])).toBe("bad_request: paybacks.0.id");
    expect(await all([payback(world, "settle01", "u1", "u2", 4000, "CHF")])).toMatch(/^bad_request/);
    expect(await all([one, payback(world, "settle01-2", vera, "u1", 2000, "EUR")])).toBe("bad_request: paybacks: people");
    expect(await all([payback(world, "settle01-1", "u2", vera, 2000, "EUR")])).toBe("bad_request: paybacks: people");
    expect(await all([payback(world, "settle01-1", "u1", "u9", 2000, "EUR")])).toMatch(/^(bad_request|not_found|unknown_person|forbidden)/);
    expect(await all([{ id: "settle01-1", split: splitOf(world, [["u1", 500, 250], ["u2", 0, 250]]) }])).toBe("bad_request: paybacks.0.kind");
    expect(await all([one], { paid: { from: "u1", currency: "???", amount: 100 } })).toBe("bad_request: paid.currency");
    expect(await all([one], { paid: { from: "u1", currency: "EUR", amount: -5 } })).toMatch(/^bad_request/);
    // The id of what is Boris's own: nothing of it is changed, and Anna is told that hers isn't saved.
    await boris.call("settle_all", { id: "settle09", paybacks: [payback(world, "settle09-1", "u2", "u1", 100, "EUR")] });
    expect(await code(anna.call("settle_all", { id: "settle09", paybacks: [payback(world, "settle09-1", "u1", "u2", 4000, "CHF")] }))).toBe("conflict");
    expect(await owed(anna)).toEqual({ u2: { EUR: 1900, RSD: 120000, CHF: -4000 } });
  });
});
