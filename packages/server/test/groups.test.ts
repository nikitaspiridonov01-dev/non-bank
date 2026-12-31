import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_GROUPS, MAX_GROUP_PEOPLE } from "../../core/src/index.ts";
import type { Group } from "../src/index.ts";
import { type User, World, code, splitOf } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;
/** Boris is on Telegram and a friend of Anna's; Dan is only a name of hers. */
let dan: string;

beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  dan = await anna.add("Dan");
  await befriend(anna, boris, "Borya", "known001");
});

/** A split between two, in which the second one says who they are. */
async function befriend(one: User, other: User, name: string, id: string): Promise<void> {
  const person = await one.add(name);
  await one.split(id, [[one.id, 200, 100], [person, 0, 100]]);
  await other.join((await one.call("invite_create", { split: id })).token, name);
}

/** Comes into a group by Anna's link to it: by the name in it that is known to be theirs, or as themselves. */
async function comes(user: User, group: string): Promise<void> {
  const { token } = await anna.call("group_invite", { id: group });
  expect(await user.call("group_join", { token, person: null })).toMatchObject({ which: [], fresh: true });
}

const groupsOf = async (user: User): Promise<Group[]> => (await user.everything()).groups;
/** The group each split is in for this user. */
const places = async (user: User): Promise<Record<string, string | null>> =>
  Object.fromEntries((await user.everything()).splits.map((split) => [split.id, split.group ?? null]));
const names = async (user: User): Promise<string[]> => (await user.everything()).people.filter(({ id }) => id !== user.id).map(({ name }) => name);

describe("a group", () => {
  it("is a list of its maker's own, until others come into it", async () => {
    expect(await anna.call("group_create", { id: "flat0001", name: "  The  flat ", at: expect.any(Number), people: [dan, "u2", "u2", "u1"] })).toEqual({ made: true });
    expect(await groupsOf(anna)).toEqual([{ id: "flat0001", name: "The  flat", at: expect.any(Number), people: [dan, "u2"], joined: [], rule: "marked" }]);
    expect(await groupsOf(boris)).toEqual([]);

    await comes(boris, "flat0001");
    expect(await groupsOf(anna)).toMatchObject([{ people: [dan, "u2"], joined: ["u2"] }]);
    expect(await groupsOf(boris)).toEqual([{ id: "flat0001", name: "The  flat", at: expect.any(Number), people: [dan, "u1"], joined: ["u1"], rule: "marked" }]);
  });

  it("is the same one when it is sent twice, and not made over what it has become", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await anna.call("group_change", { id: "flat0001", name: "Home", add: ["u2"], remove: [dan] });
    expect(await anna.call("group_create", { id: "flat0001", name: "Flat", at: expect.any(Number), people: [dan] })).toEqual({ made: false });
    expect(await groupsOf(anna)).toEqual([{ id: "flat0001", name: "Home", at: expect.any(Number), people: ["u2"], joined: [], rule: "marked" }]);
    // The id of a group of somebody else's.
    expect(await code(boris.call("group_create", { id: "flat0001", name: "Mine", people: [] }))).toBe("conflict");
    expect(world.rows("SELECT event, n FROM stats WHERE event LIKE 'groups%'")).toEqual([{ event: "groups_new", n: 1 }]);
  });

  it("takes only people the user may split with, and not too many of them", async () => {
    expect(await code(anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u99"] }))).toBe("bad_request: members: u99");
    expect(await code(anna.call("group_create", { id: "short", name: "Flat", people: [] }))).toBe("bad_request: id");
    expect(await code(anna.call("group_create", { id: "flat0001", name: "  ", people: [] }))).toBe("bad_request: name");
    expect(await code(anna.call("group_create", { id: "flat0001", name: "x".repeat(25), people: [] }))).toBe("bad_request: name");
    expect(await groupsOf(anna)).toEqual([]);

    const many = await Promise.all(Array.from({ length: MAX_GROUP_PEOPLE - 1 }, (_, i) => anna.add(`Friend ${i}`)));
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: many });
    expect(await code(anna.call("group_change", { id: "flat0001", add: ["u2"] }))).toBe("bad_request: add");
    // One goes, and there is a place again.
    await anna.call("group_change", { id: "flat0001", add: ["u2"], remove: [many[0]!] });
    expect((await groupsOf(anna))[0]!.people).toHaveLength(MAX_GROUP_PEOPLE - 1);
    expect(await code(anna.call("group_change", { id: "flat0001", add: ["u99"] }))).toBe("bad_request: members: u99");
  });

  it("is one of a sensible number", async () => {
    for (let i = 0; i < MAX_GROUPS; i++) await anna.call("group_create", { id: `group${100 + i}`, name: `Group ${i}`, people: [] });
    expect(await code(anna.call("group_create", { id: "onemore1", name: "One more", people: [] }))).toBe("too_often: groups");
    await anna.call("group_leave", { id: "group100" });
    expect(await anna.call("group_create", { id: "onemore1", name: "One more", people: [] })).toEqual({ made: true });
  });

  it("is changed by anyone who sees it, each saying only what they changed", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    expect(await code(boris.call("group_change", { id: "flat0001", name: "Mine" }))).toBe("not_found: group");
    await comes(boris, "flat0001");
    const goran = await boris.add("Goran");
    await Promise.all([
      anna.call("group_change", { id: "flat0001", add: [dan] }),
      boris.call("group_change", { id: "flat0001", name: "Home", add: [goran] }),
    ]);
    expect((await groupsOf(anna))[0]).toMatchObject({ name: "Home", people: [dan, goran, "u2"].sort() });
    // Nothing said, nothing changed; and the user themselves doesn't go this way.
    await anna.call("group_change", { id: "flat0001" });
    await anna.call("group_change", { id: "flat0001", remove: ["u1"] });
    expect((await groupsOf(boris))[0]).toMatchObject({ name: "Home", people: [dan, goran, "u1"].sort(), joined: ["u1"] });
    expect(await code(anna.call("group_change", { id: "other001", name: "x" }))).toBe("not_found: group");
  });

  it("makes friends of everyone in it, by name and nothing else", async () => {
    const lena = world.user(4, "Lena", { username: "lena_k" });
    await befriend(anna, lena, "Lena", "known002");
    await lena.call("details_save", { details: "IBAN XX00" });
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan, "u2", "u4"] });
    // Boris doesn't know Lena or Dan, and can't put them into a split.
    expect(await names(boris)).toEqual(["Anna"]);
    expect(await code(boris.split("split001", [["u2", 100, 50], ["u4", 0, 50]]))).toBe("bad_request: members: u4");

    await comes(boris, "flat0001");
    expect(await names(boris)).toEqual(["Anna", "Dan", "Lena"]);
    const met = (await boris.everything()).people.find(({ id }) => id === "u4");
    expect(met).toEqual({ id: "u4", name: "Lena", telegram: true, own: false, aliases: [] });
    // Now they share something, and where to pay her matters.
    await boris.split("split001", [["u2", 100, 0], ["u4", 0, 50], [dan, 0, 50]]);
    expect((await boris.everything()).people.find(({ id }) => id === "u4")).toMatchObject({ username: "lena_k", details: "IBAN XX00" });
  });

  it("lists a friend once, with the names they had before", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await anna.split("split001", [["u1", 100, 50], [dan, 0, 50]]);
    await vera.join((await anna.call("invite_create", { split: "split001" })).token, "Dan");
    // Put into the group once more, now by who they are.
    await anna.call("group_change", { id: "flat0001", add: ["u3"] });
    const { people, groups } = await anna.everything();
    expect(people.filter(({ id }) => id === "u3")).toMatchObject([{ name: "Dan", telegram: true, own: true, aliases: [dan] }]);
    expect(groups[0]).toEqual({ id: "flat0001", name: "Flat", at: expect.any(Number), people: ["u3"], joined: [], rule: "marked" });
    // And goes under all their names at once.
    await anna.call("group_change", { id: "flat0001", remove: ["u3"] });
    expect((await groupsOf(anna))[0]!.people).toEqual([]);
  });
});

describe("a split of a group", () => {
  beforeEach(async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan, "u2"] });
  });

  it("is in it for everyone who sees the group, and for nobody else", async () => {
    await anna.split("split001", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]], { group: "flat0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001", known001: null });
    // Boris isn't in the group yet: he has a split, and doesn't learn of any list.
    expect(await places(boris)).toMatchObject({ split001: null });
    await comes(boris, "flat0001");
    expect(await places(boris)).toMatchObject({ split001: "flat0001", known001: null });
    await boris.split("split002", [["u2", 300, 100], ["u1", 0, 200]], { group: "flat0001" });
    expect(await places(anna)).toMatchObject({ split002: "flat0001" });
  });

  it("stays in it when it is changed by someone who doesn't know of the group, or by an app that says nothing of groups", async () => {
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    const change = (user: User, base: number, more: Record<string, unknown>) =>
      user.call("split_save", { id: "split001", base, split: splitOf(world, [["u1", 200, 100], ["u2", 0, 100]], more) });
    await change(boris, 1, { title: "Lunch" });
    await change(boris, 2, { title: "Brunch", group: null });
    await change(anna, 3, { title: "Late brunch" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    await change(anna, 4, { title: "Tea", group: null });
    expect(await places(anna)).toMatchObject({ split001: null });
  });

  it("goes into it and out of it without being a change of the split", async () => {
    await comes(boris, "flat0001");
    const date = world.now - 3600;
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { date });
    await world.messages();
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    const put = (user: User, group: string | null) =>
      user.call("split_save", { id: "split001", base: 1, split: splitOf(world, [["u1", 200, 100], ["u2", 0, 100]], { group, date }) });
    expect(await put(anna, "flat0001")).toEqual({ version: 1 });
    expect((await anna.call("split_get", { id: "split001" }))).toMatchObject({ version: 1, group: "flat0001", history: [{ version: 1, kind: "created" }] });
    // The other one hears of it with the next look, and gets no message.
    expect((await boris.look(cursor)).splits).toMatchObject([{ id: "split001", version: 1, group: "flat0001" }]);
    expect(await world.messages()).toEqual([]);
    await put(boris, null);
    expect(await places(anna)).toMatchObject({ split001: null });
  });

  it("moves to another group with those who see that one", async () => {
    await comes(boris, "flat0001");
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u2"] });
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    const move = (user: User, base: number, group: string) =>
      user.call("split_save", { id: "split001", base, split: splitOf(world, [["u1", 200, 100], ["u2", 0, 100]], { group, title: `Change ${base}` }) });
    await move(anna, 1, "trip0001");
    expect(await places(anna)).toMatchObject({ split001: "trip0001" });
    expect(await places(boris)).toMatchObject({ split001: null });
    // Boris doesn't see that group: he can't put anything into it, and what he says of it is left out.
    await move(boris, 2, "trip0001");
    expect(await places(boris)).toMatchObject({ split001: null });
    await comes(boris, "trip0001");
    await move(boris, 3, "flat0001");
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("leaves lists of others alone: two who each keep one of the same flat have the same split in both", async () => {
    await boris.call("group_create", { id: "home0001", name: "Home", people: ["u1"] });
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    await boris.call("group_bring", { id: "home0001", splits: ["split001"] });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    expect(await places(boris)).toMatchObject({ split001: "home0001" });
    // Until one of them comes to the other: the group they both see has it, for both.
    await comes(boris, "flat0001");
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("is in it for someone who comes into the split later", async () => {
    await comes(boris, "flat0001");
    await anna.split("split001", [["u1", 200, 100], [dan, 0, 100]], { group: "flat0001" });
    await anna.call("split_save", { id: "split001", base: 1, split: splitOf(world, [["u1", 300, 100], [dan, 0, 100], ["u2", 0, 100]]) });
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("is settled in it, all currencies at once", async () => {
    await comes(boris, "flat0001");
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    const payback = (currency: string) => splitOf(world, [["u2", 100, 0], ["u1", 0, 100]], { kind: "payback", currency, group: "flat0001" });
    await boris.call("settle_all", { id: "settled1", paybacks: [{ id: "settled1-0", split: payback("EUR") }, { id: "settled1-1", split: payback("USD") }] });
    expect(await places(anna)).toMatchObject({ "settled1-0": "flat0001", "settled1-1": "flat0001" });
    expect(await places(boris)).toMatchObject({ "settled1-0": "flat0001", "settled1-1": "flat0001" });
    // In a group the one who pays doesn't see it is outside of it.
    await vera.join((await (async () => { await anna.split("split003", [["u1", 100, 50], [dan, 0, 50]]); return anna.call("invite_create", { split: "split003" }); })()).token, "Dan");
    await vera.call("settle_all", { id: "settled2", paybacks: [{ id: "settled2-0", split: splitOf(world, [["u3", 50, 0], ["u1", 0, 50]], { kind: "payback", group: "flat0001" }) }] });
    expect(await places(anna)).toMatchObject({ "settled2-0": null });
  });

  it("is paid in it from the web page as well", async () => {
    const { markPaidOnWeb } = await import("../src/index.ts");
    await anna.split("split001", [["u1", 200, 100], [dan, 0, 100]], { group: "flat0001" });
    const { token } = await anna.call("invite_create", { split: "split001" });
    expect(await markPaidOnWeb(world.platform, token, dan, "u1")).toMatchObject({ marked: true });
    const after = Object.values(await places(anna));
    expect(after.filter((group) => group === "flat0001")).toHaveLength(2);
  });

  it("goes on being made by a plan after its owner has left the group", async () => {
    const { runPlans } = await import("../src/plans.ts");
    const { date: _, ...template } = splitOf(world, [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    await anna.call("plan_save", { id: "planrent", base: 0, rule: { every: "day", time: "10:00" }, split: template, at: [world.now + 60, world.now + 7200] });
    world.wait(90);
    expect(await runPlans(world.platform)).toBe(1);
    expect(Object.values(await places(anna)).filter(Boolean)).toEqual(["flat0001"]);
    await anna.call("group_leave", { id: "flat0001" });
    world.wait(7200);
    expect(await runPlans(world.platform)).toBe(1);
    const all = (await anna.everything()).splits.filter(({ id }) => id.startsWith("planrent"));
    expect(all.map(({ group }) => group ?? null).sort()).toEqual([null, "~flat0001"].sort());
  });
});

describe("bringing splits of before into a group", () => {
  it("takes those the user is in and has in none, for everyone who sees the group", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]]);
    await anna.split("split002", [["u1", 200, 100], ["u2", 0, 100]], { group: "trip0001" });
    await befriend(boris, vera, "Vera", "others01");
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    await anna.call("group_bring", { id: "flat0001", splits: ["split001", "split002", "known001", "others01", "nothing1"] });
    expect(await places(anna)).toEqual({ split001: "flat0001", split002: "trip0001", known001: "flat0001" });
    expect((await boris.look(cursor)).splits.map(({ id, group, version }) => [id, group, version]).sort()).toEqual([["known001", "flat0001", 1], ["split001", "flat0001", 1]]);
    expect(await places(boris)).toMatchObject({ others01: null });
    expect(await code(vera.call("group_bring", { id: "flat0001", splits: ["others01"] }))).toBe("not_found: group");
  });
});

describe("going out of a group", () => {
  beforeEach(async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan] });
    await comes(boris, "flat0001");
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
  });

  it("leaves it to the others, and the splits to everyone", async () => {
    await boris.call("group_leave", { id: "flat0001" });
    expect(await groupsOf(boris)).toEqual([]);
    expect(await places(boris)).toMatchObject({ split001: "~flat0001" });
    expect(await groupsOf(anna)).toEqual([{ id: "flat0001", name: "Flat", at: expect.any(Number), people: [dan], joined: [], rule: "marked" }]);
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    // He may have it in another group from now on; Anna's stays hers.
    await boris.call("group_create", { id: "home0001", name: "Home", people: ["u1"] });
    await boris.call("group_bring", { id: "home0001", splits: ["split001"] });
    expect(await places(boris)).toMatchObject({ split001: "home0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    // Twice is once.
    await boris.call("group_leave", { id: "flat0001" });
  });

  it("takes the group along with the last one who sees it", async () => {
    await boris.call("group_leave", { id: "flat0001" });
    await anna.call("group_leave", { id: "flat0001" });
    expect(world.rows("SELECT * FROM groups")).toEqual([]);
    expect(world.rows("SELECT * FROM group_people")).toEqual([]);
    expect(await places(anna)).toMatchObject({ split001: "~flat0001" });
    // Changed after that, the split stays what it is: of a group that is gone.
    await anna.call("split_save", { id: "split001", base: 1, split: splitOf(world, [["u1", 200, 100], ["u2", 0, 100]], { title: "Lunch", group: "~flat0001" }) });
    expect(await places(anna)).toMatchObject({ split001: "~flat0001" });
    // Under the same id it can be made again, as an old copy of the user's log would.
    expect(await anna.call("group_create", { id: "flat0001", name: "Flat", at: expect.any(Number), people: ["u2"] })).toEqual({ made: true });
  });

  it("happens to someone who is taken out as well, and brings them back when they come again", async () => {
    await anna.call("group_change", { id: "flat0001", remove: ["u2"] });
    expect(await groupsOf(boris)).toEqual([]);
    expect(await places(boris)).toMatchObject({ split001: "~flat0001" });
    await comes(boris, "flat0001");
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });
});

describe("the look every half a minute", () => {
  it("brings the groups when one of them has changed, and is silent about them when none has", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    expect(await boris.look(cursor)).toMatchObject({ splits: [], people: null, plans: null, groups: null });
    await anna.call("group_change", { id: "flat0001", name: "Home", add: [dan] });
    world.wait(60);
    const news = await boris.look(cursor);
    expect(news).toMatchObject({ splits: [], plans: null, groups: [{ name: "Home", people: [dan, "u1"] }] });
    expect(news.people!.map(({ name }) => name)).toContain("Dan");
    world.wait(60);
    expect(await boris.look(news.cursor)).toMatchObject({ people: null, groups: null });
  });
});

describe("a friend in a group", () => {
  it("who takes their name in a split is known in the group too, and is still not in it by that", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await anna.split("split001", [["u1", 200, 100], [dan, 0, 100]], { group: "flat0001" });
    const { cursor } = await anna.everything();
    world.wait(60);
    await vera.join((await anna.call("invite_create", { split: "split001" })).token, "Dan");
    expect((await anna.look(cursor)).groups).toEqual([{ id: "flat0001", name: "Flat", at: expect.any(Number), people: ["u3"], joined: [], rule: "marked" }]);
    expect(await groupsOf(vera)).toEqual([]);
    expect(await places(vera)).toEqual({ split001: null });

    // The wrong one: the name is a name again, also in a group they were put into since.
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u3", "u2"] });
    await anna.call("person_unlink", { id: "u3" });
    expect((await groupsOf(anna)).map(({ name, people }) => [name, people])).toEqual([["Flat", [dan]], ["Trip", [dan, "u2"].sort()]]);
    expect(await names(vera)).toEqual([]);
  });

  it("who came into the group under that name is out of it when it wasn't them", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await anna.split("split001", [["u1", 200, 100], [dan, 0, 100]], { group: "flat0001" });
    const { token } = await anna.call("invite_create", { split: "split001" });
    await vera.join(token, "Dan");
    await comes(vera, "flat0001");
    expect(await places(vera)).toEqual({ split001: "flat0001" });
    await vera.call("invite_refuse", { person: dan });
    expect(await groupsOf(vera)).toEqual([]);
    expect((await groupsOf(anna))[0]).toMatchObject({ people: [dan], joined: [] });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
  });

  it("who comes to a split of a group they see has it in the group", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await comes(boris, "flat0001");
    const borya = await anna.add("Borya from work");
    await anna.split("split001", [["u1", 200, 100], [borya, 0, 100]], { group: "flat0001" });
    await boris.join((await anna.call("invite_create", { split: "split001" })).token, "Borya from work");
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("is removed with it as long as nobody else sees the group", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan, "u2"] });
    await anna.call("person_delete", { id: dan });
    expect(await groupsOf(anna)).toEqual([{ id: "flat0001", name: "Flat", at: expect.any(Number), people: ["u2"], joined: [], rule: "marked" }]);
    expect(await names(anna)).toEqual(["Borya"]);
    const goran = await anna.add("Goran");
    await anna.call("group_change", { id: "flat0001", add: [goran] });
    await comes(boris, "flat0001");
    expect(await code(anna.call("person_delete", { id: goran }))).toBe("in_use");
    await anna.call("group_change", { id: "flat0001", remove: [goran] });
    await anna.call("person_delete", { id: goran });
    expect(await names(boris)).toEqual(["Anna"]);
  });
});

describe("deleting the account", () => {
  it("leaves the name in groups that others see, and takes along those that nobody does", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan] });
    await anna.call("group_create", { id: "mine0001", name: "Mine", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    await anna.call("me_delete", { confirm: true });
    expect(world.rows("SELECT id, created_by FROM groups")).toEqual([{ id: "flat0001", created_by: 0 }]);
    const { groups, people } = await boris.everything();
    expect(groups).toHaveLength(1);
    expect(groups[0]!.joined).toEqual([]);
    expect(groups[0]!.people.map((id) => people.find((person) => person.id === id)?.name).sort()).toEqual(["Anna", "Dan"]);
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
    // Nothing of the account is left in any of the tables of groups.
    expect(world.rows("SELECT * FROM group_people WHERE user_id = 1 OR person = 'u1'")).toEqual([]);
    expect(await names(anna)).toEqual([]);
  });
});

describe("the rule of a group", () => {
  const pair: [string, number, number][] = [["u1", 200, 100], ["u2", 0, 100]];
  const ruleOf = async (user: User, id: string): Promise<string | undefined> => (await groupsOf(user)).find((group) => group.id === id)?.rule;
  const marks = () => world.rows("SELECT split_id, person, group_id FROM split_people WHERE group_id IS NOT NULL ORDER BY 1, 2");

  it("is each one's own: whoever comes into a group begins with the rule of the one who let them in, and changes only theirs", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan], rule: "exact" });
    expect(await ruleOf(anna, "flat0001")).toBe("exact");
    await comes(boris, "flat0001");
    expect(await ruleOf(boris, "flat0001")).toBe("exact");
    await boris.call("group_change", { id: "flat0001", rule: "inside" });
    expect([await ruleOf(anna, "flat0001"), await ruleOf(boris, "flat0001")]).toEqual(["exact", "inside"]);
    await anna.call("group_change", { id: "flat0001", rule: "marked" });
    expect([await ruleOf(anna, "flat0001"), await ruleOf(boris, "flat0001")]).toEqual(["marked", "inside"]);
    // By Boris's link, with his rule.
    await befriend(boris, vera, "Vera", "known002");
    const { token } = await boris.call("group_invite", { id: "flat0001" });
    expect(await vera.call("group_join", { token, person: null })).toMatchObject({ fresh: true });
    expect([await ruleOf(anna, "flat0001"), await ruleOf(boris, "flat0001"), await ruleOf(vera, "flat0001")]).toEqual(["marked", "inside", "inside"]);
    // Somebody who is only named in it has none to speak of, and none is taken from them when they come.
    expect(world.rows("SELECT person, joined, rule FROM group_people WHERE group_id = 'flat0001' ORDER BY person")).toEqual([
      { person: dan, joined: 0, rule: "marked" }, { person: "u1", joined: 1, rule: "marked" },
      { person: "u2", joined: 1, rule: "inside" }, { person: "u3", joined: 1, rule: "inside" },
    ]);
  });

  it("writes nothing into a split: where one stands is worked out by the app of whoever looks", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await comes(boris, "flat0001");
    await anna.split("split001", pair);
    await boris.split("split002", [["u2", 200, 100], ["u1", 0, 100]]);
    // Neither with another rule, nor with other people in the group, nor when a split comes back from the bin.
    await anna.call("group_change", { id: "flat0001", rule: "inside", add: [dan] });
    await anna.call("group_change", { id: "flat0001", remove: [dan] });
    await anna.call("split_delete", { id: "split001", base: 1 });
    await anna.call("split_restore", { id: "split001", base: 2 });
    await boris.call("group_leave", { id: "flat0001" });
    expect(marks()).toEqual([]);
    expect(await places(anna)).toEqual({ known001: null, split001: null, split002: null });
  });

  it("is heard of by the user's other devices, and is no change of any split", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", pair);
    await world.messages();
    world.wait(60);
    const { cursor } = await anna.everything();
    const theirs = (await boris.everything()).cursor;
    world.wait(60);
    expect(await anna.call("group_change", { id: "flat0001", rule: "exact" })).toEqual({});
    const news = await anna.look(cursor);
    expect(news.groups).toMatchObject([{ id: "flat0001", rule: "exact" }]);
    expect(news.splits).toEqual([]);
    // Boris reads the groups again and finds his own as it was.
    expect((await boris.look(theirs)).groups).toMatchObject([{ id: "flat0001", rule: "marked" }]);
    expect(await world.messages()).toEqual([]);
    expect((await anna.call("split_get", { id: "split001" })).history).toHaveLength(1);
  });

  it("gives way to a hand, which says where a split is for everyone in it who sees that group", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u2", dan] });
    await comes(boris, "trip0001");
    await anna.split("split001", pair);
    await world.messages();
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    expect(await anna.call("split_group", { id: "split001", group: "trip0001" })).toEqual({});
    expect(await places(anna)).toMatchObject({ split001: "trip0001" });
    // It is where the split is listed, and no change of it: the same version, no history, no message.
    expect((await boris.look(cursor)).splits).toMatchObject([{ id: "split001", group: "trip0001", version: 1 }]);
    expect((await anna.call("split_get", { id: "split001" })).history).toHaveLength(1);
    expect(await world.messages()).toEqual([]);
    // Into a group that Boris doesn't see: he has it in none.
    await anna.call("split_group", { id: "split001", group: "flat0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    expect(await places(boris)).toMatchObject({ split001: null });
    // Boris says where it is for him, and for Anna with him: both see that group.
    await boris.call("split_group", { id: "split001", group: "trip0001" });
    expect(await places(anna)).toMatchObject({ split001: "trip0001" });
    // Taken back, nothing is said of it for either of them: the rules have it again.
    await anna.call("split_group", { id: "split001", group: null });
    await anna.call("split_group", { id: "split001", group: null });
    expect(marks()).toEqual([]);
  });

  it("is told only by people of the split, of groups they see", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await anna.split("split001", pair);
    expect(await code(vera.call("split_group", { id: "split001", group: null }))).toBe("not_found: split");
    expect(await code(boris.call("split_group", { id: "split001", group: "flat0001" }))).toBe("not_found: group");
    expect(await code(anna.call("split_group", { id: "split001", group: "nothere1" }))).toBe("not_found: group");
    expect(await code(anna.call("split_group", { id: "split001" }))).toBe("bad_request: group");
    expect(await code(anna.call("split_group", { id: "split001", group: "~flat0001" }))).toBe("bad_request: group");
    expect(marks()).toEqual([]);
  });

  it("remembers nothing of a split that a hand takes out of a group: it is one like any other again", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    const date = world.now - 3600;
    const put = (user: User, base: number, more: Record<string, unknown>) =>
      user.call("split_save", { id: "split001", base, split: splitOf(world, pair, { date, ...more }) });
    await put(anna, 0, { group: "flat0001" });
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    // Nothing else is different: it is no change of the split, and the other one hears where it is.
    expect(await put(anna, 1, { group: null })).toEqual({ version: 1 });
    const [heard] = (await boris.look(cursor)).splits;
    expect(heard).toMatchObject({ id: "split001", version: 1 });
    expect(Object.keys(heard!)).not.toContain("group");
    expect(Object.keys(heard!)).not.toContain("apart");
    // A change by someone who says nothing of groups leaves it as it is, and a hand puts it back.
    await put(boris, 1, { title: "Lunch" });
    expect(marks()).toEqual([]);
    await put(boris, 2, { title: "Lunch", group: "flat0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
  });

  it("leaves with a group that was left what a hand had put into it", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", pair, { group: "flat0001" });
    await boris.call("group_leave", { id: "flat0001" });
    await boris.call("group_create", { id: "pair0001", name: "Pair", people: ["u1"], rule: "exact" });
    expect(await places(boris)).toEqual({ known001: null, split001: "~flat0001" });
    // His list is his own: Anna, who is named in it and hasn't come into it, has nothing in it.
    expect(await places(anna)).toEqual({ known001: null, split001: "flat0001" });
  });

  it("is one that the server knows, and stays as it is for an app that says nothing of it", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "inside" });
    expect(await code(anna.call("group_create", { id: "trip0001", name: "Trip", people: [], rule: "all" }))).toBe("bad_request: rule");
    expect(await code(anna.call("group_change", { id: "flat0001", rule: "any" }))).toBe("bad_request: rule");
    await anna.call("group_change", { id: "flat0001", name: "Home" });
    expect(await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] })).toEqual({ made: false });
    expect((await groupsOf(anna))[0]).toMatchObject({ name: "Home", rule: "inside" });
    // Said again as it is, it is no change: nobody is told of any.
    world.wait(60);
    const { cursor } = await anna.everything();
    world.wait(60);
    await anna.call("group_change", { id: "flat0001", rule: "inside" });
    expect((await anna.look(cursor)).groups).toBeNull();
  });
});

describe("what the rules of before wrote into splits", () => {
  /** The step that made the rule each one's own, without the column it adds: that one is there. */
  const step = readFileSync(new URL("../../../backend/migrations/0030_miniapp_own_rules.sql", import.meta.url), "utf8");
  const again = () => world.sqlite.exec(step.slice(step.indexOf("UPDATE group_people")));

  it("goes where the rule takes the split anyway, and stays where only a hand can have put it", async () => {
    const goran = await anna.add("Goran");
    await anna.call("group_create", { id: "pair0001", name: "Pair", people: ["u2"] });
    await anna.call("group_create", { id: "trio0001", name: "Trio", people: ["u2", dan] });
    await anna.call("group_create", { id: "hand0001", name: "By hand", people: ["u2"] });
    await comes(boris, "pair0001");
    await anna.split("whole001", [["u1", 200, 100], ["u2", 0, 100]], { group: "pair0001" });
    await anna.split("part0001", [["u1", 200, 100], [dan, 0, 100]], { group: "trio0001" });
    await anna.split("guest001", [["u1", 300, 100], ["u2", 0, 100], [goran, 0, 100]], { group: "pair0001" });
    await anna.split("fewer001", [["u1", 200, 100], ["u2", 0, 100]], { group: "trio0001" });
    await anna.split("back0001", [["u2", 100, 0], ["u1", 0, 100]], { kind: "payback", group: "pair0001" });
    await anna.split("hand0002", [["u1", 200, 100], ["u2", 0, 100]], { group: "hand0001" });
    // As the server of before left it: a rule with the group, the same for everyone in it.
    world.sqlite.exec("UPDATE groups SET rule = 'exact' WHERE id = 'pair0001'; UPDATE groups SET rule = 'inside' WHERE id = 'trio0001'; UPDATE split_people SET changed_at = 1");
    again();

    expect(world.rows("SELECT group_id, person, rule FROM group_people WHERE joined = 1 ORDER BY 1, 2")).toEqual([
      { group_id: "hand0001", person: "u1", rule: "marked" },
      { group_id: "pair0001", person: "u1", rule: "exact" }, { group_id: "pair0001", person: "u2", rule: "exact" },
      { group_id: "trio0001", person: "u1", rule: "inside" },
    ]);
    // Of exactly the pair, and of a part of the three: by the rule from here on. Both of the pair read it again.
    expect(await places(anna)).toEqual({
      known001: null, whole001: null, part0001: null, fewer001: null,
      // With a guest, no rule has it. Money handed back comes into no group by itself. And a group that takes only what is marked.
      guest001: "pair0001", back0001: "pair0001", hand0002: "hand0001",
    });
    expect(await places(boris)).toMatchObject({ whole001: null, guest001: "pair0001", back0001: "pair0001" });
    expect(world.rows("SELECT DISTINCT split_id FROM split_people WHERE changed_at > 1 ORDER BY 1").map(({ split_id }) => split_id)).toEqual(["fewer001", "part0001", "whole001"]);
    // Done once more, it changes nothing.
    const before = marks();
    again();
    expect(marks()).toEqual(before);
  });

  const marks = () => world.rows("SELECT split_id, person, group_id FROM split_people WHERE group_id IS NOT NULL ORDER BY 1, 2");
});
