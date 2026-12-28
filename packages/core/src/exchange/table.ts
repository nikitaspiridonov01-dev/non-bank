// Tables as text: what other apps write their expenses out as. Commas,
// semicolons or tabs between the cells, quotes around a cell that needs
// them, any of the three ways to end a line.

const SEPARATORS = [",", ";", "\t"] as const;

/**
 * The rows of a table. What stands between the cells is found in its first
 * line: whichever of the three is there most often outside quotes. An empty
 * line is a row of one empty cell, for the files that keep several tables
 * apart by one.
 */
export function readTable(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, "");
  const separator = separatorOf(body);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const char = body[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (body[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      // A space before the quotes is not a part of the cell either: a program leaves none, and an AI may.
      quoted = true;
      cell = "";
    } else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && body[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows;
}

function separatorOf(text: string): string {
  const counts = SEPARATORS.map(() => 0);
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) {
      // A line with nothing between cells is a note above the table, or an empty one: the next says more.
      if (counts.some((count) => count > 0)) break;
    } else if (!quoted) {
      const at = SEPARATORS.indexOf(char as (typeof SEPARATORS)[number]);
      if (at >= 0) counts[at] = counts[at]! + 1;
    }
  }
  return SEPARATORS[counts.indexOf(Math.max(...counts))]!;
}

/** A row with nothing in it: what stands between two tables of one file. */
export const isBlank = (row: readonly string[]): boolean => row.every((cell) => cell.trim() === "");

/** A cell as commas need it: in quotes, with its own quotes doubled, only where it has a comma, a quote or a line break. */
export function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * A number as files write it: "12.50", "1,234.56", "12,5". Null for a cell
 * that has none. The last comma or point is the decimal one when another
 * kind of separator stands before it, or when it is the only one and not
 * three digits follow it.
 */
export function number(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0']/g, "");
  if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  const body = cleaned.replace(/^[+-]/, "");
  const last = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
  let whole = body;
  let fraction = "";
  if (last >= 0) {
    const marks = body.replace(/\d/g, "");
    const mixed = marks.includes(".") && marks.includes(",");
    const tail = body.slice(last + 1);
    // "1,234" is a thousand and "1.234" a number with three places: a point is what programs write a fraction with.
    if (mixed || (marks.length === 1 && (body[last] === "." || tail.length !== 3))) {
      whole = body.slice(0, last);
      fraction = tail;
    }
  }
  const value = Number(`${whole.replace(/[.,]/g, "") || "0"}.${fraction || "0"}`);
  return Number.isFinite(value) ? (negative ? -value : value) : null;
}
