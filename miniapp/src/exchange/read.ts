// A file the user chose to bring in, as text and as what it holds.

import { type Foreign, Unreadable, readForeign } from "@nonbank/core/exchange";

/** Years of splits come to far less: what is larger is something else. */
const MAX_BYTES = 8_000_000;

/** The text of a file. Settle Up writes two bytes a letter; everyone else writes UTF-8. */
export function textOf(bytes: ArrayBuffer): string {
  const [a = 0, b = 0, c = 0] = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  const wide = (a === 0xff && b === 0xfe) || (a !== 0 && b === 0 && c !== 0) ? "utf-16le" : a === 0xfe && b === 0xff ? "utf-16be" : null;
  return new TextDecoder(wide ?? "utf-8").decode(bytes);
}

/** What came of reading a file: what it holds, or why there is nothing to show (a line of exchange/words.ts). */
export type Read = { foreign: Foreign } | { trouble: "unknown" | "spliitTable" | "columns" | "nothing" };

export function readFile(bytes: ArrayBuffer): Read {
  if (bytes.byteLength > MAX_BYTES) return { trouble: "unknown" };
  try {
    const foreign = readForeign(textOf(bytes));
    if (!foreign) return { trouble: "unknown" };
    // Rows that need mending are something to show as well: what is wrong with them is said there.
    const { entries, own = [], issues = [] } = foreign;
    return entries.length + own.length + issues.length > 0 ? { foreign } : { trouble: "nothing" };
  } catch (error) {
    // Whatever a reader trips over is a file it can't read.
    return { trouble: !(error instanceof Unreadable) ? "unknown" : error.what === "columns" ? "columns" : "spliitTable" };
  }
}
