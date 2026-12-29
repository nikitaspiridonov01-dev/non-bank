// Purchases that are paid for with the phone and add themselves: fetched once
// there is one, or once somebody wants to set it up (lib/pay.ts).

import { createElement } from "react";
import { Bought } from "./Bought.tsx";
import { PayScreen } from "./Pay.tsx";

export { Arrivals } from "./Arrivals.tsx";

/** How they come in, with the `phone` that has just asked to be connected, if one has; or the one of them, `bought`, that the bot wrote about: to be split, or to `look` at. */
export function Screen({ bought, look = false, phone = "" }: { bought?: string | undefined; look?: boolean | undefined; phone?: string | undefined }) {
  if (bought !== undefined) return createElement(Bought, { id: bought, look });
  // A link that has lost a part of itself on the way is a link to the page alone.
  return createElement(PayScreen, { phone: /^[0-9A-Za-z]{22}$/.test(phone) ? phone : null });
}
