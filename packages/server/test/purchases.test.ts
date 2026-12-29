import { beforeEach, describe, expect, it } from "vitest";
import { hearPhone, hearShortcut } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris", { language_code: "ru" })];
  await anna.call("sync");
  await boris.call("sync");
});

type Fields = readonly (readonly [string, string])[];
const paid = (shop: string, sum: string): Fields => [["shop", shop], ["sum", sum]];
/** Gives someone an address for their phone. Returns the secret part of it. */
async function phoneOf(user: User): Promise<string> {
  const link = await user.call("pay_link", { set: "on" });
  return link!.url.slice(link!.url.lastIndexOf("/") + 1);
}
const hear = (token: string, fields: Fields) => hearPhone(world.platform, token, fields);
/** What waits for someone's app. */
const waiting = async (user: User) => (await user.call("sync")).purchases ?? [];

describe("the address a phone sends its payments to", () => {
  it("is made when it is asked for, is the same the next time, and is another one after it was taken away", async () => {
    expect(await anna.call("pay_link")).toBeNull();
    const made = await anna.call("pay_link", { set: "on" });
    expect(made).toEqual({ url: expect.stringMatching(/^https:\/\/site\.test\/pay\/[0-9A-Za-z]{22}$/), heard: null, heardAt: 0, paidAt: 0, quiet: false });
    expect(await anna.call("pay_link", { set: "on" })).toEqual(made);
    expect(await anna.call("pay_link")).toEqual(made);
    // What was taken away is of no use to anybody any more.
    expect(await anna.call("pay_link", { set: "off" })).toBeNull();
    expect(await anna.call("pay_link")).toBeNull();
    const [first, second] = [made!.url.slice(-22), await phoneOf(anna)];
    expect(second).not.toBe(first);
    expect([await hear(first, paid("Maxi", "€5.00")), await hear(second, paid("Maxi", "€5.00"))]).toEqual(["unknown", "paid"]);
    expect(await anna.call("pay_link", { set: "off" })).toBeNull();
    expect(await hear(second, paid("Maxi", "€6.00"))).toBe("unknown");
    // What had come by then is still the user's.
    expect(await waiting(anna)).toMatchObject([{ shop: "Maxi", sum: "€5.00" }]);
    expect(await code(anna.call("pay_link", { set: "maybe" }))).toBe("bad_request: set");
    expect(await code(anna.call("pay_link", { quiet: "yes" }))).toBe("bad_request: quiet");
  });

  it("belongs to one user, and each has their own", async () => {
    const [hers, his] = [await phoneOf(anna), await phoneOf(boris)];
    expect(hers).not.toBe(his);
    await hear(his, paid("Лента", "1 240,00 ₽"));
    expect(await waiting(anna)).toEqual([]);
    expect(await waiting(boris)).toMatchObject([{ shop: "Лента", sum: "1 240,00 ₽" }]);
  });

  it("says what came to it last: a run by hand, something that tells nothing, a payment", async () => {
    const token = await phoneOf(anna);
    const heard = async () => (({ heard, heardAt, paidAt }) => [heard, heardAt, paidAt])((await anna.call("pay_link"))!);
    // The automation is run once by hand, to let it use the network: there is nothing paid in it yet.
    await hear(token, paid("", ""));
    expect(await heard()).toEqual(["trial", world.now, 0]);
    world.wait(60);
    // Opened in a browser, or the two fields forgotten.
    expect(await hear(token, [])).toBe("bare");
    expect(await heard()).toEqual(["bare", world.now, 0]);
    expect(await waiting(anna)).toEqual([]);
    expect(await world.messages()).toEqual([]);
    world.wait(60);
    await hear(token, paid("Maxi", "RSD 1,240.00"));
    const at = world.now;
    expect(await heard()).toEqual(["paid", at, at]);
    // A run by hand later says so, and the last payment stays known.
    world.wait(60);
    await hear(token, paid(" ", " "));
    expect(await heard()).toEqual(["trial", world.now, at]);
  });
});

describe("the shortcut that is given along ready-made", () => {
  /** An iPhone with a copy of it: it sends what it was given last along, and keeps and opens a link when it is given one. */
  function iphone() {
    const phone = {
      kept: "", opened: 0,
      /** What the app is opened with. */
      get goesBy() { return phone.kept.replace("https://t.me/test_bot?startapp=a_", ""); },
      async run(shop = "", sum = ""): Promise<string> {
        const heard = await hearShortcut(world.platform, [["me", phone.kept], ...paid(shop, sum)]);
        if (typeof heard === "string") return heard;
        phone.kept = heard.open;
        phone.opened += 1;
        return "opens";
      },
    };
    return phone;
  }
  const join = (user: User, phone: string) => user.call("pay_link", { set: "on", phone, join: true });

  it("is given something to go by when it is run by hand, and sends payments to whoever says that the phone is theirs", async () => {
    const phone = iphone();
    world.queries = 0;
    expect(await phone.run()).toBe("opens");
    expect(phone.kept).toMatch(/^https:\/\/t\.me\/test_bot\?startapp=a_[0-9A-Za-z]{22}$/);
    // Nobody is known by it yet, and nothing was written down: anyone may ask for one.
    expect([world.queries, world.rows("SELECT * FROM phone_links")]).toEqual([0, []]);
    expect(await phone.run("Maxi", "€5.00")).toBe("unknown");
    // The app is opened with it, and asks whose it is.
    expect(await anna.call("pay_link", { set: "on", phone: phone.goesBy })).toMatchObject({ phone: "new", heard: null });
    expect(await phone.run("Maxi", "€6.00")).toBe("unknown");
    world.wait(20);
    expect(await join(anna, phone.goesBy)).toEqual({ url: expect.stringMatching(/\/pay\/[0-9A-Za-z]{22}$/), heard: "trial", heardAt: world.now, paidAt: 0, quiet: false, phone: "mine" });
    world.wait(60);
    expect(await phone.run("Maxi", "€7.00")).toBe("paid");
    expect(await waiting(anna)).toMatchObject([{ shop: "Maxi", sum: "€7.00", at: world.now }]);
    expect(await world.messages()).toMatchObject([{ to: 1, text: "💳 <b>Maxi</b>, €7.00\nIt’s with your expenses now. Paid for others too? Split it." }]);
    expect(await anna.call("pay_link")).toEqual({ url: expect.any(String), heard: "paid", heardAt: world.now, paidAt: world.now, quiet: false });
    expect(phone.opened).toBe(1);
  });

  it("goes by the same when it is run by hand again, and the app knows the phone", async () => {
    const phone = iphone();
    await phone.run();
    // Telegram wasn't opened, or nobody has said that it is theirs: something new, for what nobody knows may be anything.
    const first = phone.kept;
    await phone.run();
    expect(phone.kept).not.toBe(first);
    await join(anna, phone.goesBy);
    const own = phone.kept;
    world.wait(3600);
    expect([await phone.run(), phone.kept]).toEqual(["opens", own]);
    expect(await anna.call("pay_link", { set: "on", phone: phone.goesBy })).toMatchObject({ phone: "mine", heard: "trial", heardAt: world.now });
    expect(world.rows("SELECT user_id FROM phone_links")).toEqual([{ user_id: 1 }]);
  });

  it("belongs to whoever said so first", async () => {
    const phone = iphone();
    await phone.run();
    await join(anna, phone.goesBy);
    expect(await boris.call("pay_link", { set: "on", phone: phone.goesBy })).toMatchObject({ phone: "other", heard: null });
    expect(await join(boris, phone.goesBy)).toMatchObject({ phone: "other", heard: null });
    expect(await phone.run("Maxi", "€7.00")).toBe("paid");
    expect([(await waiting(anna)).length, (await waiting(boris)).length]).toEqual([1, 0]);
    // Nor can what somebody sends their payments to by hand be taken for a phone.
    expect(await join(boris, await phoneOf(anna))).toMatchObject({ phone: "other", heard: null });
    expect(world.rows("SELECT user_id FROM phone_links")).toEqual([{ user_id: 1 }]);
    expect(await join(anna, await phoneOf(anna))).toMatchObject({ phone: "mine" });
  });

  it("is one of several ways a user's payments may come, and each of them is one payment", async () => {
    const [old, fresh] = [iphone(), iphone()];
    for (const phone of [old, fresh]) {
      await phone.run();
      await join(anna, phone.goesBy);
    }
    const address = await phoneOf(anna);
    await old.run("Maxi", "€7.00");
    await fresh.run("Lidl", "€8.00");
    // An iPhone that was set up by hand before has both, and tells of a payment by each of them.
    await fresh.run("Bakery", "€1.20");
    expect(await hear(address, paid("Bakery", "€1.20"))).toBe("paid");
    expect((await waiting(anna)).map(({ shop }) => shop).sort()).toEqual(["Bakery", "Lidl", "Maxi"]);
    expect(await world.messages()).toHaveLength(3);
    // Turned off, all of them are; and the next run by hand begins from the beginning.
    await anna.call("pay_link", { set: "off" });
    expect([await old.run("Maxi", "€9.00"), await fresh.run("Maxi", "€9.00"), await hear(address, paid("Maxi", "€9.00"))]).toEqual(["unknown", "unknown", "unknown"]);
    const before = fresh.kept;
    await fresh.run();
    expect(fresh.kept).not.toBe(before);
    expect(await join(anna, fresh.goesBy)).toMatchObject({ phone: "mine", heard: "trial", paidAt: 0 });
    expect([await old.run("Maxi", "€9.00"), await fresh.run("Maxi", "€9.00")]).toEqual(["unknown", "paid"]);
  });

  it("is kept for ten phones of a user, and forgotten with the account", async () => {
    const phones = Array.from({ length: 11 }, iphone);
    for (const phone of phones) {
      await phone.run();
      await join(anna, phone.goesBy);
      world.wait(60);
    }
    const his = iphone();
    await his.run();
    await join(boris, his.goesBy);
    expect([await phones[0]!.run("Maxi", "€1.00"), await phones[1]!.run("Maxi", "€2.00"), await phones[10]!.run("Maxi", "€3.00")]).toEqual(["unknown", "paid", "paid"]);
    expect(world.rows("SELECT user_id, count(*) AS n FROM phone_links GROUP BY user_id")).toEqual([{ user_id: 1, n: 10 }, { user_id: 2, n: 1 }]);
    await anna.call("me_delete", { confirm: true });
    expect(world.rows("SELECT user_id FROM phone_links")).toEqual([{ user_id: 2 }]);
    expect(await phones[10]!.run("Maxi", "€4.00")).toBe("unknown");
  });

  it("is told apart from what isn't one, and nothing but what we gave is taken for what a phone goes by", async () => {
    // Put together by hand, and not finished yet: neither of the two has a place in it.
    for (const fields of [[], [["me", ""]], [["me", "https://t.me/test_bot?startapp=a_aaaaaaaaaaaaaaaaaaaaaa"]]] as Fields[]) {
      expect(await hearShortcut(world.platform, fields)).toBe("bare");
    }
    const token = await phoneOf(anna);
    // A link as another Telegram may have it, in whichever field it came.
    for (const [name, value] of [["me", `tg://resolve?domain=test_bot&startapp=a_${token}`], ["Text", ` https://t.me/test_bot/app?startapp=a_${token}\n`]] as const) {
      expect(await hearShortcut(world.platform, [[name, value], ...paid("Maxi", "€1.00")]), value).toBe("paid");
      world.wait(100);
    }
    for (const value of ["", token, `https://t.me/test_bot?startapp=b_${token}`, `https://t.me/test_bot?startapp=a_${token}x`, `https://t.me/test_bot?startapp=a_${token.slice(1)}`]) {
      expect(await hearShortcut(world.platform, [["me", value], ...paid("Maxi", "€1.00")]), value).toBe("unknown");
    }
    for (const [input, wrong] of [
      [{ set: "on", phone: "short" }, "phone"], [{ set: "on", phone: 5 }, "phone"], [{ set: "on", phone: `${token}x` }, "phone"],
      [{ set: "on", join: true }, "join"], [{ phone: token, join: true }, "join"], [{ set: "off", phone: token, join: true }, "join"], [{ set: "on", phone: token, join: 1 }, "join"],
    ] as const) expect(await code(anna.call("pay_link", input)), JSON.stringify(input)).toBe(`bad_request: ${wrong}`);
  });
});

describe("a payment the phone tells of", () => {
  it("waits for the user's app until it says that it has it", async () => {
    const token = await phoneOf(anna);
    expect(await hear(token, paid("LIDL SRBIJA KD BEOGRAD", "RSD 1,240.00"))).toBe("paid");
    const at = world.now;
    world.wait(3600);
    await hear(token, paid("Maxi", "RSD 320.50"));
    const all = await waiting(anna);
    // The first one first, the shop as it is read aloud, the sum as the phone wrote it.
    expect(all).toEqual([
      { id: expect.stringMatching(/^pay-[0-9A-Za-z]{16}$/), shop: "Lidl Srbija KD Beograd", sum: "RSD 1,240.00", at },
      { id: expect.stringMatching(/^pay-[0-9A-Za-z]{16}$/), shop: "Maxi", sum: "RSD 320.50", at: at + 3600 },
    ]);
    // Asked again, it is there again: a phone that has lost its connection has lost nothing.
    expect(await waiting(anna)).toEqual(all);
    await anna.call("pay_taken", { ids: [all[0]!.id] });
    expect(await waiting(anna)).toEqual([all[1]]);
    // Nobody takes what is somebody else's.
    await boris.call("pay_taken", { ids: [all[1]!.id] });
    expect(await waiting(anna)).toEqual([all[1]]);
    await anna.call("pay_taken", { ids: [all[1]!.id, "never-was"] });
    expect(await waiting(anna)).toEqual([]);
    expect(world.rows("SELECT * FROM purchases")).toEqual([]);
    expect(await code(anna.call("pay_taken", { ids: "all" }))).toBe("bad_request: ids");
  });

  it("comes with the look for news that brings nothing else, and costs it nothing while there is none", async () => {
    const token = await phoneOf(anna);
    const { cursor } = await anna.everything();
    world.wait(60);
    world.queries = 0;
    const nothing = await anna.look(cursor);
    expect(nothing).not.toHaveProperty("purchases");
    expect([nothing.people, nothing.groups, nothing.plans]).toEqual([null, null, null]);
    expect(world.queries).toBe(2);
    await hear(token, paid("Maxi", "€12.00"));
    world.queries = 0;
    const news = await anna.look(cursor);
    expect(news).toMatchObject({ people: null, groups: null, plans: null, splits: [], purchases: [{ shop: "Maxi", sum: "€12.00" }] });
    expect(world.queries).toBe(3);
  });

  it("is told of by the bot at once and without a sound, with one tap to who else it was for", async () => {
    const [hers, his] = [await phoneOf(anna), await phoneOf(boris)];
    await hear(hers, paid("Bar & Grill <1>", "€12.00"));
    await hear(his, paid("Лента", "1 240,00 ₽"));
    const sent = await world.messages();
    const [first, second] = [(await waiting(anna))[0]!.id, (await waiting(boris))[0]!.id];
    expect(sent).toEqual([
      {
        to: 1, quiet: true, text: "💳 <b>Bar &amp; Grill &lt;1&gt;</b>, €12.00\nIt’s with your expenses now. Paid for others too? Split it.",
        buttons: [{ text: "Split it", url: `https://t.me/test_bot?startapp=b_${first}` }, { text: "Don’t keep it", callback_data: `drop ${first}` }],
      },
      {
        to: 2, quiet: true, text: "💳 <b>Лента</b>, 1 240,00 ₽\nУже среди ваших трат. Платили и за друзей? Разделите.",
        buttons: [{ text: "Разделить", url: `https://t.me/test_bot?startapp=b_${second}` }, { text: "Не сохранять", callback_data: `drop ${second}` }],
      },
    ]);
    // What Telegram sends back from a button may take 64 bytes.
    expect(new TextEncoder().encode(`drop ${first}`).length).toBeLessThanOrEqual(64);
    expect(world.rows("SELECT event, n FROM stats WHERE event = 'purchases'")).toEqual([{ event: "purchases", n: 2 }]);
  });

  it("is told of without what the phone didn't say", async () => {
    const token = await phoneOf(anna);
    // Held for a moment by a petrol station, and nothing at all.
    for (const [shop, sum] of [["OMV", "€0.00"], ["Cinema", ""], ["", "€8.40"]] as const) {
      await hear(token, paid(shop, sum));
      world.wait(100);
    }
    expect((await world.messages()).map(({ text, buttons }) => [text, buttons[0]!.text])).toEqual([
      ["💳 <b>OMV</b>\nIt’s with your expenses now, but the phone didn’t say how much it was.", "Type the amount"],
      ["💳 <b>Cinema</b>\nIt’s with your expenses now, but the phone didn’t say how much it was.", "Type the amount"],
      ["💳 €8.40\nIt’s with your expenses now. Paid for others too? Split it.", "Split it"],
    ]);
  });

  it("is told of by nobody when the user doesn't want that, or the bot may not write", async () => {
    const token = await phoneOf(anna);
    expect((await anna.call("pay_link", { quiet: true }))!.quiet).toBe(true);
    await hear(token, paid("Maxi", "€12.00"));
    expect(await world.messages()).toEqual([]);
    expect(await waiting(anna)).toHaveLength(1);
    // It stays so, and is turned back on by the same switch.
    expect((await anna.call("pay_link", { set: "on" }))!.quiet).toBe(true);
    expect((await anna.call("pay_link", { quiet: false }))!.quiet).toBe(false);
    await anna.call("me_save", { muted: true });
    await hear(await phoneOf(anna), paid("Maxi", "€13.00"));
    expect(await world.messages()).toEqual([]);
    expect(world.rows("SELECT * FROM outbox")).toEqual([]);
    expect(await waiting(anna)).toHaveLength(2);
  });

  it("is one payment when a terminal has it told twice, and two when it was made twice", async () => {
    const token = await phoneOf(anna);
    await hear(token, paid("Maxi", "€12.00"));
    world.wait(20);
    expect(await hear(token, paid("Maxi", "€12.00"))).toBe("paid");
    expect(await waiting(anna)).toHaveLength(1);
    // Another sum, or another shop, is another payment however soon it is.
    await hear(token, paid("Maxi", "€3.00"));
    await hear(token, paid("Lidl", "€3.00"));
    expect(await waiting(anna)).toHaveLength(3);
    world.wait(120);
    await hear(token, paid("Lidl", "€3.00"));
    expect(await waiting(anna)).toHaveLength(4);
    expect(await world.messages()).toHaveLength(4);
    expect(world.rows("SELECT n FROM stats WHERE event = 'purchases'")).toEqual([{ n: 4 }]);
  });

  it("isn't kept when the user says so, before the app has it and after", async () => {
    const token = await phoneOf(anna);
    const press = (user: User, data: string) => world.update({ callback_query: { id: "1", from: user.telegram, data, message: { chat: { id: user.telegram.id }, message_id: 7 } } });
    await hear(token, paid("Maxi", "€12.00"));
    const purchase = (await waiting(anna))[0]!;
    // Someone else's button can't be pressed; whoever makes one up changes nothing.
    await press(boris, `drop ${purchase.id}`);
    expect(await waiting(anna)).toEqual([purchase]);
    await press(anna, `drop ${purchase.id}`);
    expect(await waiting(anna)).toEqual([{ id: purchase.id, shop: "", sum: "", at: purchase.at, dropped: true }]);
    await anna.call("pay_taken", { ids: [purchase.id] });
    // The app has taken it by now: the order to drop it waits for the app instead.
    await press(anna, `drop ${purchase.id}`);
    expect(await waiting(anna)).toEqual([{ id: purchase.id, shop: "", sum: "", at: world.now, dropped: true }]);
    // Nothing else of the user's can be taken away by such a button.
    await anna.call("pay_taken", { ids: [purchase.id] });
    for (const id of ["groceries001", "pay-", "pay-1", "", `pay-${"a".repeat(40)}`]) await press(anna, `drop ${id}`);
    expect(await waiting(anna)).toEqual([]);
    expect(world.calls.filter((method) => method === "answerCallbackQuery")).toHaveLength(8);
  });

  it("can't be told of without end by whoever got hold of the address", async () => {
    const token = await phoneOf(anna);
    const answers: string[] = [];
    for (let n = 0; n < 45; n += 1) answers.push(await hear(token, paid(`Shop ${n}`, `€${n + 1}.00`)));
    expect(answers.filter((answer) => answer === "paid")).toHaveLength(40);
    expect(answers.slice(40)).toEqual(Array(5).fill("often"));
    world.wait(300);
    expect([await hear(token, paid("Shop A", "€1.00")), await hear(token, paid("Shop B", "€1.00"))]).toEqual(["paid", "often"]);
    // Runs by hand are no payments, and what is much too long is cut.
    expect(await hear(token, paid("", ""))).toBe("trial");
    world.wait(600);
    await hear(token, paid("x".repeat(5000), `€${"9".repeat(5000)}`));
    const last = world.rows<{ shop: string; sum: string }>("SELECT shop, sum FROM purchases ORDER BY paid_at DESC, id LIMIT 1")[0]!;
    expect([last.shop.length <= 120, last.sum.length <= 40]).toEqual([true, true]);
  });

  it("is forgotten after three months of nobody opening the app, and with the account", async () => {
    const [hers, his] = [await phoneOf(anna), await phoneOf(boris)];
    await hear(hers, paid("Maxi", "€12.00"));
    world.wait(91 * 86_400);
    await hear(his, paid("Лента", "10 ₽"));
    expect(world.rows("SELECT user_id FROM purchases")).toEqual([{ user_id: 2 }]);
    await boris.call("me_delete", { confirm: true });
    expect([world.rows("SELECT * FROM purchases"), world.rows("SELECT user_id FROM phones")]).toEqual([[], [{ user_id: 1 }]]);
    expect(await hear(his, paid("Лента", "10 ₽"))).toBe("unknown");
  });
});
