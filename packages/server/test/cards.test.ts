import { beforeEach, describe, expect, it, vi } from "vitest";
import { type DebtsCard, type GroupCard, type SplitCard, debtsCard, groupCard, splitCard } from "../../core/src/card/index.ts";
import { DEFAULT_CATEGORIES, GENERAL } from "../../core/src/index.ts";
import { BotError, debtsPicture, groupPicture, sharedSplitPicture, splitPicture } from "../src/index.ts";
import { SPOKEN, wordsFor } from "../src/words.ts";
import { type User, World, code } from "./world.ts";

// What is on a picture can't be read off it: these see what it is made of. That it is drawn is checked where it is
// (packages/core/test/card.test.ts), and where it is served (backend/test/miniapp.test.ts).
vi.mock("../../core/src/card/index.ts", () => ({
  splitCard: vi.fn(() => new Uint8Array([1])), debtsCard: vi.fn(() => new Uint8Array([2])), groupCard: vi.fn(() => new Uint8Array([3])),
}));
const drawnSplit = (): SplitCard => vi.mocked(splitCard).mock.lastCall![0];
const drawnDebts = (): DebtsCard => vi.mocked(debtsCard).mock.lastCall![0];
const drawnGroup = (): GroupCard => vi.mocked(groupCard).mock.lastCall![0];

let world: World;
let anna: User;
let boris: User;
/** Anna's friend without Telegram. */
let borya: string;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna", { zone: "Europe/Belgrade" }), world.user(2, "Boris", { language_code: "ru" })];
  await anna.call("sync");
  borya = await anna.add("Borya");
});
const link = async (split: string) => (await anna.call("invite_create", { split })).token;

describe("the picture of a split", () => {
  it("has what the split is, and everyone in it as the one who sent the link calls them", async () => {
    // Half an hour past midnight in Belgrade, and by UTC still the day before.
    const date = Date.UTC(2026, 11, 20, 23, 30) / 1000;
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]], { date });
    expect(await splitPicture(world.platform, await link("split001"))).toEqual(new Uint8Array([1]));
    expect(drawnSplit()).toEqual({
      title: "Dinner", emoji: "🍕", kind: { title: "Food", hue: 30 }, day: "21 December", total: 3000, currency: "EUR", locale: "en",
      people: [{ id: "u1", name: "Anna", paid: 3000, owed: 1000 }, { id: borya, name: "Borya", paid: 0, owed: 2000 }],
      words: { paid: "paid", untitled: "Split" },
    });
    const token = await link("split001");
    world.queries = 0;
    await splitPicture(world.platform, token);
    expect(world.queries).toBe(2);
    // Boris is still Borya to her, and one person under both of his names.
    await boris.join(token, "Borya");
    await splitPicture(world.platform, token);
    expect(drawnSplit().people).toEqual([{ id: "u1", name: "Anna", paid: 3000, owed: 1000 }, { id: "u2", name: "Borya", paid: 0, owed: 2000 }]);
  });

  it("is in the language and by the clock of whoever sent the link", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]], { date: Date.UTC(2025, 11, 31, 23, 30) / 1000 });
    const token = await link("split001");
    // By UTC it was the year before.
    await splitPicture(world.platform, token);
    expect(drawnSplit().day).toBe("1 January");
    await world.user(1, "Anna", { zone: "UTC" }).call("sync");
    await splitPicture(world.platform, token);
    expect(drawnSplit().day).toBe("31 December 2025");
    await world.user(1, "Anna", { language_code: "ru", zone: "Asia/Tbilisi" }).call("sync");
    await splitPicture(world.platform, token);
    expect(drawnSplit()).toMatchObject({ day: "1 января", locale: "ru", kind: { title: "Еда" }, words: { paid: "внесено", untitled: "Сплит" } });
  });

  it("has no day while nobody knows where the one who sent it is, and takes no made up place for one", async () => {
    await boris.call("sync");
    await boris.split("split002", [["u2", 3000, 1000], [await boris.add("Ana"), 0, 2000]]);
    const { token } = await boris.call("invite_create", { split: "split002" });
    const day = async () => { await splitPicture(world.platform, token); return drawnSplit().day; };
    expect(await day()).toBe("");
    for (const zone of ["", "Mars/Olympus", "Europe/Belgrade; DROP", "x".repeat(100)]) await world.user(2, "Boris", { language_code: "ru", zone }).call("sync");
    expect(await day()).toBe("");
    await world.user(2, "Boris", { language_code: "ru", zone: "Europe/Moscow" }).call("sync");
    expect(await day()).toBe("22 декабря");
    // An app that doesn't say it, and a message to the bot, take nothing back.
    await boris.call("sync");
    await world.update({ message: { message_id: 1, from: boris.telegram, chat: { id: 2, type: "private" }, text: "/start" } });
    expect(await day()).toBe("22 декабря");
  });

  it("says of what kind it is by the app's own kinds only: a name of the user's is not for everyone", async () => {
    const token = async (id: string, category: string) => { await anna.split(id, [["u1", 3000, 1000], [borya, 0, 2000]], { category }); return link(id); };
    const kindOf = async (category: string, id: string) => { await splitPicture(world.platform, await token(id, category)); return drawnSplit().kind; };
    expect(await kindOf(GENERAL, "split003")).toBeNull();
    expect(await kindOf("x1a2b3c", "split004")).toBeNull();
    expect(await kindOf("groceries", "split005")).toEqual({ title: "Groceries", hue: 12 });
  });

  it("knows what the kinds are called in every language", () => {
    const ids = DEFAULT_CATEGORIES.map(({ id }) => id).filter((id) => id !== GENERAL);
    for (const lang of SPOKEN) expect(Object.keys(wordsFor(lang).card.kinds), lang).toEqual(ids);
  });

  it("is there for a link that works, and for no other", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
    const token = await link("split001");
    expect(await code(splitPicture(world.platform, "short"))).toBe("invite_expired");
    expect(await code(splitPicture(world.platform, "nosuchtoken0000000000"))).toBe("invite_expired");
    await anna.call("split_delete", { id: "split001", base: 1 });
    expect(await code(splitPicture(world.platform, token))).toBe("invite_expired");
  });
});

describe("the picture of what stands between two people", () => {
  it("has both of them and every sum with its way", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
    await anna.split("split002", [["u1", 0, 500], [borya, 500, 0]], { currency: "CHF" });
    const { token } = await anna.call("debts_link", { person: borya });
    expect(await debtsPicture(world.platform, token)).toEqual(new Uint8Array([2]));
    expect(drawnDebts()).toMatchObject({
      person: { id: borya, name: "Borya" }, owner: { id: "u1", name: "Anna" }, locale: "en", words: { even: "All square" },
      sums: [{ currency: "EUR", amount: 2000 }, { currency: "CHF", amount: -500 }],
    });
    // Any of those splits has its own, by the same link.
    expect(await sharedSplitPicture(world.platform, token, "split002")).toEqual(new Uint8Array([1]));
    expect(drawnSplit()).toMatchObject({ currency: "CHF", total: 500, day: "22 December" });
    expect(await code(sharedSplitPicture(world.platform, token, "nosuchsplit"))).toBe("invite_expired");
  });

  it("is gone once the friend is on Telegram: the page of the link says only that then", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
    const { token } = await anna.call("debts_link", { person: borya });
    await boris.join(token);
    expect(await code(debtsPicture(world.platform, token))).toBe("invite_expired");
    expect(await code(sharedSplitPicture(world.platform, token, "split001"))).toBe("invite_expired");
  });
});

describe("the picture of a group", () => {
  it("has its people as the one who sent the link calls them: first themselves, then those who see it, then the names", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
    await boris.join(await link("split001"), "Borya");
    const [dan, vera] = [await anna.add("Dan"), world.user(3, "Vera")];
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [dan, "u2"] });
    const { token } = await anna.call("group_invite", { id: "flat0001" });
    expect(await groupPicture(world.platform, token)).toEqual(new Uint8Array([3]));
    expect(drawnGroup()).toEqual({ name: "Flat", people: [{ id: "u1", name: "Anna" }, { id: "u2", name: "Borya" }, { id: dan, name: "Dan" }], words: { untitled: "Group" } });
    await vera.call("group_join", { token, person: null });
    world.queries = 0;
    await groupPicture(world.platform, token);
    expect(world.queries).toBe(2);
    expect(drawnGroup().people.map(({ name }) => name)).toEqual(["Anna", "Vera", "Borya", "Dan"]);
    // By Boris's link it is Boris's: his own name is the one he has, and Dan is what Anna calls him.
    await boris.call("group_join", { token });
    await groupPicture(world.platform, (await boris.call("group_invite", { id: "flat0001" })).token);
    expect(drawnGroup()).toEqual({
      name: "Flat", people: [{ id: "u2", name: "Boris" }, { id: "u1", name: "Anna" }, { id: "u3", name: "Vera" }, { id: dan, name: "Dan" }], words: { untitled: "Группа" },
    });
  });

  it("is there for a link to a group that works, and for no other", async () => {
    await anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]);
    await anna.call("group_create", { id: "flat0001", name: "Flat", people: [borya] });
    const { token } = await anna.call("group_invite", { id: "flat0001" });
    expect(await code(groupPicture(world.platform, "short"))).toBe("invite_expired");
    expect(await code(groupPicture(world.platform, await link("split001")))).toBe("invite_expired");
    expect(await code(splitPicture(world.platform, token))).toBe("invite_expired");
    await anna.call("group_leave", { id: "flat0001" });
    expect(await code(groupPicture(world.platform, token))).toBe("invite_expired");
  });
});

describe("a split on its way to a chat", () => {
  beforeEach(() => anna.split("split001", [["u1", 3000, 1000], [borya, 0, 2000]]));

  it("is a message with the picture over it and a button that opens the app there", async () => {
    const shared = await anna.call("split_share", { split: "split001" });
    const token = await link("split001");
    expect(shared).toEqual({ token, url: `https://t.me/test_bot?startapp=i_${token}`, web: `https://site.test/s/${token}`, message: "ready1" });
    expect(world.prepared).toEqual([{
      id: "ready1", to: 1, text: "“Dinner” is split in Non Bank. Open it to see your share.", picture: `https://site.test/s/${token}/card.png?v=${world.now}`,
      button: { text: "Open", url: shared.url },
    }]);
  });

  it("leads to everything shared with a friend when it is for one", async () => {
    const shared = await anna.call("split_share", { split: "split001", person: borya });
    expect(shared).toMatchObject({ web: `https://site.test/d/${shared.token}`, message: "ready1" });
    expect(world.prepared).toMatchObject([{ text: "Everything we’ve split in Non Bank, and how we stand.", picture: `${shared.web}/card.png?v=${world.now}`, button: { url: shared.url } }]);
    // To a name that somebody else gave them there is no such link: it is the split's then.
    const other = await boris.add("Vera");
    expect((await anna.call("split_share", { split: "split001", person: other })).web).toBe(`https://site.test/s/${await link("split001")}`);
  });

  it("is in the language of the one who sends it, with a word for a split that has no title", async () => {
    await boris.call("sync");
    await boris.split("split002", [["u2", 3000, 1000], [await boris.add("Ana"), 0, 2000]], { title: "" });
    await boris.call("split_share", { split: "split002" });
    expect(world.prepared).toMatchObject([{ to: 2, text: "Сплит «Сплит» в Non Bank. Откройте, чтобы увидеть свою долю.", button: { text: "Открыть" } }]);
  });

  it("is only the link where Telegram doesn't take the message, and for what was paid back", async () => {
    world.refuse = new BotError(400, "savePreparedInlineMessage: Bad Request");
    const { message, ...only } = await anna.call("split_share", { split: "split001" });
    expect(message).toBeNull();
    expect(await anna.call("split_share", { split: "split001" })).toEqual({ ...only, message: "ready1" });
    await anna.split("payback01", [[borya, 2000, 0], ["u1", 0, 2000]], { kind: "payback", title: "", emoji: "💸", category: "payback" });
    expect((await anna.call("split_share", { split: "payback01" })).message).toBeNull();
    expect(world.prepared).toHaveLength(1);
  });

  it("goes on as only the link when somebody asks for messages without an end", async () => {
    const some = async (times: number) => { let ready = 0; for (let i = 0; i < times; i++) if ((await anna.call("split_share", { split: "split001" })).message) ready += 1; return ready; };
    expect(await some(40)).toBe(30);
    world.ms += 60_000;
    expect(await some(40)).toBe(6);
  });

  it("is nobody's who isn't in the split", async () => {
    expect(await code(boris.call("split_share", { split: "split001" }))).toBe("not_found: split");
    expect(await code(anna.call("split_share", { split: "?" }))).toBe("bad_request: split");
    expect(await code(anna.call("split_share", { split: "split001", person: "?" }))).toBe("bad_request: person");
  });
});
