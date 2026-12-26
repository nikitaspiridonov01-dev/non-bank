// Paying a friend with the wallet that is part of Telegram.
//
// That wallet ("Money", in Telegram's settings) holds one coin, Gram, and has
// a link that opens its form for sending with the receiver and the sum
// filled in: docs.ton.org/onboarding/wallet-apps/deep-links. The user looks
// it over and confirms it there. Nothing comes back from that form, so the
// app cannot know whether the money was sent: the two people do.

import { type Minor, minorDigits } from "@nonbank/core";

/** The coin Telegram's wallet sends. */
export const GRAM = "GRAM";

/** The link to Telegram's form for sending `amount` of Gram to the user called `username` there, without the @. */
export function gramLink(username: string, amount: Minor): string {
  const unit = 10 ** minorDigits(GRAM);
  // "4.5", not "4.50": a decimal with a point and digits is all the form takes.
  const rest = String(amount % unit).padStart(minorDigits(GRAM), "0").replace(/0+$/, "");
  return `https://t.me/sendgrams?to=${encodeURIComponent(`@${username}`)}&amount=${Math.floor(amount / unit)}${rest && `.${rest}`}`;
}
