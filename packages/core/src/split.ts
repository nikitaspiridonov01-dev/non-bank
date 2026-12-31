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
 * A stretch of time shares can be counted in: rent for a month of which
 * one of the flat was away for two weeks, a house for a week that someone
 * joined on the fourth day. Each person has so many of them, and pays in
 * proportion: these are parts under another name, and with more room.
 */
export type TimeUnit = "days" | "weeks" | "months";
export const TIME_UNITS: readonly TimeUnit[] = ["days", "weeks", "months"];
/** The longest one person can be counted for, in any of them. */
export const MAX_TIME = 999;

export function isTimeUnit(unit: unknown): unit is TimeUnit {
  return TIME_UNITS.includes(unit as TimeUnit);
}

/** What a line of a receipt can be shared by, when that is not equally. */
export type LineUnit = "percent" | "parts";
export const LINE_UNITS: readonly LineUnit[] = ["percent", "parts"];

/**
 * How the shares of a split "by amounts" were given, when it was not as
 * amounts: a percent of the bill for each person, in hundredths, a whole
 * number of parts, or a whole number of days, weeks or months. The
 * members' amounts are what counts; this is kept so that the split can be
 * changed the way it was made, and the amounts follow a new total.
 */
export interface ShareWeights<Unit extends string = LineUnit | TimeUnit> {
  unit: Unit;
  of: Record<string, number>;
}

/** The most one person's weight can be. */
export function mostOf(unit: LineUnit | TimeUnit): number {
  return unit === "percent" ? WHOLE_PERCENT : unit === "parts" ? MAX_PARTS : MAX_TIME;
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
  const most = mostOf(unit);
  if (!values.every((value) => Number.isInteger(value) && value >= 0 && value <= most)) return false;
  const sum = values.reduce((a, b) => a + b, 0);
  if (unit === "percent" ? sum !== WHOLE_PERCENT : sum === 0) return false;
  const sharing = members.filter((member) => member.id in of);
  const amounts = allocate(total, sharing.map((member) => of[member.id]!));
  return sharing.every((member, i) => member.owed === amounts[i])
    && members.every((member) => member.id in of || member.owed === 0);
}

/**
 * What a line of a receipt is. An item was bought. The rest is added to the
 * items or taken off them: a fee is what the place charges for its service,
 * a tip what is left on top, a discount what is taken off, and a markup
 * what paying itself cost: a card's fee, a bank's rate. No receipt prints
 * that last one, so it is only ever added by hand.
 */
export type LineKind = "item" | "fee" | "tip" | "discount" | "markup";

/**
 * How an item came to be whose it is, when a hand didn't say so from the
 * start: "auto" was handed out by the app from what such items were before
 * (see receipt/habits.ts) and left as it was, "fixed" was handed out that
 * way and then changed by a person. The next receipts learn from both: the
 * second says the app was wrong, which weighs more than anything else.
 */
export type LineBy = "auto" | "fixed";
export const LINE_BYS: readonly LineBy[] = ["auto", "fixed"];

/** A receipt line inside a split. Discounts are negative. */
export interface SplitLine {
  id: string;
  name: string;
  amount: Minor;
  kind: LineKind;
  /**
   * For a fee, a tip, a discount or a markup that was given as a percent of
   * the receipt and not as an amount: hundredths of a percent, 1250 for
   * 12.5%. The amount is that part of what stands on the bill before the
   * line (`percentBase`) and is worked out again when the receipt changes
   * (`settled`). The amount is still what counts: a percent it doesn't
   * follow is forgotten (`withHonestPercents`).
   */
  percent?: number;
  /**
   * Who shares it: equally, unless `weights` says otherwise. An item is
   * theirs. A fee, a tip or a discount with nobody named follows the items,
   * in proportion to what each person had; with people named it is shared
   * between them, whatever they had.
   */
  assignees: readonly string[];
  /** How it is shared when that is not equally: a weight for everyone in `assignees`. */
  weights?: ShareWeights<LineUnit>;
  quantity?: number;
  /** Only where the app handed the item out itself, see `LineBy`. */
  by?: LineBy;
}

/** Equal shares in the given order; the first ones carry the extra units. */
export function equalShares(total: Minor, ids: readonly string[]): Map<string, Minor> {
  const parts = splitEvenly(total, ids.length);
  return new Map(ids.map((id, i) => [id, parts[i] ?? 0]));
}

/** Charges are handed out kind by kind in this order, so every screen gets the same cents. */
export const CHARGE_ORDER: readonly Exclude<LineKind, "item">[] = ["fee", "tip", "discount", "markup"];

/**
 * The order a bill is added up in: what was had, what was taken off it,
 * what the place adds for its service, what is left on top, and last what
 * paying all of that cost. A percent is of everything that stands before
 * its line in this order: a tip of ten percent counts the service in, a
 * discount doesn't count the tip, and a card's two percent are taken of the
 * whole of it. Lines of one kind stand side by side: neither is a percent
 * of the other.
 */
const BILL_ORDER: readonly LineKind[] = ["item", "discount", "fee", "tip", "markup"];

/** As much of a line as its price is made of: a line of a split, or one of a receipt kept with an expense of one's own. */
type Priced = Pick<SplitLine, "kind" | "amount" | "percent">;

/** What a line of this kind would be a percent of on this receipt. Never less than nothing. */
export function percentBase(lines: readonly Priced[], kind: LineKind): Minor {
  const at = BILL_ORDER.indexOf(kind);
  return Math.max(0, lines.reduce((sum, line) => (BILL_ORDER.indexOf(line.kind) < at ? sum + line.amount : sum), 0));
}

/** What a percent, in hundredths, of `base` comes to as the amount of a line: taken off when it is a discount. */
export function percentAmount(base: Minor, percent: number, kind: LineKind): Minor {
  const amount = Math.round((base * percent) / WHOLE_PERCENT);
  // Not "-0": that is another number to `Object.is`, and to a test.
  return kind === "discount" && amount !== 0 ? -amount : amount;
}

/**
 * The percent, in hundredths, that says an amount of `base`: the roundest
 * one that comes to exactly that amount, and where none does, the nearest.
 * €8.42 of €84.15 is ten percent, not 10.01: ten percent of it is €8.415,
 * which is paid as €8.42. Never more than a hundred percent.
 */
export function percentFor(amount: Minor, base: Minor): number {
  if (base <= 0 || amount <= 0) return 0;
  const exact = (amount * WHOLE_PERCENT) / base;
  for (const step of [100, 50, 10, 5, 1]) {
    const percent = Math.round(exact / step) * step;
    if (percent > 0 && percent <= WHOLE_PERCENT && Math.round((base * percent) / WHOLE_PERCENT) === amount) return percent;
  }
  return Math.min(WHOLE_PERCENT, Math.round(exact));
}

/** Whether this can be the percent of a line of that kind: a whole number of hundredths, above nothing and up to a hundred percent. */
export function isLinePercent(percent: unknown, kind: LineKind): percent is number {
  return kind !== "item" && typeof percent === "number" && Number.isInteger(percent) && percent > 0 && percent <= WHOLE_PERCENT;
}

/**
 * The receipt with every percent worked out again, in the order of a bill,
 * so that a percent counts in the ones that stand before it. For whenever a
 * line is added, changed or taken away.
 */
export function settled<Line extends Priced>(lines: readonly Line[]): Line[] {
  const result = [...lines];
  for (const kind of BILL_ORDER) {
    if (kind === "item") continue;
    const base = percentBase(result, kind);
    result.forEach((line, i) => {
      if (line.kind !== kind || line.percent === undefined) return;
      const amount = percentAmount(base, line.percent, kind);
      if (amount !== line.amount) result[i] = { ...line, amount };
    });
  }
  return result;
}

/**
 * The lines with a percent only where the amount is what it comes to.
 * Amounts are what a split is counted by. A percent that says something
 * else, left by an app that doesn't know percents or made up by one that
 * means harm, is forgotten rather than obeyed: obeying it would change what
 * people owe the next time the split is opened.
 */
export function withHonestPercents<Line extends Priced>(lines: readonly Line[]): Line[] {
  return lines.map((line) => {
    if (line.percent === undefined) return line;
    if (isLinePercent(line.percent, line.kind) && percentAmount(percentBase(lines, line.kind), line.percent, line.kind) === line.amount) return line;
    const { percent: _, ...plain } = line;
    return plain as Line;
  });
}

export interface ItemSlice {
  line: SplitLine;
  amount: Minor;
}

export interface ChargeCut {
  kind: Exclude<LineKind, "item">;
  /** The receipt's own name for it, or null when several different lines were added up. */
  name: string | null;
  amount: Minor;
  /** The line, when it is shared between the people named for it rather than following the items. */
  line?: SplitLine;
  /** The percent of the bill it was given as, in hundredths, when it was: of lines added up, when each of them was. */
  percent?: number;
}

export interface MemberBreakdown {
  items: ItemSlice[];
  charges: ChargeCut[];
  total: Minor;
}

/**
 * What each participant owes for a receipt, line by line. An item is shared
 * by the people it is assigned to: equally, or by its weights. Fees, tips
 * and discounts follow in proportion to what each person's items cost, so
 * someone who had nothing pays no service charge either; one that names
 * people is shared between them instead, like an item. Unassigned items
 * count for nobody. Assignments to people outside `ids` are ignored: they
 * left the split.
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
  const any = base.reduce((a, b) => a + b, 0) > 0;

  for (const kind of CHARGE_ORDER) {
    const charges = lines.filter((line) => line.kind === kind);
    const named = charges.filter((line) => line.assignees.some((id) => ids.includes(id)));
    const following = charges.filter((line) => !named.includes(line));
    const sum = following.reduce((acc, line) => acc + line.amount, 0);
    if (sum !== 0 && any) {
      const names = new Set(following.map((line) => line.name.trim()).filter(Boolean));
      const name = names.size === 1 ? [...names][0]! : null;
      // Lines of one kind are percents of the same amount: together they are the sum of their percents.
      const percent = following.every((line) => line.percent !== undefined) ? following.reduce((acc, line) => acc + line.percent!, 0) : undefined;
      allocate(sum, base).forEach((amount, i) => {
        if (amount === 0) return;
        const member = result.get(ordered[i]!)!;
        member.charges.push({ kind, name, amount, ...(percent === undefined ? {} : { percent }) });
        member.total += amount;
      });
    }
    for (const line of named) {
      for (const { id, amount } of claimants(line, ids)) {
        if (amount === 0) continue;
        const member = result.get(id)!;
        member.charges.push({ kind, name: line.name.trim() || null, amount, line, ...(line.percent === undefined ? {} : { percent: line.percent }) });
        member.total += amount;
      }
    }
  }
  return result;
}

/** Each participant's total for a receipt split by items. */
export function itemShares(lines: readonly SplitLine[], ids: readonly string[]): Map<string, Minor> {
  return new Map([...breakdown(lines, ids)].map(([id, member]) => [id, member.total]));
}

/**
 * The weights a line is shared by between `people`, one for each of them,
 * or null when it is shared equally: there are none, there is nobody to
 * share with, or they don't say something for everyone.
 */
function unevenly(line: Pick<SplitLine, "weights">, people: readonly string[]): number[] | null {
  const of = line.weights?.of;
  if (!of || people.length < 2) return null;
  const weights = people.map((id) => of[id] ?? 0);
  return weights.every((weight) => Number.isInteger(weight) && weight > 0) ? weights : null;
}

/** Who shares one line and for how much, in assignment order. */
export function claimants(line: SplitLine, ids: readonly string[]): { id: string; amount: Minor }[] {
  const people = line.assignees.filter((id) => ids.includes(id));
  // A weight is one person's: whoever is named twice still has one.
  const once = [...new Set(people)];
  const weights = unevenly(line, once);
  if (weights) {
    const parts = allocate(line.amount, weights);
    return once.map((id, i) => ({ id, amount: parts[i]! }));
  }
  const parts = splitEvenly(line.amount, people.length);
  return people.map((id, i) => ({ id, amount: parts[i]! }));
}

/**
 * One person's part of a line: `weight` of the `whole` of its sharing. One
 * of three when three share it equally, two of three by parts, 3000 of
 * 10000 by percent, and what their items cost of what everyone's did for a
 * charge that follows the items.
 */
export interface LinePart {
  id: string;
  amount: Minor;
  weight: number;
}

export interface LineSharing {
  /** "equal": the same for each. "items": in proportion to what each had. Otherwise the unit the weights were given in. */
  unit: "equal" | "items" | LineUnit;
  /** In the order of `ids`. */
  parts: LinePart[];
  whole: number;
}

/**
 * How a line is shared, to be shown: who has a part of it, how large, and
 * what it comes to. `lines` is the whole receipt, which a charge that
 * follows the items is handed out by. Several such charges of one kind are
 * handed out as one sum in `breakdown`: of two, a part shown here can be a
 * unit off what its person ends up with.
 */
export function sharing(line: SplitLine, ids: readonly string[], lines: readonly SplitLine[] = []): LineSharing {
  const named = claimants(line, ids);
  const inOrder = (parts: LinePart[]) => ids.flatMap((id) => parts.filter((part) => part.id === id));
  if (named.length > 0) {
    const of = unevenly(line, [...new Set(named.map(({ id }) => id))]) ? line.weights!.of : null;
    const parts = new Map<string, LinePart>();
    for (const { id, amount } of named) {
      const known = parts.get(id);
      parts.set(id, { id, amount: (known?.amount ?? 0) + amount, weight: of ? of[id]! : (known?.weight ?? 0) + 1 });
    }
    const all = inOrder([...parts.values()]);
    return { unit: of ? line.weights!.unit : "equal", parts: all, whole: all.reduce((sum, part) => sum + part.weight, 0) };
  }
  if (line.kind === "item") return { unit: "equal", parts: [], whole: 0 };
  const ordered = [...ids].sort(compareIds);
  const items = lines.filter((one) => one.kind === "item");
  const base = ordered.map((id) => items.reduce((sum, item) => sum + claimants(item, ids).reduce((mine, part) => mine + (part.id === id ? part.amount : 0), 0), 0));
  const whole = base.reduce((a, b) => a + b, 0);
  if (whole <= 0) return { unit: "items", parts: [], whole: 0 };
  const cuts = allocate(line.amount, base);
  return { unit: "items", whole, parts: inOrder(ordered.map((id, i) => ({ id, amount: cuts[i]!, weight: base[i]! })).filter((part) => part.weight > 0)) };
}

/**
 * A line as it is kept: with weights only where they say something. They go
 * when they aren't whole numbers above zero for everyone who shares the
 * line, when fewer than two people do, and when they are all the same,
 * which is sharing equally. So do the weights of people who don't share it.
 */
export function tidyLine(line: SplitLine): SplitLine {
  const { weights, ...rest } = line;
  if (!weights) return line;
  // Time is how a whole bill is shared, not one line of it.
  if (!LINE_UNITS.includes(weights.unit)) return rest;
  const people = [...new Set(line.assignees)];
  const values = unevenly(line, people);
  const most = mostOf(weights.unit);
  if (!values || values.some((value) => value > most) || values.every((value) => value === values[0])) return rest;
  return { ...rest, assignees: people, weights: { unit: weights.unit, of: Object.fromEntries(people.map((id, i) => [id, values[i]!])) } };
}

/** A line shared as another one is: by the same people, in the same proportions. Nobody named is a line that is nobody's. */
export function sharedLike(line: SplitLine, other: Pick<SplitLine, "assignees" | "weights">): SplitLine {
  const { weights: _, ...plain } = line;
  return { ...plain, assignees: other.assignees, ...(other.weights ? { weights: other.weights } : {}) };
}

/**
 * A line with its people under the ids they have now. Two ids that have
 * become one person have their weights together.
 */
export function renamed(line: SplitLine, current: (id: string) => string): SplitLine {
  const assignees = line.assignees.map(current);
  if (!line.weights) return { ...line, assignees };
  const of: Record<string, number> = {};
  for (const [id, weight] of Object.entries(line.weights.of)) of[current(id)] = (of[current(id)] ?? 0) + weight;
  return tidyLine({ ...line, assignees, weights: { unit: line.weights.unit, of } });
}

/**
 * A line without whoever is not among `ids`. Those who stay keep their
 * proportions: parts as they are, percents made a hundred again.
 */
export function keepPeople(line: SplitLine, ids: readonly string[]): SplitLine {
  const assignees = line.assignees.filter((id) => ids.includes(id));
  if (assignees.length === line.assignees.length) return line;
  const people = [...new Set(assignees)];
  const values = unevenly(line, people);
  if (!line.weights || !values) return tidyLine({ ...line, assignees });
  const kept = line.weights.unit === "percent" ? allocate(WHOLE_PERCENT, values) : values;
  return tidyLine({ ...line, assignees, weights: { unit: line.weights.unit, of: Object.fromEntries(people.map((id, i) => [id, kept[i]!])) } });
}

/**
 * A line with one person more, or one fewer. By parts, whoever joins has
 * one part. Percents were typed for the people they name: when someone
 * joins, the line is shared equally again.
 */
export function assign(line: SplitLine, person: string, on: boolean): SplitLine {
  if (!on) return keepPeople(line, line.assignees.filter((id) => id !== person));
  if (line.assignees.includes(person)) return line;
  const assignees = [...line.assignees, person];
  if (line.weights?.unit !== "parts") return sharedLike(line, { assignees });
  return tidyLine({ ...line, assignees, weights: { unit: "parts", of: { ...line.weights.of, [person]: 1 } } });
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

/**
 * Everyone's share of a receipt that is split by its items, adding up to
 * `total`. A discount bigger than what someone had leaves cents that
 * belong to nobody: then the total is divided in the proportion of what
 * everyone had.
 */
export function sharesByItems(lines: readonly SplitLine[], ids: readonly string[], total: Minor): Map<string, Minor> {
  const shares = itemShares(lines, ids);
  if ([...shares.values()].reduce((a, b) => a + b, 0) === total) return shares;
  const parts = allocate(total, [...shares.values()]);
  return new Map([...shares.keys()].map((id, i) => [id, parts[i]!]));
}

/**
 * A split by the items of its receipt that waits for its people to say what
 * they had, each on their own phone. `todo`: who hasn't said yet. Until all
 * of them have, and every item is somebody's, nobody owes anybody: each
 * member's share is what they paid themselves (`unsettled`). So the split is
 * a sound one all the while, and everything that counts money counts none
 * between its people. Once all is said it is what it would have been had
 * one person handed the receipt out (`settledBy`).
 */
export interface Waiting {
  todo: readonly string[];
}

/** The members of a split that waits: what each of them paid is their own for now. */
export function unsettled(members: readonly Member[]): Member[] {
  return members.map((member) => ({ ...member, owed: member.paid }));
}

/**
 * A receipt after one person has said which of its items they had: they
 * share those, and none of the others. Whoever else has an item keeps it,
 * and a fee, a tip or a discount is not for one person to take: it follows
 * the items, or is shared as it was.
 */
export function claimed(lines: readonly SplitLine[], person: string, items: ReadonlySet<string>): SplitLine[] {
  return lines.map((line) => (line.kind === "item" ? assign(line, person, items.has(line.id)) : line));
}

/**
 * What a split that waited comes to once everything is said: its members
 * with their shares by the items. Null while an item is nobody's, or while
 * the shares are no sound split (they don't come to the total, or one of
 * them is less than nothing): then it goes on waiting, for a hand to put it
 * right.
 */
export function settledBy(lines: readonly SplitLine[], members: readonly Member[], total: Minor): Member[] | null {
  const ids = members.map((member) => member.id);
  if (!lines.some((line) => line.kind === "item") || unassigned(lines, ids).length > 0) return null;
  const shares = sharesByItems(lines, ids, total);
  const next = members.map((member) => ({ ...member, owed: shares.get(member.id) ?? 0 }));
  return checkSplit("expense", total, next) === null ? next : null;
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
