import { beforeEach, describe, expect, it } from "vitest";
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

/** Anna and Boris, already connected through a split "first000". */
async function couple(): Promise<string> {
  const person = await anna.add("Borya");
  await anna.split("first000", [["u1", 3000, 1000], [person, 0, 2000]]);
  await boris.join((await anna.call("invite_create", { split: "first000" })).token);
  await world.messages();
  return person;
}

describe("a new split", () => {
  it("is visible to its creator, with amounts as saved", async () => {
    const person = await anna.add("Borya");
    await anna.split("split001", [["u1", 3000, 1000], [person, 0, 2000]], { note: "by the river" });
    const { splits, people } = await anna.everything();
    expect(splits).toHaveLength(1);
    expect(splits[0]).toMatchObject({
      id: "split001", title: "Dinner", total: 3000, currency: "EUR", version: 1, createdBy: "u1", note: "by the river", hasLines: false,
      members: [{ id: "u1", paid: 3000, owed: 1000 }, { id: person, paid: 0, owed: 2000 }],
    });
    expect(people).toContainEqual({ id: person, name: "Borya", telegram: false, own: true, aliases: [] });
  });

  it("can be sent twice without becoming two", async () => {
    const person = await anna.add("Borya");
    const people: [string, number, number][] = [["u1", 3000, 1000], [person, 0, 2000]];
    await anna.split("split001", people);
    await anna.split("split001", people);
    expect((await anna.everything()).splits).toHaveLength(1);
  });

  it("can't take the id of someone else's split", async () => {
    await couple();
    expect(await code(vera.call("split_save", { id: "first000", base: 0, split: splitOf(world, [["u3", 100, 100]]) }))).toBe("conflict");
    expect((await anna.call("split_get", { id: "first000" })).total).toBe(3000);
  });

  it("is refused when the amounts don't add up", async () => {
    const person = await anna.add("Borya");
    const save = (people: [string, number, number][], more = {}) =>
      code(anna.call("split_save", { id: "split001", base: 0, split: splitOf(world, people, more) }));
    expect(await save([["u1", 3000, 1000], [person, 0, 1999]])).toBe("bad_request: members: owed_mismatch");
    expect(await save([["u1", 3000, 1000], [person, 0, 2000]], { total: 3001 })).toBe("bad_request: members: paid_mismatch");
    expect(await save([["u1", 3000, 1000], ["u1", 0, 2000]])).toBe("bad_request: members: duplicate_person");
    expect(await save([["u1", 30.5, 30.5]])).toBe("bad_request: paid");
    expect(await save([["u1", 3000, 1000], [person, 0, 2000]], { currency: "EURO" })).toBe("bad_request: currency");
    expect(await save([["u1", 3000, 1000], [person, 0, 2000]], { title: "x".repeat(61) })).toBe("bad_request: title");
    expect(await save([["u1", 3000, 1000], [person, 0, 2000]], { date: world.now + 9e8 })).toBe("bad_request: date");
    expect(await save([], { total: 100 })).toBe("bad_request: members: no_people");
  });

  it("keeps the receipt and who had what", async () => {
    const person = await anna.add("Borya");
    const lines = [
      { id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: ["u1", person], quantity: 2 },
      { id: "l2", name: "Service", amount: 200, kind: "fee", assignees: [] },
      { id: "l3", name: "Card", amount: -100, kind: "discount", assignees: [] },
    ];
    await anna.split("split001", [["u1", 2100, 1050], [person, 0, 1050]], { mode: "items", lines });
    expect((await anna.everything()).splits[0]!.hasLines).toBe(true);
    expect((await anna.call("split_get", { id: "split001" })).lines).toEqual(lines);
    expect(await code(anna.call("split_save", { id: "split002", base: 0, split: splitOf(world, [["u1", 100, 100]], {
      lines: [{ id: "l1", name: "x", amount: 1, kind: "item", assignees: ["u2"] }],
    }) }))).toBe("bad_request: lines.0.assignees");
  });

  it("keeps when it was bought, as the receipt says, for as long as there is a receipt", async () => {
    const person = await anna.add("Borya");
    const lines = [{ id: "l1", name: "Pizza", amount: 2000, kind: "item", assignees: ["u1", person] }];
    const members: [string, number, number][] = [["u1", 2000, 1000], [person, 0, 1000]];
    const save = (base: number, more: object) => anna.call("split_save", { id: "split001", base, split: splitOf(world, members, { mode: "items", lines, ...more }) });
    const bought = async () => (await anna.call("split_get", { id: "split001" })).bought;
    await save(0, { bought: "2026-12-24T19:42" });
    expect(await bought()).toBe("2026-12-24T19:42");
    // The date of the split is another one. A list has neither the receipt nor its date.
    expect((await anna.everything()).splits[0]).not.toHaveProperty("bought");

    // The app of a friend that has never heard of it changes something else: it stays. What is no date is as good as not said.
    await save(1, { note: "by the river" });
    expect(await bought()).toBe("2026-12-24T19:42");
    await save(2, { note: "at the sea", bought: "2026-02-31" });
    expect(await bought()).toBe("2026-12-24T19:42");

    // Read from another photo: the history says that the receipt was changed. This one doesn't say when.
    expect(await save(3, { note: "at the sea", bought: "2026-12-23" })).toEqual({ version: 4 });
    expect((await anna.call("split_get", { id: "split001" })).history[0]!.changes).toEqual([["lines", 1, 1]]);
    await save(4, { note: "at the sea", bought: null });
    expect(await bought()).toBeNull();

    // With the receipt it goes, whatever is said, and doesn't come back with the next one.
    await save(5, { note: "at the sea", bought: "2026-12-23" });
    await save(6, { mode: "amounts", lines: [], bought: "2026-12-23" });
    expect(await bought()).toBeNull();
    await save(7, {});
    expect(await bought()).toBeNull();
  });

  it("keeps how a line is shared when that is not equally, and who a tip or a discount is for", async () => {
    const person = await anna.add("Borya");
    const lines = [
      { id: "l1", name: "Milk", amount: 300, kind: "item", assignees: ["u1", person], quantity: 3, weights: { unit: "parts", of: { u1: 2, [person]: 1 } } },
      { id: "l2", name: "Cake", amount: 1000, kind: "item", assignees: [person, "u1"], weights: { unit: "percent", of: { [person]: 7000, u1: 3000 } } },
      { id: "l3", name: "Tip", amount: 200, kind: "tip", assignees: ["u1"] },
      { id: "l4", name: "Card", amount: -100, kind: "discount", assignees: ["u1", person] },
      { id: "l5", name: "Service", amount: 130, kind: "fee", assignees: [] },
    ];
    await anna.split("split001", [["u1", 1630, 715], [person, 0, 915]], { mode: "items", lines });
    expect((await anna.call("split_get", { id: "split001" })).lines).toEqual(lines);
  });

  it("keeps a markup, and the percent a line was given as where the amount is what it comes to", async () => {
    const person = await anna.add("Borya");
    const pizza = { id: "l1", name: "Pizza", amount: 8415, kind: "item", assignees: ["u1", person] };
    const tip = { id: "l2", name: "", amount: 842, kind: "tip", assignees: [] as string[], percent: 1000 };
    const card = { id: "l3", name: "Card fee", amount: 185, kind: "markup", assignees: ["u1"], percent: 200 };
    await anna.split("split001", [["u1", 9442, 4814], [person, 0, 4628]], { mode: "items", lines: [pizza, tip, card] });
    expect((await anna.call("split_get", { id: "split001" })).lines).toEqual([pizza, tip, card]);
    // The amounts are what was agreed. A percent that says another amount, or is no percent at all, is not kept next to it;
    // the markup after it is two percent of another sum now, and is an amount too.
    const plain = ({ percent: _, ...line }: typeof tip) => line;
    await anna.split("split002", [["u1", 9400, 4793], [person, 0, 4607]], { mode: "items", lines: [pizza, { ...tip, amount: 800 }, card] });
    expect((await anna.call("split_get", { id: "split002" })).lines).toEqual([pizza, plain({ ...tip, amount: 800 }), plain(card)]);
    for (const [id, percent] of [["split003", 10.5], ["split004", 0], ["split005", 10001], ["split006", "1000"]] as const) {
      await anna.split(id, [["u1", 9442, 4814], [person, 0, 4628]], { mode: "items", lines: [pizza, { ...tip, percent }, card] });
      expect((await anna.call("split_get", { id })).lines, id).toEqual([pizza, plain(tip), card]);
    }
    // An item is no percent of anything, and a kind nobody knows is still no kind.
    await anna.split("split007", [["u1", 8415, 4208], [person, 0, 4207]], { mode: "items", lines: [{ ...pizza, percent: 1000 }] });
    expect((await anna.call("split_get", { id: "split007" })).lines).toEqual([pizza]);
    expect(await code(anna.call("split_save", { id: "split008", base: 0, split: splitOf(world, [["u1", 100, 100]], {
      lines: [{ id: "l1", name: "x", amount: 100, kind: "tax", assignees: [] }],
    }) }))).toBe("bad_request: kind");
  });

  it("leaves out weights that don't say how the people of a line share it", async () => {
    const person = await anna.add("Borya");
    const tea = { id: "l1", name: "Tea", amount: 300, kind: "item", assignees: ["u1", person] };
    const cases: unknown[] = [
      { unit: "parts", of: { u1: 2 } }, { unit: "parts", of: { u1: 2, [person]: 0 } }, { unit: "parts", of: { u1: 2, [person]: 1.5 } },
      { unit: "parts", of: { u1: 100, [person]: 1 } }, { unit: "parts", of: { u1: 3, [person]: 3 } }, { unit: "halves", of: { u1: 2, [person]: 1 } },
      { unit: "parts", of: { u1: "2", [person]: 1 } }, { unit: "parts" }, "2:1", null,
    ];
    for (const [i, weights] of cases.entries()) {
      const id = `split10${i}`;
      await anna.split(id, [["u1", 300, 150], [person, 0, 150]], { mode: "items", lines: [{ ...tea, weights }] });
      expect((await anna.call("split_get", { id })).lines).toEqual([tea]);
    }
    // Weights of people the line doesn't name go, and so do weights of a line only one person has.
    await anna.split("split200", [["u1", 300, 200], [person, 0, 100]], { mode: "items", lines: [{ ...tea, weights: { unit: "parts", of: { u1: 2, [person]: 1, u9: 5 } } }] });
    expect((await anna.call("split_get", { id: "split200" })).lines).toEqual([{ ...tea, weights: { unit: "parts", of: { u1: 2, [person]: 1 } } }]);
    await anna.split("split201", [["u1", 300, 300], [person, 0, 0]], { mode: "items", lines: [{ ...tea, assignees: ["u1"], weights: { unit: "parts", of: { u1: 2 } } }] });
    expect((await anna.call("split_get", { id: "split201" })).lines).toEqual([{ ...tea, assignees: ["u1"] }]);
  });

  it("names the people of a line's weights by the id they have now, and says in the history that who had what changed", async () => {
    const lena = await anna.add("Lena");
    const milk = (ids: [string, string], weights: [number, number]) =>
      [{ id: "l1", name: "Milk", amount: 300, kind: "item", assignees: ids, weights: { unit: "parts", of: { [ids[0]]: weights[0], [ids[1]]: weights[1] } } }];
    await anna.split("split001", [["u1", 300, 200], [lena, 0, 100]], { mode: "items", lines: milk(["u1", lena], [2, 1]) });
    await vera.join((await anna.call("invite_create", { split: "split001" })).token);
    // The other way round, saved with the id the name had: it is kept under the one Vera has, and the history says that who had
    // what is different.
    await anna.call("split_save", { id: "split001", base: 1, split: splitOf(world, [["u1", 300, 100], [lena, 0, 200]], { mode: "items", lines: milk(["u1", lena], [1, 2]) }) });
    const details = await vera.call("split_get", { id: "split001" });
    expect(details.lines).toEqual(milk(["u1", "u3"], [1, 2]));
    expect(details.history[0]!.changes.map(([field]) => field).sort()).toEqual(["lines", "owed", "owed"]);
    // Saved once more as it is, by either id: nothing has changed.
    expect(await anna.call("split_save", { id: "split001", base: 2, split: splitOf(world, [["u1", 300, 100], [lena, 0, 200]], { mode: "items", lines: milk(["u1", lena], [1, 2]) }) })).toEqual({ version: 2 });
    expect(await anna.call("split_save", { id: "split001", base: 2, split: splitOf(world, [["u1", 300, 100], ["u3", 0, 200]], { mode: "items", lines: milk(["u1", "u3"], [1, 2]) }) })).toEqual({ version: 2 });
    // It was not her after all: the line names the name again.
    await anna.call("person_unlink", { id: "u3" });
    expect((await anna.call("split_get", { id: "split001" })).lines).toEqual(milk(["u1", lena], [1, 2]));
  });
});

describe("what the app learns from", () => {
  const item = (id: string, name: string, assignees: string[], more: object = {}) => ({ id, name, amount: 100, kind: "item", assignees, ...more });

  it("keeps on an item that the app handed it out, or that a person put that right, and on nothing else", async () => {
    const person = await anna.add("Borya");
    const fee = { id: "l5", name: "Service", amount: 100, kind: "fee", assignees: [] };
    await anna.split("split001", [["u1", 500, 300], [person, 0, 200]], { mode: "items", lines: [
      item("l1", "Bread", ["u1", person], { by: "auto" }), item("l2", "Milk", ["u1"], { by: "fixed" }), item("l3", "Jam", [person], { by: "hand" }), item("l4", "Tea", ["u1"], { by: 1 }),
      { ...fee, by: "auto" },
    ] });
    expect((await anna.call("split_get", { id: "split001" })).lines).toEqual([
      item("l1", "Bread", ["u1", person], { by: "auto" }), item("l2", "Milk", ["u1"], { by: "fixed" }), item("l3", "Jam", [person]), item("l4", "Tea", ["u1"]), fee,
    ]);
    // Shared another way after all, the items are nobody's: nothing is left to say of how they came to be whose.
    await anna.split("split002", [["u1", 500, 250], [person, 0, 250]], { mode: "equal", lines: [item("l1", "Bread", [], { by: "auto" })] });
    expect((await anna.call("split_get", { id: "split002" })).lines).toEqual([item("l1", "Bread", [])]);
  });

  it("gives the receipts shared by their items: when, by whom, and the items somebody had", async () => {
    const person = await couple();
    await anna.split("split001", [["u1", 500, 300], ["u2", 0, 200]], { mode: "items", date: world.now - 3 * 86_400, lines: [
      item("l1", "Bread", ["u1", "u2"], { by: "auto" }), item("l2", "Milk", ["u1"], { quantity: 2 }),
      item("l3", "Wine", ["u1", "u2"], { weights: { unit: "parts", of: { u1: 1, u2: 2 } } }), item("l4", "Nobody's", []),
      { id: "l5", name: "Service", amount: 100, kind: "fee", assignees: ["u1"] },
    ] });
    const receipts = [{ date: world.now - 3 * 86_400, people: ["u1", "u2"], lines: [
      { name: "Bread", assignees: ["u1", "u2"], by: "auto" }, { name: "Milk", assignees: ["u1"] },
      { name: "Wine", assignees: ["u1", "u2"], weights: { unit: "parts", of: { u1: 1, u2: 2 } } },
    ] }];
    expect(await anna.call("split_habits")).toEqual({ receipts });
    // Whoever takes part in it has the same to learn from; nobody else has anything.
    expect(await boris.call("split_habits")).toEqual({ receipts });
    expect(await vera.call("split_habits")).toEqual({ receipts: [] });
    expect(person).toMatch(/^p/);
  });

  it("leaves out what was not shared by items, what is deleted and what the user is no longer in, and begins with the latest", async () => {
    await couple();
    const bread = [item("l1", "Bread", ["u1", "u2"])];
    const members: [string, number, number][] = [["u1", 100, 50], ["u2", 0, 50]];
    await anna.split("split001", members, { mode: "items", lines: bread, date: world.now - 9 * 86_400 });
    await anna.split("split002", members, { mode: "items", lines: bread, date: world.now - 2 * 86_400 });
    await anna.split("split003", members, { mode: "equal", lines: [item("l1", "Bread", [])] });
    await anna.split("split004", members, { mode: "items", lines: bread, date: world.now - 86_400 });
    await anna.call("split_delete", { id: "split004", base: 1 });
    await anna.split("split005", members, { mode: "items", lines: bread, date: world.now - 5 * 86_400 });
    const dates = async (user: User) => (await user.call("split_habits")).receipts.map(({ date }) => (world.now - date) / 86_400);
    expect(await dates(anna)).toEqual([2, 5, 9]);
    // Boris is taken out of one of them: it is Anna's to learn from, and no longer his.
    await anna.call("split_save", { id: "split005", base: 1, split: splitOf(world, [["u1", 100, 100]], { mode: "items", lines: [item("l1", "Bread", ["u1"])], date: world.now - 5 * 86_400 }) });
    expect(await dates(boris)).toEqual([2, 9]);
    expect(await dates(anna)).toEqual([2, 5, 9]);
  });

  it("gives no more than the latest eighty", async () => {
    const lines = [item("l1", "Bread", ["u1"])];
    for (let n = 0; n < 83; n++) await anna.split(`split${String(n).padStart(3, "0")}`, [["u1", 100, 100]], { mode: "items", lines, date: world.now - (n + 1) * 86_400 });
    const { receipts } = await anna.call("split_habits");
    expect(receipts).toHaveLength(80);
    expect([receipts[0]!.date, receipts[79]!.date]).toEqual([world.now - 86_400, world.now - 80 * 86_400]);
  });
});

describe("who can be in a split", () => {
  it("refuses strangers, so nobody can send splits to random people", async () => {
    await boris.call("sync");
    const foreign = await vera.add("Someone of Vera's");
    const save = (id: string) =>
      code(anna.call("split_save", { id: "split001", base: 0, split: splitOf(world, [["u1", 100, 50], [id, 0, 50]]) }));
    expect(await save("u2")).toBe("bad_request: members: u2");
    expect(await save(foreign)).toBe(`bad_request: members: ${foreign}`);
    expect(await save("p00000000")).toBe("bad_request: members: p00000000");
    expect(await save("u0")).toBe("bad_request: id");
    expect(await world.messages()).toEqual([]);
  });

  it("allows people met in a shared split, both ways", async () => {
    await couple();
    await boris.split("split002", [["u2", 500, 0], ["u1", 0, 500]]);
    expect((await anna.everything()).splits.map((s) => s.id).sort()).toEqual(["first000", "split002"]);
  });

  it("stores the Telegram id of someone who has joined, whichever id the app sends", async () => {
    const person = await couple();
    await anna.split("split002", [["u1", 500, 0], [person, 0, 500]]);
    expect((await anna.call("split_get", { id: "split002" })).members[1]!.id).toBe("u2");
    expect(await code(anna.call("split_save", { id: "split003", base: 0, split: splitOf(world, [[person, 100, 50], ["u2", 0, 50]]) })))
      .toBe("bad_request: members: duplicate_person");
  });

  it("lets someone write down a split between friends", async () => {
    await couple();
    const person = await anna.add("Gleb");
    await anna.split("split002", [["u2", 500, 0], [person, 0, 500]]);
    expect((await anna.everything()).splits.map((s) => s.id)).toContain("split002");
    expect((await boris.everything()).splits.map((s) => s.id)).toContain("split002");
    expect(await code(anna.call("split_save", { id: "split003", base: 0, split: splitOf(world, [["u2", 500, 0], [person, 0, 500]], { kind: "payback" }) })))
      .toBe("bad_request: members: bad_payback");
  });
});

describe("changing a split", () => {
  it("is open to everyone in it, and remembers who did what", async () => {
    await couple();
    world.wait(100);
    await boris.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 4500, 1000], ["u2", 0, 3500]], { title: "Dinner & wine" }) });
    const { history, version, total } = await anna.call("split_get", { id: "first000" });
    expect([version, total]).toEqual([2, 4500]);
    expect(history.map((h) => [h.kind, h.by])).toEqual([["edited", "u2"], ["created", "u1"]]);
    expect(history[0]!.changes).toEqual([
      ["title", "Dinner", "Dinner & wine"], ["total", 3000, 4500], ["date", expect.any(Number), expect.any(Number)],
      ["paid", ["u1", 3000], ["u1", 4500]], ["owed", ["u2", 2000], ["u2", 3500]],
    ]);
  });

  it("never overwrites a newer version", async () => {
    await couple();
    const edit = (user: User, title: string) =>
      code(user.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 3000, 1000], ["u2", 0, 2000]], { title }) }));
    expect(await edit(anna, "Anna's")).toBe("ok");
    expect(await edit(boris, "Boris's")).toBe("conflict");
    expect((await boris.call("split_get", { id: "first000" })).title).toBe("Anna's");
    expect(world.rows("SELECT * FROM changes WHERE split_id = 'first000'")).toHaveLength(2);
  });

  it("does nothing when nothing changed", async () => {
    await couple();
    const { kind, mode, title, emoji, category, note, currency, total, date, members } = await anna.call("split_get", { id: "first000" });
    expect(await anna.call("split_save", { id: "first000", base: 1, split: { kind, mode, title, emoji, category, note, currency, total, date, members } }))
      .toEqual({ version: 1 });
    expect(await world.messages()).toEqual([]);
  });

  it("is closed to outsiders", async () => {
    await couple();
    expect(await code(vera.call("split_get", { id: "first000" }))).toBe("not_found: split");
    expect(await code(vera.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u3", 1, 1]]) }))).toBe("not_found: split");
    expect(await code(vera.call("split_delete", { id: "first000", base: 1 }))).toBe("not_found: split");
    expect(await code(vera.call("invite_create", { split: "first000" }))).toBe("not_found: split");
  });

  it("takes someone out, and their app learns about it", async () => {
    await couple();
    const { cursor } = await boris.everything();
    world.wait(60);
    const person = await anna.add("Gleb");
    await anna.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 3000, 1000], [person, 0, 2000]]) });
    const update = await boris.call("sync", { cursor });
    expect(update.gone).toEqual(["first000"]);
    expect(update.splits).toEqual([]);
    expect(await code(boris.call("split_get", { id: "first000" }))).toBe("not_found: split");
    world.wait(60);
    expect((await world.messages()).map((m) => [m.to, m.text])).toEqual([[2, "<b>Anna</b> took you out of “Dinner”."]]);
  });
});

describe("deleting", () => {
  it("hides a split from everyone, and it can be brought back", async () => {
    await couple();
    const { cursor } = await boris.everything();
    world.wait(60);
    expect(await anna.call("split_delete", { id: "first000", base: 1 })).toEqual({ version: 2 });
    expect(await boris.call("sync", { cursor })).toMatchObject({ splits: [], gone: ["first000"] });
    expect((await boris.call("split_get", { id: "first000" })).deleted).toBe(true);

    world.wait(60);
    await boris.call("split_restore", { id: "first000", base: 2 });
    expect((await anna.everything()).splits.map((s) => [s.id, s.version])).toEqual([["first000", 3]]);
    expect((await anna.call("split_get", { id: "first000" })).history.map((h) => h.kind)).toEqual(["restored", "deleted", "created"]);
  });

  it("is safe to repeat, and needs the current version", async () => {
    await couple();
    expect(await code(anna.call("split_delete", { id: "first000", base: 7 }))).toBe("conflict");
    await anna.call("split_delete", { id: "first000", base: 1 });
    expect(await anna.call("split_delete", { id: "first000", base: 1 })).toEqual({ version: 2 });
    expect(await code(anna.call("split_save", { id: "first000", base: 2, split: splitOf(world, [["u1", 1, 1]]) }))).toBe("conflict");
  });
});

describe("sync", () => {
  it("brings only what changed since the last time", async () => {
    await couple();
    world.wait(60);
    const first = await anna.everything();
    expect(first.splits).toHaveLength(1);
    world.wait(60);
    expect(await anna.call("sync", { cursor: first.cursor })).toMatchObject({ splits: [], gone: [], more: false });
    await boris.split("split002", [["u2", 500, 0], ["u1", 0, 500]]);
    const second = await anna.call("sync", { cursor: first.cursor });
    expect(second.splits.map((s) => s.id)).toEqual(["split002"]);
  });

  it("pages through a long history without gaps, even with equal timestamps", async () => {
    await couple();
    for (let i = 0; i < 450; i++) {
      if (i % 170 === 0) world.wait(1);
      await anna.split(`many${String(i).padStart(4, "0")}`, [["u1", 100, 0], ["u2", 0, 100]]);
    }
    const seen = (await boris.everything()).splits.map((s) => s.id);
    expect(seen).toHaveLength(451);
    expect(new Set(seen).size).toBe(451);
  });

  it("doesn't miss a write that got its timestamp a moment before the last sync", async () => {
    await couple();
    world.wait(60);
    const { cursor } = await boris.everything();
    world.ms -= 2000;
    await anna.split("split002", [["u1", 500, 0], ["u2", 0, 500]]);
    world.ms += 2000;
    await boris.call("sync", { cursor });
    const late = await boris.call("sync", { cursor });
    expect(late.splits.map((s) => s.id)).toContain("split002");
  });

  it("shows everyone by the user's own name for them, then by their Telegram name", async () => {
    await couple();
    const person = await anna.add("Gleb");
    await anna.split("split002", [["u1", 900, 300], ["u2", 0, 300], [person, 0, 300]]);
    const names = async (user: User) => Object.fromEntries((await user.everything()).people.map((p) => [p.name, p.id]));
    expect(await names(anna)).toEqual({ Anna: "u1", Borya: "u2", Gleb: person });
    expect(await names(boris)).toEqual({ Anna: "u1", Boris: "u2", Gleb: person });
  });

  it("refuses a broken cursor", async () => {
    for (const cursor of ["", "abc", "1.x", 5, "1;DROP"]) {
      expect(await code(anna.call("sync", { cursor }))).toBe("bad_request: cursor");
    }
  });
});

describe("people", () => {
  it("can be renamed for oneself only", async () => {
    await couple();
    await anna.call("person_save", { id: "u2", name: "Boris from work" });
    expect((await anna.everything()).people.find((p) => p.id === "u2")!.name).toBe("Boris from work");
    await boris.call("person_save", { id: "u1", name: "Anya" });
    expect((await boris.everything()).people.find((p) => p.id === "u1")).toMatchObject({ name: "Anya", own: true });
    expect((await anna.everything()).me.name).toBe("Anna");
    expect(await code(vera.call("person_save", { id: "u1", name: "X" }))).toBe("bad_request: members: u1");
  });

  it("can come with the id the app gave them while there was no connection, once", async () => {
    await anna.call("sync");
    const id = "pOffline00001";
    expect(await anna.call("person_save", { name: "Vera", as: id })).toEqual({ id });
    // Sent again, because the answer never arrived: the same friend, under the name they have.
    expect(await anna.call("person_save", { name: "Vera again", as: id })).toEqual({ id });
    expect((await anna.everything()).people.filter((p) => p.id === id).map((p) => p.name)).toEqual(["Vera"]);
    // The split that was made with them on the phone is taken as it is.
    await anna.split("split001", [["u1", 100, 0], [id, 0, 100]]);
    expect((await anna.everything()).splits[0]!.members[1]!.id).toBe(id);

    // Not an id of somebody else's friend, and nothing that isn't one.
    expect(await code(boris.call("person_save", { name: "Mine now", as: id }))).toBe("bad_request: as");
    expect((await anna.everything()).people.find((p) => p.id === id)!.name).toBe("Vera");
    for (const as of ["u2", "p123", "pOffline0000!", `p${"x".repeat(13)}`, 5, ""]) {
      expect(await code(anna.call("person_save", { name: "X", as })), String(as)).toBe("bad_request: as");
    }
  });

  it("can be removed only while no split needs them", async () => {
    const [free, busy] = [await anna.add("Free"), await anna.add("Busy")];
    await anna.split("split001", [["u1", 100, 0], [busy, 0, 100]]);
    expect(await code(anna.call("person_delete", { id: free }))).toBe("ok");
    expect(await code(anna.call("person_delete", { id: busy }))).toBe("in_use");
    expect(await code(boris.call("person_delete", { id: busy }))).toBe("in_use".replace("in_use", "not_found: person"));
    await anna.call("split_delete", { id: "split001", base: 1 });
    expect(await code(anna.call("person_delete", { id: busy }))).toBe("ok");
  });

  it("need a name that is one line and not too long", async () => {
    expect(await code(anna.add("  "))).toBe("bad_request: name");
    expect(await code(anna.add("x".repeat(36)))).toBe("bad_request: name");
    const id = await anna.add(" Two\nlines\u0000 ");
    expect((await anna.everything()).people.find((p) => p.id === id)!.name).toBe("Two lines");
  });
});

describe("requests", () => {
  it("know only their own methods and take only objects", async () => {
    expect(await code(anna.call("constructor" as never))).toBe("unknown_method: constructor");
    expect(await code(anna.call("sync", [] as never))).toBe("bad_request: input");
  });

  it("stay within the number of queries a free Worker may make", async () => {
    await couple();
    const cost = async (work: () => Promise<unknown>) => {
      world.queries = 0;
      await work();
      return world.queries;
    };
    expect(await cost(() => anna.split("split002", [["u1", 500, 0], ["u2", 0, 500]]))).toBeLessThan(15);
    expect(await cost(() => anna.everything())).toBeLessThan(6);
    for (let i = 0; i < 30; i++) await anna.split(`many00${10 + i}`, [["u1", 500, 0], ["u2", 0, 500]]);
    expect(await cost(async () => (await import("../src/index.ts")).deliver(world.platform, world.bot))).toBeLessThanOrEqual(40);
  });
});

describe("shares given as percent or as parts", () => {
  const rent = (weights: unknown, owed: [number, number] = [54_000, 36_000], more: Record<string, unknown> = {}) =>
    splitOf(world, [["u1", owed[0] + owed[1], owed[0]], ["u2", 0, owed[1]]], { title: "Rent", weights, ...more });
  const kept = async (user: User, id: string) => (await user.call("split_get", { id })).weights;

  it("are kept with the split as they were typed, for everyone in it", async () => {
    await couple();
    await anna.call("split_save", { id: "rent0001", base: 0, split: rent({ unit: "percent", of: { u1: 6000, u2: 4000 } }) });
    expect(await kept(anna, "rent0001")).toEqual({ unit: "percent", of: { u1: 6000, u2: 4000 } });
    expect(await kept(boris, "rent0001")).toEqual({ unit: "percent", of: { u1: 6000, u2: 4000 } });
    // Lists don't carry them: the card asks for them.
    expect((await boris.everything()).splits.find((split) => split.id === "rent0001")).not.toHaveProperty("weights");
    // A split whose shares were typed as amounts has none.
    expect(await kept(anna, "first000")).toBeNull();
  });

  it("can be time: the days, weeks or months each one was there for", async () => {
    await couple();
    // €900 for a month of 31 days, of which one was away for all but 12.
    const days = { unit: "days", of: { u1: 31, u2: 12 } };
    expect(await anna.call("split_save", { id: "rentdays", base: 0, split: rent(days, [64_884, 25_116]) })).toEqual({ version: 1 });
    expect(await kept(anna, "rentdays")).toEqual(days);
    expect(await kept(boris, "rentdays")).toEqual(days);
    // In months now, with the same amounts: the history says the way of sharing changed.
    const months = { unit: "months", of: { u1: 31, u2: 12 } };
    expect(await boris.call("split_save", { id: "rentdays", base: 1, split: rent(months, [64_884, 25_116]) })).toEqual({ version: 2 });
    expect(await kept(anna, "rentdays")).toEqual(months);
    const { history } = await anna.call("split_get", { id: "rentdays" });
    expect(history.map(({ version, changes }) => [version, changes.filter(([field]) => field === "weights")])).toEqual([[2, [["weights", "days", "months"]]], [1, []]]);
    // What doesn't say what the amounts are is left out, as with the other units.
    for (const [i, weights] of [{ unit: "days", of: { u1: 31, u2: 31 } }, { unit: "days", of: { u1: 1000, u2: 387 } }, { unit: "years", of: { u1: 31, u2: 12 } }].entries()) {
      const id = `rentday${i}`;
      expect(await anna.call("split_save", { id, base: 0, split: rent(weights, [64_884, 25_116]) })).toEqual({ version: 1 });
      expect(await kept(anna, id)).toBeNull();
    }
    // A line of a receipt is never shared by time: its weights go, and the line stays.
    const tea = { id: "l1", name: "Tea", amount: 300, kind: "item", assignees: ["u1", "u2"] };
    await anna.call("split_save", { id: "teadays0", base: 0, split: splitOf(world, [["u1", 300, 150], ["u2", 0, 150]], { mode: "items", lines: [{ ...tea, weights: { unit: "days", of: { u1: 2, u2: 1 } } }] }) });
    expect((await anna.call("split_get", { id: "teadays0" })).lines).toEqual([tea]);
  });

  it("are left out when they don't say what the amounts are, and the split is saved all the same", async () => {
    await couple();
    const cases: unknown[] = [
      { unit: "percent", of: { u1: 5000, u2: 5000 } }, // the amounts are 60/40
      { unit: "percent", of: { u1: 6000, u2: 3000 } }, // not a hundred
      { unit: "thirds", of: { u1: 2, u2: 1 } },
      { unit: "parts", of: { u1: 3, u9: 2 } }, // someone who is not in it
      { unit: "parts", of: { u1: "3", u2: "2" } },
      "percent", 42, [], { unit: "parts" },
    ];
    for (const [i, weights] of cases.entries()) {
      const id = `rentbad${i}`.padEnd(8, "0");
      expect(await anna.call("split_save", { id, base: 0, split: rent(weights) })).toEqual({ version: 1 });
      expect(await kept(anna, id)).toBeNull();
    }
    // Only a split by amounts has them: an even one is even whatever comes with it.
    await anna.call("split_save", { id: "evenrent", base: 0, split: rent({ unit: "parts", of: { u1: 1, u2: 1 } }, [45_000, 45_000], { mode: "equal" }) });
    expect(await kept(anna, "evenrent")).toBeNull();
  });

  it("follow the split through its changes, and the history says when the way of sharing changed", async () => {
    await couple();
    await anna.call("split_save", { id: "rent0001", base: 0, split: rent({ unit: "percent", of: { u1: 6000, u2: 4000 } }) });
    // The rent went up: the same percent of more.
    await boris.call("split_save", { id: "rent0001", base: 1, split: rent({ unit: "percent", of: { u1: 6000, u2: 4000 } }, [60_000, 40_000]) });
    expect(await kept(anna, "rent0001")).toEqual({ unit: "percent", of: { u1: 6000, u2: 4000 } });
    // Typed as parts now, with the same amounts: that alone is a change worth a version.
    expect(await anna.call("split_save", { id: "rent0001", base: 2, split: rent({ unit: "parts", of: { u1: 3, u2: 2 } }, [60_000, 40_000]) })).toEqual({ version: 3 });
    // And as plain amounts again.
    expect(await anna.call("split_save", { id: "rent0001", base: 3, split: rent(undefined, [60_000, 40_000]) })).toEqual({ version: 4 });
    const details = await anna.call("split_get", { id: "rent0001" });
    expect(details.weights).toBeNull();
    expect(details.history.map(({ version, changes }) => [version, changes.filter(([field]) => field === "weights")])).toEqual([
      [4, [["weights", "parts", null]]], [3, [["weights", "percent", "parts"]]], [2, []], [1, []],
    ]);
    // Saved once more as it is: nothing changed, no new version.
    expect(await anna.call("split_save", { id: "rent0001", base: 4, split: rent(undefined, [60_000, 40_000]) })).toEqual({ version: 4 });
  });

  it("name people by the id they have now, when a friend joins and when a wrong one is taken out", async () => {
    const lena = await anna.add("Lena");
    await anna.call("split_save", { id: "rent0002", base: 0, split: splitOf(world, [["u1", 9000, 6000], [lena, 0, 3000]], { weights: { unit: "parts", of: { u1: 2, [lena]: 1 } } }) });
    expect(await kept(anna, "rent0002")).toEqual({ unit: "parts", of: { u1: 2, [lena]: 1 } });
    // Vera says the name is hers. A save with the old id is stored under the new one.
    await vera.join((await anna.call("invite_create", { split: "rent0002" })).token);
    await anna.call("split_save", { id: "rent0002", base: 1, split: splitOf(world, [["u1", 12_000, 8000], [lena, 0, 4000]], { weights: { unit: "parts", of: { u1: 2, [lena]: 1 } } }) });
    expect(await kept(vera, "rent0002")).toEqual({ unit: "parts", of: { u1: 2, u3: 1 } });
    // It was not her after all: the weights name the name again, as the members do.
    await anna.call("person_unlink", { id: "u3" });
    const details = await anna.call("split_get", { id: "rent0002" });
    expect(details.members.map((member) => member.id).sort()).toEqual([lena, "u1"].sort());
    expect(details.weights).toEqual({ unit: "parts", of: { u1: 2, [lena]: 1 } });
  });

  it("come along when the split is one that repeats", async () => {
    await couple();
    const { date: _, ...template } = rent({ unit: "percent", of: { u1: 6000, u2: 4000 } });
    await anna.call("plan_save", { id: "rentplan", base: 0, rule: { every: "month", days: [1], time: "10:00" }, split: template, at: [world.now + 3600, world.now + 40 * 86_400] });
    expect((await anna.everything()).plans[0]!.split.weights).toEqual({ unit: "percent", of: { u1: 6000, u2: 4000 } });
    world.wait(3700);
    await world.messages();
    const made = (await boris.everything()).splits.find((split) => split.title === "Rent")!;
    expect(await kept(boris, made.id)).toEqual({ unit: "percent", of: { u1: 6000, u2: 4000 } });
  });
});

