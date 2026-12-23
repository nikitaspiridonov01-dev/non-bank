import { type Minor, allocate, splitEvenly } from "./money.ts";

/**
 * How the shares were worked out. The mode only says what the editor shows:
 * balances always come from the members' amounts.
 */
export type SplitMode = "equal" | "amounts" | "items";

/**
 * "expense" is a purchase; "payback" is money handed over to settle a debt
 * (one member paid, one member received).
 */
export type SplitKind = "expense" | "payback";

/** One participant, the same for whoever is looking: what they put in and what they owe. */
export interface Member {
  id: string;
  paid: Minor;
  owed: Minor;
}

/** All of a split, in hundredths of a percent. */
export const WHOLE_PERCENT = 10_000;
/** The most parts one person can have. */
export const MAX_PARTS = 99;

/**
 * How the shares of a split "by amounts" were given, when it was not as
 * amounts: a percent of the bill for each person, in hundredths, or a
 * whole number of parts. The members' amounts are what counts; this is
 * kept so that the split can be changed the way it was made, and the
 * amounts follow a new total.
 */
export interface ShareWeights {
  unit: "percent" | "parts";
  of: Record<string, number>;
}

/**
 * Whether weights are well-formed and say what the members' shares are:
 * the people with a weight, in their order among the members, get exactly
 * what `allocate` gives them, and nobody else owes anything.
 */
export function weightsFit(weights: ShareWeights, total: Minor, members: readonly Member[]): boolean {
  const { unit, of } = weights;
  const ids = Object.keys(of);
  if (ids.length === 0 || !ids.every((id) => members.some((member) => member.id === id))) return false;
  const values = Object.values(of);
  const most = unit === "percent" ? WHOLE_PERCENT : MAX_PARTS;
  if (!values.every((value) => Number.isInteger(value) && value >= 0 && value <= most)) return false;
  const sum = values.reduce((a, b) => a + b, 0);
  if (unit === "percent" ? sum !== WHOLE_PERCENT : sum === 0) return false;
  const sharing = members.filter((member) => member.id in of);
  const amounts = allocate(total, sharing.map((member) => of[member.id]!));
  return sharing.every((member, i) => member.owed === amounts[i])
    && members.every((member) => member.id in of || member.owed === 0);
}

export type LineKind = "item" | "fee" | "tip" | "discount";

/** A receipt line inside a split. Discounts are negative. */
export interface SplitLine {
  id: string;
  name: string;
  amount: Minor;
  kind: LineKind;
  /** Who had it; several people share a line equally. Charges have none. */
  assignees: readonly string[];
  quantity?: number;
}

/** Equal shares in the given order; the first ones carry the extra units. */
export function equalShares(total: Minor, ids: readonly string[]): Map<string, Minor> {
  const parts = splitEvenly(total, ids.length);
  return new Map(ids.map((id, i) => [id, parts[i] ?? 0]));
}

/** Charges are handed out kind by kind in this order, so every screen gets the same cents. */
export const CHARGE_ORDER: readonly Exclude<LineKind, "item">[] = ["fee", "tip", "discount"];

export interface ItemSlice {
  line: SplitLine;
  amount: Minor;
}

export interface ChargeCut {
  kind: Exclude<LineKind, "item">;
  /** The receipt's own name for it, or null when several different lines were added up. */
  name: string | null;
  amount: Minor;
}

export interface MemberBreakdown {
  items: ItemSlice[];
  charges: ChargeCut[];
  total: Minor;
}

/**
 * What each participant owes for a receipt, line by line. An item is shared
 * equally by the people it is assigned to; fees, tips and discounts follow
 * in proportion to what each person's items cost, so someone who had
 * nothing pays no service charge either. Unassigned items count for nobody.
 * Assignments to people outside `ids` are ignored: they left the split.
 */
export function breakdown(
  lines: readonly SplitLine[],
  ids: readonly string[],
): Map<string, MemberBreakdown> {
  const result = new Map<string, MemberBreakdown>(
    ids.map((id) => [id, { items: [], charges: [], total: 0 }]),
  );
  for (const line of lines) {
    if (line.kind !== "item") continue;
    for (const { id, amount } of claimants(line, ids)) {
      const member = result.get(id)!;
      member.items.push({ line, amount });
      member.total += amount;
    }
  }

  // Sorted, so the unit that can't be split fairly lands on the same person
  // whatever order the participants were picked in.
  const ordered = [...ids].sort(compareIds);
  const base = ordered.map((id) => result.get(id)!.total);
  if (base.reduce((a, b) => a + b, 0) <= 0) return result;

  for (const kind of CHARGE_ORDER) {
    const charges = lines.filter((line) => line.kind === kind);
    const sum = charges.reduce((acc, line) => acc + line.amount, 0);
    if (sum === 0) continue;
    const names = new Set(charges.map((line) => line.name.trim()).filter(Boolean));
    const name = names.size === 1 ? [...names][0]! : null;
    allocate(sum, base).forEach((amount, i) => {
      if (amount === 0) return;
      const member = result.get(ordered[i]!)!;
      member.charges.push({ kind, name, amount });
      member.total += amount;
    });
  }
  return result;
}

/** Each participant's total for a receipt split by items. */
export function itemShares(lines: readonly SplitLine[], ids: readonly string[]): Map<string, Minor> {
  return new Map([...breakdown(lines, ids)].map(([id, member]) => [id, member.total]));
}

/** Who shares one item and for how much, in assignment order. */
export function claimants(line: SplitLine, ids: readonly string[]): { id: string; amount: Minor }[] {
  const people = line.assignees.filter((id) => ids.includes(id));
  const parts = splitEvenly(line.amount, people.length);
  return people.map((id, i) => ({ id, amount: parts[i]! }));
}

/** Items nobody has taken yet. A split by items can't be saved with any. */
export function unassigned(lines: readonly SplitLine[], ids: readonly string[]): SplitLine[] {
  return lines.filter(
    (line) => line.kind === "item" && !line.assignees.some((id) => ids.includes(id)),
  );
}

export function linesTotal(lines: readonly SplitLine[]): Minor {
  return lines.reduce((acc, line) => acc + line.amount, 0);
}

export type SplitProblem =
  | "no_people"
  | "duplicate_person"
  | "bad_amount"
  | "paid_mismatch"
  | "owed_mismatch"
  | "bad_payback";

/**
 * What is wrong with a split, or null. Both columns have to add up to the
 * total: otherwise the difference would silently disappear from the debts.
 */
export function checkSplit(kind: SplitKind, total: Minor, members: readonly Member[]): SplitProblem | null {
  if (members.length === 0) return "no_people";
  if (new Set(members.map((m) => m.id)).size !== members.length) return "duplicate_person";
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!whole(total) || total === 0) return "bad_amount";
  if (!members.every((m) => whole(m.paid) && whole(m.owed))) return "bad_amount";
  if (members.reduce((acc, m) => acc + m.paid, 0) !== total) return "paid_mismatch";
  if (members.reduce((acc, m) => acc + m.owed, 0) !== total) return "owed_mismatch";
  if (kind === "payback") {
    const from = members.filter((m) => m.paid > 0);
    const to = members.filter((m) => m.owed > 0);
    if (members.length !== 2 || from.length !== 1 || to.length !== 1 || from[0] === to[0]) {
      return "bad_payback";
    }
  }
  return null;
}

/**
 * The members under their current ids. Someone who was added by name and
 * later joined Telegram has the old id in older splits; if both ids meet in
 * one split, their amounts are one person's.
 */
export function mergeMembers(members: readonly Member[], current: (id: string) => string): Member[] {
  const merged = new Map<string, Member>();
  for (const member of members) {
    const id = current(member.id);
    const known = merged.get(id);
    merged.set(id, { id, paid: (known?.paid ?? 0) + member.paid, owed: (known?.owed ?? 0) + member.owed });
  }
  return [...merged.values()];
}

/** Plain code-unit order: the same on every device and on the server. */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
