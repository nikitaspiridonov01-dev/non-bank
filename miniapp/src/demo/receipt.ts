import type { SplitLine } from "@nonbank/core";

/** The dinner of the story, and what "Try a sample receipt" reads. */
export const RECEIPT = {
  store: "Trattoria Gatto",
  currency: "EUR",
  lines: [
    { name: "Margherita", amount: 900 },
    { name: "Diavola", amount: 1150 },
    { name: "Quattro formaggi", amount: 1250 },
    { name: "Caesar salad", amount: 850 },
    { name: "Aperol spritz", amount: 1500, quantity: 2 },
    { name: "Lemonade", amount: 450 },
    { name: "Tiramisu", amount: 1200, quantity: 2 },
    { name: "Sparkling water", amount: 350 },
    { name: "Service 10%", amount: 765, kind: "fee" as const },
  ],
};

export function receiptLines(): SplitLine[] {
  return RECEIPT.lines.map((line, i) => ({ kind: "item", assignees: [], ...line, id: `r${i}` }));
}
