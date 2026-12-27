// Where to pay someone, as the app handles the text of it and decides when
// to speak of it (people/Details.tsx).

/** As the server has it (packages/server/src/account.ts): what is longer, or has more lines, it refuses. */
export const MAX_DETAILS = 300;
const MAX_LINES = 8;

/**
 * What a user wrote about where to pay them, as the server will keep it:
 * its lines trimmed, no more than one empty line in a row, and what comes
 * after the last line there is room for joined to that line.
 */
export function cleanDetails(text: string): string {
  const lines = text.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .split("\n").map((line) => line.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim().split("\n");
  const kept = [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).filter(Boolean).join(" ")];
  return kept.join("\n").slice(0, MAX_DETAILS).trim();
}

/** The first line of a text of several, for where there is room for one. */
export const firstLine = (text: string): string => text.split("\n").find((line) => line.trim())?.trim() ?? "";

/**
 * What the card of a split has to say to the one who looks at it about
 * where to pay them. "tip": they haven't said, and are asked to, unless
 * they put the hint away or the card has something more pressing to say
 * in its place (`quiet`). "ask": they have, and a friend made this split
 * after they last looked at what they said: is it still right? Nothing on
 * what was only paid back, and nothing while it isn't known what the
 * server has (`details` is null on a device that hasn't heard from it).
 */
export function payWord(
  split: { kind: string; createdBy: string; createdAt: number },
  me: { id: string; details: string | null; detailsAt: number },
  hinting: boolean,
  quiet = false,
): "tip" | "ask" | null {
  if (split.kind === "payback" || me.details === null) return null;
  if (me.details === "") return hinting && !quiet ? "tip" : null;
  return split.createdBy !== me.id && split.createdAt > me.detailsAt ? "ask" : null;
}
