import { beforeEach, describe, expect, it } from "vitest";
import { MAX_GROUPS, MAX_GROUP_PEOPLE } from "../../core/src/index.ts";
import { BotError } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
let vera: User;
/** A name of Anna's, in her group. Boris is on Telegram and a friend of hers, and in the group as well. */
let dan: string;

beforeEach(async () => {
  world = new World();
  [anna, boris, vera] = [world.user(1, "Anna"), world.user(2, "Boris"), world.user(3, "Vera")];
  await anna.call("sync");
  dan = await anna.add("Dan");
  const borya = await anna.add("Borya");
  await anna.split("known001", [["u1", 200, 100], [borya, 0, 100]]);
  await boris.join((await anna.call("invite_create", { split: "known001" })).token, "Borya");
  await anna.call("group_create", { id: "flat0001", name: "Flat", people: ["u2", dan] });
  await anna.split("rent0001", [["u1", 300, 100], ["u2", 0, 100], [dan, 0, 100]], { group: "flat0001" });
  await anna.split("lunch001", [["u1", 200, 100], [dan, 0, 100]]);
  await world.messages();
});

const linkTo = async (group = "flat0001", from = anna) => (await from.call("group_invite", { id: group })).token;
const names = async (user: User) => (await user.everything()).people.filter(({ id }) => id !== user.id).map(({ name }) => name);
/** The user's splits with the group each is in. */
const places = async (user: User) => Object.fromEntries((await user.everything()).splits.map((split) => [split.id, split.group ?? null]));
const told = async () => (await world.messages()).map(({ to, text, buttons }) => `${to}: ${text} [${buttons.map((button) => button.text).join(" | ")}]`);

describe("the link to a group", () => {
  it("is the user's own, and the same one for as long as it is good for a while", async () => {
    const first = await linkTo();
    expect(first).toHaveLength(22);
    world.wait(22 * 86_400);
    expect(await linkTo()).toBe(first);
    world.wait(2 * 86_400);
    const second = await linkTo();
    expect(second).not.toBe(first);
    // The old one goes on working until its day comes.
    expect(await boris.call("group_join", { token: first })).toMatchObject({ fresh: true });
    expect(await linkTo("flat0001", boris)).not.toBe(second);
    world.wait(7 * 86_400);
    expect(await code(vera.call("group_join", { token: first }))).toBe("invite_expired");
    expect(await vera.call("group_join", { token: second })).toMatchObject({ from: { id: "u1", name: "Anna" } });
  });

  it("goes to a chat as a message with the picture of the group and a button to join it", async () => {
    const invite = await anna.call("group_invite", { id: "flat0001" });
    expect(invite).toEqual({ token: expect.any(String), url: `https://t.me/test_bot?startapp=j_${invite.token}`, message: "ready1" });
    expect(world.prepared).toEqual([{
      id: "ready1", to: 1, text: "“Flat” in Non Bank: what we share, and who owes whom.",
      picture: `https://site.test/g/${invite.token}/card.png?v=${world.now}`, button: { text: "Join the group", url: invite.url },
    }]);
    // Where Telegram has none for them, the link goes by itself.
    world.refuse = new BotError(400, "Bad Request");
    expect(await anna.call("group_invite", { id: "flat0001" })).toEqual({ ...invite, message: null });
  });

  it("is for those who see the group", async () => {
    // He is in it as a name, and doesn't know.
    expect(await code(boris.call("group_invite", { id: "flat0001" }))).toBe("not_found: group");
    expect(await code(anna.call("group_invite", { id: "nogroup1" }))).toBe("not_found: group");
    expect(await code(anna.call("group_invite", { id: "x" }))).toBe("bad_request: id");
  });

  it("is nothing where a link to a split belongs, and the other way round", async () => {
    const { token } = await anna.call("invite_create", { split: "rent0001" });
    expect(await code(vera.call("group_join", { token }))).toBe("invite_expired");
    expect(await code(vera.call("invite_open", { token: await linkTo() }))).toBe("invite_expired");
    expect(await code(vera.call("group_join", { token: "short" }))).toBe("bad_request: token");
  });

  it("no longer works once the one who sent it is out, or somebody who saw the group was taken out of it", async () => {
    const [hers, his] = [await linkTo(), await (async () => { await boris.call("group_join", { token: await linkTo() }); return linkTo("flat0001", boris); })()];
    await vera.call("group_join", { token: his, person: null });
    await vera.call("group_leave", { id: "flat0001" });
    // Out of her own will: she may come back by it.
    expect(await vera.call("group_join", { token: hers, person: null })).toMatchObject({ fresh: true });
    await anna.call("group_change", { id: "flat0001", remove: ["u3"] });
    for (const token of [hers, his]) expect(await code(vera.call("group_join", { token }))).toBe("invite_expired");
    const token = await linkTo("flat0001", boris);
    await boris.call("group_leave", { id: "flat0001" });
    expect(await code(vera.call("group_join", { token }))).toBe("invite_expired");
    expect((await anna.everything()).groups[0]).toMatchObject({ people: [dan], joined: [] });
  });
});

describe("joining a group", () => {
  it("takes one tap from whoever is known to be in it, and brings its splits and its people", async () => {
    expect(await places(boris)).toEqual({ known001: null, rent0001: null });
    expect(await names(boris)).toEqual(["Anna", "Dan"]);
    const goran = await anna.add("Goran");
    await anna.call("group_change", { id: "flat0001", add: [goran] });
    world.wait(60);
    const { cursor } = await anna.everything();
    world.wait(60);

    const token = await linkTo();
    expect(await boris.call("group_join", { token })).toEqual({ group: { id: "flat0001", name: "Flat" }, from: { id: "u1", name: "Anna" }, which: [], fresh: true });
    expect(await places(boris)).toEqual({ known001: null, rent0001: "flat0001" });
    expect(await names(boris)).toEqual(["Anna", "Dan", "Goran"]);
    expect((await boris.everything()).groups).toMatchObject([{ id: "flat0001", people: expect.arrayContaining(["u1", dan, goran]), joined: ["u1"] }]);
    // Anna's app hears of it with its next look, and she herself from the bot. Boris is Borya to her: she doesn't have to wonder who this is.
    expect((await anna.look(cursor)).groups).toMatchObject([{ joined: ["u2"] }]);
    expect(await told()).toEqual(["1: 👋 <b>Boris</b> joined “Flat” as Borya. [Open]"]);

    // Pressed once more, the button opens the group, and nobody is told again.
    expect(await boris.call("group_join", { token })).toMatchObject({ which: [], fresh: false });
    expect(await anna.call("group_join", { token })).toMatchObject({ which: [], fresh: false });
    expect(await told()).toEqual([]);
    expect(world.rows("SELECT n FROM stats WHERE event = 'groups_joined'")).toEqual([{ n: 1 }]);
  });

  it("asks somebody new which of the names is theirs: the name becomes them, everywhere", async () => {
    const token = await linkTo();
    expect(await vera.call("group_join", { token })).toEqual({
      group: { id: "flat0001", name: "Flat" }, from: { id: "u1", name: "Anna" }, which: [{ id: dan, name: "Dan", likely: false }], fresh: false,
    });
    // Nothing has happened by asking.
    expect(await vera.everything()).toMatchObject({ groups: [], splits: [] });
    expect((await anna.everything()).groups[0]!.joined).toEqual([]);

    expect(await vera.call("group_join", { token, person: dan })).toMatchObject({ which: [], fresh: true });
    expect(await places(vera)).toEqual({ rent0001: "flat0001", lunch001: null });
    expect((await anna.everything()).groups[0]).toMatchObject({ people: expect.arrayContaining(["u2", "u3"]), joined: ["u3"] });
    expect((await anna.everything()).groups[0]!.people).toHaveLength(2);
    expect(await names(vera)).toEqual(["Anna", "Boris"]);
    // One message, and a way to say no.
    const [message, ...more] = await world.messages();
    expect([message, ...more]).toMatchObject([{ to: 1, text: "👋 <b>Vera</b> joined “Flat” as Dan.", buttons: [{ text: "Open", url: "https://t.me/test_bot?startapp=g_flat0001" }, { text: "That’s not them" }] }]);
    await world.update({ callback_query: { id: "q", from: anna.telegram, data: message!.buttons[1]!.callback_data! } });
    expect(await vera.everything()).toMatchObject({ groups: [], splits: [] });
    expect((await anna.everything()).groups[0]).toMatchObject({ people: ["u2", dan].sort(), joined: [] });
    expect(await places(anna)).toMatchObject({ rent0001: "flat0001", lunch001: null });
  });

  it("is as oneself for someone none of the names belongs to", async () => {
    const token = await linkTo();
    expect(await vera.call("group_join", { token, person: null })).toMatchObject({ which: [], fresh: true });
    expect((await anna.everything()).groups[0]).toMatchObject({ people: expect.arrayContaining(["u2", "u3", dan]), joined: ["u3"] });
    expect(await names(anna)).toEqual(["Borya", "Dan", "Vera"]);
    expect(await told()).toEqual(["1: 👋 <b>Vera</b> joined “Flat”. [Open]"]);
    // From now on they can be in a split together.
    await vera.split("tea00001", [["u3", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    expect(await places(vera)).toEqual({ tea00001: "flat0001" });
  });

  it("asks nothing where there is no name to choose from", async () => {
    await anna.call("group_change", { id: "flat0001", remove: [dan] });
    expect(await vera.call("group_join", { token: await linkTo() })).toMatchObject({ which: [], fresh: true });
  });

  it("offers the name that is most like theirs first, and none of a friend who has them under another", async () => {
    const token = await linkTo();
    await anna.call("group_change", { id: "flat0001", add: [await anna.add("vera from work"), await anna.add("Zoe")] });
    expect((await vera.call("group_join", { token })).which.map(({ name, likely }) => [name, likely])).toEqual([["vera from work", true], ["Dan", false], ["Zoe", false]]);

    // Vera is a friend of Anna's by now, as Verochka: she is none of the others then. But a name like her own may be her once more.
    const verochka = await anna.add("Verochka");
    await anna.split("tea00001", [["u1", 200, 100], [verochka, 0, 100]]);
    await vera.join((await anna.call("invite_create", { split: "tea00001" })).token, "Verochka");
    expect((await vera.call("group_join", { token })).which.map(({ name }) => name)).toEqual(["vera from work"]);
    // What Boris has put into it is another matter: he may know her by any name.
    await boris.call("group_join", { token });
    await boris.call("group_change", { id: "flat0001", add: [await boris.add("Neighbour")] });
    expect((await vera.call("group_join", { token })).which.map(({ name }) => name)).toEqual(["vera from work", "Neighbour"]);
  });

  it("offers a friend of the one who sent the link as well, if they are called alike: nobody else of them is told to a chat", async () => {
    await anna.call("group_change", { id: "flat0001", remove: [dan] });
    const [token, older] = [await linkTo(), await anna.add("Vera Ivanova")];
    await anna.add("Goran");
    await anna.split("tea00001", [["u1", 200, 100], [older, 0, 100]]);
    expect((await vera.call("group_join", { token })).which).toEqual([{ id: older, name: "Vera Ivanova", likely: true }]);
    await vera.call("group_join", { token, person: older });
    // What she had with her before is hers now, and there is one of her, in the group as well.
    expect(await places(vera)).toEqual({ tea00001: null });
    expect(await names(anna)).toEqual(["Borya", "Dan", "Goran", "Vera Ivanova"]);
    expect((await anna.everything()).groups[0]).toMatchObject({ people: expect.arrayContaining(["u2", "u3"]), joined: ["u3"] });
    expect((await world.messages())[0]).toMatchObject({ text: "👋 <b>Vera</b> joined “Flat” as Vera Ivanova.", buttons: [{ text: "Open" }, { text: "That’s not them" }] });
    // Whoever is her friend by now is not asked for another one of that name.
    await vera.call("group_leave", { id: "flat0001" });
    await anna.add("Vera from the gym");
    expect(await vera.call("group_join", { token })).toMatchObject({ which: [], fresh: true });
  });

  it("tells the one whose name it was, and the one whose link it is", async () => {
    const token = await linkTo();
    await boris.call("group_join", { token });
    const neighbour = await boris.add("Neighbour");
    await boris.call("group_change", { id: "flat0001", add: [neighbour] });
    await world.messages();
    await vera.call("group_join", { token, person: neighbour });
    // To Anna she is nobody she has named: there is nothing of hers to take back.
    expect((await told()).sort()).toEqual([
      "1: 👋 <b>Vera</b> joined “Flat” as Neighbour. [Open]",
      "2: 👋 <b>Vera</b> joined as Neighbour and now sees the splits you share. [Open | That’s not them]",
    ]);
  });

  it("gives a name away once, and says so to whoever comes for it later", async () => {
    const token = await linkTo();
    const lena = world.user(4, "Lena");
    await vera.call("group_join", { token, person: dan });
    expect(await code(lena.call("group_join", { token, person: dan }))).toBe("taken");
    expect(await code(lena.call("group_join", { token, person: "u2" }))).toBe("taken");
    expect(await code(lena.call("group_join", { token, person: 5 }))).toBe("bad_request: person");
    expect((await lena.everything()).groups).toEqual([]);
    expect(await lena.call("group_join", { token })).toMatchObject({ which: [], fresh: true });
  });

  it("is refused where there is no more room, before any name is given away", async () => {
    const token = await linkTo();
    for (let i = 0; i < MAX_GROUPS; i++) await vera.call("group_create", { id: `group${100 + i}`, name: `Group ${i}`, people: [] });
    expect(await code(vera.call("group_join", { token, person: dan }))).toBe("too_often: groups");
    expect((await vera.everything()).splits).toEqual([]);

    const many = await Promise.all(Array.from({ length: MAX_GROUP_PEOPLE - 3 }, (_, i) => anna.add(`Friend ${i}`)));
    await anna.call("group_change", { id: "flat0001", add: many });
    const lena = world.user(4, "Lena");
    expect(await code(lena.call("group_join", { token, person: null }))).toBe("too_often: people");
    const other = await anna.add("Lena from work");
    expect(await code(lena.call("group_join", { token, person: other }))).toBe("too_often: people");
    // Who is in it already takes nobody's place.
    expect(await lena.call("group_join", { token, person: dan })).toMatchObject({ fresh: true });
    expect(await boris.call("group_join", { token })).toMatchObject({ fresh: true });
  });

  it("is all or nothing, and can be tried again", async () => {
    const token = await linkTo();
    const tied = world.db.batch;
    // The name is tied to her, and then the connection is gone.
    let batches = 0;
    world.db.batch = async (statements) => {
      if (statements.some(({ sql }) => sql.includes("group_joined")) && batches++ === 0) throw new Error("no connection");
      return tied(statements);
    };
    await expect(vera.call("group_join", { token, person: dan })).rejects.toThrow("no connection");
    expect((await vera.everything()).groups).toEqual([]);
    expect(await vera.call("group_join", { token })).toMatchObject({ which: [], fresh: true });
    expect(await places(vera)).toEqual({ rent0001: "flat0001", lunch001: null });
  });
});

describe("an invitation to the app itself", () => {
  const MESSAGE = {
    text: "Let’s split bills in Non Bank: it remembers who owes whom, in any currency.", picture: "https://site.test/app/bot/night.png",
    button: { text: "Join Non Bank", url: "https://t.me/test_bot?startapp=home" },
  };

  it("is a message with a picture and a button, for the user to send where they like", async () => {
    expect(await anna.call("app_share")).toEqual({ url: MESSAGE.button.url, text: MESSAGE.text, message: "ready1" });
    expect(world.prepared).toEqual([{ id: "ready1", to: 1, ...MESSAGE }]);
    // In the language of whoever sends it.
    expect(await world.user(3, "Vera", { language_code: "ru" }).call("app_share")).toMatchObject({ text: "Давайте делить счета в Non Bank: он помнит, кто кому должен, в любой валюте.", message: "ready2" });
  });

  it("is only the link, with the words for it, where Telegram doesn't take the message", async () => {
    world.refuse = new BotError(400, "savePreparedInlineMessage: Bad Request");
    expect(await anna.call("app_share")).toEqual({ url: MESSAGE.button.url, text: MESSAGE.text, message: null });
  });

  it("goes by the app's own link, where it has one, for that is shown with a picture; the button in the message has no need of it", async () => {
    world.platform.app = "app";
    expect(await anna.call("app_share")).toEqual({ url: "https://t.me/test_bot/app", text: MESSAGE.text, message: "ready1" });
    expect(world.prepared).toEqual([{ id: "ready1", to: 1, ...MESSAGE }]);
  });
});

describe("the bot's name in the text field of a chat", () => {
  const typing = async (user: User, query = "") => {
    world.offered = [];
    await world.update({ inline_query: { id: "q1", from: user.telegram, query } });
    return world.offered[0]!.items;
  };

  it("brings up the user's groups, each with a button that lets others in", async () => {
    const [flat, ...more] = await typing(anna);
    const token = await linkTo();
    expect(more).toHaveLength(1);
    expect(flat).toEqual({
      title: "Flat", about: "3 people", text: "“Flat” in Non Bank: what we share, and who owes whom.",
      picture: `https://site.test/g/${token}/card.png?v=${world.now}`, button: { text: "Join the group", url: `https://t.me/test_bot?startapp=j_${token}` },
    });
    // The same link every time: this is asked with every letter.
    await typing(anna, "f");
    expect(world.rows("SELECT count(*) AS n FROM invites WHERE group_id IS NOT NULL")).toEqual([{ n: 1 }]);
  });

  it("puts the group used last first, and finds one by its name", async () => {
    world.wait(60);
    await anna.call("group_create", { id: "trip0001", name: "Trip to Georgia", people: [] });
    world.wait(60);
    await anna.call("group_create", { id: "office01", name: "Office", people: ["u2"] });
    const titles = async (query?: string) => (await typing(anna, query)).map(({ title }) => title);
    const APP = "Invite to Non Bank";
    expect(await titles()).toEqual(["Office", "Trip to Georgia", "Flat", APP]);
    world.wait(60);
    await anna.split("tea00001", [["u1", 200, 100], ["u2", 0, 100]], { group: "flat0001" });
    expect(await titles()).toEqual(["Flat", "Office", "Trip to Georgia", APP]);
    expect(await titles(" TRIP ")).toEqual(["Trip to Georgia"]);
    expect(await titles("hello")).toEqual(["Flat", "Office", "Trip to Georgia", APP]);
    expect((await typing(anna, "trip"))[0]!.about).toBe("Only you so far");
  });

  it("offers the app itself after the groups, and never more than Telegram takes", async () => {
    expect((await typing(anna)).at(-1)).toMatchObject({ title: "Invite to Non Bank", about: "To the app itself, not to a group", button: { text: "Join Non Bank" } });
    for (let i = 1; i < 50; i += 1) await anna.call("group_create", { id: `place${String(i).padStart(3, "0")}`, name: `Place ${i}`, people: [] });
    const all = await typing(anna);
    expect(all).toHaveLength(50);
    expect(all.filter(({ title }) => title === "Invite to Non Bank")).toHaveLength(1);
    // The one left out for it is found by its name still.
    expect((await typing(anna, "flat")).map(({ title }) => title)).toEqual(["Flat"]);
    expect(await typing(anna, "place")).toHaveLength(49);
  });

  it("invites to the app itself where there is no group, and makes nobody a user", async () => {
    // Boris is in the group and doesn't see it: it is not his to invite to.
    for (const user of [boris, vera]) {
      expect(await typing(user)).toEqual([{
        title: "Invite to Non Bank", about: "You have no groups yet. This invites to the app itself.",
        text: "Let’s split bills in Non Bank: it remembers who owes whom, in any currency.", picture: "https://site.test/app/bot/night.png",
        button: { text: "Join Non Bank", url: "https://t.me/test_bot?startapp=home" },
      }]);
    }
    expect(world.rows("SELECT id FROM users ORDER BY id")).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("speaks the language of the user's app, and of their Telegram until they have one", async () => {
    await world.user(1, "Anna", { language_code: "ru" }).call("sync");
    expect((await typing(anna))[0]).toMatchObject({ about: "3 человека", text: "Группа «Flat» в Non Bank: общие траты и кто кому должен.", button: { text: "Присоединиться к группе" } });
    expect((await typing(world.user(9, "Jan", { language_code: "de" })))[0]).toMatchObject({ title: "Zu Non Bank einladen", button: { text: "Bei Non Bank mitmachen" } });
  });

  it("is let go when Telegram no longer waits for the answer", async () => {
    world.refuse = new BotError(400, "Bad Request: query is too old and response timeout expired or query ID is invalid");
    await world.update({ inline_query: { id: "q1", from: anna.telegram, query: "" } });
    expect(world.calls.at(-1)).toBe("answerInlineQuery");
    expect(world.offered).toEqual([]);
  });

  it("is told of where the bot helps", async () => {
    await world.update({ message: { from: anna.telegram, chat: { id: 1, type: "private" }, text: "/help" } });
    expect(world.sent.at(-1)!.text).toContain("type @test_bot in any chat and pick the group");
  });
});
