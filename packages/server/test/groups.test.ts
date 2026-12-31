import { beforeEach, describe, expect, it } from "vitest";
import { MAX_GROUPS, MAX_GROUP_PEOPLE } from "../../core/src/index.ts";
import { planImport, readForeign } from "../../core/src/exchange/index.ts";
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

  it("takes a split of just its people, for everyone who sees the group", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan], rule: "exact" });
    expect(await ruleOf(anna, "flat0001")).toBe("exact");
    await anna.split("split001", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]]);
    await anna.split("split002", pair);
    expect(await places(anna)).toEqual({ known001: null, split001: "flat0001", split002: null });
    // Boris is in the split and not in the group yet: he learns of no list.
    expect(await places(boris)).toMatchObject({ split001: null });
    await comes(boris, "flat0001");
    expect(await places(boris)).toMatchObject({ split001: "flat0001", split002: null });
    expect(await ruleOf(boris, "flat0001")).toBe("exact");
  });

  it("takes what a friend shares as well, with no word of the group from them", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await comes(boris, "flat0001");
    world.wait(60);
    const { cursor } = await anna.everything();
    world.wait(60);
    await boris.split("split001", [["u2", 200, 100], ["u1", 0, 100]]);
    expect((await anna.look(cursor)).splits).toMatchObject([{ id: "split001", group: "flat0001", version: 1 }]);
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("takes a part of its people too, where it is asked to, and nobody from outside", async () => {
    const goran = await anna.add("Goran");
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan], rule: "inside" });
    // What there was comes into it at once.
    expect(await places(anna)).toEqual({ known001: "flat0001" });
    await anna.split("split001", [["u1", 200, 100], [dan, 0, 100]]);
    await anna.split("split002", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]]);
    await anna.split("split003", [["u1", 300, 100], [dan, 0, 100], [goran, 0, 100]]);
    // Whoever made it is in it, even where they neither paid nor owe.
    await anna.split("split004", [["u2", 200, 100], [dan, 0, 100]]);
    expect(await places(anna)).toEqual({ known001: "flat0001", split001: "flat0001", split002: "flat0001", split003: null, split004: "flat0001" });
  });

  it("gives a split to the group that names its people most closely", async () => {
    const goran = await anna.add("Goran");
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u2", dan, goran], rule: "inside" });
    world.wait(60);
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan], rule: "inside" });
    world.wait(60);
    await anna.call("group_create", { id: "pair0001", name: "Pair", people: ["u2"], rule: "exact" });
    // The one of before went to the first group that took it, and stays there.
    expect(await places(anna)).toEqual({ known001: "trip0001" });
    await anna.split("split001", pair);
    await anna.split("split002", [["u1", 200, 100], [dan, 0, 100]]);
    await anna.split("split003", [["u1", 200, 100], [goran, 0, 100]]);
    await anna.split("split004", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]]);
    expect(await places(anna)).toMatchObject({ split001: "pair0001", split002: "flat0001", split003: "trip0001", split004: "flat0001" });
    // Of two that are the same, the older one.
    world.wait(60);
    await anna.call("group_create", { id: "aaaa0001", name: "Pair again", people: ["u2"], rule: "exact" });
    await anna.split("split005", pair);
    expect(await places(anna)).toMatchObject({ split005: "pair0001" });
  });

  it("leaves alone what a hand has put elsewhere or has kept out", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await anna.call("group_create", { id: "trip0001", name: "Trip", people: ["u2", dan] });
    await anna.split("split001", pair, { group: "trip0001" });
    await anna.split("split002", pair, { group: null });
    await anna.split("split003", pair);
    expect(await places(anna)).toEqual({ known001: "flat0001", split001: "trip0001", split002: null, split003: "flat0001" });
    expect((await anna.everything()).splits.filter(({ apart }) => apart).map(({ id }) => id)).toEqual(["split002"]);
    expect(await anna.call("split_get", { id: "split002" })).toMatchObject({ apart: true });
    // Whatever the rule comes to be.
    await anna.call("group_change", { id: "flat0001", rule: "inside" });
    expect(await places(anna)).toMatchObject({ split001: "trip0001", split002: null });
  });

  it("gives up for good a split that is taken out of it by hand", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await comes(boris, "flat0001");
    const date = world.now - 3600;
    const put = (user: User, base: number, more: Record<string, unknown>) =>
      user.call("split_save", { id: "split001", base, split: splitOf(world, pair, { date, ...more }) });
    await put(anna, 0, {});
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    // Nothing else is different: it is no change of the split, and the other one still hears that it is kept out.
    expect(await put(anna, 1, { group: null })).toEqual({ version: 1 });
    expect((await boris.look(cursor)).splits).toMatchObject([{ id: "split001", version: 1, apart: true }]);
    expect(await places(boris)).toMatchObject({ split001: null });
    // Neither a change by someone who says nothing of groups nor another rule brings it back.
    await put(boris, 1, { title: "Lunch" });
    await anna.call("group_change", { id: "flat0001", rule: "inside" });
    expect(await places(anna)).toMatchObject({ split001: null });
    expect(await places(boris)).toMatchObject({ split001: null });
    // A hand does.
    await put(boris, 2, { title: "Lunch", group: "flat0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    expect((await anna.everything()).splits.find(({ id }) => id === "split001")).toMatchObject({ group: "flat0001", apart: true });
  });

  it("is kept out by hand without having been in any, too", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    const date = world.now - 3600;
    const put = (base: number, more: Record<string, unknown>) =>
      anna.call("split_save", { id: "split001", base, split: splitOf(world, pair, { date, ...more }) });
    await put(0, {});
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    expect(await put(1, { group: null })).toEqual({ version: 1 });
    expect((await boris.look(cursor)).splits).toMatchObject([{ id: "split001", version: 1, apart: true }]);
    await anna.call("group_change", { id: "flat0001", rule: "exact" });
    expect(await places(anna)).toEqual({ known001: "flat0001", split001: null });
  });

  it("brings the splits of before when it is switched on, for everyone who sees the group, and no money handed back", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", pair);
    await anna.split("payback1", [["u2", 100, 0], ["u1", 0, 100]], { kind: "payback" });
    await world.messages();
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);
    expect(await anna.call("group_change", { id: "flat0001", rule: "exact" })).toEqual({});
    expect(await places(anna)).toEqual({ known001: "flat0001", split001: "flat0001", payback1: null });
    // The other one hears of it with the next look. It is no change of a split: no history, no message.
    const news = await boris.look(cursor);
    expect(news.splits.map(({ id, group, version }) => [id, group, version]).sort()).toEqual([["known001", "flat0001", 1], ["split001", "flat0001", 1]]);
    expect(news.groups).toMatchObject([{ id: "flat0001", rule: "exact" }]);
    expect(await world.messages()).toEqual([]);
    expect((await anna.call("split_get", { id: "split001" })).history).toHaveLength(1);
    // Switched off again, it keeps what it has and takes nothing new.
    await boris.call("group_change", { id: "flat0001", rule: "marked" });
    await anna.split("split002", pair);
    expect(await places(anna)).toMatchObject({ known001: "flat0001", split001: "flat0001", split002: null });
    expect(await ruleOf(anna, "flat0001")).toBe("marked");
  });

  it("takes more when its people change, and lets nothing go", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan], rule: "exact" });
    await anna.split("split001", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]]);
    await anna.split("split002", pair);
    expect(await places(anna)).toEqual({ known001: null, split001: "flat0001", split002: null });
    await anna.call("group_change", { id: "flat0001", remove: [dan] });
    expect(await places(anna)).toEqual({ known001: "flat0001", split001: "flat0001", split002: "flat0001" });
  });

  it("takes more when somebody comes into the group by its link", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await comes(boris, "flat0001");
    await befriend(anna, vera, "Vera", "known002");
    await anna.split("split001", [["u1", 300, 100], ["u2", 0, 100], ["u3", 0, 100]]);
    expect(await places(anna)).toEqual({ known001: "flat0001", known002: null, split001: null });
    await comes(vera, "flat0001");
    expect(await places(anna)).toEqual({ known001: "flat0001", known002: null, split001: "flat0001" });
    expect(await places(boris)).toMatchObject({ known001: "flat0001", split001: "flat0001" });
    expect(await places(vera)).toEqual({ known002: null, split001: "flat0001" });
  });

  it("takes more when somebody goes", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    await comes(boris, "flat0001");
    await befriend(anna, vera, "Vera", "known002");
    await comes(vera, "flat0001");
    await anna.split("split001", pair);
    expect(await places(anna)).toMatchObject({ known001: "flat0001", known002: null, split001: null });
    await vera.call("group_leave", { id: "flat0001" });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
    expect(await places(boris)).toMatchObject({ split001: "flat0001" });
  });

  it("leaves with a group that was left what was in it", async () => {
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"] });
    await comes(boris, "flat0001");
    await anna.split("split001", pair, { group: "flat0001" });
    await boris.call("group_leave", { id: "flat0001" });
    await boris.call("group_create", { id: "pair0001", name: "Pair", people: ["u1"], rule: "exact" });
    expect(await places(boris)).toEqual({ known001: "pair0001", split001: "~flat0001" });
    // His list is his own: Anna, who is named in it and hasn't come into it, has nothing in it.
    expect(await places(anna)).toEqual({ known001: null, split001: "flat0001" });
  });

  it("takes what is read from a file, what a plan makes and what comes back from the bin", async () => {
    const { runPlans } = await import("../src/plans.ts");
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2"], rule: "exact" });
    const file = "Date,Description,Category,Cost,Currency,Anna,Boris\n\n2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00\n2026-08-30,Boris paid Anna,Payment,3.00,EUR,-3.00,3.00\n";
    const { splits } = planImport(readForeign(file)!, {
      who: ["u1", "u2"], me: "u1", currency: "EUR", now: world.now,
      kindOf: () => ({ category: "general", emoji: "🧾" }), handed: (from, to) => `${from} paid ${to}`,
    });
    expect(await anna.call("import_file", { splits })).toMatchObject({ added: 2 });
    const read = (await anna.everything()).splits.filter(({ id }) => id !== "known001");
    expect(read.map(({ kind, group }) => [kind, group ?? null]).sort()).toEqual([["expense", "flat0001"], ["payback", null]]);

    const { date: _, ...template } = splitOf(world, pair);
    await anna.call("plan_save", { id: "planrent", base: 0, rule: { every: "day", time: "10:00" }, split: template, at: [world.now + 60] });
    world.wait(90);
    expect(await runPlans(world.platform)).toBe(1);
    expect((await anna.everything()).splits.filter(({ id }) => id.startsWith("planrent")).map(({ group }) => group)).toEqual(["flat0001"]);

    await anna.call("group_change", { id: "flat0001", rule: "marked" });
    await anna.split("split001", pair);
    await anna.call("split_delete", { id: "split001", base: 1 });
    await anna.call("group_change", { id: "flat0001", rule: "exact" });
    await anna.call("split_restore", { id: "split001", base: 2 });
    expect(await places(anna)).toMatchObject({ split001: "flat0001" });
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
