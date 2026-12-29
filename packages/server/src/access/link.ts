// The link the user's expenses can be read by, and the copy of them that is
// read there.
//
// The secret in the link is made by the app and stays with the user: what
// comes here is a hash of it, and months of expenses locked with it
// (packages/core/src/access/). The app says what it has by the marks of its
// parts, sends those the server hasn't got, and does so again whenever
// something has changed.

import { ACCESS_ID, ACCESS_MARK, ACCESS_PART, ACCESS_SEALED } from "../../../core/src/access/index.ts";
import type { Context } from "../context.ts";
import type { Statement } from "../db.ts";
import { ApiError } from "../errors.ts";
import { type Input, bad, list, matching, oneOf } from "../input.ts";
import { type Linked, linkedOf } from "./copy.ts";

/** Fifty years of months; and as many of them as come in one go. */
const MOST_PARTS = 600;
const AT_ONCE = 50;
/** A month of three thousand expenses takes a fifth of this, and on a phone that can't pack them all of it. */
const MAX_PART = 600_000;
/** What one user's copy may take in all: a hundred thousand expenses. */
const MAX_COPY = 6_000_000;

export interface AccessLink {
  /** What it is known by: the app has the secret, and can tell whether this is the link made of it. */
  id: string;
  /** The link without the secret, which goes at its end. */
  base: string;
  /** When all of the copy was as the app has it, and when it was read last; 0: not yet. Unix seconds. */
  syncedAt: number;
  readAt: number;
  /** The AI services that have connected by it. */
  linked: Linked;
}

/** Where a copy is read. What comes after the secret says which part of it to read, and how (pages.ts). */
export const accessBase = (site: string): string => `${site}/api/`;

/**
 * The user's link as it is, or null when they have none. `set`: "on"
 * takes the one made of a new secret, whose `id` the app gives, in place of
 * any other; "off" takes it away. Either way nothing is left of the copy at
 * the one before.
 */
export async function accessLink(ctx: Context, input: Input): Promise<AccessLink | null> {
  const user = ctx.user.id;
  if (input.set !== undefined) {
    const on = oneOf(input, "set", ["on", "off"] as const) === "on";
    const id = on ? matching(input, "id", ACCESS_ID) : "";
    await ctx.db.batch([
      // Asked for once more, the same link stays, and its copy with it.
      { sql: "DELETE FROM access_parts WHERE user_id = :user AND NOT EXISTS (SELECT 1 FROM accesses WHERE user_id = :user AND id = :id)", params: { user, id } },
      { sql: "DELETE FROM accesses WHERE user_id = :user AND id <> :id", params: { user, id } },
      ...(on ? [
        { sql: "INSERT INTO accesses (user_id, id, created_at) VALUES (:user, :id, :now) ON CONFLICT DO NOTHING", params: { user, id, now: ctx.now } },
        ctx.count("access_on"),
      ] : []),
    ]);
  }
  const row = await ctx.db.get<{ id: string; synced_at: number | null; read_at: number | null; linked: string | null }>(
    "SELECT id, synced_at, read_at, linked FROM accesses WHERE user_id = :user", { user },
  );
  return row && { id: row.id, base: accessBase(ctx.site), syncedAt: row.synced_at ?? 0, readAt: row.read_at ?? 0, linked: linkedOf(row.linked) };
}

/**
 * The app says what the copy should be: `marks` of all its parts, and of
 * those the parts it sends along. What isn't among the marks goes. The
 * answer says which parts are still to come. With none of them all is as
 * the app has it, and the copy is from now.
 */
export async function accessCopy(ctx: Context, input: Input): Promise<{ wanted: string[]; at: number }> {
  const user = ctx.user.id;
  const id = matching(input, "id", ACCESS_ID);
  const marks = new Map(list(input, "marks", MOST_PARTS).map((entry) => {
    const [part, mark] = strings(entry, 2, "marks");
    if (!ACCESS_PART.test(part!) || !ACCESS_MARK.test(mark!)) throw bad("marks");
    return [part!, mark!];
  }));
  const parts = (input.parts === undefined ? [] : list(input, "parts", AT_ONCE)).map((entry) => {
    const [part, mark, data] = strings(entry, 3, "parts");
    if (marks.get(part!) !== mark || data!.length > MAX_PART || !ACCESS_SEALED.test(data!)) throw bad("parts");
    return { part: part!, mark: mark!, data: data! };
  });
  const known = await ctx.db.get<{ size: number }>(
    `SELECT (SELECT total(length(data)) FROM access_parts WHERE user_id = :user AND part NOT IN (SELECT value FROM json_each(:sent))) AS size
       FROM accesses WHERE user_id = :user AND id = :id`,
    { user, id, sent: JSON.stringify(parts.map(({ part }) => part)) },
  );
  // Another device has made a new link, or taken this one away.
  if (known === null) throw new ApiError("not_found", "id");
  if (known.size + parts.reduce((size, { data }) => size + data.length, 0) > MAX_COPY) throw bad("parts");
  await ctx.db.batch([
    // Each of them only while the link is still the one they were locked for.
    ...parts.map(({ part, mark, data }): Statement => ({
      sql: `INSERT INTO access_parts (user_id, part, mark, data) SELECT user_id, :part, :mark, :data FROM accesses WHERE user_id = :user AND id = :id
            ON CONFLICT (user_id, part) DO UPDATE SET mark = excluded.mark, data = excluded.data`,
      params: { user, id, part, mark, data },
    })),
    {
      sql: `DELETE FROM access_parts WHERE user_id = :user AND part NOT IN (SELECT value FROM json_each(:parts))
              AND EXISTS (SELECT 1 FROM accesses WHERE user_id = :user AND id = :id)`,
      params: { user, id, parts: JSON.stringify([...marks.keys()]) },
    },
  ]);
  const here = new Map((await ctx.db.all<{ part: string; mark: string }>("SELECT part, mark FROM access_parts WHERE user_id = :user", { user }))
    .map(({ part, mark }) => [part, mark]));
  const wanted = [...marks].filter(([part, mark]) => here.get(part) !== mark).map(([part]) => part);
  if (wanted.length === 0) await ctx.db.run("UPDATE accesses SET synced_at = :now WHERE user_id = :user AND id = :id", { user, id, now: ctx.now });
  return { wanted, at: ctx.now };
}

/** A list of so many texts, or the request is refused. */
function strings(value: unknown, count: number, field: string): string[] {
  if (!Array.isArray(value) || value.length !== count || !value.every((one) => typeof one === "string")) throw bad(field);
  return value as string[];
}
