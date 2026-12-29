// A copy of the user's expenses, opened with the secret that came in a
// link, for as long as it takes to answer.

import { type AccessAbout, type AccessRow, ABOUT, accessId, lockOf, monthOf } from "../../../core/src/access/index.ts";
import { Context, type Platform, zoneNamed } from "../context.ts";
import { type Words, wordsFor } from "../words.ts";
import { accessBase } from "./link.ts";

/** How often one link may be asked: so many times in a row, and once more in so many seconds. An AI asks ten times for a question, and a spreadsheet once an hour. */
const IN_A_ROW = 120;
const EVERY = 5;
/** When it was read last is written down no more often than this, in seconds. */
const NOTED = 60;

export interface Copy {
  about: AccessAbout;
  /** The user's language. */
  words: Words;
  /** The time where the user is, "2026-12-28T19:40", and the one when the app said last that this is all it has. */
  now: string;
  asOf: string;
  /** The link it is read by, with the secret in it. */
  base: string;
  /** Goes with the links given out here, and is another one once there may be news: whoever keeps the pages they have read is made to read again. */
  fresh: string;
  /** What has happened from one day to another, both in it, the newest first. */
  rows: (from: string, to: string) => Promise<AccessRow[]>;
}

/**
 * The copy a secret opens. Or why there is none: "unknown", when nobody's
 * link has it; "empty", when the app hasn't brought all of it here yet;
 * "often", when it is asked for too much. `peek`: whoever asks isn't told
 * what is in it, and that isn't counted as reading.
 */
export async function openCopy(platform: Platform, secret: string, { peek = false } = {}): Promise<Copy | "unknown" | "empty" | "often"> {
  const found = await platform.db.get<{ user_id: number; synced_at: number | null; read_at: number | null }>(
    "SELECT user_id, synced_at, read_at FROM accesses WHERE id = :id", { id: await accessId(secret) },
  );
  if (found === null) return "unknown";
  // Nobody has signed in: the link says whose expenses these are, and nothing here needs more of them than that.
  const ctx = new Context(platform, { id: found.user_id, first_name: "" });
  const user = found.user_id;
  if (!peek && !(await ctx.paced(`access/${user}`, EVERY, IN_A_ROW))) return "often";
  if (found.synced_at === null) return "empty";
  if (!peek && (found.read_at ?? 0) <= ctx.now - NOTED) {
    await ctx.db.batch([
      { sql: "UPDATE accesses SET read_at = :now WHERE user_id = :user", params: { now: ctx.now, user } },
      // So these are minutes in which somebody's copy was read, not every page of it.
      ctx.count("access_read"),
    ]);
  }
  const lock = await lockOf(secret);
  const first = await ctx.db.get<{ data: string }>("SELECT data FROM access_parts WHERE user_id = :user AND part = :part", { user, part: ABOUT });
  if (first === null) return "empty";
  const about = JSON.parse(await lock.open(ABOUT, first.data)) as AccessAbout;
  const zone = zoneNamed(about.zone) ?? "UTC";
  const now = wallIn(zone, ctx.ms);
  return {
    about: { ...about, zone }, words: wordsFor(about.language), now, asOf: wallIn(zone, found.synced_at * 1000), base: `${accessBase(ctx.site)}${secret}`,
    fresh: `v=${now.slice(5, 10).replace("-", "")}${found.synced_at.toString(36)}`,
    rows: async (from, to) => {
      const parts = await ctx.db.all<{ part: string; data: string }>(
        "SELECT part, data FROM access_parts WHERE user_id = :user AND part >= :first AND part <= :last ORDER BY part DESC",
        { user, first: monthOf(from), last: monthOf(to) },
      );
      const months = await Promise.all(parts.map(async ({ part, data }) => JSON.parse(await lock.open(part, data)) as AccessRow[]));
      // An expense can be dated ahead: it is told once its time has come.
      return months.flat().filter(({ at }) => at.slice(0, 10) >= from && at.slice(0, 10) <= to && at <= now);
    },
  };
}

/** The AI services that are told apart. What any other calls itself is nobody's business here. */
export type Service = "claude" | "chatgpt" | "other";
/** When each of those that have connected was here last. Unix seconds. */
export type Linked = Readonly<Partial<Record<Service, number>>>;

/**
 * Whether a link is somebody's, for a service that connects by it (mcp.ts).
 * That it has come is written down, as often as reading is: the user sees in
 * the app that it got through, before they have asked it anything. Null: it
 * hasn't said who it is, or has said so a moment ago.
 */
export async function connects(platform: Platform, secret: string, who: Service | null): Promise<boolean> {
  const found = await platform.db.get<{ user_id: number; linked: string | null }>("SELECT user_id, linked FROM accesses WHERE id = :id", { id: await accessId(secret) });
  if (found === null) return false;
  if (who === null) return true;
  const ctx = new Context(platform, { id: found.user_id, first_name: "" });
  const linked = linkedOf(found.linked);
  if ((linked[who] ?? 0) <= ctx.now - NOTED) {
    await ctx.db.batch([
      { sql: "UPDATE accesses SET linked = :linked WHERE user_id = :user", params: { linked: JSON.stringify({ ...linked, [who]: ctx.now }), user: found.user_id } },
      ctx.count("access_linked"),
    ]);
  }
  return true;
}
export const linkedOf = (kept: string | null): Linked => JSON.parse(kept ?? "{}") as Linked;

/** What a clock shows in a time zone: "2026-12-28T19:40". */
function wallIn(timeZone: string, ms: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(ms);
  const of = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${of("year").padStart(4, "0")}-${of("month")}-${of("day")}T${of("hour")}:${of("minute")}`;
}
