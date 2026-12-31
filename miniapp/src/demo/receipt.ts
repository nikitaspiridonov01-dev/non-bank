import { type SplitLine, localDay } from "@nonbank/core";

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

/**
 * What a friend read and left to everyone to tick their own (the stage's
 * "a friend asks to tick"). `had`: who of the other two has it already,
 * the one who read it and the third of them. What is nobody's yet is for
 * the one who is asked, and the soup and the tea are for all three.
 */
export const ASKED = {
  store: "Sushi Neko",
  currency: "EUR",
  lines: [
    { name: "Salmon nigiri", amount: 780, quantity: 2, had: "third" },
    { name: "California roll", amount: 890, had: "" },
    { name: "Spicy tuna roll", amount: 950, had: "reader" },
    { name: "Miso soup", amount: 1080, quantity: 3, had: "both" },
    { name: "Edamame", amount: 420, had: "both" },
    { name: "Green tea", amount: 900, quantity: 3, had: "both" },
    { name: "Mochi", amount: 540, quantity: 2, had: "" },
  ],
} as const;

/** Its lines as the one who read it saves them: with their own ticks and the third person's, and nothing of the one who is asked. */
export function askedLines(reader: string, third: string): SplitLine[] {
  const whose = { reader: [reader], third: [third], both: [reader, third], "": [] };
  return ASKED.lines.map(({ had, ...line }, i) => ({ kind: "item", ...line, assignees: whose[had], id: `a${i}` }));
}

/** What a receipt says that was printed on the evening before: it was added to the app the day after, and the two dates are not the same. */
export const evening = (unix: number): string => `${localDay(unix - 86_400)}T20:47`;

export function receiptLines(): SplitLine[] {
  return RECEIPT.lines.map((line, i) => ({ kind: "item", assignees: [], ...line, id: `r${i}` }));
}
