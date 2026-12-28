import { beforeEach, describe, expect, it } from "vitest";
import { type Platform, deliver } from "../src/index.ts";
import { type User, World, code, splitOf } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;
/** The name Anna added Boris under; he has joined since. */
let borya: string;
beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  borya = await anna.add("Borya");
  await anna.split("first000", [["u1", 3000, 1000], [borya, 0, 2000]]);
  await boris.join((await anna.call("invite_create", { split: "first000" })).token);
  await world.messages();
});

const DAY = 86_400;
const monthly = { every: "month", days: [1], time: "10:00" } as const;
/** Rent, paid by Anna and shared with Boris, without a date: the plan gives each one its own. */
const rent = (more: Record<string, unknown> = {}) => {
  const { date: _, ...split } = splitOf(world, [["u1", 90_000, 45_000], ["u2", 0, 45_000]], { title: "Rent", emoji: "🏠", category: "home", ...more });
  return split;
};
const days = (...ahead: number[]) => ahead.map((n) => world.now + n * DAY);
const plan = (id: string, at: number[], more: Record<string, unknown> = {}) =>
  anna.call("plan_save", { id, base: 0, rule: monthly, split: rent(), at, ...more });
const texts = async () => (await world.messages()).map((m) => [m.to, m.text]);
const made = (id: string) => world.rows<{ id: string; date: number; total: number; created_by: number }>(
  `SELECT id, date, total, created_by FROM splits WHERE id LIKE '${id}-%' ORDER BY date`);

/** The world's platform for one run that may ask the database `room` times, a batch being one question. */
const counting = (room: number) => {
  let asked = 0;
  const { db } = world;
  const platform: Platform = {
    ...world.platform,
    db: {
      all: (sql, params) => { asked += 1; return db.all(sql, params); },
      get: (sql, params) => { asked += 1; return db.get(sql, params); },
      run: (sql, params) => { asked += 1; return db.run(sql, params); },
      batch: (statements) => { asked += 1; return db.batch(statements); },
    },
    room: () => room - asked,
  };
  return { platform, asked: () => asked };
};

describe("a host that lets one run ask the database only so many times", () => {
  it("gets the work in parts: what does not fit waits for the next run, and nothing is lost or sent twice", async () => {
    // Three plans due at once, and a dozen messages waiting for Boris.
    for (const id of ["planone1", "plantwo2", "planthree"]) await plan(id, days(1, 31));
    for (let n = 0; n < 12; n++) await anna.split(`many${String(n).padStart(8, "0")}`, [["u1", 1000 + n, 500], ["u2", 0, 500 + n]]);
    world.wait(DAY + 60);

    const ROOM = 20;
    world.sent = [];
    const runs: number[] = [];
    for (let run = 0; run < 12; run++) {
      const { platform, asked } = counting(ROOM);
      await deliver(platform, world.bot);
      runs.push(asked());
    }
    // No run asked for more than it was given, and the first ones used what they had.
    expect(Math.max(...runs)).toBeLessThanOrEqual(ROOM);
    expect(runs[0]).toBeGreaterThan(ROOM - 6);
    // All of it got done all the same.
    expect(["planone1", "plantwo2", "planthree"].map((id) => made(id).length)).toEqual([1, 1, 1]);
    const toBoris = world.sent.filter((m) => m.to === 2).map((m) => m.text);
    // Twelve different splits he was added to, and the three that came by themselves; Anna hears of those three too.
    expect(new Set(toBoris.filter((text) => text.includes("added you"))).size).toBe(12);
    expect([toBoris.length, world.sent.length]).toEqual([12 + 3, 12 + 3 + 3]);
    expect(world.rows(`SELECT key FROM outbox WHERE send_at <= ${world.now}`)).toEqual([]);
    // With nothing left a run costs three questions.
    expect(runs[runs.length - 1]).toBe(3);
  });

  it("does not start what it has no room to finish", async () => {
    await plan("rentplan", days(1, 31));
    await anna.split("waiting00", [["u1", 1000, 500], ["u2", 0, 500]]);
    world.wait(DAY + 60);
    // Room for the reminders and one message, which is found and sent; not for a plan.
    const some = counting(4);
    expect([await deliver(some.platform, world.bot), some.asked(), made("rentplan")]).toEqual([1, 4, []]);
    // No room for anything after the reminders.
    await anna.split("waiting01", [["u1", 1000, 500], ["u2", 0, 500]]);
    const none = counting(2);
    expect([await deliver(none.platform, world.bot), none.asked(), made("rentplan")]).toEqual([0, 1, []]);
    await world.messages();
    expect(made("rentplan")).toHaveLength(1);
  });
});

describe("a split that repeats", () => {
  it("is made at each of its moments, in the owner's name, and everyone in it is told", async () => {
    const at = days(1, 31, 62);
    expect(await plan("rentplan", at)).toEqual({ version: 1 });
    expect(await texts()).toEqual([]);
    expect(made("rentplan")).toEqual([]);

    world.wait(DAY + 30);
    expect(await texts()).toEqual([
      [2, "🔁 “Rent” from <b>Anna</b> is here again, €900 in total.\nYou owe €450."],
      [1, "🔁 “Rent” is added again, €900 in total.\nYou get back €450."],
    ]);
    const id = `rentplan-${Math.floor(at[0]! / 60).toString(36)}`;
    expect(made("rentplan")).toEqual([{ id, date: at[0], total: 90_000, created_by: 1 }]);
    // It is a split like any other: Boris sees it, with the history of one that was just made.
    const seen = await boris.call("split_get", { id });
    expect(seen).toMatchObject({ title: "Rent", createdBy: "u1", members: [{ id: "u1", paid: 90_000, owed: 45_000 }, { id: "u2", paid: 0, owed: 45_000 }] });
    expect(seen.history.map((h) => [h.kind, h.by])).toEqual([["created", "u1"]]);

    // Nothing more until the next moment, however often the run comes by.
    world.wait(3600);
    expect(await texts()).toEqual([]);
    world.wait(30 * DAY);
    expect(await texts()).toHaveLength(2);
    expect(made("rentplan").map((s) => s.date)).toEqual(at.slice(0, 2));
  });

  it("is the owner's to see: with what it makes, when it comes next, and how far its moments reach", async () => {
    const at = days(1, 31, 62);
    await plan("rentplan", at);
    const { plans } = await anna.call("sync");
    expect(plans).toEqual([{ id: "rentplan", version: 1, rule: monthly, split: rent(), lines: [], next: at[0], last: at[2], made: 0 }]);
    expect((await boris.call("sync")).plans).toEqual([]);
    world.wait(DAY + 1);
    await world.messages();
    expect((await anna.call("sync")).plans).toMatchObject([{ next: at[1], last: at[2], made: 1 }]);
  });

  it("makes up for moments missed while nothing ran, each with its own date", async () => {
    const at = days(1, 2, 3, 40);
    await plan("dailyplan", at, { rule: { every: "day", time: "10:00" } });
    world.wait(5 * DAY);
    await world.messages();
    expect(made("dailyplan").map((s) => s.date)).toEqual(at.slice(0, 3));
    expect((await anna.call("sync")).plans).toMatchObject([{ next: at[3], made: 3 }]);
  });

  it("rests when its moments run out, and goes on when the owner's app brings more", async () => {
    await plan("rentplan", days(1));
    world.wait(DAY + 1);
    await world.messages();
    expect((await anna.call("sync")).plans).toMatchObject([{ id: "rentplan", next: 0, last: 0, made: 1 }]);
    world.wait(400 * DAY);
    expect(await texts()).toEqual([]);

    const more = days(3, 33);
    expect(await anna.call("plan_extend", { id: "rentplan", at: more })).toEqual({});
    expect((await anna.call("sync")).plans).toMatchObject([{ next: more[0], last: more[1], version: 1 }]);
    world.wait(3 * DAY + 1);
    expect(await texts()).toHaveLength(2);
    // Only its owner, and only for what repeats.
    expect(await code(boris.call("plan_extend", { id: "rentplan", at: days(1) }))).toBe("not_found: plan");
    expect(await code(anna.call("plan_extend", { id: "rentplan", at: [world.now - 5] }))).toBe("bad_request: at");
  });

  it("can be changed by its owner: the next ones are made the new way", async () => {
    await plan("rentplan", days(1, 31));
    const dearer = rent({ total: 100_000, members: [{ id: "u1", paid: 100_000, owed: 50_000 }, { id: "u2", paid: 0, owed: 50_000 }] });
    expect(await anna.call("plan_save", { id: "rentplan", base: 1, rule: monthly, split: dearer, at: days(2, 32) })).toEqual({ version: 2 });
    expect(await code(anna.call("plan_save", { id: "rentplan", base: 1, rule: monthly, split: dearer, at: days(2) }))).toBe("conflict");
    expect(await code(boris.call("plan_save", { id: "rentplan", base: 2, rule: monthly, split: dearer, at: days(2) }))).toBe("not_found: plan");
    world.wait(DAY + 1);
    expect(await texts()).toEqual([]);
    world.wait(DAY);
    expect((await texts())[0]).toEqual([2, "🔁 “Rent” from <b>Anna</b> is here again, €1,000 in total.\nYou owe €500."]);
  });

  it("keeps the one that is due this minute when it is changed or given new moments", async () => {
    const at = days(1, 31);
    await plan("rentplan", at);
    world.wait(DAY + 5);
    // The run has not come by yet, and the owner's app sends its list of what is ahead.
    await anna.call("plan_extend", { id: "rentplan", at: days(30, 60) });
    expect((await anna.call("sync")).plans).toMatchObject([{ next: at[0] }]);
    await anna.call("plan_save", { id: "rentplan", base: 1, rule: monthly, split: rent({ title: "Flat" }), at: days(30, 60) });
    expect((await texts())[1]).toEqual([1, "🔁 “Flat” is added again, €900 in total.\nYou get back €450."]);
    expect(made("rentplan").map((s) => s.date)).toEqual([at[0]]);
  });

  it("saved twice stays one, and never takes the place of another", async () => {
    await plan("rentplan", days(1, 31));
    expect(await plan("rentplan", days(1, 31))).toEqual({ version: 1 });
    expect(await code(plan("rentplan", days(1, 31), { split: rent({ title: "Other" }) }))).toBe("conflict");
    expect(await code(boris.call("plan_save", { id: "rentplan", base: 0, rule: monthly, split: rent(), at: days(1) }))).toBe("not_found: plan");
    expect(world.rows("SELECT id FROM plans")).toEqual([{ id: "rentplan" }]);
  });

  it("is refused when it could not be a split, or has no moment to come", async () => {
    const save = (more: Record<string, unknown>) => code(anna.call("plan_save", { id: "rentplan", base: 0, rule: monthly, split: rent(), at: days(1), ...more }));
    expect(await save({ at: [] })).toBe("bad_request: at");
    expect(await save({ at: [world.now - 60] })).toBe("bad_request: at");
    expect(await save({ at: [world.now + 7 * 366 * DAY] })).toBe("bad_request: at");
    expect(await save({ rule: { every: "hour" } })).toBe("bad_request: rule");
    expect(await save({ id: "rent-plan" })).toBe("bad_request: id");
    expect(await save({ split: rent({ total: 1 }) })).toBe("bad_request: members: paid_mismatch");
    expect(await save({ split: rent({ kind: "payback" }) })).toMatch(/^bad_request/);
    // Someone Anna has nothing to do with can't be put into a plan, as into no split.
    expect(await save({ split: rent({ members: [{ id: "u1", paid: 90_000, owed: 45_000 }, { id: "u3", paid: 0, owed: 45_000 }] }) })).toBe("bad_request: members: u3");
    // Once, without a rule: one moment and no more.
    expect(await save({ rule: null, at: days(1, 2) })).toBe("bad_request: at");
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
  });

  it("is limited in number", async () => {
    for (let i = 0; i < 50; i++) await plan(`plan${String(i).padStart(4, "0")}`, days(1));
    expect(await code(plan("plan0050", days(1)))).toBe("too_often: plans");
  });
});

describe("a split planned for a day ahead", () => {
  it("is made once, and then the plan is gone", async () => {
    const at = days(3);
    await plan("tripplan", at, { rule: null, split: rent({ title: "Trip", emoji: "🧳" }) });
    expect((await anna.call("sync")).plans).toMatchObject([{ id: "tripplan", rule: null, next: at[0], last: at[0] }]);
    world.wait(3 * DAY + 1);
    expect(await texts()).toEqual([
      [2, "🧳 <b>Anna</b> added you to “Trip”, €900 in total.\nYou owe €450."],
      [1, "🧳 “Trip” is added as planned, €900 in total.\nYou get back €450."],
    ]);
    expect(made("tripplan")).toHaveLength(1);
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
    expect((await anna.call("sync")).plans).toEqual([]);
  });

  it("carries its receipt", async () => {
    const lines = [{ id: "l1", name: "Tent", amount: 90_000, kind: "item", assignees: ["u1", "u2"] }];
    // But not when it was bought: what the plan makes is of another day.
    await plan("tripplan", days(1), { rule: null, split: { ...rent({ mode: "items" }), lines, bought: "2026-12-24" } });
    const [waiting] = (await anna.call("sync")).plans;
    expect(waiting!.lines).toEqual(lines);
    expect(waiting!.split).not.toHaveProperty("bought");
    world.wait(DAY + 1);
    await world.messages();
    expect(await boris.call("split_get", { id: made("tripplan")[0]!.id })).toMatchObject({ lines, bought: null });
  });
});

describe("ending a plan", () => {
  const first = async () => {
    await plan("rentplan", days(1, 31));
    world.wait(DAY + 1);
    await world.messages();
    return made("rentplan")[0]!.id;
  };

  it("is for its owner, and leaves what it has made", async () => {
    const id = await first();
    expect(await boris.call("plan_delete", { id: "rentplan" })).toEqual({});
    expect(world.rows("SELECT id FROM plans")).toHaveLength(1);
    expect(await anna.call("plan_delete", { id: "rentplan" })).toEqual({});
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
    expect(made("rentplan")).toHaveLength(1);
    world.wait(31 * DAY);
    expect(await texts()).toEqual([]);
    expect((await anna.call("split_get", { id })).plan).toBeNull();
  });

  it("is for anyone it has put into a split, and the owner is told", async () => {
    const id = await first();
    // A split made by a plan says so, and whose plan it is.
    expect((await anna.call("split_get", { id })).plan).toEqual({ rule: monthly, mine: true });
    expect((await boris.call("split_get", { id })).plan).toEqual({ rule: monthly, mine: false });
    expect((await anna.call("split_get", { id: "first000" })).plan).toBeNull();

    // Vera is not in it: she can stop nothing, whatever she sends.
    await vera.call("sync");
    expect(await vera.call("plan_delete", { split: id })).toEqual({});
    expect(world.rows("SELECT id FROM plans")).toHaveLength(1);
    expect(await code(boris.call("plan_delete", { split: "first000" }))).toBe("bad_request: split");

    expect(await boris.call("plan_delete", { split: id })).toEqual({});
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
    expect(await texts()).toEqual([[1, "🏠 “Rent” won’t be added by itself any more: <b>Boris</b> stopped it."]]);
    // Once more changes nothing and tells nobody.
    expect(await boris.call("plan_delete", { split: id })).toEqual({});
    expect(await texts()).toEqual([]);
  });

  it("comes with the account of its owner", async () => {
    await plan("rentplan", days(1, 31));
    await anna.call("me_delete", { confirm: true });
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
    world.wait(40 * DAY);
    expect(await texts()).toEqual([]);
  });

  it("comes with the account of anyone in it: nobody is charged in the name of someone who left", async () => {
    await plan("rentplan", days(1, 31));
    // A plan of Boris's own goes too, and one of Anna's without him stays.
    await boris.call("plan_save", { id: "borisown", base: 0, rule: monthly, split: rent({ members: [{ id: "u2", paid: 90_000, owed: 90_000 }] }), at: days(1) });
    const vasya = await anna.add("Vasya");
    await plan("otherplan", days(1), { split: rent({ members: [{ id: "u1", paid: 90_000, owed: 45_000 }, { id: vasya, paid: 0, owed: 45_000 }] }) });
    await boris.call("me_delete", { confirm: true });
    expect(world.rows("SELECT id FROM plans")).toEqual([{ id: "otherplan" }]);
    expect(await texts()).toEqual([[1, "🏠 “Rent” won’t be added by itself any more: <b>Boris</b> deleted their account."]]);
  });

  it("comes when a split can no longer be made, and the owner is told why", async () => {
    const vasya = await anna.add("Vasya");
    await plan("rentplan", days(1, 31), { split: rent({ members: [{ id: "u1", paid: 90_000, owed: 45_000 }, { id: vasya, paid: 0, owed: 45_000 }] }) });
    // A friend who is in a plan can't be removed.
    expect(await code(anna.call("person_delete", { id: vasya }))).toBe("in_use");
    // Should they be gone all the same, the plan ends instead of trying every minute.
    world.sqlite.exec(`DELETE FROM people WHERE id = '${vasya}'`);
    world.wait(DAY + 1);
    expect(await texts()).toEqual([[1, "🏠 “Rent” won’t be added by itself any more: someone in it is no longer among your friends."]]);
    expect(world.rows("SELECT id FROM plans")).toEqual([]);
    expect(made("rentplan")).toEqual([]);
  });
});

describe("the run that makes the splits", () => {
  it("does not make one twice when it comes by again before the plan has moved on", async () => {
    const at = days(1, 31);
    await plan("rentplan", at);
    world.wait(DAY + 1);
    // A run made the split and stopped right there.
    const id = `rentplan-${Math.floor(at[0]! / 60).toString(36)}`;
    await anna.call("split_save", { id, base: 0, split: { ...rent(), date: at[0] } });
    await world.messages();
    expect(await texts()).toEqual([]);
    expect(made("rentplan")).toHaveLength(1);
    expect((await anna.call("sync")).plans).toMatchObject([{ next: at[1], made: 1 }]);
  });

  it("tries one that goes wrong a few times, after the others, and then lets it go", async () => {
    await plan("badplan0", days(1, 31));
    await plan("goodplan", days(1, 31));
    world.sqlite.exec("UPDATE plans SET split = '{not json' WHERE id = 'badplan0'");
    world.wait(DAY + 1);
    await deliver(world.platform, world.bot);
    expect(made("goodplan")).toHaveLength(1);
    expect(world.rows("SELECT id, attempts FROM plans ORDER BY id")).toEqual([{ id: "badplan0", attempts: 1 }, { id: "goodplan", attempts: 0 }]);
    for (let i = 0; i < 3; i++) await deliver(world.platform, world.bot);
    expect(world.rows("SELECT attempts FROM plans WHERE id = 'badplan0'")).toEqual([{ attempts: 4 }]);
    // The fifth time is the last.
    expect(await texts()).toEqual([[1, "🧾 “Split” won’t be added by itself any more: someone in it is no longer among your friends."]]);
    expect(world.rows("SELECT id FROM plans")).toEqual([{ id: "goodplan" }]);
  });

  it("makes a few at a time, and the rest a minute later", async () => {
    for (let i = 0; i < 5; i++) await plan(`plan000${i}`, days(1));
    world.wait(DAY + 1);
    await deliver(world.platform, world.bot);
    expect(world.rows("SELECT count(*) AS n FROM splits WHERE id LIKE 'plan000%'")).toEqual([{ n: 3 }]);
    await world.messages();
    expect(world.rows("SELECT count(*) AS n FROM splits WHERE id LIKE 'plan000%'")).toEqual([{ n: 5 }]);
  });

  it("is quiet for an owner who turned the bot's messages off, and still makes the split", async () => {
    await plan("rentplan", days(1, 31));
    await anna.call("me_save", { muted: true });
    world.wait(DAY + 1);
    expect((await texts()).map(([to]) => to)).toEqual([2]);
    expect(made("rentplan")).toHaveLength(1);
  });
});
