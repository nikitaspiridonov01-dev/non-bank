import { type Member, type SplitLine, checkSplit, isCurrency, mergeMembers } from "../../core/src/index.ts";
import { type Context, personUser, userPerson } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, bad, list, matching, object, text } from "./input.ts";
import { link } from "./invites.ts";
import { MAX_NAME, resolvePeople } from "./people.ts";
import { readSplit } from "./splits.ts";

/** Splits in one call. The app sends a long history in several. */
const MAX_SPLITS = 40;
/** The owner of the file among the members. */
const ME = "me";
/** One message about everything brought from a file, this long after the last of it: a file comes forty splits at a time, seconds apart. */
const IMPORT_DELAY = 45;

export interface ImportResult {
  added: number;
  /** Already here: imported earlier, by this user or by a friend. */
  known: number;
  /**
   * A friend imported this split first and it has more than two people, so
   * the app has to ask which of the names is this user. Answer with
   * `answers: { [split]: person }` in the next call; one answer covers every
   * split with the same friend.
   */
  question: { split: string; title: string; people: { id: string; name: string }[] } | null;
}

/**
 * Splits from the iPhone app. Can be repeated: people and splits keep their
 * ids from there, so the second file of the same couple meets the first
 * one's splits instead of doubling them. Knowing a split's id proves taking
 * part in it: the old app gave it only to the participants.
 */
export async function importIos(ctx: Context, input: Input): Promise<ImportResult> {
  const iosId = /^[^\s"\\]{1,64}$/;
  const people = list(input, "people", 200).map((value, i) => {
    const person = object(value, `people.${i}`);
    return { ios: matching(person, "id", iosId), name: text(person, "name", 200).slice(0, MAX_NAME), id: `p${ctx.newId(12)}` };
  });
  await ctx.db.run(
    `INSERT INTO people (id, owner, name, ios_id, created_at)
     SELECT json_extract(value, '$.id'), :user, json_extract(value, '$.name'), json_extract(value, '$.ios'), :now
       FROM json_each(:people) WHERE true
     ON CONFLICT (owner, ios_id) WHERE ios_id IS NOT NULL DO NOTHING`,
    { user: ctx.user.id, now: ctx.now, people: JSON.stringify(people) },
  );
  const rows = await ctx.db.all<{ id: string; ios_id: string; user_id: number | null }>(
    "SELECT id, ios_id, user_id FROM people WHERE owner = :user AND ios_id IS NOT NULL",
    { user: ctx.user.id },
  );
  const person = new Map(rows.map((row) => [row.ios_id, row.user_id === null ? row.id : userPerson(row.user_id)]));
  person.set(ME, ctx.me);

  const splits = list(input, "splits", MAX_SPLITS).map((value, i) => {
    const raw = object(value, `splits.${i}`);
    const id = `ios-${matching(raw, "id", /^[0-9A-Za-z-]{1,60}$/)}`;
    if (!isCurrency(raw.currency)) throw bad(`splits.${i}.currency`);
    const swap = (from: unknown) => {
      const to = typeof from === "string" ? person.get(from) : undefined;
      if (!to) throw bad(`splits.${i}: unknown person`);
      return to;
    };
    const members = list(raw, "members", 50).map((m) => ({ ...object(m), id: swap(object(m).id) }));
    const lines = list(raw, "lines", 200).map((l) => {
      const line = object(l);
      // What iOS knew: an item is whoever's it is, equally; a fee, a tip or a discount follows the items.
      const { weights: _, ...plain } = line;
      return { ...plain, assignees: line.kind === "item" || line.kind === undefined ? list(line, "assignees", 50).map(swap) : [] };
    });
    const { data, lines: checked } = readSplit(ctx, {
      ...raw, kind: "expense", members, lines, title: String(raw.title ?? "").slice(0, 60), emoji: raw.emoji || "🧾",
    });
    return { id, data, lines: checked };
  });

  const answers = input.answers === undefined ? {} : object(input.answers, "answers");
  const existing = await ctx.db.all<{ id: string; title: string; members: string; created_by: number; seen: number }>(
    `SELECT s.id, s.title, s.members, s.created_by,
            EXISTS (SELECT 1 FROM split_people sp WHERE sp.split_id = s.id AND sp.user_id = :user) AS seen
       FROM splits s WHERE s.id IN (SELECT value FROM json_each(:ids))`,
    { user: ctx.user.id, ids: JSON.stringify(splits.map((s) => s.id)) },
  );

  let question: ImportResult["question"] = null;
  for (const split of existing) {
    if (split.seen || split.created_by === 0) continue;
    // An earlier answer in this loop may have opened this one as well.
    const seen = await ctx.db.get("SELECT 1 FROM split_people WHERE split_id = :id AND user_id = :user", { id: split.id, user: ctx.user.id });
    if (seen) continue;
    const free = await ctx.db.all<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM split_people sp JOIN people p ON p.id = sp.person
        WHERE sp.split_id = :id AND sp.gone = 0 AND p.user_id IS NULL ORDER BY p.name, p.id`,
      { id: split.id },
    );
    const answer = answers[split.id];
    const me = free.length === 1 && (JSON.parse(split.members) as Member[]).length === 2 ? free[0]!.id
      : free.some(({ id }) => id === answer) ? (answer as string)
      : null;
    if (me === null) {
      if (free.length > 0) question ??= { split: split.id, title: split.title, people: free };
      continue;
    }
    await link(ctx, me, ctx.user.id);
    // The other one of a couple is whoever imported it first.
    const mine = splits.find((s) => s.id === split.id)!;
    const others = mine.data.members.filter((m) => m.id !== ctx.me);
    if (mine.data.members.length === 2 && others.length === 1 && personUser(others[0]!.id) === null) {
      await link(ctx, others[0]!.id, split.created_by).catch((error: unknown) => {
        if (!(error instanceof ApiError)) throw error;
      });
    }
  }

  const here = new Set(existing.map((s) => s.id));
  const fresh = splits.filter((s) => !here.has(s.id));
  if (fresh.length > 0) await insert(ctx, fresh);
  return { added: fresh.length, known: here.size, question };
}

/**
 * Splits from the file of another app for splitting expenses: the app
 * reads the file and says who its people are, among the user's friends.
 * Can be repeated: a split keeps the key the app worked out from what the
 * file says of it, so a later file of the same group adds only what is new.
 *
 * The key is kept under the user's own name. Two people whose files happen
 * to say the same must not meet in one split: unlike the ids of the iPhone
 * app, what a file says is no secret, and proves nothing.
 *
 * Friends who are here already see the splits they are in, as with any
 * other split, and get one message about all of them rather than one for each.
 *
 * One row of a file is one split between the same people, whoever of them
 * brings it: where somebody who is in it has it from the same row already,
 * a second one would count the same money twice between them. It is left
 * out, and `unseen` says how many of those the user has a share in and
 * cannot see: the friend who brought them knows the user by another name.
 */
export async function importFile(ctx: Context, input: Input): Promise<{ added: number; known: number; unseen: number }> {
  const read = list(input, "splits", MAX_SPLITS).map((value, i) => {
    const raw = object(value, `splits.${i}`);
    // The key first: the splits of one row lie side by side, whoever brought them.
    const id = `x${matching(raw, "id", /^[0-9a-z]{16,32}$/)}-${ctx.user.id}`;
    const { data } = readSplit(ctx, { ...raw, lines: undefined, weights: undefined });
    // A file has no receipt.
    if (data.mode === "items") throw bad(`splits.${i}.mode`);
    return { id, data, lines: [] as SplitLine[] };
  });
  const ids = await resolvePeople(ctx, [...new Set(read.flatMap(({ data }) => data.members.map((m) => m.id)))], new Set());
  const splits = new Map<string, (typeof read)[number]>();
  for (const { id, data, lines } of read) {
    // Two friends of the file may be one person by now: someone added by name who has joined since.
    const members = mergeMembers(data.members, (person) => ids.get(person) ?? person);
    if (checkSplit(data.kind, data.total, members) !== null) continue;
    // As with a payback made in the app: money handed over is said by one of the two.
    if (data.kind === "payback" && !members.some((m) => m.id === ctx.me)) throw bad("members: bad_payback");
    splits.set(id, { id, data: { ...data, members }, lines });
  }

  const existing = await ctx.db.all<{ id: string }>(
    "SELECT id FROM splits WHERE id IN (SELECT value FROM json_each(:ids))",
    { ids: JSON.stringify([...splits.keys()]) },
  );
  const here = new Set(existing.map((s) => s.id));
  const mine = [...splits.values()].filter((s) => !here.has(s.id));
  // The same rows as others brought them, with whoever of this split's people sees each.
  const theirs = mine.length === 0 ? [] : await ctx.db.all<{ id: string; seen: number }>(
    `SELECT json_extract(j.value, '$[0]') AS id, MAX(sp.user_id = :user) AS seen
       FROM json_each(:asked) j
       JOIN split_people sp ON sp.split_id >= json_extract(j.value, '$[1]') AND sp.split_id < json_extract(j.value, '$[2]') AND sp.gone = 0
       JOIN splits s ON s.id = sp.split_id AND s.deleted_at IS NULL
      WHERE sp.user_id = :user
         OR sp.user_id IN (SELECT CASE WHEN m.value LIKE 'u%' THEN CAST(substr(m.value, 2) AS INTEGER) ELSE (SELECT user_id FROM people WHERE id = m.value) END
                             FROM json_each(json_extract(j.value, '$[3]')) m)
      GROUP BY 1`,
    {
      user: ctx.user.id,
      // Between "-" and the sign after it lie the ids of one key.
      asked: JSON.stringify(mine.map(({ id, data }) => { const row = id.slice(0, id.lastIndexOf("-")); return [id, `${row}-`, `${row}.`, data.members.map((m) => m.id)]; })),
    },
  );
  const taken = new Map(theirs.map((s) => [s.id, s.seen === 1]));
  const fresh = mine.filter((s) => !taken.has(s.id));
  if (fresh.length > 0) await insert(ctx, fresh, true);
  const unseen = mine.filter((s) => taken.get(s.id) === false && s.data.members.some((m) => m.id === ctx.me)).length;
  return { added: fresh.length, known: splits.size - fresh.length - unseen, unseen };
}

async function insert(ctx: Context, splits: readonly { id: string; data: ReturnType<typeof readSplit>["data"]; lines: SplitLine[] }[], tell = false): Promise<void> {
  const write = ctx.newId();
  const rows = JSON.stringify(splits.map(({ id, data, lines }) => ({
    ...data, id, members: JSON.stringify(data.members), lines: lines.length > 0 ? JSON.stringify(lines) : null,
  })));
  const seen = JSON.stringify(splits.flatMap(({ id, data }) =>
    [...new Set([...data.members.map((m) => m.id), ctx.me])].map((person) => [id, person])));
  const field = (name: string) => `json_extract(j.value, '$.${name}')`;
  const params = { write, user: ctx.user.id, now: ctx.now, ms: ctx.ms };
  await ctx.db.batch([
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
            SELECT id, 1, :now, :user, 'created' FROM splits WHERE write_id = :write
            ON CONFLICT (split_id, version) DO NOTHING`,
      params: { now: ctx.now, user: ctx.user.id, write },
    },
    ...(tell ? [{
      // One message for each friend who is here, about all the splits of theirs: more of them, brought soon after, add to it.
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT sp.user_id || '/import/' || :user, sp.user_id, 'imported', json_object('count', COUNT(DISTINCT sp.split_id)), :user, :at
              FROM split_people sp JOIN splits s ON s.id = sp.split_id AND s.write_id = :write
             WHERE sp.gone = 0 AND sp.user_id IS NOT NULL AND sp.user_id <> :user
             GROUP BY sp.user_id
            ON CONFLICT (key) DO UPDATE SET attempts = 0, send_at = excluded.send_at,
              ref = json_object('count', json_extract(outbox.ref, '$.count') + json_extract(excluded.ref, '$.count'))`,
      params: { user: ctx.user.id, write, at: ctx.now + IMPORT_DELAY },
    }] : []),
    ctx.count(tell ? "splits_from_files" : "splits_imported", splits.length),
  ]);
}
