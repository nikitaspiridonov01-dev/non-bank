// Purchases that are paid for with the phone and add themselves: fetched once
// there is one, or once somebody wants to set it up (lib/pay.ts).

import { createElement } from "react";
import { Bought } from "./Bought.tsx";
import { PayScreen } from "./Pay.tsx";

export { Arrivals } from "./Arrivals.tsx";

/** How they come in; or the one of them, `bought`, that the bot wrote about. */
export function Screen({ bought }: { bought?: string | undefined }) {
  return bought === undefined ? createElement(PayScreen) : createElement(Bought, { id: bought });
}
