import { type Bot, BotError } from "./bot.ts";
import { type Context, type Platform, countEvent } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, integer } from "./input.ts";
import { type Words, wordsFor } from "./words.ts";

// Donations in Telegram Stars.
//
// Non Bank sells nothing: a donation has nothing in return, and changes
// nothing in the app. Inside a Mini App Telegram takes payments for anything
// digital in its Stars only, a tip to the makers among them
// (core.telegram.org/bots/payments-stars), so Stars it is. The app asks for a
// link to Telegram's own payment form (tipLink) and opens it; Telegram asks
// the bot once more before it takes the Stars (answerCheckout) and tells it
// when it has (keepTip). Telegram's terms want every bot that is paid to
// answer /paysupport: this one says what a donation is and where to write to.
// Whoever runs the bot can give Stars back by hand, with Telegram's own name
// of the payment, which is why that is kept.

/** What an invoice of ours carries, and what comes back with its payment. */
const PAYLOAD = "tip";
const STARS = "XTR";
/** More than this at once is a slip of the finger sooner than a thank-you. */
export const MAX_TIP = 2500;
const SUPPORT = "https://non-bank.app/support";

/** What Telegram asks before it takes the Stars. */
export interface Checkout { id: string; currency: string; total_amount: number; invoice_payload: string }
/** What Telegram tells once it has them. */
export interface Payment { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string }

/** The link to Telegram's payment form for a tip of that many Stars. */
export async function tipLink(ctx: Context, input: Input): Promise<{ link: string }> {
  const stars = integer(input, "stars", 1, MAX_TIP);
  if (!ctx.telegram) throw new ApiError("not_found", "bot");
  // A form is cheap to make, and nobody needs many: a few in a row, then one in twenty seconds.
  if (!(await ctx.paced(`tip/${ctx.user.id}`, 20, 6))) throw new ApiError("too_often");
  const w = wordsFor(ctx.lang).tip;
  let link: unknown;
  try {
    link = await ctx.telegram.call("createInvoiceLink", {
      title: w.title,
      description: w.description,
      payload: PAYLOAD,
      // Empty for Stars: there is no payment provider between Telegram and the bot.
      provider_token: "",
      currency: STARS,
      prices: [{ label: w.label, amount: stars }],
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
export async function answerCheckout(bot: Bot, query: Checkout, w: Words = wordsFor(null)): Promise<void> {
  const ours = query.invoice_payload === PAYLOAD && query.currency === STARS && query.total_amount >= 1 && query.total_amount <= MAX_TIP;
  await bot.call("answerPreCheckoutQuery", {
    pre_checkout_query_id: query.id, ok: ours,
    ...(ours ? {} : { error_message: w.tip.outdated }),
  });
}

/** The Stars have come: kept once, however many times Telegram tells it, and thanked for. */
export async function keepTip({ db, now }: Platform, bot: Bot, user: number, payment: Payment, w: Words = wordsFor(null)): Promise<void> {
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
    text: w.tip.thanks(payment.total_amount),
  }).catch((error: unknown) => {
    // The Stars are kept and the app has said its thanks; a chat the bot may not write to is no reason to fail.
    if (!(error instanceof BotError)) throw error;
  });
}

/** What the bot says to /paysupport. */
export const paySupport = (w: Words): string => w.tip.support(SUPPORT);
