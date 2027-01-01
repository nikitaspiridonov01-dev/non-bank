import { beforeEach, describe, expect, it } from "vitest";
import { catStickers } from "../../core/src/stickers/index.ts";
import { BotError, call } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
beforeEach(() => {
  world = new World();
  anna = world.user(1, "Anna");
});

const counted = () => Object.fromEntries(world.rows<{ event: string; n: number }>("SELECT event, n FROM stats").map(({ event, n }) => [event, n]));
const kept = (id: number) => world.rows<{ stickers: string | null; can_write: number }>(`SELECT stickers, can_write FROM users WHERE id = ${id}`)[0]!;
const write = (who: User, text: string) => world.update({ message: { from: who.telegram, chat: { id: who.telegram.id, type: "private" }, text } });

describe("the stickers with a user's own cat", () => {
  it("are made once, as a set of theirs at Telegram, and the app is told where it is", async () => {
    const set = await anna.call("sticker_set");
    expect(set.name).toMatch(/^cat_[a-z0-9]{12}_by_test_bot$/);
    expect(set).toEqual({ name: set.name, url: `https://t.me/addstickers/${set.name}`, made: true });
    expect(world.calls).toEqual(["createNewStickerSet"]);

    // Fourteen of them, in the colors of the cat her friends see next to her name.
    const made = world.sets.get(set.name)!;
    const own = catStickers("u1");
    expect(made.owner).toBe(1);
    expect(made.title).toBe("My cat · @test_bot");
    expect(made.stickers.map(({ file }) => file)).toEqual(own.map(({ name }) => `${name}.png`));
    expect(made.stickers.map(({ emoji }) => emoji)).toEqual(own.map(({ emoji }) => emoji));
    made.stickers.forEach(({ png }, at) => expect(Buffer.from(png).equals(Buffer.from(own[at]!.png))).toBe(true));
    expect(Buffer.from(made.stickers[0]!.png).equals(Buffer.from(catStickers("u2")[0]!.png))).toBe(false);

    expect(kept(1).stickers).toBe(set.name);
    expect(counted()).toMatchObject({ stickers: 1 });
  });

  it("are the same set for whoever asks again, and a new one once that is deleted", async () => {
    const first = await anna.call("sticker_set");
    world.calls = [];
    expect(await anna.call("sticker_set")).toEqual({ ...first, made: false });
    expect(world.calls).toEqual(["getStickerSet"]);
    expect(world.sets.size).toBe(1);
    expect(counted()).toMatchObject({ stickers: 1 });

    // Deleted in Telegram, which a set's owner can do: the next one has a name of its own.
    world.sets.delete(first.name);
    world.wait(60);
    const second = await anna.call("sticker_set");
    expect(second.made).toBe(true);
    expect(second.name).not.toBe(first.name);
    expect(kept(1).stickers).toBe(second.name);
    expect(counted()).toMatchObject({ stickers: 2 });
  });

  it("have a name that tells nothing of whose they are, and a title in their language", async () => {
    // Ids as long as Telegram's are: a single digit turns up in a random name every other time, by chance alone.
    const [vera, boris] = [world.user(70_312_845, "Vera"), world.user(905_117_263, "Boris", { language_code: "ru" })];
    const [hers, his] = [await vera.call("sticker_set"), await boris.call("sticker_set")];
    expect(hers.name).not.toBe(his.name);
    // The name of a set is read by everyone a sticker is sent to.
    for (const { name } of [hers, his]) for (const id of ["70312845", "905117263"]) expect(name).not.toContain(id);
    expect(world.sets.get(hers.name)!.owner).toBe(70_312_845);
    expect(world.sets.get(his.name)!.title).toBe("Мой котик · @test_bot");
    expect(world.sets.get(his.name)!.owner).toBe(905_117_263);
    for (const lang of ["de", "es", "fr"]) {
      const user = world.user(10 + lang.charCodeAt(0), "Eve", { language_code: lang });
      const { title } = world.sets.get((await user.call("sticker_set")).name)!;
      expect(title).toContain("@test_bot");
      expect(title.length).toBeLessThanOrEqual(64);
      expect(title).not.toBe("My cat · @test_bot");
    }
  });

  it("are not made twice at once, and not for a while after Telegram failed", async () => {
    world.refuse = new BotError(500, "createNewStickerSet: Internal Server Error");
    await expect(anna.call("sticker_set")).rejects.toThrow("Internal Server Error");
    expect(kept(1).stickers).toBeNull();
    expect(await code(anna.call("sticker_set"))).toBe("too_often: stickers");
    world.wait(21);
    expect((await anna.call("sticker_set")).made).toBe(true);
  });

  it("wait for the user to let the bot write to them, when Telegram wants that", async () => {
    for (const refusal of [
      new BotError(403, "createNewStickerSet: Forbidden: bot was blocked by the user"),
      new BotError(400, "createNewStickerSet: Bad Request: PEER_ID_INVALID"),
      new BotError(400, "createNewStickerSet: Bad Request: user not found"),
    ]) {
      world.refuse = refusal;
      expect(await code(anna.call("sticker_set"))).toBe("cant_write");
      expect(kept(1)).toEqual({ stickers: null, can_write: 0 });
      // Allowed, as the app says once Telegram has asked them, and at it again the same second.
      await anna.call("me_save", { canWrite: true });
      expect(kept(1).can_write).toBe(1);
    }
    expect((await anna.call("sticker_set")).made).toBe(true);
  });

  it("take any refusal of a bad request for that, with someone the bot may not write to yet", async () => {
    const shy = world.user(3, "Shy", { allows_write_to_pm: false });
    world.refuse = new BotError(400, "createNewStickerSet: Bad Request: something else");
    expect(await code(shy.call("sticker_set"))).toBe("cant_write");

    // With someone it may write to, the same words are a fault of ours, and are passed on as one.
    world.refuse = new BotError(400, "createNewStickerSet: Bad Request: something else");
    await expect(anna.call("sticker_set")).rejects.toThrow("something else");
    expect(kept(1).can_write).toBe(1);
  });

  it("wait when Telegram says to, and are nothing without a bot", async () => {
    world.refuse = new BotError(429, "createNewStickerSet: Too Many Requests: retry after 7", 7);
    expect(await code(anna.call("sticker_set"))).toBe("too_often");
    expect(await code(call(world.platform, anna.telegram, "sticker_set", {}))).toBe("not_found: bot");
  });

  it("are the old set while Telegram can't say whether it is there", async () => {
    const { name } = await anna.call("sticker_set");
    world.refuse = new BotError(500, "getStickerSet: Internal Server Error");
    await expect(anna.call("sticker_set")).rejects.toThrow("Internal Server Error");
    expect(kept(1).stickers).toBe(name);
    expect(world.sets.size).toBe(1);
  });
});

describe("/stickers in the bot's chat", () => {
  it("answers with one of the user's own stickers and the button that adds them all", async () => {
    await write(anna, "/stickers");
    const [name] = [...world.sets.keys()];
    expect(world.sets.get(name!)!.owner).toBe(1);
    expect(world.stickers).toEqual([{ to: 1, file: `${name}#0`, buttons: [{ text: "Add the stickers", url: `https://t.me/addstickers/${name}` }] }]);
    expect(world.sent).toEqual([]);

    // Asked again, also by a link to the bot: the same set.
    world.wait(60);
    await write(anna, "/start stickers");
    expect(world.sets.size).toBe(1);
    expect(world.stickers).toHaveLength(2);
    expect(world.stickers[1]).toEqual(world.stickers[0]);
  });

  it("speaks the user's language, and says it in words where the sticker can't be sent", async () => {
    const boris = world.user(2, "Boris", { language_code: "ru" });
    await boris.call("sync");
    const { url } = await boris.call("sticker_set");
    // Telegram has the set, and fails to tell of it.
    world.calls = [];
    const real = world.bot.call;
    world.bot.call = async (method, params) => {
      if (method === "getStickerSet" && world.calls.filter((each) => each === "getStickerSet").length >= 1) {
        world.calls.push(method);
        throw new BotError(500, "getStickerSet: Internal Server Error");
      }
      return real(method, params);
    };
    await write(boris, "/stickers");
    expect(world.stickers).toEqual([]);
    expect(world.sent).toEqual([{ to: 2, text: "Ваш котик в стикерах. Нажмите на кнопку, и набор ваш.", buttons: [{ text: "Добавить стикеры", url }] }]);
  });

  it("says so when the set can't be made, with what Telegram said, and keeps quiet when asked twice in a row", async () => {
    world.refuse = new BotError(400, "createNewStickerSet: Bad Request: STICKER_PNG_<DIMENSIONS>");
    await write(anna, "/stickers");
    expect(world.sent).toEqual([{
      to: 1, buttons: [],
      text: "Couldn’t make the stickers just now. Try again in a minute.\n\n<code>createNewStickerSet: Bad Request: STICKER_PNG_&lt;DIMENSIONS&gt;</code>",
    }]);
    expect(world.sets.size).toBe(0);

    // Telegram brings the same message again, or the user is in a hurry: the try before answers.
    world.sent = [];
    await write(anna, "/stickers");
    expect(world.sent).toEqual([]);
    expect(world.stickers).toEqual([]);

    world.wait(21);
    await write(anna, "/stickers");
    expect(world.stickers).toHaveLength(1);
  });

  it("gives Telegram's own words in the chat also when the refusal is one the app has a word for", async () => {
    // The app would ask for the permission, and wait. In the chat there is nothing to ask: the reason is told.
    world.refuse = new BotError(400, "createNewStickerSet: Bad Request: PEER_ID_INVALID");
    await write(anna, "/stickers");
    expect(world.sent).toEqual([{
      to: 1, buttons: [],
      text: "Couldn’t make the stickers just now. Try again in a minute.\n\n<code>createNewStickerSet: Bad Request: PEER_ID_INVALID</code>",
    }]);

    // The try is not held against them, and neither is a wait that Telegram asks for.
    world.sent = [];
    world.refuse = new BotError(429, "createNewStickerSet: Too Many Requests: retry after 7", 7);
    await write(anna, "/stickers");
    expect(world.sent.map(({ text }) => text)).toEqual([
      "Couldn’t make the stickers just now. Try again in a minute.\n\n<code>createNewStickerSet: Too Many Requests: retry after 7</code>",
    ]);
    // The app is told only our word for it: what Telegram said stays on the server.
    world.wait(21);
    world.refuse = new BotError(400, "createNewStickerSet: Bad Request: PEER_ID_INVALID");
    const failure = await anna.call("sticker_set").catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "cant_write", detail: "", message: "cant_write" });
  });

  it("is told about in /help, in every language", async () => {
    for (const [at, lang] of ["en", "ru", "de", "es", "fr"].entries()) {
      const user = world.user(20 + at, "Eve", { language_code: lang });
      world.sent = [];
      await write(user, "/help");
      expect(world.sent[0]!.text, lang).toContain("/stickers");
    }
  });
});
