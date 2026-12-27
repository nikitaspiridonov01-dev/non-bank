import { beforeEach, describe, expect, it } from "vitest";
import { SPOKEN, wordsFor } from "../src/words.ts";
import { type User, World } from "./world.ts";

/** Every word of a set by its path. One that is made of what it is given is made twice: of numbers, and of names and sums. */
function said(words: object, path = ""): Map<string, unknown> {
  const all = new Map<string, unknown>();
  for (const [key, value] of Object.entries(words)) {
    const at = path ? `${path}.${key}` : key;
    if (typeof value === "function") {
      all.set(`${at}(numbers)`, value(2, 3, 4, 5));
      all.set(`${at}(texts)`, value("Anna", "€5", "Boris", "Dinner"));
    } else if (typeof value === "object" && value !== null) {
      for (const [inner, text] of said(value, at)) all.set(inner, text);
    } else all.set(at, value);
  }
  return all;
}

describe("the bot's words", () => {
  it("are the same set in every language, with nothing left empty", () => {
    const english = said(wordsFor("en"));
    expect(english.size).toBeGreaterThan(80);
    expect(SPOKEN).toEqual(["en", "de", "es", "fr", "ru"]);
    for (const code of SPOKEN) {
      const words = wordsFor(code);
      const theirs = said(words);
      expect([...theirs.keys()].sort(), code).toEqual([...english.keys()].sort());
      for (const [key, text] of theirs) {
        expect(typeof text, `${code} ${key}`).toBe("string");
        expect((text as string).trim(), `${code} ${key}`).not.toBe("");
        expect(text as string, `${code} ${key}`).not.toMatch(/undefined|\[object/);
        // A name where a number belongs is no number, and says so in every language of its own.
        if (!key.endsWith("(texts)")) expect(text as string, `${code} ${key}`).not.toMatch(/NaN|не.число/);
      }
      // Money and numbers are written by something the runtime knows how to write.
      expect(Intl.NumberFormat.supportedLocalesOf([words.locale]), code).toHaveLength(1);
    }
  });

  it("are picked by the language as Telegram or the app names it, and are English for any other", () => {
    expect(wordsFor("ru")).toBe(wordsFor("ru-RU"));
    expect(wordsFor("RU")).toBe(wordsFor("ru"));
    expect(wordsFor("ru")).not.toBe(wordsFor("en"));
    for (const other of [null, undefined, "", "pl", "en-GB", "constructor", "__proto__", "r"]) expect(wordsFor(other), String(other)).toBe(wordsFor("en"));
  });

  it("count in Russian the way Russian counts", () => {
    const ru = wordsFor("ru");
    expect([1, 2, 5, 21].map((n) => ru.imported("<b>Anna</b>", n))).toEqual([
      "📥 <b>Anna</b> переносит сюда свою историю из другого приложения: 1 сплит с вашим участием теперь в вашем списке.",
      "📥 <b>Anna</b> переносит сюда свою историю из другого приложения: 2 сплита с вашим участием теперь в вашем списке.",
      "📥 <b>Anna</b> переносит сюда свою историю из другого приложения: 5 сплитов с вашим участием теперь в вашем списке.",
      "📥 <b>Anna</b> переносит сюда свою историю из другого приложения: 21 сплит с вашим участием теперь в вашем списке.",
    ]);
    expect([1, 3, 50].map((n) => ru.tip.thanks(n))).toEqual([
      "⭐ Спасибо! Получено: 1 звезда. Это помогает Non Bank оставаться бесплатным для всех.",
      "⭐ Спасибо! Получено: 3 звезды. Это помогает Non Bank оставаться бесплатным для всех.",
      "⭐ Спасибо! Получено: 50 звёзд. Это помогает Non Bank оставаться бесплатным для всех.",
    ]);
  });
});

describe("the language the bot writes in", () => {
  let world: World;
  let anna: User;
  let boris: User;
  beforeEach(async () => {
    world = new World();
    // Anna's Telegram is in English, Boris's in Russian.
    [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris", { language_code: "ru" })];
    await anna.call("sync");
  });
  async function connect(): Promise<string> {
    const person = await anna.add("Borya");
    await anna.split("first000", [["u1", 3000, 1000], [person, 0, 2000]]);
    await boris.join((await anna.call("invite_create", { split: "first000" })).token);
    return person;
  }
  const lines = async () => (await world.messages()).map((m) => `${m.to}: ${m.text} [${m.buttons.map((button) => button.text).join(" | ")}]`);
  const langOf = (id: number) => world.rows<{ lang: string }>(`SELECT lang FROM users WHERE id = ${id}`)[0]?.lang;

  it("is the reader's own: the same split is told to each of the two in theirs", async () => {
    await connect();
    expect(await lines()).toEqual(["1: 👋 <b>Boris</b> joined as Borya and now sees the splits you share. [Open | That’s not them]"]);
    await anna.split("split002", [["u1", 4500, 2250], ["u2", 0, 2250]], { title: "Taxi <3" });
    await boris.split("split003", [["u2", 0, 700], ["u1", 1000, 300]], { currency: "RSD" });
    expect(await lines()).toEqual([
      // A name is who the sentence is about, the title stands in «…», and the amount is written the Russian way.
      "2: 🍕 <b>Anna</b>: вы в сплите «Taxi &lt;3», всего 45\u00a0€.\nВы должны 22,50\u00a0€. [Открыть]",
      "1: 🍕 <b>Boris</b> added you to “Dinner”, RSD\u00a010 in total.\nYou get back RSD\u00a07. [Open]",
    ]);
  });

  it("is the one of the friend who is told that someone joined, with its buttons", async () => {
    anna.telegram.language_code = "ru";
    await anna.call("sync");
    await connect();
    expect(await lines()).toEqual([
      "1: 👋 <b>Boris</b> теперь в Non Bank: это «Borya» из ваших сплитов. Общие сплиты теперь видны вам обоим. [Открыть | Это не тот человек]",
    ]);
  });

  it("follows what the app says, and a message typed to the bot doesn't take that back", async () => {
    // Telegram in English; in the app's settings they picked Russian, and the app says so with every call.
    expect(langOf(1)).toBe("en");
    anna.telegram.language_code = "ru";
    await anna.call("sync");
    expect(langOf(1)).toBe("ru");
    // What is typed into the chat comes with Telegram's own language.
    await world.update({ message: { from: { ...anna.telegram, language_code: "en" }, chat: { id: 1, type: "private" }, text: "/help" } });
    expect(langOf(1)).toBe("ru");
    expect(world.sent.at(-1)).toMatchObject({ to: 1 });
    expect(world.sent.at(-1)!.text).toMatch(/^Откройте приложение, нажмите \+ и добавьте сплит\./);
    expect(world.sent.at(-1)!.buttons.map((button) => button.text)).toEqual(["Открыть Non Bank"]);
    // Back to "as in Telegram" in the app: it says Telegram's again.
    anna.telegram.language_code = "en";
    await anna.call("sync");
    expect(langOf(1)).toBe("en");
  });

  it("is Telegram's own for someone the app has not seen yet, and English when the bot doesn't speak it", async () => {
    await world.update({ message: { from: boris.telegram, chat: { id: 2, type: "private" }, text: "/start" } });
    expect(langOf(2)).toBe("ru");
    expect(world.sent.at(-1)!.text).toMatch(/^Привет, Boris! Non Bank делит счета с друзьями/);
    // The button of the chat itself as well: Telegram's own is the same for everyone.
    expect(world.menus.get(2)).toEqual(["Открыть", "https://site.test/app/"]);
    const piotr = world.user(3, "Piotr", { language_code: "pl" });
    await world.update({ message: { from: piotr.telegram, chat: { id: 3, type: "private" }, text: "/start" } });
    expect(langOf(3)).toBe("pl");
    expect(world.sent.at(-1)!.text).toMatch(/^Hi,? Piotr!/);
    expect(world.menus.get(3)).toEqual(["Open", "https://site.test/app/"]);
    // Nobody is asked which: someone whose Telegram says nothing is written to in English.
    const dan = world.user(4, "Dan");
    await world.update({ message: { from: dan.telegram, chat: { id: 4, type: "private" }, text: "/start" } });
    expect(langOf(4)).toBe("en");
  });

  it("says hello once, also when the button of the chat can't be set", async () => {
    // An update that fails is sent again, and hello would come with it.
    const { call } = world.bot;
    world.bot.call = async (method, params) => {
      if (method === "setChatMenuButton") throw new Error("no connection");
      return call(method, params);
    };
    await world.update({ message: { from: boris.telegram, chat: { id: 2, type: "private" }, text: "/start" } });
    expect(world.sent.filter(({ to }) => to === 2)).toHaveLength(1);
    expect(world.menus.has(2)).toBe(false);
  });

  it("answers the one who is about to pay in the language Telegram asks in", async () => {
    await world.update({ pre_checkout_query: { id: "q1", from: boris.telegram, currency: "XTR", total_amount: 150, invoice_payload: "premium" } });
    expect(world.checkouts).toEqual([{ id: "q1", ok: false, error: "Эта форма оплаты устарела. Откройте Non Bank и попробуйте ещё раз." }]);
  });
});
