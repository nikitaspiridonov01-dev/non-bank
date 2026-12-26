// A line of a receipt and the people who share it, in words.

import { type LineSharing, type SplitLine, WHOLE_PERCENT, sharing } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import { list, percent } from "./format.ts";

/**
 * The percent of the receipt a tip, a fee, a discount or a markup was given
 * as, to stand after its name: "10%". Nothing when it was given as an
 * amount, and nothing when its name says the same already.
 */
export function percentNote(line: { name?: string | null; percent?: number | undefined }): string | null {
  if (line.percent === undefined) return null;
  const text = percent(line.percent / WHOLE_PERCENT, true);
  return (line.name ?? "").includes(text) ? null : text;
}

/**
 * The way a line was shared, as one of the ways there are words for. Shares
 * of the same size are equal ones whatever they were counted in; two of
 * three cakes for one and the third for another are parts.
 */
export function lineWay(shared: LineSharing): "equal" | "parts" | "percent" | "items" {
  if (shared.unit === "items") return "items";
  if (shared.parts.every((part) => part.weight === shared.parts[0]!.weight)) return "equal";
  return shared.unit === "percent" ? "percent" : "parts";
}

/**
 * One part of a line as it is said next to its person, under the way the
 * line was shared: "2 parts", "30%". Nothing where the parts are equal:
 * the way has said it all. What follows the items is a percent too, rounded
 * for the eye.
 */
export function partText(shared: LineSharing, weight: number): string {
  const way = lineWay(shared);
  if (way === "equal") return "";
  if (way === "parts") return t.flow.parts.count(weight);
  return percent(shared.whole > 0 ? weight / shared.whole : 0, way === "percent");
}

/**
 * One person's part of a line, for their own list of what they had: why the
 * line is there for less than it cost. "shared by 4", "2 of 3 parts",
 * "30%". Null when the line is all theirs, or not theirs at all.
 */
export function partOf(line: SplitLine, id: string, ids: readonly string[]): string | null {
  const shared = sharing(line, ids);
  const mine = shared.parts.find((part) => part.id === id);
  if (!mine || shared.parts.length < 2) return null;
  const way = lineWay(shared);
  return way === "equal" ? t.split.line.sharedBy(shared.parts.length) : way === "parts" ? t.split.line.part(mine.weight, shared.whole) : partText(shared, mine.weight);
}

/** How a line is shared, in one line: "Mila and Boris, equally", "You 2, Mila 1", "You 30%, Mila 70%". */
export function howShared(line: SplitLine, ids: readonly string[], lines: readonly SplitLine[], name: (id: string) => string): string {
  const shared = sharing(line, ids, lines);
  if (shared.unit === "items") return t.split.line.byItems;
  const [first, ...more] = shared.parts;
  if (!first) return t.split.line.nobody;
  if (shared.unit === "equal") {
    if (more.length === 0) return t.split.line.only(name(first.id));
    return shared.parts.length === ids.length && ids.length > 2 ? t.split.line.everyone : t.split.line.equally(list(shared.parts.map((part) => name(part.id))));
  }
  return shared.parts.map((part) => `${name(part.id)} ${shared.unit === "percent" ? partText(shared, part.weight) : part.weight}`).join(", ");
}
