import { beforeEach, describe, expect, it } from "vitest";
import { BotError } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
beforeEach(async () => {
  world = new World();
  anna = world.user(1, "Anna");
  await anna.call("sync");
});

const chat = (user: User) => ({ from: user.telegram, chat: { id: user.telegram.id, type: "private" } });
const write = (user: User, text: string) => world.update({ message: { ...chat(user), text } });
/** Telegram tells the bot that Stars have been paid. */
const pays = (user: User, stars: number, charge: string, more: Record<string, unknown> = {}) => world.update({
  message: { ...chat(user), successful_payment: { currency: "XTR", total_amount: stars, invoice_payload: "tip", telegram_payment_charge_id: charge, ...more } },
});
/** Telegram asks the bot before it takes them. */
const asks = (user: User, stars: number, more: Record<string, unknown> = {}) => world.update({
  pre_checkout_query: { id: "q1", from: user.telegram, currency: "XTR", total_amount: stars, invoice_payload: "tip", ...more },
});
const tips = () => world.rows<{ charge: string; user_id: number; stars: number; refunded: number }>(
  "SELECT charge, user_id, stars, refunded_at IS NOT NULL AS refunded FROM tips ORDER BY paid_at, charge");
const counted = () => Object.fromEntries(world.rows<{ event: string; n: number }>("SELECT event, n FROM stats WHERE event LIKE 'tips%'").map(({ event, n }) => [event, n]));

describe("a tip in Telegram Stars", () => {
  it("is a payment form of Telegram's own, in Stars, for the sum that was picked", async () => {
    expect(await anna.call("tip_link", { stars: 150 })).toEqual({ link: "https://t.me/$form1" });
    // No payment provider in between, one price, and nothing about the user in what the form carries.
    expect(world.invoices).toEqual([{ title: "Support Non Bank", payload: "tip", currency: "XTR", token: "", stars: 150 }]);
    expect(tips()).toEqual([]);
  });

  it("is whole Stars, from one to what is still a thank-you and not a slip", async () => {
    for (const stars of [0, -50, 1.5, "50", 2501, null, undefined]) expect(await code(anna.call("tip_link", { stars }))).toBe("bad_request: stars");
    expect(world.invoices).toEqual([]);
    await anna.call("tip_link", { stars: 1 });
    await anna.call("tip_link", { stars: 2500 });
    expect(world.invoices.map(({ stars }) => stars)).toEqual([1, 2500]);
  });

  it("gets no more forms than anybody needs", async () => {
    for (let i = 0; i < 6; i += 1) await anna.call("tip_link", { stars: 50 });
    expect(await code(anna.call("tip_link", { stars: 50 }))).toBe("too_often");
    world.wait(20);
    await anna.call("tip_link", { stars: 50 });
    expect(world.invoices).toHaveLength(7);
    // Someone else is not held up by it.
    await world.user(2, "Boris").call("tip_link", { stars: 50 });
  });

  it("waits when Telegram says so", async () => {
    world.refuse = new BotError(429, "Too Many Requests: retry after 5", 5);
    expect(await code(anna.call("tip_link", { stars: 50 }))).toBe("too_often");
  });
});

describe("before Telegram takes the Stars", () => {
  it("the bot says yes to a tip of ours without asking the database", async () => {
    const before = world.queries;
    await asks(anna, 150);
    expect(world.checkouts).toEqual([{ id: "q1", ok: true }]);
    expect(world.queries).toBe(before);
  });

  it("and no to anything else, with words for the one who pays", async () => {
    await asks(anna, 150, { invoice_payload: "premium" });
    await asks(anna, 150, { currency: "USD" });
    await asks(anna, 100_000);
    expect(world.checkouts.map(({ ok }) => ok)).toEqual([false, false, false]);
    expect(world.checkouts[0]!.error).toBe("This payment form is out of date. Open Non Bank and try once more.");
  });
});

describe("Stars that came", () => {
  it("are kept once and thanked for, however many times Telegram tells of them", async () => {
    await pays(anna, 150, "charge-1");
    expect(tips()).toEqual([{ charge: "charge-1", user_id: 1, stars: 150, refunded: 0 }]);
    expect(world.sent).toEqual([{ to: 1, text: "⭐ Thank you! 150 Stars received: it helps keep Non Bank free for everyone.\n\nSent by mistake? /paysupport", buttons: [] }]);
    expect(counted()).toEqual({ tips: 1, tips_stars: 150 });
    await pays(anna, 150, "charge-1");
    expect([tips().length, world.sent.length, counted()]).toEqual([1, 1, { tips: 1, tips_stars: 150 }]);
    // Another payment of the same person is another tip. One Star is not "1 Stars".
    await pays(anna, 1, "charge-2");
    expect(world.sent[1]!.text.startsWith("⭐ Thank you! 1 Star received:")).toBe(true);
    expect(counted()).toEqual({ tips: 2, tips_stars: 151 });
  });

  it("are kept also from someone the bot has not met, and where it may not write", async () => {
    const shy = world.user(7, "Shy", { allows_write_to_pm: undefined });
    world.refuse = new BotError(403, "Forbidden: bot was blocked by the user");
    await pays(shy, 50, "charge-9");
    expect(tips()).toEqual([{ charge: "charge-9", user_id: 7, stars: 50, refunded: 0 }]);
    expect(world.sent).toEqual([]);
  });

  it("are not ours to keep when they were paid for something else", async () => {
    await pays(anna, 150, "charge-1", { invoice_payload: "premium" });
    await pays(anna, 150, "charge-2", { currency: "USD" });
    expect([tips(), world.sent, counted()]).toEqual([[], [], {}]);
  });

  it("go with the account", async () => {
    await pays(anna, 150, "charge-1");
    await pays(world.user(2, "Boris"), 50, "charge-2");
    await anna.call("me_delete", { confirm: true });
    expect(tips().map(({ charge }) => charge)).toEqual(["charge-2"]);
  });
});

describe("Stars back", () => {
  it("is what /paysupport tells how to get", async () => {
    await write(anna, "/paysupport");
    expect(world.sent).toEqual([{
      to: 1, buttons: [],
      text: "Stars sent to Non Bank are a thank-you: they unlock nothing, and you can have them back. Send /refund, and I’ll return your last payment, if it’s from the last 21 days.\n\n"
        + "Anything else about a payment: https://non-bank.app/support",
    }]);
  });

  it("is one word to the bot: the latest tip first, each of them once", async () => {
    await pays(anna, 50, "charge-1");
    world.wait(60);
    await pays(anna, 150, "charge-2");
    await pays(world.user(2, "Boris"), 500, "charge-3");
    world.sent = [];

    await write(anna, "/refund");
    expect(world.refunds).toEqual([{ user: 1, charge: "charge-2" }]);
    expect(world.sent[0]).toEqual({ to: 1, text: "Done: 150 Stars are on the way back to you.", buttons: [] });
    await write(anna, "/refund@test_bot");
    expect(world.refunds[1]).toEqual({ user: 1, charge: "charge-1" });
    await write(anna, "/refund");
    expect(world.sent[2]!.text).toBe("Nothing to return: no Stars from you in the last 21 days.");
    expect(world.refunds).toHaveLength(2);
    // Boris's are Boris's.
    expect(tips()).toEqual([
      { charge: "charge-1", user_id: 1, stars: 50, refunded: 1 }, { charge: "charge-2", user_id: 1, stars: 150, refunded: 1 },
      { charge: "charge-3", user_id: 2, stars: 500, refunded: 0 },
    ]);
    expect(counted()).toEqual({ tips: 3, tips_stars: 700, tips_returned: 2 });
  });

  it("says one Star as one", async () => {
    await pays(anna, 1, "charge-1");
    world.sent = [];
    await write(anna, "/refund");
    expect(world.sent[0]!.text).toBe("Done: 1 Star is on the way back to you.");
  });

  it("is for as long as Telegram keeps them with the bot for certain", async () => {
    await pays(anna, 50, "charge-1");
    world.wait(21 * 86_400 - 60);
    world.sent = [];
    await pays(anna, 150, "charge-2");
    world.wait(120);
    world.sent = [];
    // The first is three weeks old by now: only the second can go back.
    await write(anna, "/refund");
    await write(anna, "/refund");
    expect(world.refunds).toEqual([{ user: 1, charge: "charge-2" }]);
    expect(world.sent.map(({ text }) => text)).toEqual(["Done: 150 Stars are on the way back to you.", "Nothing to return: no Stars from you in the last 21 days."]);
  });

  it("can be asked for again when Telegram refuses", async () => {
    await pays(anna, 50, "charge-1");
    world.sent = [];
    world.refuse = new BotError(400, "Bad Request: CHARGE_NOT_FOUND");
    await write(anna, "/refund");
    expect(world.sent[0]!.text).toBe("I couldn’t return them just now. Try again in a while, or write to us: https://non-bank.app/support");
    expect([tips()[0]!.refunded, world.refunds, counted().tips_returned]).toEqual([0, [], undefined]);
    await write(anna, "/refund");
    expect([tips()[0]!.refunded, world.refunds]).toEqual([1, [{ user: 1, charge: "charge-1" }]]);
  });
});
