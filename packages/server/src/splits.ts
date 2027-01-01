import {
  type LineBy, type LineKind, type LineUnit, type Member, type ShareWeights, type SplitKind, type SplitLine, type SplitMode, type TimeUnit, type Waiting, LINE_BYS, LINE_UNITS, TIME_UNITS,
  checkSplit, claimed, isBought, isCurrency, isLinePercent, mergeMembers, renamed, settledBy, tidyLine, unsettled, weightsFit, withHonestPercents,
} from "../../core/src/index.ts";
import { type PastReceipt, corrected } from "../../core/src/receipt/habits.ts";
import { type Platform, Context } from "./context.ts";
import { type Statement, pick } from "./db.ts";
import { ApiError } from "./errors.ts";
import { groupNew, readGroup, regroup } from "./groups.ts";
import { ID, type Input, PERSON, bad, integer, list, matching, object, oneOf, text } from "./input.ts";
import { resolvePeople } from "./people.ts";
import { type MadeBy, madeBy } from "./plans.ts";

const MAX_MEMBERS = 50;
const MAX_LINES = 200;
/** As many receipts as the app learns from at once: the latest ones, which say most about what is bought now. */
const PAST_RECEIPTS = 80;
const YEAR = 366 * 86_400;
/** Quick edits one after another become one message. */
const EDIT_DELAY = 40;

export interface SplitData {
  kind: SplitKind;
  mode: SplitMode;
  title: string;
  emoji: string;
  category: string;
  note: string;
  currency: string;
  total: number;
  date: number;
  members: Member[];
  /**
   * For shares given as percent or as parts: what was typed. Not in lists
   * (`sync`): the card and the editor get it with `split_get`.
   */
  weights?: ShareWeights | null;
  /**
   * When it was bought, as its receipt says (core's bought.ts); not the date
   * above, which is when it counts. Not in lists either. In a save, null is
   * for a receipt that doesn't say, and without it the split keeps what it
   * has: for as long as it has a receipt.
   */
  bought?: string | null;
  /**
   * The group a hand has put it into, for whoever reads or saves it
   * (groups.ts): where it stands among their groups is worked out from
   * that and from their rules (`placeOf` of core). In a save, null takes
   * back what was said, and without it that stays as it is.
   */
  group?: string | null;
  /**
   * It waits for its people to say what they had of its receipt, each on
   * their own phone (core's `Waiting`): who hasn't said yet. Nobody owes
   * anybody meanwhile: its members are kept as if each had paid for
   * themselves. In a save, null or nothing said makes it a split like any
   * other, with the shares it is saved with.
   */
  waiting?: Waiting | null;
}

/** A split as lists show it: everything but the receipt and the history. */
export interface Split extends SplitData {
  id: string;
  version: number;
  createdBy: string;
  createdAt: number;
  changedAt: number;
  hasLines: boolean;
}

export type Change = [field: string, before: unknown, after: unknown];

export interface HistoryEntry {
  version: number;
  at: number;
  by: string;
  kind: "created" | "edited" | "deleted" | "restored";
  changes: Change[];
}

export interface SplitDetails extends Split {
  lines: SplitLine[];
  history: HistoryEntry[];
  deleted: boolean;
  /** Made by a plan that is still there: it will come again, or was planned for this day. */
  plan: MadeBy | null;
}

export interface SplitRow {
  id: string; kind: SplitKind; mode: SplitMode; title: string; emoji: string; category: string; note: string;
  currency: string; total: number; date: number; members: string; lines: string | null; weights: string | null; bought: string | null; waiting: string | null;
  created_by: number; created_at: number; updated_by: number; changed_at: number; version: number; deleted_at: number | null;
}

/** A split as one of the people in it has it: with the group it is in for them. */
type OwnRow = SplitRow & { group_id: string | null };

export function toSplit(row: Omit<OwnRow, "lines" | "weights" | "bought"> & { has_lines: number }): Split {
  return {
    id: row.id, kind: row.kind, mode: row.mode, title: row.title, emoji: row.emoji, category: row.category,
    note: row.note, currency: row.currency, total: row.total, date: row.date,
    members: JSON.parse(row.members) as Member[],
    version: row.version, createdBy: `u${row.created_by}`, createdAt: row.created_at, changedAt: row.changed_at,
    hasLines: row.has_lines === 1,
    ...(row.group_id && { group: row.group_id }),
    ...(row.waiting && { waiting: JSON.parse(row.waiting) as Waiting }),
  };
}

/** The split if the user takes part in it, whoever created it. */
async function load(ctx: Context, id: string): Promise<OwnRow> {
  const row = await ctx.db.get<OwnRow>(
    `SELECT s.*, sp.group_id FROM splits s JOIN split_people sp ON sp.split_id = s.id
      WHERE s.id = :id AND sp.user_id = :user AND sp.gone = 0 LIMIT 1`,
    { id, user: ctx.user.id },
  );
  if (!row) throw new ApiError("not_found", "split");
  return row;
}

export async function getSplit(ctx: Context, input: Input): Promise<SplitDetails> {
  const row = await load(ctx, matching(input, "id", ID));
  const history = await ctx.db.all<{ version: number; at: number; by_user: number; kind: HistoryEntry["kind"]; diff: string }>(
    "SELECT version, at, by_user, kind, diff FROM changes WHERE split_id = :id ORDER BY version DESC LIMIT 50",
    { id: row.id },
  );
  return {
    ...toSplit({ ...row, has_lines: row.lines ? 1 : 0 }),
    weights: row.weights ? (JSON.parse(row.weights) as ShareWeights) : null,
    bought: row.bought,
    lines: row.lines ? (JSON.parse(row.lines) as SplitLine[]) : [],
    history: history.map((h) => ({
      version: h.version, at: h.at, by: `u${h.by_user}`, kind: h.kind, changes: JSON.parse(h.diff) as Change[],
    })),
    deleted: row.deleted_at !== null,
    plan: await madeBy(ctx, row.id),
  };
}

/**
 * The receipts the user shared by their items, the latest first: what each
 * item was called and who had it. From these the app learns whose an item
 * usually is and offers to hand the next receipt out by itself (core's
 * receipt/habits.ts). That is worked out on the phone: here they are only
 * read, the same lines `split_get` gives one receipt at a time. Not those
 * that still wait for their people: half of such a receipt is nobody's yet,
 * which says nothing of whose it will be.
 */
export async function pastReceipts(ctx: Context): Promise<{ receipts: PastReceipt[] }> {
  // Which ones is found first, by their dates alone: the receipts themselves are long, and only the latest are read.
  const rows = await ctx.db.all<{ date: number; members: string; lines: string }>(
    `SELECT s.date, s.members, s.lines FROM splits s
      WHERE s.id IN (
        SELECT t.id FROM splits t
         WHERE t.id IN (SELECT split_id FROM split_people WHERE user_id = :user AND gone = 0)
           AND t.deleted_at IS NULL AND t.kind = 'expense' AND t.mode = 'items' AND t.lines IS NOT NULL AND t.waiting IS NULL
         ORDER BY t.date DESC, t.id LIMIT :most)
      ORDER BY s.date DESC, s.id`,
    { user: ctx.user.id, most: PAST_RECEIPTS },
  );
  return {
    receipts: rows.map((row) => ({
      date: row.date,
      people: (JSON.parse(row.members) as Member[]).map((member) => member.id),
      lines: (JSON.parse(row.lines) as SplitLine[]).flatMap((line) => (line.kind === "item" && line.assignees.length > 0
        ? [{ name: line.name, assignees: line.assignees, ...(line.weights ? { weights: line.weights } : {}), ...(line.by ? { by: line.by } : {}) }]
        : [])),
    })),
  };
}

/** Reads and checks a split from the app. Amounts must add up here too: nothing else keeps debts honest. */
export function readSplit(ctx: Context, input: Input): { data: SplitData; lines: SplitLine[] } {
  const kind = oneOf(input, "kind", ["expense", "payback"] as const);
  const mode = oneOf(input, "mode", ["equal", "amounts", "items"] as const);
  const currency = input.currency;
  if (!isCurrency(currency)) throw bad("currency");
  const waits = typeof input.waiting === "object" && input.waiting !== null;
  const said = list(input, "members", MAX_MEMBERS).map((value, i) => {
    const member = object(value, `members.${i}`);
    return { id: matching(member, "id", PERSON), paid: integer(member, "paid"), owed: integer(member, "owed") };
  });
  // While it waits nobody owes anybody, whatever the app has worked out so far: that is said here, not asked of the app.
  const members = waits ? unsettled(said) : said;
  const total = integer(input, "total", 1);
  const problem = checkSplit(kind, total, members);
  if (problem) throw bad(`members: ${problem}`);

  const ids = new Set(members.map((m) => m.id));
  const read = (input.lines === undefined ? [] : list(input, "lines", MAX_LINES)).map((value, i): SplitLine => {
    const line = object(value, `lines.${i}`);
    const lineKind = oneOf<LineKind>(line, "kind", ["item", "fee", "tip", "discount", "markup"]);
    const assignees = list(line, "assignees", MAX_MEMBERS);
    if (!assignees.every((id) => typeof id === "string" && ids.has(id))) throw bad(`lines.${i}.assignees`);
    const shared = weightsOf(line.weights, LINE_UNITS);
    // Weights that don't say how these people share the line are left out, like the ones of a split: it is shared equally then,
    // which is what the app works out from such a line as well.
    return tidyLine({
      id: text(line, "id", 64),
      name: text(line, "name", 160, { empty: true }),
      amount: integer(line, "amount", -Number.MAX_SAFE_INTEGER),
      kind: lineKind,
      // A fee, a tip or a discount names people only when it is shared between them rather than following the items.
      assignees: [...new Set(assignees as string[])],
      ...(shared ? { weights: shared } : {}),
      ...(typeof line.quantity === "number" && Number.isFinite(line.quantity) && line.quantity !== 1
        ? { quantity: line.quantity } : {}),
      ...(isLinePercent(line.percent, lineKind) ? { percent: line.percent } : {}),
      // Whether the app handed an item out itself, and whether a person then put it right: what the next receipts learn from.
      // Said of whose it is: an item that is nobody's, as on a receipt that isn't shared by its items, has nothing of it.
      ...(lineKind === "item" && assignees.length > 0 && LINE_BYS.includes(line.by as LineBy) ? { by: line.by as LineBy } : {}),
    });
  });
  // The amounts are what was agreed. A percent is kept next to one only where the amount is what it comes to: the app that
  // opens the split works such a line out again, and must come to the same.
  const lines = withHonestPercents(read);
  // Only where there are any: a split without them looks as it always did, also as the template of a plan.
  const weights = kind === "expense" && mode === "amounts" ? readWeights(input.weights, total, members) : null;
  const group = readGroup(input);
  const waiting = waits ? readWaiting(object(input.waiting, "waiting"), kind, mode, ids, lines) : input.waiting === null ? null : undefined;
  // What is no date is as good as not said.
  const bought = lines.length === 0 ? null : isBought(input.bought) || input.bought === null ? input.bought : undefined;
  return {
    data: {
      kind, mode, currency, total, members,
      ...(weights ? { weights } : {}),
      ...(bought === undefined ? {} : { bought }),
      ...(group === undefined ? {} : { group }),
      ...(waiting === undefined ? {} : { waiting }),
      title: text(input, "title", 60, { empty: true }),
      emoji: text(input, "emoji", 16),
      category: text(input, "category", 40),
      note: text(input, "note", 1000, { empty: true }),
      date: integer(input, "date", 946_684_800, ctx.now + 5 * YEAR),
    },
    lines,
  };
}

/**
 * Who a split waits for. Only one by the items of a receipt can wait, and
 * only for people who are in it: anything else is a mistake of the app, and
 * is refused rather than kept, because a split that waits counts for nobody.
 */
function readWaiting(input: Input, kind: SplitKind, mode: SplitMode, ids: ReadonlySet<string>, lines: readonly SplitLine[]): Waiting {
  const todo = list(input, "todo", MAX_MEMBERS);
  if (kind !== "expense" || mode !== "items" || !lines.some((line) => line.kind === "item")) throw bad("waiting");
  if (!todo.every((id) => typeof id === "string" && ids.has(id))) throw bad("waiting.todo");
  return { todo: [...new Set(todo as string[])] };
}

/** What a line of a receipt is shared by, and what the shares of a whole split can be given in besides: so much time for each person. */
const SPLIT_UNITS: readonly (LineUnit | TimeUnit)[] = [...LINE_UNITS, ...TIME_UNITS];

/**
 * How the shares were typed, if they were typed as percent, as parts or as
 * days, weeks or months. It is a note next to the amounts, so one that
 * doesn't say what the amounts are is left out rather than refused: the
 * split is right without it.
 */
function readWeights(value: unknown, total: number, members: readonly Member[]): ShareWeights | null {
  const weights = weightsOf(value, SPLIT_UNITS);
  return weights && weightsFit(weights, total, members) ? weights : null;
}

/** Weights in their shape: one of the units asked for, and a number for each person. Whether they say anything is for whoever asked. */
function weightsOf<Unit extends string>(value: unknown, units: readonly Unit[]): ShareWeights<Unit> | null {
  if (typeof value !== "object" || value === null) return null;
  const { unit, of } = value as { unit?: unknown; of?: unknown };
  if (!units.includes(unit as Unit) || typeof of !== "object" || of === null) return null;
  const weights: ShareWeights<Unit> = { unit: unit as Unit, of: {} };
  for (const [person, weight] of Object.entries(of)) {
    if (typeof weight !== "number") return null;
    weights.of[person] = weight;
  }
  return weights;
}

/**
 * Creates or changes a split. `base` is the version the app started from, 0
 * for a new one. Everyone in a split may change it; the history keeps who
 * did what, and the others get a message.
 */
export async function saveSplit(ctx: Context, input: Input): Promise<{ version: number }> {
  const id = matching(input, "id", ID);
  const base = integer(input, "base");
  const { data, lines } = readSplit(ctx, object(input.split, "split"));

  const before = base === 0 ? null : await load(ctx, id);
  if (before && (before.version !== base || before.deleted_at !== null)) throw new ApiError("conflict");
  const already = new Set(before ? (JSON.parse(before.members) as Member[]).map((m) => m.id) : []);
  const ids = await resolvePeople(ctx, [...new Set([...data.members.map((m) => m.id), ...already])], already);
  const current = (person: string) => ids.get(person) ?? person;
  const known = new Set([...already].map(current));
  data.members = data.members.map((m) => ({ ...m, id: current(m.id) }));
  if (data.weights) data.weights = { ...data.weights, of: Object.fromEntries(Object.entries(data.weights.of).map(([person, weight]) => [current(person), weight])) };
  const linked = relabel(lines, current);
  const waiting = data.waiting ? { todo: [...new Set(data.waiting.todo.map(current))] } : null;
  if (data.bought === undefined) data.bought = before?.bought ?? null;
  if (new Set(data.members.map((m) => m.id)).size !== data.members.length) throw bad("members: duplicate_person");
  // Money handed over is said by one of the two it was between. Friends without Telegram cannot say it: whoever keeps
  // their debts does, as where the plan of a group has one of them pay the other (core's simplify.ts).
  if (!before && data.kind === "payback" && !data.members.some((m) => m.id === ctx.me) && data.members.some((m) => m.id.startsWith("u"))) {
    throw bad("members: bad_payback");
  }

  const write = ctx.newId();
  const version = base + 1;
  const values = {
    id, write, version, base, user: ctx.user.id, now: ctx.now, ms: ctx.ms,
    kind: data.kind, mode: data.mode, title: data.title, emoji: data.emoji, category: data.category, note: data.note,
    currency: data.currency, total: data.total, date: data.date,
    members: JSON.stringify(data.members), lines: linked.length > 0 ? JSON.stringify(linked) : null,
    weights: data.weights ? JSON.stringify(data.weights) : null, bought: data.bought, waiting: waiting && JSON.stringify(waiting),
  };
  const save: Statement = before
    ? {
        sql: `UPDATE splits SET kind = :kind, mode = :mode, title = :title, emoji = :emoji, category = :category, note = :note,
                currency = :currency, total = :total, date = :date, members = :members, lines = :lines, weights = :weights, bought = :bought,
                waiting = :waiting, updated_by = :user, changed_at = :ms, version = :version, write_id = :write
              WHERE id = :id AND version = :base AND deleted_at IS NULL`,
        params: pick(values, "id write version base user ms kind mode title emoji category note currency total date members lines weights bought waiting".split(" ")),
      }
    : {
        sql: `INSERT INTO splits (id, kind, mode, title, emoji, category, note, currency, total, date, members, lines, weights, bought, waiting,
                created_by, created_at, updated_by, changed_at, version, write_id)
              VALUES (:id, :kind, :mode, :title, :emoji, :category, :note, :currency, :total, :date, :members, :lines, :weights, :bought, :waiting,
                :user, :now, :user, :ms, :version, :write)
              ON CONFLICT (id) DO NOTHING`,
        params: pick(values, "id write version user now ms kind mode title emoji category note currency total date members lines weights bought waiting".split(" ")),
      };

  // 0: the creator deleted their account, or it came from the web page.
  const creator = before ? before.created_by : ctx.user.id;
  const people = [...new Set([...data.members.map((m) => m.id), ...(creator > 0 ? [`u${creator}`] : [])])];
  const changes = before ? diff(before, data, linked, current, waiting) : [];
  const was = before?.group_id ?? null;
  const group = data.group === undefined ? was : data.group;
  if (before && changes.length === 0) {
    // Only what a hand says of its group is different: that is where the split is listed, and no change of it. No history, and no messages.
    if (group !== was) await ctx.db.batch([regroup(ctx, id, null, group, was)]);
    return { version: base };
  }
  const added = before ? people.filter((person) => !known.has(person) && person !== `u${creator}`) : people;

  const guard = "EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)";
  const [saved] = await ctx.db.batch([
    save,
    {
      sql: `UPDATE split_people SET gone = 1, changed_at = :ms
             WHERE split_id = :id AND gone = 0 AND person NOT IN (SELECT value FROM json_each(:people)) AND ${guard}`,
      params: { id, write, ms: ctx.ms, people: JSON.stringify(people) },
    },
    {
      sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
            SELECT :id, j.value,
                   CASE WHEN j.value LIKE 'u%' THEN CAST(substr(j.value, 2) AS INTEGER)
                        ELSE (SELECT user_id FROM people WHERE id = j.value) END,
                   0, :ms
              FROM json_each(:people) j WHERE ${guard}
            ON CONFLICT (split_id, person) DO UPDATE SET gone = 0, user_id = excluded.user_id, changed_at = excluded.changed_at`,
      params: { id, write, ms: ctx.ms, people: JSON.stringify(people) },
    },
    // Also where it stays in the group it was put into: someone new in the split may see that group.
    ...(group === null && was === null ? [] : [regroup(ctx, id, write, group, was)]),
    remember(ctx, id, write, version, before ? "edited" : "created", changes),
    tell(ctx, id, write, data.kind === "payback" ? "payback" : "added", added),
    ...(before ? [tell(ctx, id, write, "edited", people.filter((p) => !added.includes(p))), tellRemoved(ctx, id, write)] : []),
    ...(before ? [] : [ctx.count(data.kind === "payback" ? "paybacks" : `splits_${data.mode}`)]),
  ]);
  if (saved === 0) {
    // A retry of a save that did arrive the first time is a success.
    const existing = await load(ctx, id).catch(() => null);
    if (!before && existing && existing.created_by === ctx.user.id && existing.version === 1) return { version: 1 };
    throw new ApiError("conflict");
  }
  return { version };
}

/** How often a word about one's own items is put into the split again, when somebody else's came in between. */
const CLAIM_TRIES = 5;

/**
 * One of the people of a split that waits says which items of its receipt
 * were theirs: `items`, the ids of those lines. From here on they share
 * these and none of the others, nobody else's items change, and they are
 * waited for no longer. They may say it again, differently, for as long as
 * the split waits.
 *
 * Two people may say theirs at the same moment, and neither word is lost.
 * What one of them says changes only their own place in the lines: when
 * the split was written in between, it is read once more and the word goes
 * into what is there now.
 *
 * With the last word the split is done. If every item is somebody's by
 * then, the shares are worked out as for any split by items, and it waits
 * no more; if not, it goes on waiting with nobody left to wait for, and
 * whoever made it is told that some of it is still nobody's.
 */
export async function claimSplit(ctx: Context, input: Input): Promise<{ version: number; waiting: Waiting | null }> {
  const id = matching(input, "id", ID);
  return claim(ctx, id, readItems(list(input, "items", MAX_LINES)), {
    load: () => load(ctx, id),
    // Someone who joined after the split was saved is in it under the name they were added by.
    own: async () => (await ctx.db.all<{ person: string }>(
      "SELECT person FROM split_people WHERE split_id = :id AND user_id = :user AND gone = 0", { id, user: ctx.user.id },
    )).map((row) => row.person),
  });
}

/**
 * The same word from the web page of the split (web.ts), said by one of its
 * people who has no Telegram: `person`, whom the page has made sure of.
 * No account says it, so the news of it carries the name they go by there.
 */
export function claimOnPage(
  platform: Platform, id: string, person: string, name: string, items: readonly unknown[],
): Promise<{ version: number; waiting: Waiting | null }> {
  const ctx = new Context(platform, { id: 0, first_name: "" });
  return claim(ctx, id, readItems(items), {
    load: async () => {
      const row = await ctx.db.get<SplitRow>("SELECT * FROM splits WHERE id = :id", { id });
      if (!row) throw new ApiError("not_found", "split");
      return row;
    },
    own: async () => [person],
    web: name,
  });
}

function readItems(values: readonly unknown[]): Set<string> {
  if (values.length > MAX_LINES) throw bad("items");
  return new Set(values.map((value, i) => {
    if (typeof value !== "string" || value.length === 0 || value.length > 64) throw bad(`items.${i}`);
    return value;
  }));
}

/** `load`: the split as it is now. `own`: under which of its names the one who speaks is in it. `web`: their name, where no account stands for them. */
async function claim(
  ctx: Context, id: string, items: ReadonlySet<string>,
  by: { load: () => Promise<SplitRow>; own: () => Promise<readonly string[]>; web?: string },
): Promise<{ version: number; waiting: Waiting | null }> {
  for (let attempt = 1; ; attempt++) {
    const before = await by.load();
    // Deleted, or shared out by a hand meanwhile: there is nothing left to say here. The app reads it again and shows what it is now.
    if (before.deleted_at !== null || before.waiting === null) throw new ApiError("conflict", "not_waiting");
    const members = JSON.parse(before.members) as Member[];
    const own = new Set(await by.own());
    const mine = members.filter((member) => own.has(member.id)).map((member) => member.id);
    // Whoever only made it, and is no part of it, has no items in it.
    if (mine.length === 0) throw new ApiError("not_found", "member");

    const was = JSON.parse(before.lines ?? "[]") as SplitLine[];
    // Everything of theirs under one of their names, should they be in it under two.
    const lines = corrected(was, mine.reduce((all, person, i) => claimed(all, person, i === 0 ? items : new Set()), was));
    const todo = (JSON.parse(before.waiting) as Waiting).todo.filter((person) => !own.has(person));
    const done = todo.length === 0 ? settledBy(lines, members, before.total) : null;
    const waiting = done ? null : { todo };
    const after = done ?? members;

    // Said on the web page: who it was is in the news itself, the name for the bot and the place in the split for the app.
    const changes: Change[] = [["claimed", null, mine[0]!], ...(by.web === undefined ? [] : [["web", by.web, mine[0]!] as Change])];
    members.forEach((member, i) => {
      if (member.owed !== after[i]!.owed) changes.push(["owed", [member.id, member.owed], [member.id, after[i]!.owed]]);
    });
    changes.push(["waiting", (JSON.parse(before.waiting) as Waiting).todo.length, waiting && waiting.todo.length]);

    const write = ctx.newId();
    const version = before.version + 1;
    const [saved] = await ctx.db.batch([
      {
        sql: `UPDATE splits SET lines = :lines, members = :members, waiting = :waiting,
                updated_by = :user, changed_at = :ms, version = :version, write_id = :write
               WHERE id = :id AND version = :base AND deleted_at IS NULL AND waiting IS NOT NULL`,
        params: {
          id, write, version, base: before.version, user: ctx.user.id, ms: ctx.ms,
          lines: JSON.stringify(lines), members: JSON.stringify(after), waiting: waiting && JSON.stringify(waiting),
        },
      },
      // Everyone in it gets the changed split with their next look: that goes by these rows, see sync.ts.
      {
        sql: `UPDATE split_people SET changed_at = :ms WHERE split_id = :id AND gone = 0
                 AND EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)`,
        params: { id, write, ms: ctx.ms },
      },
      remember(ctx, id, write, version, "edited", changes),
      // All have said theirs: everyone hears what it comes to for them. Until then only whoever made it hears who has, and not at once:
      // a second thought a moment later is the same news.
      ...(done
        ? [tell(ctx, id, write, "claims_done")]
        : before.created_by > 0 ? [tell(ctx, id, write, "claim", [`u${before.created_by}`])] : []),
      ctx.count(done ? "claims_done" : "claims"),
    ]);
    if (saved !== 0) return { version, waiting };
    if (attempt >= CLAIM_TRIES) throw new ApiError("conflict");
  }
}

/**
 * Several new splits at once, all of them or none. One whose id is taken is
 * left as it is. `after` is what goes with them, like the news of them: the
 * splits that this call has made are, among these ids, the ones with its
 * `write_id`. By that alone they are not looked for: it has no index, and
 * the database would read through every split there is. Says how many are new.
 */
export async function addSplits(
  ctx: Context, splits: readonly { id: string; data: SplitData; lines: readonly SplitLine[] }[], after: (write: string, ids: string) => readonly Statement[],
): Promise<number> {
  const write = ctx.newId();
  const rows = JSON.stringify(splits.map(({ id, data, lines }) => ({
    ...data, id, members: JSON.stringify(data.members), lines: lines.length > 0 ? JSON.stringify(lines) : null,
  })));
  const seen = JSON.stringify(splits.flatMap(({ id, data }) =>
    [...new Set([...data.members.map((m) => m.id), ctx.me])].map((person) => [id, person])));
  const ids = JSON.stringify(splits.map(({ id }) => id));
  const groups = new Set(splits.flatMap(({ data }) => data.group ?? []));
  const field = (name: string) => `json_extract(j.value, '$.${name}')`;
  const params = { write, user: ctx.user.id, now: ctx.now, ms: ctx.ms };
  const [saved = 0] = await ctx.db.batch([
    {
      sql: `INSERT INTO splits (id, kind, mode, title, emoji, category, note, currency, total, date, members, lines,
              created_by, created_at, updated_by, changed_at, version, write_id)
            SELECT ${["id", "kind", "mode", "title", "emoji", "category", "note", "currency", "total", "date", "members", "lines"].map(field).join(", ")},
                   :user, :now, :user, :ms, 1, :write
              FROM json_each(:rows) j WHERE true
            ON CONFLICT (id) DO NOTHING`,
      params: { ...params, rows },
    },
    {
      sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
            SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'),
                   CASE WHEN json_extract(j.value, '$[1]') LIKE 'u%' THEN CAST(substr(json_extract(j.value, '$[1]'), 2) AS INTEGER)
                        ELSE (SELECT user_id FROM people WHERE id = json_extract(j.value, '$[1]')) END, 0, :ms
              FROM json_each(:seen) j
             WHERE EXISTS (SELECT 1 FROM splits WHERE id = json_extract(j.value, '$[0]') AND write_id = :write)
            ON CONFLICT (split_id, person) DO NOTHING`,
      params: { ms: ctx.ms, write, seen },
    },
    {
      sql: `INSERT INTO changes (split_id, version, at, by_user, kind)
            SELECT id, 1, :now, :user, 'created' FROM splits WHERE id IN (SELECT value FROM json_each(:ids)) AND write_id = :write
            ON CONFLICT (split_id, version) DO NOTHING`,
      params: { now: ctx.now, user: ctx.user.id, write, ids },
    },
    ...[...groups].map((group) => groupNew(ctx, splits.filter(({ data }) => data.group === group).map(({ id }) => id), write, group)),
    ...after(write, ids),
  ]);
  return saved;
}

/** Deletes a split for everyone, or brings it back. */
export async function setDeleted(ctx: Context, input: Input, deleted: boolean): Promise<{ version: number }> {
  const id = matching(input, "id", ID);
  const base = integer(input, "base", 1);
  const row = await load(ctx, id);
  if ((row.deleted_at !== null) === deleted) return { version: row.version };
  if (row.version !== base) throw new ApiError("conflict");

  const write = ctx.newId();
  const [saved] = await ctx.db.batch([
    {
      sql: `UPDATE splits SET deleted_at = :deleted, updated_by = :user, changed_at = :ms, version = version + 1, write_id = :write
             WHERE id = :id AND version = :base`,
      params: { id, base, write, user: ctx.user.id, ms: ctx.ms, deleted: deleted ? ctx.now : null },
    },
    // Everyone in it learns of it with their next look: that goes by these rows, see sync.ts.
    {
      sql: `UPDATE split_people SET changed_at = :ms WHERE split_id = :id AND gone = 0
               AND EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)`,
      params: { id, write, ms: ctx.ms },
    },
    remember(ctx, id, write, base + 1, deleted ? "deleted" : "restored", []),
    tell(ctx, id, write, deleted ? "deleted" : "restored"),
  ]);
  if (saved === 0) throw new ApiError("conflict");
  return { version: base + 1 };
}

function remember(
  ctx: Context, id: string, write: string, version: number, kind: HistoryEntry["kind"], changes: readonly Change[],
): Statement {
  return {
    sql: `INSERT INTO changes (split_id, version, at, by_user, kind, diff)
          SELECT :id, :version, :now, :user, :kind, :diff
           WHERE EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)
          ON CONFLICT (split_id, version) DO NOTHING`,
    params: { id, write, version, now: ctx.now, user: ctx.user.id, kind, diff: JSON.stringify(changes) },
  };
}

/**
 * A message for the others in the split, or only for `people` of them. News
 * about a split replaces older news that is not sent yet.
 */
function tell(ctx: Context, id: string, write: string, kind: string, people: readonly string[] | null = null): Statement {
  return {
    sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
          SELECT DISTINCT user_id || '/split/' || :id, user_id, :kind, :id, :user, :at FROM split_people
           WHERE split_id = :id AND gone = 0 AND user_id IS NOT NULL AND user_id <> :user
             AND (:people IS NULL OR person IN (SELECT value FROM json_each(coalesce(:people, '[]'))))
             AND EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)
          ON CONFLICT (key) DO UPDATE SET actor = excluded.actor, attempts = 0,
            kind = CASE WHEN outbox.kind IN ('added', 'payback') AND excluded.kind = 'edited' THEN outbox.kind ELSE excluded.kind END,
            send_at = excluded.send_at`,
    params: {
      id, write, kind, user: ctx.user.id, at: ctx.now + (kind === "edited" || kind === "claim" ? EDIT_DELAY : 0),
      people: people && JSON.stringify(people),
    },
  };
}

function tellRemoved(ctx: Context, id: string, write: string): Statement {
  return {
    sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
          SELECT DISTINCT out.user_id || '/split/' || :id, out.user_id, 'removed', :id, :user, :at FROM split_people out
           WHERE out.split_id = :id AND out.gone = 1 AND out.changed_at = :ms AND out.user_id IS NOT NULL AND out.user_id <> :user
             AND NOT EXISTS (SELECT 1 FROM split_people still WHERE still.split_id = :id AND still.user_id = out.user_id AND still.gone = 0)
             AND EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)
          ON CONFLICT (key) DO UPDATE SET actor = excluded.actor, attempts = 0, kind = 'removed', send_at = excluded.send_at`,
    params: { id, write, user: ctx.user.id, ms: ctx.ms, at: ctx.now + EDIT_DELAY },
  };
}

export function relabel(lines: readonly SplitLine[], current: (person: string) => string): SplitLine[] {
  return lines.map((line) => renamed(line, current));
}

/**
 * What changed, in a form a screen can put into words. Someone who joined
 * Telegram since the last save has a new id; that alone is not a change.
 */
function diff(
  before: SplitRow, after: SplitData, lines: readonly SplitLine[], current: (person: string) => string, waiting: Waiting | null,
): Change[] {
  const changes: Change[] = [];
  for (const field of ["title", "total", "currency", "date", "note", "category", "emoji", "mode", "kind"] as const) {
    if (before[field] !== after[field]) changes.push([field, before[field], after[field]]);
  }
  const old = new Map(mergeMembers(JSON.parse(before.members) as Member[], current).map((m) => [m.id, m]));
  const next = new Map(after.members.map((m) => [m.id, m]));
  for (const id of old.keys()) if (!next.has(id)) changes.push(["left", id, null]);
  for (const id of next.keys()) if (!old.has(id)) changes.push(["joined", null, id]);
  for (const [id, member] of next) {
    const was = old.get(id) ?? { paid: 0, owed: 0 };
    if (was.paid !== member.paid) changes.push(["paid", [id, was.paid], [id, member.paid]]);
    if (was.owed !== member.owed) changes.push(["owed", [id, was.owed], [id, member.owed]]);
  }
  const receipt = relabel(JSON.parse(before.lines ?? "[]") as SplitLine[], current);
  // Its date is a part of the receipt: it is never another one while the lines are the same, but for a photo that was read once more.
  if (JSON.stringify(receipt) !== JSON.stringify(lines) || before.bought !== after.bought) changes.push(["lines", receipt.length, lines.length]);
  // The same amounts, typed another way: as percent or as parts now, or no longer.
  const typed = before.weights ? (JSON.parse(before.weights) as ShareWeights) : null;
  const was = typed ? Object.entries(typed.of).map(([person, weight]) => [current(person), weight]).sort() : null;
  const now = after.weights ? Object.entries(after.weights.of).sort() : null;
  if ((typed?.unit ?? null) !== (after.weights?.unit ?? null) || JSON.stringify(was) !== JSON.stringify(now)) {
    changes.push(["weights", typed?.unit ?? null, after.weights?.unit ?? null]);
  }
  // It waits for other people than before, has begun to wait, or waits no more: so many are still to say what they had.
  const waited = before.waiting ? (JSON.parse(before.waiting) as Waiting).todo.map(current).sort() : null;
  const waits = waiting ? [...waiting.todo].sort() : null;
  if (JSON.stringify(waited) !== JSON.stringify(waits)) changes.push(["waiting", waited && waited.length, waits && waits.length]);
  return changes;
}
