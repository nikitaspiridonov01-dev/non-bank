import { beforeEach, describe, expect, it } from "vitest";
import type { Books } from "../../core/src/index.ts";
import { markDebtsPaidOnWeb, openWebDebts } from "../src/index.ts";
import type { Group } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;
/** Friends of Anna's without Telegram. */
let dan: string;
let eve: string;

beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  [dan, eve] = [await anna.add("Dan"), await anna.add("Eve")];
  await befriend(boris, "Borya", "known001");
  await befriend(vera, "Vera", "known002");
});

/** A split of Anna's with someone, in which they say who they are: the two are friends from then on, and even. */
async function befriend(other: User, name: string, id: string): Promise<void> {
  const person = await anna.add(name);
  await anna.split(id, [["u1", 100, 100], [person, 0, 0]]);
  await other.join((await anna.call("invite_create", { split: id })).token, name);
}

/** Comes into a group by Anna's link to it. */
async function comes(user: User, group: string): Promise<void> {
  const { token } = await anna.call("group_invite", { id: group });
  await user.call("group_join", { token, person: null });
}

/** The flat of the three, who all see it. */
async function flat(more: Record<string, unknown> = {}): Promise<void> {
  await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", "u3"], ...more });
  await comes(boris, "flat0001");
  await comes(vera, "flat0001");
  await world.messages();
}

const groupOf = async (user: User, id = "flat0001"): Promise<Group> => (await user.everything()).groups.find((group) => group.id === id)!;
const says = (user: User, mine: Books["mine"], others: Books["others"] = [], id = "flat0001") => user.call("group_books", { id, mine, others });

describe("the debts of a group in fewer transfers", () => {
  it("are so unless someone says otherwise, once three take part", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", "u3"] });
    // Anna alone: the two were put into it and have not come.
    expect(await groupOf(anna)).toMatchObject({ simple: true });
    expect(await groupOf(anna)).not.toHaveProperty("plan");
    await comes(boris, "flat0001");
    expect(await groupOf(anna)).not.toHaveProperty("plan");
    await comes(vera, "flat0001");
    expect((await groupOf(anna)).plan).toEqual({ moves: [], shifts: [], books: null });
    // A friend without Telegram counts as soon as they are in it: someone who sees the group keeps their debts.
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: [dan, eve] });
    expect((await groupOf(anna, "trip0001")).plan).toEqual({ moves: [], shifts: [], books: null });
    await anna.call("group_create", { id: "pair0001", name: "Pair", people: [dan] });
    expect(await groupOf(anna, "pair0001")).not.toHaveProperty("plan");
  });

  it("are one plan for everyone, made of what their apps say", async () => {
    await flat();
    // Anna owes Boris 10, and Boris owes Vera 10.
    // Boris's app has said nothing yet, and is taken to agree with Anna's.
    expect(await says(anna, [["u2", "EUR", -1000]])).toEqual({ plan: { moves: [["u1", "u2", "EUR", 1000]], shifts: [], books: { mine: [["u2", "EUR", -1000]], others: [] } } });
    await says(boris, [["u3", "EUR", -1000], ["u1", "EUR", 1000]]);
    const { plan } = await says(vera, [["u2", "EUR", 1000]]);
    // Anna pays Vera, and Boris is out of it.
    expect(plan).toEqual({ moves: [["u1", "u3", "EUR", 1000]], shifts: [["u1", "EUR", 1000], ["u2", "EUR", -1000]], books: { mine: [["u2", "EUR", 1000]], others: [] } });
    expect((await groupOf(anna)).plan).toEqual({
      moves: [["u1", "u3", "EUR", 1000]], shifts: [["u2", "EUR", 1000], ["u3", "EUR", -1000]], books: { mine: [["u2", "EUR", -1000]], others: [] },
    });
    // What Boris said is kept one way, whatever order it came in.
    expect((await groupOf(boris)).plan).toEqual({
      moves: [["u1", "u3", "EUR", 1000]], shifts: [["u1", "EUR", -1000], ["u3", "EUR", 1000]], books: { mine: [["u1", "EUR", 1000], ["u3", "EUR", -1000]], others: [] },
    });
  });

  it("are as they were where the group says so, and the others hear of it from the bot", async () => {
    await flat();
    await says(anna, [["u2", "EUR", -1000]]);
    await says(boris, [["u3", "EUR", -1000], ["u1", "EUR", 1000]]);
    const { cursor } = await vera.everything();
    world.wait(60);
    expect(await anna.call("group_change", { id: "flat0001", simple: false })).toEqual({});
    expect(await groupOf(anna)).toMatchObject({ simple: false });
    expect(await groupOf(anna)).not.toHaveProperty("plan");
    // Whoever looks for news finds the group again, as it is now.
    expect((await vera.look(cursor)).groups).toMatchObject([{ id: "flat0001", simple: false }]);
    expect(await world.messages()).toEqual([]);
    world.wait(40);
    const told = await world.messages();
    expect(told.map(({ to }) => to).sort()).toEqual([2, 3]);
    expect(told[0]).toMatchObject({
      text: "⚙️ <b>Anna</b> turned off simplified debts in “Flat”: everyone owes whoever they shared expenses with again.",
      buttons: [{ text: "Open", url: "https://t.me/test_bot?startapp=g_flat0001" }],
    });
    // Anyone who sees the group may turn it on again. What the apps said is still there.
    await boris.call("group_change", { id: "flat0001", simple: true });
    expect((await groupOf(anna)).plan?.moves).toEqual([["u1", "u3", "EUR", 1000]]);
    world.wait(40);
    expect((await world.messages()).map(({ to, text }) => `${to}: ${text}`).sort()).toEqual([
      "1: ⚙️ <b>Boris</b> turned on simplified debts in “Flat”: fewer transfers, the same totals for everyone. You may now owe someone else in the group, or be owed by someone else.",
      "3: ⚙️ <b>Boris</b> turned on simplified debts in “Flat”: fewer transfers, the same totals for everyone. You may now owe someone else in the group, or be owed by someone else.",
    ]);
  });

  it("are no news when they are set back in time, and the same as they are is no change", async () => {
    await flat();
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    await anna.call("group_change", { id: "flat0001", simple: true });
    expect((await boris.look(cursor)).groups).toBeNull();
    await anna.call("group_change", { id: "flat0001", simple: false });
    world.wait(20);
    await anna.call("group_change", { id: "flat0001", simple: true });
    world.wait(60);
    expect(await world.messages()).toEqual([]);
    expect(world.rows("SELECT key FROM outbox")).toEqual([]);
    // With another rule at the same time, each is told of.
    await anna.call("group_change", { id: "flat0001", simple: false, rule: "exact" });
    world.wait(40);
    expect((await world.messages()).filter(({ to }) => to === 2).map(({ text }) => text.split(":")[0]).sort()).toEqual([
      "⚙️ <b>Anna</b> changed auto-add in “Flat”",
      "⚙️ <b>Anna</b> turned off simplified debts in “Flat”",
    ]);
    // On by Boris and off again by Anna before anyone was told: Boris hears that his change was undone, and for Vera nothing is
    // different from what she knows. Anna is not told of what she has just undone herself.
    await boris.call("group_change", { id: "flat0001", simple: true });
    world.wait(10);
    await anna.call("group_change", { id: "flat0001", simple: false });
    world.wait(40);
    expect((await world.messages()).map(({ to, text }) => `${to}: ${text.split(":")[0]}`)).toEqual(["2: ⚙️ <b>Anna</b> turned off simplified debts in “Flat”"]);
    expect(world.rows("SELECT key FROM outbox")).toEqual([]);
  });

  it("can be off from the start, and is said like the rest of a group", async () => {
    await flat({ simple: false });
    expect(await groupOf(boris)).toMatchObject({ simple: false });
    expect(await groupOf(boris)).not.toHaveProperty("plan");
    expect(await code(anna.call("group_create", { id: "bad00001", name: "Bad", people: [], simple: "yes" }))).toBe("bad_request: simple");
    expect(await code(anna.call("group_change", { id: "flat0001", simple: 1 }))).toBe("bad_request: simple");
  });

  it("follow only what two apps both say, and an app that has said nothing yet is taken to agree", async () => {
    await flat();
    // Boris has a split that Anna's app has not heard of: she says 10, he says 25.
    await says(anna, [["u2", "EUR", -1000]]);
    await says(boris, [["u1", "EUR", 2500], ["u3", "EUR", -2500]]);
    // Vera has said nothing: Boris speaks for the two of them. Of what is between Anna and Boris, 10 are sure.
    expect((await groupOf(vera)).plan).toEqual({ moves: [["u1", "u3", "EUR", 1000], ["u2", "u3", "EUR", 1500]], shifts: [["u1", "EUR", 1000], ["u2", "EUR", -1000]], books: null });
    // Anna's app still counts 10 to Boris itself and gets them moved to Vera; Boris's counts 25 from Anna, of which 10 are moved.
    expect((await groupOf(anna)).plan?.shifts).toEqual([["u2", "EUR", 1000], ["u3", "EUR", -1000]]);
    expect((await groupOf(boris)).plan?.shifts).toEqual([["u1", "EUR", -1000], ["u3", "EUR", 1000]]);
    // They name different ways: none of it is sure.
    await says(anna, [["u2", "EUR", 700]]);
    expect((await groupOf(vera)).plan?.moves).toEqual([["u2", "u3", "EUR", 2500]]);
  });

  it("take in friends without Telegram, whose debts are said by the one who keeps them", async () => {
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: [dan, eve] });
    // Dan owes Anna 10, and Anna owes Eve 10: Dan pays Eve.
    expect((await says(anna, [[dan, "EUR", 1000], [eve, "EUR", -1000]], [], "trip0001")).plan).toMatchObject({
      moves: [[dan, eve, "EUR", 1000]], shifts: [[dan, "EUR", -1000], [eve, "EUR", 1000]].sort(([a], [b]) => (a! < b! ? -1 : 1)),
    });
    // Dan did: that is money between two who cannot say it themselves, so Anna does, and her app tells of it with the rest.
    await anna.split("back0001", [[dan, 1000, 0], [eve, 0, 1000]], { kind: "payback", title: "", emoji: "💸", category: "payback", group: "trip0001" });
    expect((await says(anna, [[dan, "EUR", 1000], [eve, "EUR", -1000]], [[eve, dan, "EUR", 1000]], "trip0001")).plan?.moves).toEqual([]);
    // Not so between two who can: money handed over is said by one of the two.
    await comes(boris, "trip0001");
    expect(await code(anna.split("back0002", [["u2", 1000, 0], [eve, 0, 1000]], { kind: "payback", title: "", emoji: "💸", category: "payback" }))).toBe("bad_request: members: bad_payback");
    expect(await code(anna.split("back0003", [["u2", 1000, 0], ["u3", 0, 1000]], { kind: "payback", title: "", emoji: "💸", category: "payback" }))).toMatch(/^bad_request: members/);
  });

  it("take what an app says as it is, if it is well said", async () => {
    await flat();
    const bad = async (mine: unknown, others: unknown = []) => code(anna.call("group_books", { id: "flat0001", mine, others }));
    expect(await bad([["u2", "EUR", 0]])).toBe("bad_request: mine.0");
    expect(await bad([["u2", "EUR", 10.5]])).toBe("bad_request: mine.0");
    expect(await bad([["u2", "euro", 10]])).toBe("bad_request: mine.0");
    expect(await bad([["someone", "EUR", 10]])).toBe("bad_request: person");
    expect(await bad([["u2", "EUR", 10, 1]])).toBe("bad_request: mine.0");
    expect(await bad([["u2", "EUR", 10], ["u2", "EUR", 20]])).toBe("bad_request: books");
    expect(await bad("all of it")).toBe("bad_request: mine");
    expect(await bad([], [[dan, eve, "EUR", -5]])).toBe("bad_request: others.0");
    expect(await bad([], [[dan, dan, "EUR", 5]])).toBe("bad_request: others.0");
    // Between two of whom one can say it themselves, it is theirs to say.
    expect(await bad([], [["u2", dan, "EUR", 5]])).toBe("bad_request: person");
    expect(await bad(Array.from({ length: 401 }, (_, i) => [`p${String(i).padStart(9, "0")}`, "EUR", 1]))).toBe("bad_request: mine");
    // Only of a group the user sees.
    expect(await code(anna.call("group_books", { id: "none0001", mine: [], others: [] }))).toBe("not_found: group");
    await anna.call("group_create", { id: "solo0001", name: "Solo", people: ["u2", dan, eve] });
    expect(await code(boris.call("group_books", { id: "solo0001", mine: [], others: [] }))).toBe("not_found: group");
    // What is said of someone who is not in the group changes nothing.
    expect((await says(anna, [[dan, "EUR", 500], ["u2", "EUR", -300]])).plan?.moves).toEqual([["u1", "u2", "EUR", 300]]);
  });

  it("make everyone read the group again when something else is said, and nobody when it is the same", async () => {
    await flat();
    await says(anna, [["u2", "EUR", -1000]]);
    world.wait(60);
    const cursor = (await boris.everything()).cursor;
    world.wait(60);
    await says(anna, [["u2", "EUR", -1000]]);
    expect((await boris.look(cursor)).groups).toBeNull();
    await says(anna, [["u2", "EUR", -1200]]);
    expect((await boris.look(cursor)).groups).toMatchObject([{ id: "flat0001", plan: { moves: [["u1", "u2", "EUR", 1200]] } }]);
  });

  it("are gone with someone who leaves: what their app said is theirs", async () => {
    await flat();
    await says(anna, [["u2", "EUR", -1000]]);
    await says(boris, [["u3", "EUR", -1000], ["u1", "EUR", 1000]]);
    await says(vera, [["u2", "EUR", 1000]]);
    await boris.call("group_leave", { id: "flat0001" });
    // Two are left: nothing to shorten.
    expect(await groupOf(anna)).not.toHaveProperty("plan");
    expect(world.rows("SELECT person, books FROM group_people WHERE group_id = 'flat0001' ORDER BY person")).toMatchObject([{ person: "u1" }, { person: "u3" }]);
    // Back again, Boris has said nothing yet, and the other two speak for what is between them and him.
    await comes(boris, "flat0001");
    expect((await groupOf(boris)).plan).toEqual({ moves: [["u1", "u3", "EUR", 1000]], shifts: [["u1", "EUR", -1000], ["u3", "EUR", 1000]], books: null });
  });
});

describe("what the plan of a group moves", () => {
  beforeEach(async () => {
    await flat();
    // Anna owes Boris 10 by a split of theirs, and the apps say the rest: Boris owes Vera 10.
    await boris.split("split001", [["u2", 2000, 1000], ["u1", 0, 1000]]);
    await says(anna, [["u2", "EUR", -1000]]);
    await says(boris, [["u3", "EUR", -1000], ["u1", "EUR", 1000]]);
    await says(vera, [["u2", "EUR", 1000]]);
    await world.messages();
  });

  it("is what a reminder is about: whoever is owed by the plan can ask, and nobody else", async () => {
    // Anna owes Vera now, with whom she shares nothing, and Boris nothing.
    expect(await code(boris.call("nudge", { person: "u1" }))).toBe("bad_request: person");
    expect(await vera.call("nudge", { person: "u1" })).toEqual({});
    expect(await world.messages()).toMatchObject([{ to: 1, text: "👋 <b>Vera</b> reminds you: you owe €10." }]);
    // Off again, it is as the splits have it.
    await anna.call("group_change", { id: "flat0001", simple: false });
    world.wait(3 * 86_400);
    await world.messages();
    expect(await code(vera.call("nudge", { person: "u1" }))).toBe("bad_request: person");
    expect(await boris.call("nudge", { person: "u1" })).toEqual({});
  });
});

describe("the web page of everything shared with a friend without Telegram", () => {
  it("says what the app of the one who sent the link says, also where a group's plan has moved a debt", async () => {
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: [dan, eve] });
    // Dan owes Anna 10. Eve and Anna share nothing.
    await anna.split("split001", [["u1", 2000, 1000], [dan, 0, 1000]]);
    const link = (await anna.call("debts_link", { person: eve })).token;
    expect(await openWebDebts(world.platform, link)).toMatchObject({ sums: [], groups: [] });
    // Eve owes Dan 10 by a split Anna made for the two of them: by the plan she pays Anna, and Dan is out of it.
    await says(anna, [[dan, "EUR", 1000]], [[eve, dan, "EUR", 1000]], "trip0001");
    expect((await groupOf(anna, "trip0001")).plan).toMatchObject({ moves: [[eve, "u1", "EUR", 1000]] });
    expect(await openWebDebts(world.platform, link)).toMatchObject({ sums: [{ currency: "EUR", amount: 1000, canMark: true, last: null }], groups: ["Trip"], splits: [] });
    // She pays, and says so on the page: that is money between her and Anna.
    expect((await markDebtsPaidOnWeb(world.platform, link, "EUR", 1000)).marked).toBe(true);
    expect(await openWebDebts(world.platform, link)).toMatchObject({ sums: [{ currency: "EUR", amount: 0, last: { amount: 1000, state: "paid" } }], groups: ["Trip"] });
    // Anna's app counts it in the group, and everyone is even: the page stays as it is.
    await says(anna, [[dan, "EUR", 1000], [eve, "EUR", -1000]], [[eve, dan, "EUR", 1000]], "trip0001");
    expect((await groupOf(anna, "trip0001")).plan?.moves).toEqual([]);
    expect(await openWebDebts(world.platform, link)).toMatchObject({ sums: [{ currency: "EUR", amount: 0, last: { state: "paid" } }] });
  });
});
