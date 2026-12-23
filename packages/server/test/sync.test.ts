import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { type User, World, splitOf } from "./world.ts";

// What reaches an app that asks "what is new since my last look". Every
// sync in every test is also checked against the plain way to answer it
// (see world.ts); here the moments lie far enough apart for that to matter,
// as they do between real people.

let world: World;
let anna: User;
let boris: User;
let vera: User;
/** Anna and Boris share "first000"; both have looked since. */
let cursors: { anna: string; boris: string };
beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  const borya = await anna.add("Borya");
  await anna.split("first000", [["u1", 3000, 1000], [borya, 0, 2000]]);
  await boris.join((await anna.call("invite_create", { split: "first000" })).token);
  world.wait(600);
  cursors = { anna: (await anna.everything()).cursor, boris: (await boris.everything()).cursor };
  world.wait(600);
});

const look = async (user: User, cursor: string, light = true) => {
  const page = light ? await user.look(cursor) : await user.call("sync", { cursor });
  return { splits: page.splits.map((split) => `${split.id} v${split.version}`), gone: page.gone, people: page.people?.map((p) => p.name) ?? null, plans: page.plans, cursor: page.cursor };
};

describe("the look for what is new", () => {
  it("costs two questions to the database and brings nothing when nothing changed", async () => {
    const before = world.queries;
    expect(await look(boris, cursors.boris)).toMatchObject({ splits: [], gone: [], people: null, plans: null });
    expect(world.queries - before).toBe(2);
    // Asked in full, the same moment has the people and the plans in it.
    expect(await look(boris, cursors.boris, false)).toMatchObject({ splits: [], gone: [], people: ["Anna", "Boris"], plans: [] });
    // Without a cursor there is no "since": it is everything, whatever was asked for.
    const all = await boris.call("sync", { light: true });
    expect([all.splits.map((split) => split.id), all.people.length]).toEqual([["first000"], 2]);
  });

  it("brings a split a friend has changed, and the people with it", async () => {
    await anna.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 3000, 500], ["u2", 0, 2500]], { title: "Dinner, corrected" }) });
    world.wait(90);
    expect(await look(boris, cursors.boris)).toMatchObject({ splits: ["first000 v2"], gone: [], people: ["Anna", "Boris"], plans: [] });
    // And a new one, made long after his last look.
    world.wait(86_400);
    await anna.split("second00", [["u1", 900, 450], ["u2", 0, 450]]);
    expect((await look(boris, cursors.boris)).splits).toEqual(["first000 v2", "second00 v1"]);
  });

  it("tells that a split was deleted, long after it was made, and that it is back", async () => {
    await anna.call("split_delete", { id: "first000", base: 1 });
    world.wait(90);
    const deleted = await look(boris, cursors.boris);
    expect(deleted).toMatchObject({ splits: [], gone: ["first000"] });
    world.wait(3600);
    await boris.call("split_restore", { id: "first000", base: 2 });
    world.wait(90);
    // The one who deleted it learns that it is back, and the one who brought it back sees it too.
    expect(await look(anna, cursors.anna)).toMatchObject({ splits: ["first000 v3"], gone: [] });
    expect(await look(boris, deleted.cursor)).toMatchObject({ splits: ["first000 v3"], gone: [] });
  });

  it("gives the owner the splits as they are after a wrong friend was taken out of them", async () => {
    // Saved again since Boris joined, the split carries his Telegram id.
    await anna.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 3000, 1000], ["u2", 0, 2000]], { title: "Dinner" }) });
    world.wait(600);
    const [mine, his] = [(await anna.everything()).cursor, (await boris.everything()).cursor];
    world.wait(600);
    await anna.call("person_unlink", { id: "u2" });
    world.wait(90);
    const seen = await anna.look(mine);
    // The split has the name back in place of the account: a version later, which is what the next change will be based on.
    expect(seen.splits.map((split) => [split.id, split.version, split.members.map((m) => m.id).some((id) => id === "u2")])).toEqual([["first000", 3, false]]);
    expect(await look(boris, his)).toMatchObject({ splits: [], gone: ["first000"] });
  });

  it("shows at the next look that a friend has said \"that's me\", to everyone in the split", async () => {
    const verochka = await anna.add("Verochka");
    await anna.split("second00", [["u1", 900, 300], ["u2", 0, 300], [verochka, 0, 300]]);
    world.wait(600);
    const [mine, his] = [(await anna.everything()).cursor, (await boris.everything()).cursor];
    world.wait(3600);
    await vera.join((await anna.call("invite_create", { split: "second00" })).token);
    world.wait(90);
    // The split itself is as it was; with it come the people, where the name is now someone on Telegram.
    for (const [user, cursor] of [[anna, mine], [boris, his]] as const) {
      const seen = await user.look(cursor);
      expect(seen.splits.map((split) => `${split.id} v${split.version}`)).toEqual(["second00 v1"]);
      expect(seen.people?.find((person) => person.id === "u3")).toMatchObject({ telegram: true, aliases: [verochka] });
    }
  });

  it("tells someone once that they are out of a split, and not again each time it changes later", async () => {
    await anna.call("split_save", { id: "first000", base: 1, split: splitOf(world, [["u1", 3000, 3000]], { title: "Just me after all" }) });
    world.wait(90);
    const out = await look(boris, cursors.boris);
    expect(out).toMatchObject({ splits: [], gone: ["first000"] });
    world.wait(3600);
    await anna.call("split_save", { id: "first000", base: 2, split: splitOf(world, [["u1", 3500, 3500]], { title: "Just me, and dearer" }) });
    world.wait(90);
    expect(await look(boris, out.cursor)).toMatchObject({ splits: [], gone: [] });
    // Put back into it, he gets it again.
    await anna.call("split_save", { id: "first000", base: 3, split: splitOf(world, [["u1", 3500, 1500], ["u2", 0, 2000]], { title: "With Boris again" }) });
    world.wait(90);
    expect(await look(boris, out.cursor)).toMatchObject({ splits: ["first000 v4"], gone: [] });
  });

  it("brings a split made by a plan, and the plan's new state with it", async () => {
    const { date: _, ...rent } = splitOf(world, [["u1", 90_000, 45_000], ["u2", 0, 45_000]], { title: "Rent" });
    await anna.call("plan_save", { id: "rentplan", base: 0, rule: { every: "month", days: [1], time: "10:00" }, split: rent, at: [world.now + 3600, world.now + 31 * 86_400] });
    const after = (await anna.everything()).cursor;
    world.wait(90);
    // Nothing yet: the plan is as the app knows it, and is not sent again.
    expect((await look(anna, after)).plans).toBeNull();
    world.wait(3600);
    await world.messages();
    world.wait(90);
    const mine = await look(anna, after);
    expect([mine.splits.length, mine.plans?.map((plan) => plan.made)]).toEqual([1, [1]]);
    expect((await look(boris, cursors.boris)).splits).toHaveLength(1);
  });

  it("leaves what changes among the people alone for the next full look", async () => {
    // A friend added on her other device, and a new name Anna gave herself, as Boris sees it.
    await anna.add("Vasya");
    await anna.call("me_save", { name: "Anya" });
    world.wait(90);
    expect([(await look(anna, cursors.anna)).people, (await look(boris, cursors.boris)).people]).toEqual([null, null]);
    expect((await look(anna, cursors.anna, false)).people).toEqual(["Anya", "Borya", "Vasya"]);
    expect((await look(boris, cursors.boris, false)).people).toEqual(["Anya", "Boris"]);
  });

  it("is nobody else's business", async () => {
    await vera.call("sync");
    world.wait(90);
    await anna.split("second00", [["u1", 900, 450], ["u2", 0, 450]]);
    world.wait(90);
    expect(await look(vera, String(world.ms - 86_400_000))).toMatchObject({ splits: [], gone: [] });
  });
});

describe("a split that changed before the changed ones were found by their stamps", () => {
  const STAMPS = readFileSync(new URL("../../../backend/migrations/0016_miniapp_sync_stamps.sql", import.meta.url), "utf8");

  it("is told once more to a phone that had not looked since, by the migration that came with the index", async () => {
    // Anna deleted the split the way the server did it then: the split got its moment, the rows of its people did not.
    await anna.call("split_delete", { id: "first000", base: 1 });
    world.sqlite.exec("UPDATE split_people SET changed_at = 1 WHERE split_id = 'first000'");
    world.wait(86_400);
    // Boris's phone last looked before that. Found by the stamps alone, the split would still be there for him:
    // the check every sync of these tests goes through (see world.ts) says so.
    await expect(look(boris, cursors.boris)).rejects.toThrow(/gone by the index \[\], by reading all \["first000"\]/);
    world.sqlite.exec(STAMPS);
    // The database stamps with its own clock; the test's clock is set to the same moment.
    world.ms = Date.now() + 5_000;
    expect(await look(boris, cursors.boris)).toMatchObject({ splits: [], gone: ["first000"] });
    // A second run of it finds nothing to do, and a split that is up to date is left alone.
    const before = world.rows("SELECT split_id, person, changed_at FROM split_people ORDER BY split_id, person");
    world.sqlite.exec(STAMPS);
    expect(world.rows("SELECT split_id, person, changed_at FROM split_people ORDER BY split_id, person")).toEqual(before);
  });
});

