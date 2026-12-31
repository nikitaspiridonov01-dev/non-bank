import { type RepeatRule, type SplitLine, isRepeatRule } from "../../core/src/index.ts";
import { type Platform, Context, countEvent, roomOf } from "./context.ts";
import type { Statement } from "./db.ts";
import { ApiError } from "./errors.ts";
import { type Input, bad, integer, list, matching, object } from "./input.ts";
import { resolvePeople } from "./people.ts";
import { type SplitData, readSplit, saveSplit } from "./splits.ts";

// Splits that make themselves: a repeating one, or one planned for a day
// ahead. A plan belongs to whoever set it up. The others meet it as the
// splits it makes, each of which they can change or delete like any other,
// and from any of those they can stop it.

/** A plan's id has no dash: the splits it makes are "<plan>-<minute>". */
const PLAN_ID = /^[0-9A-Za-z]{8,32}$/;
const MADE_BY = /^([0-9A-Za-z]{8,32})-[0-9a-z]{4,8}$/;
const MAX_PLANS = 50;
const MAX_MOMENTS = 60;
const MAX_ATTEMPTS = 5;
/** Room in the run that one split of a plan needs at most: to make it, and to move the plan on. */
const PLAN_CALLS = 6;
const YEAR = 366 * 86_400;

export interface Plan {
  id: string;
  version: number;
  /** How it repeats; null: once, on its day. */
  rule: RepeatRule | null;
  /** The split it makes. The date of each is the moment it was made. */
  split: Omit<SplitData, "date" | "bought">;
  lines: SplitLine[];
  /** Unix seconds of the next one; 0 when the moments have run out. */
  next: number;
  /** The last moment the server has: the app sends more before they run out. */
  last: number;
  /** How many splits it has made. */
  made: number;
}

/** What a split made by a plan says about it. */
export interface MadeBy {
  rule: RepeatRule | null;
  /** The one who looks set it up, and can change it. */
  mine: boolean;
}

interface PlanRow {
  id: string; owner: number; rule: string | null; split: string; lines: string | null; moments: string;
  next_at: number; made: number; attempts: number; created_at: number; version: number;
}

function toPlan(row: PlanRow): Plan {
  const moments = JSON.parse(row.moments) as number[];
  return {
    id: row.id, version: row.version,
    rule: row.rule ? (JSON.parse(row.rule) as RepeatRule) : null,
    split: JSON.parse(row.split) as Plan["split"],
    lines: row.lines ? (JSON.parse(row.lines) as SplitLine[]) : [],
    next: row.next_at, last: moments[moments.length - 1] ?? 0, made: row.made,
  };
}

/** Moments still ahead, ascending, each once. */
function readMoments(ctx: Context, input: Input): number[] {
  const moments = list(input, "at", MAX_MOMENTS).map((at) => integer({ at }, "at", 0, ctx.now + 6 * YEAR)).filter((at) => at > ctx.now);
  return [...new Set(moments)].sort((a, b) => a - b);
}

/** One that is due this very minute and not made yet stays: the run that makes it is on its way. */
function keepDue(ctx: Context, before: PlanRow | null, moments: readonly number[]): number[] {
  return before && before.next_at > 0 && before.next_at <= ctx.now ? [before.next_at, ...moments] : [...moments];
}

export function listPlans(ctx: Context): Promise<Plan[]> {
  return ctx.db.all<PlanRow>("SELECT * FROM plans WHERE owner = :user ORDER BY created_at, id", { user: ctx.user.id })
    .then((rows) => rows.map(toPlan));
}

/**
 * Sets up a plan or changes one. `base` is the version the app started
 * from, 0 for a new one. `at` are the moments to make a split at, worked
 * out by the app; one moment and no rule is a split planned for a day.
 */
export async function savePlan(ctx: Context, input: Input): Promise<{ version: number }> {
  const id = matching(input, "id", PLAN_ID);
  const base = integer(input, "base");
  if (input.rule !== undefined && input.rule !== null && !isRepeatRule(input.rule)) throw bad("rule");
  const rule = (input.rule ?? null) as RepeatRule | null;
  const moments = readMoments(ctx, input);
  if (moments.length === 0 || (rule === null && moments.length !== 1)) throw bad("at");

  // What a plan makes is shared out as it says: none of it waits for people to say what they had.
  const { data, lines } = readSplit(ctx, { ...object(input.split, "split"), date: moments[0], waiting: undefined });
  if (data.kind !== "expense") throw bad("split.kind");
  // Checked now, while the owner is here to be told; and once more each time a split is made.
  await resolvePeople(ctx, data.members.map((m) => m.id), new Set());
  // Each split it makes is of a day of its own, and no receipt says so.
  const { date: _, bought: __, ...template } = data;

  const before = await ctx.db.get<PlanRow>("SELECT * FROM plans WHERE id = :id", { id });
  if (before && before.owner !== ctx.user.id) throw new ApiError("not_found", "plan");
  const all = keepDue(ctx, before, moments);
  const values = {
    id, user: ctx.user.id, now: ctx.now, base,
    rule: rule && JSON.stringify(rule), split: JSON.stringify(template), lines: lines.length > 0 ? JSON.stringify(lines) : null,
    moments: JSON.stringify(all), next: all[0]!,
  };
  if (base === 0) {
    if (before) {
      // A retry of a save that did arrive the first time is a success.
      if (before.version === 1 && before.split === values.split && before.rule === values.rule) return { version: 1 };
      throw new ApiError("conflict");
    }
    const count = await ctx.db.get<{ n: number }>("SELECT count(*) AS n FROM plans WHERE owner = :user", { user: ctx.user.id });
    if ((count?.n ?? 0) >= MAX_PLANS) throw new ApiError("too_often", "plans");
    const [saved] = await ctx.db.batch([
      {
        sql: `INSERT INTO plans (id, owner, rule, split, lines, moments, next_at, created_at, version)
              VALUES (:id, :user, :rule, :split, :lines, :moments, :next, :now, 1) ON CONFLICT (id) DO NOTHING`,
        params: { id: values.id, user: values.user, rule: values.rule, split: values.split, lines: values.lines, moments: values.moments, next: values.next, now: values.now },
      },
      ctx.count(rule ? "plans_repeating" : "plans_once"),
    ]);
    if (saved === 0) throw new ApiError("conflict");
    return { version: 1 };
  }
  if (!before) throw new ApiError("not_found", "plan");
  const saved = await ctx.db.run(
    `UPDATE plans SET rule = :rule, split = :split, lines = :lines, moments = :moments, next_at = :next, attempts = 0, version = version + 1
      WHERE id = :id AND owner = :user AND version = :base`,
    { id: values.id, user: values.user, base, rule: values.rule, split: values.split, lines: values.lines, moments: values.moments, next: values.next },
  );
  if (saved === 0) throw new ApiError("conflict");
  return { version: base + 1 };
}

/**
 * More moments for a repeating plan, from its owner's app. Nothing the
 * owner sees changes, so the version stays.
 */
export async function extendPlan(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", PLAN_ID);
  const moments = readMoments(ctx, input);
  if (moments.length === 0) throw bad("at");
  const before = await ctx.db.get<PlanRow>("SELECT * FROM plans WHERE id = :id AND owner = :user AND rule IS NOT NULL", { id, user: ctx.user.id });
  if (!before) throw new ApiError("not_found", "plan");
  const all = keepDue(ctx, before, moments);
  // The run that makes splits may have moved it on meanwhile: then the next visit brings the moments.
  await ctx.db.run("UPDATE plans SET moments = :moments, next_at = :next WHERE id = :id AND next_at = :seen", {
    id, moments: JSON.stringify(all), next: all[0]!, seen: before.next_at,
  });
  return {};
}

/**
 * Ends a plan: its owner by `id`, or anyone in a split it has made, by
 * that `split`. The splits it has made stay. The owner is told when it
 * was someone else.
 */
export async function deletePlan(ctx: Context, input: Input): Promise<Record<string, never>> {
  if (input.split === undefined) {
    await ctx.db.run("DELETE FROM plans WHERE id = :id AND owner = :user", { id: matching(input, "id", PLAN_ID), user: ctx.user.id });
    return {};
  }
  const split = matching(input, "split", MADE_BY);
  const row = await ctx.db.get<Pick<PlanRow, "id" | "owner" | "split">>(
    `SELECT p.id, p.owner, p.split FROM plans p
      WHERE p.id = :plan AND EXISTS (SELECT 1 FROM split_people sp WHERE sp.split_id = :split AND sp.user_id = :user AND sp.gone = 0)`,
    { plan: MADE_BY.exec(split)![1]!, split, user: ctx.user.id },
  );
  if (!row) return {};
  const { title, emoji } = JSON.parse(row.split) as Plan["split"];
  await ctx.db.batch([
    { sql: "DELETE FROM plans WHERE id = :id", params: { id: row.id } },
    ...(row.owner === ctx.user.id ? [] : [ended(row.owner, row.id, { title, emoji, why: "stopped" }, ctx.user.id, ctx.now)]),
  ]);
  return {};
}

/** The plan a split came from, if it is still there. */
export async function madeBy(ctx: Context, split: string): Promise<MadeBy | null> {
  const match = MADE_BY.exec(split);
  if (!match) return null;
  const row = await ctx.db.get<Pick<PlanRow, "owner" | "rule">>("SELECT owner, rule FROM plans WHERE id = :id", { id: match[1]! });
  return row && { rule: row.rule ? (JSON.parse(row.rule) as RepeatRule) : null, mine: row.owner === ctx.user.id };
}

/** What the owner of a plan that ended reads; see messages.ts. */
export interface PlanEnded {
  title: string;
  emoji: string;
  /** Someone in it stopped it; someone in it is gone; it could not be made. */
  why: "stopped" | "left" | "failed";
  /** Who left, when that is why. */
  name?: string;
}

function ended(owner: number, plan: string, ref: PlanEnded, actor: number, now: number): Statement {
  return {
    sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at) VALUES (:key, :owner, 'plan_ended', :ref, :actor, :now)
          ON CONFLICT (key) DO UPDATE SET ref = excluded.ref, actor = excluded.actor, send_at = excluded.send_at, attempts = 0`,
    params: { key: `${owner}/plan/${plan}`, owner, ref: JSON.stringify(ref), actor, now },
  };
}

/**
 * Makes the splits whose moment has come, in the name of the plan's owner
 * and with the checks of any other save. Runs every minute; a few at a
 * time, the rest a minute later. A moment missed while nothing ran is made
 * up for with its own date.
 */
export async function runPlans(platform: Platform, limit = 3): Promise<number> {
  const { db } = platform;
  const now = Math.floor(platform.now() / 1000);
  if (roomOf(platform) <= PLAN_CALLS) return 0;
  const due = await db.all<PlanRow>(
    "SELECT * FROM plans WHERE next_at > 0 AND next_at <= :now ORDER BY attempts, next_at LIMIT :limit",
    { now, limit },
  );
  let made = 0;
  for (const row of due) {
    // No room left in this run: the next one, a minute later, goes on from here.
    if (roomOf(platform) < PLAN_CALLS) break;
    const moment = row.next_at;
    const split = `${row.id}-${Math.floor(moment / 60).toString(36)}`;
    let fresh = false;
    try {
      const template = JSON.parse(row.split) as Plan["split"];
      const lines = row.lines ? { lines: JSON.parse(row.lines) as SplitLine[] } : {};
      await saveSplit(new Context(platform, { id: row.owner, first_name: "" }), { id: split, base: 0, split: { ...template, ...lines, date: moment } });
      fresh = true;
    } catch (error) {
      if (!(error instanceof ApiError) && row.attempts + 1 < MAX_ATTEMPTS) {
        // Something passing: once more a minute later, after the others.
        await db.run("UPDATE plans SET attempts = attempts + 1 WHERE id = :id AND next_at = :moment", { id: row.id, moment });
        continue;
      }
      if (!(error instanceof ApiError) || error.code !== "conflict") {
        // It can't be made any more: someone in it is no longer a friend of the owner's.
        await db.batch([
          { sql: "DELETE FROM plans WHERE id = :id AND next_at = :moment", params: { id: row.id, moment } },
          {
            sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
                  VALUES (:key, :owner, 'plan_ended', json_object('title', coalesce(json_extract(:split, '$.title'), ''),
                          'emoji', coalesce(json_extract(:split, '$.emoji'), '🧾'), 'why', 'failed'), 0, :now)
                  ON CONFLICT (key) DO NOTHING`,
            params: { key: `${row.owner}/plan/${row.id}`, owner: row.owner, split: json(row.split), now },
          },
        ]);
        continue;
      }
      // It is there already: a run before this one made it and stopped before moving on.
    }

    const left = (JSON.parse(row.moments) as number[]).filter((at) => at > moment);
    const statements: Statement[] = [
      row.rule === null && left.length === 0
        ? { sql: "DELETE FROM plans WHERE id = :id AND next_at = :moment", params: { id: row.id, moment } }
        : {
            sql: "UPDATE plans SET moments = :moments, next_at = :next, made = made + 1, attempts = 0 WHERE id = :id AND next_at = :moment",
            params: { id: row.id, moment, moments: JSON.stringify(left), next: left[0] ?? 0 },
          },
    ];
    if (fresh) {
      made += 1;
      statements.push(
        // The owner is told as well: nobody was there to see it made.
        {
          sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at) VALUES (:key, :owner, :kind, :split, :owner, :now)
                ON CONFLICT (key) DO NOTHING`,
          params: { key: `${row.owner}/split/${split}`, owner: row.owner, kind: row.rule ? "repeated_own" : "planned_own", split, now },
        },
        countEvent(platform.now(), "plans_made"),
      );
      // The others read that it is the one that comes back, not a new idea.
      if (row.rule) statements.push({ sql: "UPDATE outbox SET kind = 'repeated' WHERE ref = :split AND kind = 'added'", params: { split } });
    }
    await db.batch(statements);
  }
  return made;
}

/** What is kept as JSON, or an empty object if it no longer reads as one. */
function json(text: string): string {
  try {
    JSON.parse(text);
    return text;
  } catch {
    return "{}";
  }
}

/** Plans end with the account of their owner, and with the account of anyone in them: nobody is charged in the name of someone who left. */
export function forget(user: number, me: string, name: string, now: number): Statement[] {
  const params = { user, me, name, now };
  return [
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT owner || '/plan/' || id, owner, 'plan_ended',
                   json_object('title', json_extract(split, '$.title'), 'emoji', json_extract(split, '$.emoji'), 'why', 'left', 'name', :name), 0, :now
              FROM plans WHERE owner <> :user AND instr(split, '"' || :me || '"') > 0
            ON CONFLICT (key) DO NOTHING`,
      params,
    },
    { sql: `DELETE FROM plans WHERE owner = :user OR instr(split, '"' || :me || '"') > 0`, params: { user, me } },
  ];
}
