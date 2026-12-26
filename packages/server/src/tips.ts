import { type Bot, BotError } from "./bot.ts";
import { type Context, type Platform, countEvent } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, integer } from "./input.ts";

// Thanks in Telegram Stars.
//
// Non Bank sells nothing: a tip unlocks nothing and changes nothing in the
// app. Inside a Mini App Telegram takes payments for anything digital in its
// Stars only, a tip to the makers among them
// (core.telegram.org/bots/payments-stars), so Stars it is. The app asks for a
// link to Telegram's own payment form (tipLink) and opens it; Telegram asks
// the bot once more before it takes the Stars (answerCheckout) and tells it
// when it has (keepTip). What was sent can be had back for the asking
// (refund): Telegram's terms want every bot that is paid to answer
// /paysupport, and this one answers it by itself.

/** What an invoice of ours carries, and what comes back with its payment. */
const PAYLOAD = "tip";
const STARS = "XTR";
/** More than this at once is a slip of the finger sooner than a thank-you. */
export const MAX_TIP = 2500;
/**
 * Telegram holds Stars for up to three weeks before a bot can do anything
 * else with them: for that long they are certainly there to give back.
 */
export const REFUND_DAYS = 21;
const SUPPORT = "https://non-bank.app/support";

/** What Telegram asks before it takes the Stars. */
export interface Checkout { id: string; currency: string; total_amount: number; invoice_payload: string }
/** What Telegram tells once it has them. */
export interface Payment { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string }

const count = (stars: number) => (stars === 1 ? "1 Star" : `${stars} Stars`);

/** The link to Telegram's payment form for a tip of that many Stars. */
export async function tipLink(ctx: Context, input: Input): Promise<{ link: string }> {
  const stars = integer(input, "stars", 1, MAX_TIP);
  if (!ctx.telegram) throw new ApiError("not_found", "bot");
  // A form is cheap to make, and nobody needs many: a few in a row, then one in twenty seconds.
  if (!(await ctx.paced(`tip/${ctx.user.id}`, 20, 6))) throw new ApiError("too_often");
  let link: unknown;
  try {
    link = await ctx.telegram.call("createInvoiceLink", {
      title: "Support Non Bank",
      description: "A thank-you to the people who make Non Bank. It unlocks nothing: the app stays free for everyone.",
      payload: PAYLOAD,
      // Empty for Stars: there is no payment provider between Telegram and the bot.
      provider_token: "",
      currency: STARS,
      prices: [{ label: "Thank you", amount: stars }],
    });
  } catch (error) {
    if (error instanceof BotError && error.retryAfter !== null) throw new ApiError("too_often");
    throw error;
  }
  if (typeof link !== "string" || !link.startsWith("https://t.me/")) throw new Error("createInvoiceLink: not a link");
  return { link };
}

/**
 * Telegram asks once more before it takes the Stars, and waits ten seconds
 * for the answer: yes to a tip of ours, no to anything else. Nothing here
 * asks the database.
 */
export async function answerCheckout(bot: Bot, query: Checkout): Promise<void> {
  const ours = query.invoice_payload === PAYLOAD && query.currency === STARS && query.total_amount >= 1 && query.total_amount <= MAX_TIP;
  await bot.call("answerPreCheckoutQuery", {
    pre_checkout_query_id: query.id, ok: ours,
    ...(ours ? {} : { error_message: "This payment form is out of date. Open Non Bank and try once more." }),
  });
}

/** The Stars have come: kept once, however many times Telegram tells it, and thanked for. */
export async function keepTip({ db, now }: Platform, bot: Bot, user: number, payment: Payment): Promise<void> {
  if (payment.invoice_payload !== PAYLOAD || payment.currency !== STARS) return;
  const ms = now();
  const kept = await db.run(
    "INSERT INTO tips (charge, user_id, stars, paid_at) VALUES (:charge, :user, :stars, :now) ON CONFLICT (charge) DO NOTHING",
    { charge: payment.telegram_payment_charge_id, user, stars: payment.total_amount, now: Math.floor(ms / 1000) },
  );
  if (kept === 0) return;
  await db.batch([countEvent(ms, "tips"), countEvent(ms, "tips_stars", payment.total_amount)]);
  await bot.call("sendMessage", {
    chat_id: user,
    text: `⭐ Thank you! ${count(payment.total_amount)} received: it helps keep Non Bank free for everyone.\n\nSent by mistake? /paysupport`,
  }).catch((error: unknown) => {
    // The Stars are kept and the app has said its thanks; a chat the bot may not write to is no reason to fail.
    if (!(error instanceof BotError)) throw error;
  });
}

/** What the bot says to /paysupport. */
export const PAY_SUPPORT =
  `Stars sent to Non Bank are a thank-you: they unlock nothing, and you can have them back. Send /refund, and I’ll return ` +
  `the latest ones you sent in the last ${REFUND_DAYS} days.\n\nAnything else about a payment: ${SUPPORT}`;

/** Gives back the latest Stars someone sent, and says what came of it. */
export async function refund({ db, now }: Platform, bot: Bot, user: number): Promise<string> {
  const ms = now();
  const at = Math.floor(ms / 1000);
  const tip = await db.get<{ charge: string; stars: number }>(
    "SELECT charge, stars FROM tips WHERE user_id = :user AND refunded_at IS NULL AND paid_at > :since ORDER BY paid_at DESC, charge LIMIT 1",
    { user, since: at - REFUND_DAYS * 86_400 },
  );
  if (!tip) return `Nothing to return: no Stars from you in the last ${REFUND_DAYS} days.`;
  // Taken first: the same command sent twice in a row returns two tips or one, never one of them twice.
  const taken = await db.run("UPDATE tips SET refunded_at = :at WHERE charge = :charge AND refunded_at IS NULL", { at, charge: tip.charge });
  if (taken === 0) return "One moment: I’m already returning them.";
  try {
    await bot.call("refundStarPayment", { user_id: user, telegram_payment_charge_id: tip.charge });
  } catch (error) {
    if (!(error instanceof BotError)) throw error;
    // Telegram has them still: the next try finds the tip where it was.
    await db.run("UPDATE tips SET refunded_at = NULL WHERE charge = :charge", { charge: tip.charge });
    return `I couldn’t return them just now. Try again in a while, or write to us: ${SUPPORT}`;
  }
  await db.batch([countEvent(ms, "tips_returned")]);
  return `Done: ${count(tip.stars)} ${tip.stars === 1 ? "is" : "are"} on the way back to you.`;
}
