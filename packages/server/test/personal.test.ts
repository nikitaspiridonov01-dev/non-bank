import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { importIos as readIos, balances, mergeMembers } from "../../core/src/index.ts";
import { BotError } from "../src/index.ts";
import { type User, World, code, splitOf } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
});

async function debts(user: User): Promise<Record<string, Record<string, number>>> {
  const { splits, people } = await user.everything();
  const ids = new Map(people.flatMap((p) => p.aliases.map((alias) => [alias, p.id] as const)));
  const names = new Map(people.map((p) => [p.id, p.name]));
  const current = splits.map((s) => ({ ...s, members: mergeMembers(s.members, (id) => ids.get(id) ?? id) }));
  return Object.fromEntries([...balances(current, user.id, world.now)].map(([id, sums]) => [names.get(id) ?? id, sums]));
}

describe("reminders", () => {
  const at = (...hours: number[]) => hours.map((h) => world.now + h * 3600);
  const texts = async () => (await world.messages()).map((m) => [m.to, m.text, m.buttons[0]?.url]);
  beforeEach(() => anna.call("sync"));

  it("arrive at their moments, one by one", async () => {
    expect(await anna.call("reminders_save", { reminders: [
      { id: "rent", emoji: "🏠", text: "Rent <flat>", at: at(24, 1, 48) },
      { id: "dentist.1", emoji: "💊", text: "", at: at(2) },
      { id: "past", emoji: "🔔", text: "Yesterday", at: at(-24) },
    ] })).toEqual({ count: 2 });
    expect(await texts()).toEqual([]);
    world.wait(3600);
    expect(await texts()).toEqual([[1, "🏠 Rent &lt;flat&gt; is due today.", "https://t.me/test_bot?startapp=r_rent"]]);
    world.wait(3600);
    expect(await texts()).toEqual([[1, "💊 A planned expense is due today.", "https://t.me/test_bot?startapp=r_dentist.1"]]);
    world.wait(22 * 3600);
    expect(await texts()).toHaveLength(1);
    world.wait(24 * 3600);
    expect(await texts()).toHaveLength(1);
    expect(world.rows("SELECT * FROM reminders")).toEqual([]);
  });

  it("missed while nothing ran come once, not many times", async () => {
    await anna.call("reminders_save", { reminders: [{ id: "daily", emoji: "☕", text: "Coffee", at: at(1, 2, 3, 4, 50) }] });
    world.wait(5 * 3600);
    expect(await texts()).toHaveLength(1);
    expect(await texts()).toEqual([]);
    world.wait(46 * 3600);
    expect(await texts()).toHaveLength(1);
  });

  it("are replaced by the list from the app", async () => {
    await anna.call("reminders_save", { reminders: [{ id: "a", emoji: "🔔", text: "A", at: at(1) }, { id: "b", emoji: "🔔", text: "B", at: at(1) }] });
    await boris.call("reminders_save", { reminders: [{ id: "a", emoji: "🔔", text: "Boris's", at: at(1) }] });
    await anna.call("reminders_save", { reminders: [{ id: "b", emoji: "🔔", text: "B2", at: at(2) }] });
    expect(world.rows("SELECT user_id, id, text FROM reminders ORDER BY user_id, id")).toEqual([
      { user_id: 1, id: "b", text: "B2" }, { user_id: 2, id: "a", text: "Boris's" },
    ]);
    await anna.call("reminders_save", { reminders: [] });
    expect(world.rows("SELECT count(*) AS n FROM reminders")).toEqual([{ n: 1 }]);
  });

  it("are checked", async () => {
    const save = (reminder: Record<string, unknown>) =>
      code(anna.call("reminders_save", { reminders: [{ id: "a", emoji: "🔔", text: "A", at: at(1), ...reminder }] }));
    expect(await save({ id: "a b" })).toBe("bad_request: id");
    expect(await save({ text: "x".repeat(61) })).toBe("bad_request: text");
    expect(await save({ at: ["soon"] })).toBe("bad_request: at");
    expect(await save({ at: Array(61).fill(1) })).toBe("bad_request: at");
    expect(await code(anna.call("reminders_save", { reminders: "all" }))).toBe("bad_request: reminders");
  });
});

describe("splits from the iPhone app", () => {
  const FILE_DATE = "2026-12-19T10:00:00Z";
  /** A file of the old app: splits as [id, paid by me, my share, friends as [id, paid, share]]. */
  const file = (names: Record<string, string>, splits: [string, number, number, [string, number, number][]][]) => {
    const { splits: read, people } = readIos({
      schemaVersion: 1, receiptItems: [],
      friends: Object.entries(names).map(([id, name]) => ({ id, name })),
      transactions: splits.map(([syncID, paidByMe, myShare, friends]) => ({
        syncID, title: `Split ${syncID}`, emoji: "🍽️", category: "Food", currency: "EUR", date: FILE_DATE, type: "Expenses", amount: paidByMe,
        splitInfo: {
          paidByMe, myShare, totalAmount: paidByMe + friends.reduce((acc, [, paid]) => acc + paid, 0), splitMode: "byAmount",
          friends: friends.map(([friendID, paidAmount, share]) => ({ friendID, paidAmount, share })),
        },
      })),
    }, { kindOf: () => "item" });
    return { splits: read, people };
  };
  const annas = () => file({ boris: "Borya" }, [["AAAA-1", 20, 10, [["boris", 0, 10]]], ["AAAA-2", 0, 15, [["boris", 30, 15]]], ["AAAA-3", 5, 0, [["boris", 0, 5]]]]);
  const boriss = () => file({ anna: "Anya" }, [["AAAA-1", 0, 10, [["anna", 20, 10]]], ["AAAA-2", 30, 15, [["anna", 0, 15]]], ["BBBB-9", 8, 4, [["anna", 0, 4]]]]);

  it("keep balances to the cent, and don't double when repeated", async () => {
    expect(await anna.call("import_ios", annas() as never)).toEqual({ added: 3, known: 0, question: null });
    // 10.00 owed to her, 15.00 owed by her, 5.00 owed to her.
    expect(await debts(anna)).toEqual({ Borya: {} });
    expect(await anna.call("import_ios", annas() as never)).toEqual({ added: 0, known: 3, question: null });
    const { splits } = await anna.everything();
    expect(splits.map((s) => [s.id, s.title, s.date])).toEqual(
      ["AAAA-1", "AAAA-2", "AAAA-3"].map((id) => [`ios-${id}`, `Split ${id}`, Date.parse(FILE_DATE) / 1000]));
  });

  it("meet when both friends import: one copy of each split, and they are connected", async () => {
    await anna.call("import_ios", annas() as never);
    expect(await boris.call("import_ios", boriss() as never)).toEqual({ added: 1, known: 2, question: null });
    // Anna's third split was only in her file, Boris's fourth only in his.
    expect((await anna.everything()).splits).toHaveLength(4);
    expect((await boris.everything()).splits).toHaveLength(4);
    expect(await debts(anna)).toEqual({ Borya: { EUR: -400 } });
    expect(await debts(boris)).toEqual({ Anya: { EUR: 400 } });
  });

  it("ask who the user is when there are several names, once", async () => {
    const three = (me: string, others: [string, number, number][], names: Record<string, string>, extra: string[] = []) =>
      file(names, ["CCCC-1", ...extra].map((id) => [id, me === "anna" ? 30 : 0, 10, others]));
    await anna.call("import_ios", three("anna", [["b", 0, 10], ["g", 0, 10]], { b: "Borya", g: "Gleb" }, ["CCCC-2"]) as never);
    const his = three("boris", [["a", 30, 10], ["g", 0, 10]], { a: "Anya", g: "Gleb" }, ["CCCC-2"]);
    const { question, added } = await boris.call("import_ios", his as never);
    expect(added).toBe(0);
    expect(question).toMatchObject({ split: "ios-CCCC-1", title: "Split CCCC-1", people: [{ name: "Borya" }, { name: "Gleb" }] });
    expect((await boris.everything()).splits).toEqual([]);

    const borya = question!.people[0]!.id;
    expect(await boris.call("import_ios", { ...his, answers: { [question!.split]: borya } } as never)).toMatchObject({ added: 0, question: null });
    expect((await boris.everything()).splits).toHaveLength(2);
    expect(await debts(boris)).toEqual({ Anna: { EUR: -2000 }, Gleb: {} });
  });

  it("don't let someone in who doesn't know a split's id", async () => {
    await anna.call("import_ios", annas() as never);
    const guess = file({ anna: "Anya" }, [["AAAA-7", 0, 10, [["anna", 20, 10]]]]);
    await boris.call("import_ios", guess as never);
    expect((await boris.everything()).splits.map((s) => s.id)).toEqual(["ios-AAAA-7"]);
  });

  it("are checked like any other split", async () => {
    const data = annas();
    const broken = { ...data, splits: [{ ...data.splits[0]!, total: 1 }] };
    expect(await code(anna.call("import_ios", broken as never))).toBe("bad_request: members: paid_mismatch");
    const stranger = { people: [], splits: data.splits };
    expect(await code(boris.call("import_ios", stranger as never))).toBe("bad_request: splits.0: unknown person");
  });

  it("send no messages about old splits", async () => {
    await anna.call("import_ios", annas() as never);
    await boris.call("import_ios", boriss() as never);
    expect((await world.messages()).every((m) => m.text.includes("joined"))).toBe(true);
  });
});

describe("deleting an account", () => {
  it("removes the user, and leaves friends their numbers", async () => {
    await anna.call("sync");
    const person = await anna.add("Borya");
    const loner = await anna.add("Nobody");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]], {
      lines: [{ id: "l1", name: "Tea", amount: 3000, kind: "item", assignees: ["u1", person] }],
    });
    await anna.split("private0", [["u1", 100, 0], [loner, 0, 100]]);
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    await boris.split("shared01", [["u2", 500, 0], ["u1", 0, 500]]);
    await anna.call("reminders_save", { reminders: [{ id: "a", emoji: "🔔", text: "A", at: [world.now + 60] }] });
    world.wait(60);
    const { cursor } = await boris.everything();
    world.wait(60);

    expect(await code(anna.call("me_delete"))).toBe("bad_request: confirm");
    await anna.call("me_delete", { confirm: true });

    expect(await debts(boris)).toEqual({ Anna: { EUR: -1500 } });
    expect((await boris.call("sync", { cursor })).splits).toHaveLength(2);
    expect((await boris.call("split_get", { id: "shared00" })).lines[0]!.assignees).not.toContain("u1");
    const everything = ["users", "people", "splits", "split_people", "changes", "invites", "reminders", "outbox"]
      .map((table) => JSON.stringify(world.rows(`SELECT * FROM ${table}`))).join("\n");
    expect(everything).not.toMatch(/"u1"|\\"u1\\"|"user_id":1\b|"owner":1\b|"created_by":1\b|"updated_by":1\b|"by_user":1\b|"actor":1\b/);
    expect(everything).not.toContain("private0");
    expect(everything).not.toContain("Nobody");

    // Coming back starts from nothing.
    expect((await anna.everything()).splits).toEqual([]);
  });
});

describe("the user's own name", () => {
  it("is the one from Telegram until they choose another", async () => {
    const anna = world.user(1, "Anna", { last_name: "Petrova" });
    expect((await anna.call("sync")).me).toMatchObject({ name: "Anna Petrova", named: false });
    // Telegram's name follows Telegram.
    const married = world.user(1, "Anna", { last_name: "Ivanova" });
    expect((await married.call("sync")).me).toMatchObject({ name: "Anna Ivanova", named: false });

    expect(await married.call("me_save", { name: "  Anya\n" })).toEqual({ name: "Anya", named: true });
    expect((await married.call("sync")).me).toMatchObject({ name: "Anya", named: true });
    // Whatever Telegram calls her from now on, and whatever else she saves.
    expect((await anna.call("sync")).me.name).toBe("Anya");
    expect(await anna.call("me_save", { muted: true })).toEqual({ name: "Anya", named: true });
    world.wait(86_400);
    expect((await world.user(1, "Annushka").call("sync")).me).toMatchObject({ name: "Anya", named: true, muted: true });

    // Emptied: Telegram's again, as it is today.
    expect(await anna.call("me_save", { name: "" })).toEqual({ name: "Anna Petrova", named: false });
    expect((await married.call("sync")).me).toMatchObject({ name: "Anna Ivanova", named: false });
    expect(world.rows("SELECT name, named FROM users")).toEqual([{ name: "Anna Ivanova", named: 0 }]);
  });

  it("is what friends see in their lists and in the bot's messages", async () => {
    await anna.call("sync");
    const person = await anna.add("Borya");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    await world.messages();
    // Everyone in a user's splits, themselves included.
    const seenBy = async (user: User) => Object.fromEntries((await user.everything()).people.map(({ id, name }) => [id, name]));
    expect(await seenBy(boris)).toEqual({ u1: "Anna", u2: "Boris" });

    await anna.call("me_save", { name: "Anya" });
    await boris.call("me_save", { name: "Boris the Great" });
    expect(await seenBy(boris)).toEqual({ u1: "Anya", u2: "Boris the Great" });
    // Anna gave him a name of her own, and that is the one she goes on seeing.
    expect(await seenBy(anna)).toEqual({ u1: "Anya", u2: "Borya" });
    await anna.split("split002", [["u1", 4500, 2250], ["u2", 0, 2250]], { title: "Taxi" });
    await boris.call("split_save", { id: "payback1", base: 0, split: splitOf(world, [["u2", 2250, 0], ["u1", 0, 2250]], { kind: "payback" }) });
    const texts = (await world.messages()).map(({ to, text }) => `${to}: ${text.split("\n")[0]}`);
    expect(texts).toEqual([
      "2: 🍕 <b>Anya</b> added you to “Taxi”, €45 in total.",
      "1: 💸 <b>Boris the Great</b> paid you back €22.50.",
    ]);
  });

  it("is a short line of text", async () => {
    await anna.call("sync");
    expect(await code(anna.call("me_save", { name: "x".repeat(36) }))).toBe("bad_request: name");
    expect(await code(anna.call("me_save", { name: 5 }))).toBe("bad_request: name");
    expect(await code(anna.call("me_save", { name: null }))).toBe("bad_request: name");
    expect(await anna.call("me_save", { name: "x".repeat(35) })).toEqual({ name: "x".repeat(35), named: true });
    // Only spaces is no name: Telegram's again.
    expect(await anna.call("me_save", { name: "   " })).toEqual({ name: "Anna", named: false });
    expect(await anna.call("me_save", { name: "<b>Anna</b> & co" })).toEqual({ name: "<b>Anna</b> & co", named: true });
    const person = await anna.add("Borya");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    await world.messages();
    await anna.split("split002", [["u1", 100, 0], ["u2", 0, 100]]);
    // In a message it is text, whatever is in it.
    expect((await world.messages())[0]!.text).toContain("<b>&lt;b&gt;Anna&lt;/b&gt; &amp; co</b> added you");
  });
});

describe("where to pay a user", () => {
  const seen = async (by: User, id: string) => {
    const person = (await by.everything()).people.find((p) => p.id === id);
    return person && { details: person.details, detailsAt: person.detailsAt };
  };

  it("is what they wrote, for the people they split with", async () => {
    expect((await anna.call("sync")).me).toMatchObject({ details: "", detailsAt: 0 });
    const person = await anna.add("Borya");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]]);
    // A friend who is only a name has nothing of their own to show.
    expect((await anna.everything()).people.find((p) => p.id === person)).not.toHaveProperty("details");
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    expect(await seen(boris, "u1")).toEqual({ details: undefined, detailsAt: undefined });

    const at = world.now;
    expect(await anna.call("details_save", { details: "  +381 60 000 00 00 \r\n  Revolut @anna\t(EUR)\n\n\n\nor cash  " }))
      .toEqual({ details: "+381 60 000 00 00\nRevolut @anna (EUR)\n\nor cash", detailsAt: at });
    expect((await anna.call("sync")).me).toMatchObject({ details: "+381 60 000 00 00\nRevolut @anna (EUR)\n\nor cash", detailsAt: at });
    expect(await seen(boris, "u1")).toEqual({ details: "+381 60 000 00 00\nRevolut @anna (EUR)\n\nor cash", detailsAt: at });
    // Her own name for him changes nothing about what he wrote, and he has written nothing.
    expect(await seen(anna, "u2")).toEqual({ details: undefined, detailsAt: undefined });
    // Someone who shares nothing with her doesn't have her at all.
    const stranger = world.user(9, "Zoe");
    expect(await seen(stranger, "u1")).toBeUndefined();

    // Emptied, it is gone for everyone.
    expect(await anna.call("details_save", { details: " \n " })).toEqual({ details: "", detailsAt: 0 });
    expect((await anna.call("sync")).me).toMatchObject({ details: "", detailsAt: 0 });
    expect((await boris.everything()).people.find((p) => p.id === "u1")).not.toHaveProperty("details");
    expect(world.rows("SELECT details, details_at FROM users WHERE id = 1")).toEqual([{ details: null, details_at: null }]);
  });

  it("is said to be right again without being written again", async () => {
    await anna.call("sync");
    // With nothing written there is nothing to be right.
    expect(await anna.call("details_save", { checked: true })).toEqual({ details: "", detailsAt: 0 });
    const written = world.now;
    await anna.call("details_save", { details: "IBAN XX00 0000" });
    world.wait(5 * 86_400);
    expect((await anna.call("sync")).me).toMatchObject({ details: "IBAN XX00 0000", detailsAt: written });
    expect(await anna.call("details_save", { checked: true })).toEqual({ details: "IBAN XX00 0000", detailsAt: written + 5 * 86_400 });
    expect((await anna.call("sync")).me.detailsAt).toBe(written + 5 * 86_400);
    // Anything but a yes is no answer, and a new text is its own answer.
    world.wait(60);
    expect(await anna.call("details_save", { checked: "yes" })).toEqual({ details: "IBAN XX00 0000", detailsAt: written + 5 * 86_400 });
    expect(await anna.call("details_save", { details: "Cash only", checked: true })).toEqual({ details: "Cash only", detailsAt: world.now });
  });

  it("is a few lines of text", async () => {
    await anna.call("sync");
    expect(await code(anna.call("details_save", { details: "x".repeat(301) }))).toBe("bad_request: details");
    expect(await code(anna.call("details_save", { details: 5 }))).toBe("bad_request: details");
    expect(await code(anna.call("details_save", { details: null }))).toBe("bad_request: details");
    expect(await code(anna.call("details_save", { details: "1\n2\n3\n4\n5\n6\n7\n8\n9" }))).toBe("bad_request: details");
    expect((await anna.call("details_save", { details: "x".repeat(300) })).details).toHaveLength(300);
    expect((await anna.call("details_save", { details: "1\n2\n3\n4\n5\n6\n7\n8" })).details.split("\n")).toHaveLength(8);
    // In the app it is text, whatever is in it.
    expect((await anna.call("details_save", { details: "<b>card</b> &\u0000\u0007co\u2028next" })).details).toBe("<b>card</b> & co\nnext");
  });

  it("goes with the account", async () => {
    await anna.call("sync");
    const person = await anna.add("Borya");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    await anna.call("details_save", { details: "Card 0000" });
    expect((await seen(boris, "u1"))?.details).toBe("Card 0000");
    await anna.call("me_delete", { confirm: true });
    expect(world.rows("SELECT id FROM users WHERE details IS NOT NULL")).toEqual([]);
    expect((await boris.everything()).people.every((p) => p.details === undefined)).toBe(true);
  });
});

describe("the bot", () => {
  const write = (user: User, text: string) =>
    world.update({ message: { from: user.telegram, chat: { id: user.telegram.id, type: "private" }, text } });

  it("greets, helps, and may write to whoever wrote first", async () => {
    const shy = world.user(5, "<Shy>", { allows_write_to_pm: undefined });
    await write(shy, "/start");
    expect(world.sent[0]).toMatchObject({
      to: 5, picture: "https://site.test/app/bot/hello.mp4", buttons: [{ text: "Open Non Bank", url: "https://t.me/test_bot?startapp=home" }],
    });
    expect(world.sent[0]!.text).toMatch(/^Hi, &lt;Shy&gt;!/);
    expect((await shy.call("sync")).me.canWrite).toBe(true);
    world.sent = [];
    await write(shy, "/help@test_bot");
    await write(shy, "what?");
    expect(world.sent).toHaveLength(1);
  });

  it("sends the moving pictures for BotFather alone, in a size it takes: they are only to be forwarded", async () => {
    const asked: Record<string, unknown>[] = [];
    const { call } = world.bot;
    world.bot.call = (method, params) => { asked.push({ method, ...params }); return call(method, params); };
    for (const what of ["link", "description"]) {
      asked.length = 0;
      await write(boris, `/start ${what}`);
      expect(asked).toEqual([{ method: "sendAnimation", chat_id: 2, animation: `https://site.test/app/bot/${what}.mp4`, width: 960, height: 540, duration: 6 }]);
      // The file is what it is said to be: a film of that size, without sound.
      const file = readFileSync(new URL(`../../../miniapp/public/bot/${what}.mp4`, import.meta.url));
      const film = file.indexOf("avc1", file.indexOf("stsd"));
      expect([film > 0, file.readUInt16BE(film + 28), file.readUInt16BE(film + 30), file.includes("mp4a")]).toEqual([true, 960, 540, false]);
    }
    // Anything else after /start is a greeting.
    for (const more of [" ", " constructor", " Link"]) {
      asked.length = 0;
      await write(boris, `/start${more}`);
      expect(asked[0]).toMatchObject({ method: "sendAnimation", animation: "https://site.test/app/bot/hello.mp4" });
    }
  });

  it("greets in words alone when Telegram can't have the picture", async () => {
    world.refuse = new BotError(400, "sendAnimation: Bad Request: failed to get HTTP URL content");
    await write(boris, "/start");
    expect(world.calls).toEqual(["sendAnimation", "sendMessage", "setChatMenuButton"]);
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toMatchObject({ to: 2, buttons: [{ text: "Open Non Bank" }] });
    expect(world.sent[0]!.picture).toBeUndefined();
    expect(world.sent[0]!.text).toMatch(/^Hi, Boris!/);
  });

  it("shows statistics to the owner only", async () => {
    await anna.call("sync");
    await anna.split("split001", [["u1", 100, 100]]);
    world.wait(86_400);
    await boris.call("sync");
    await write(boris, "/stats");
    expect(world.sent).toEqual([]);
    await write(anna, "/stats");
    expect(world.sent[0]!.text.split("\n")).toEqual([
      "Users: 2. Splits: 1.",
      "<b>2026-12-23</b>  users_active 2, users_new 1",
      "<b>2026-12-22</b>  splits_amounts 1, users_active 1, users_new 1",
    ]);
  });

  it("adds what the host says of itself to the statistics, and does without when it can't say", async () => {
    await anna.call("sync");
    world.platform.health = async () => ["<b>Receipt readers</b>", "gemini: 3/500 today, answered just now"];
    await write(anna, "/stats");
    expect(world.sent[0]!.text.split("\n").slice(-3)).toEqual(["", "<b>Receipt readers</b>", "gemini: 3/500 today, answered just now"]);
    world.sent.length = 0;
    world.platform.health = async () => { throw new Error("no such table"); };
    await write(anna, "/stats");
    expect(world.sent[0]!.text.split("\n")).toEqual(["Users: 1. Splits: 0.", "<b>2026-12-22</b>  users_active 1, users_new 1"]);
    delete world.platform.health;
  });

  it("ignores groups, unknown buttons and old ones", async () => {
    await world.update({ message: { from: anna.telegram, chat: { id: -5, type: "group" }, text: "/start" } });
    await world.update({});
    await world.update({ callback_query: { id: "q", from: anna.telegram, data: "undo split404" } });
    await world.update({ callback_query: { id: "q", from: anna.telegram } });
    expect(world.sent).toEqual([]);
  });
});

describe("a payback", () => {
  it("counts at once, and either side can take it back", async () => {
    await anna.call("sync");
    const person = await anna.add("Borya");
    await anna.split("shared00", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "shared00" })).token);
    await boris.call("split_save", { id: "payback1", base: 0, split: splitOf(world, [["u2", 2000, 0], ["u1", 0, 2000]], { kind: "payback" }) });
    expect(await debts(anna)).toEqual({ Borya: {} });
    await anna.call("split_delete", { id: "payback1", base: 1 });
    expect(await debts(boris)).toEqual({ Anna: { EUR: -2000 } });
  });
});
