// A split for someone without Telegram: what its link shows in a browser, and
// "I paid". The link's token is all a visitor has. There is no account behind
// it, so they say which of the names is theirs, and whoever gets the money
// hears about it at once and can take it back.

import {
  type Member, type SplitKind, type SplitLine, type SplitMode, type Transfer, type Waiting, between, mergeMembers, randomId, stableId, transfers,
} from "../../core/src/index.ts";
import { type Platform, countEvent } from "./context.ts";
import type { Statement } from "./db.ts";
import { ApiError } from "./errors.ts";
import { ID } from "./input.ts";
import type { WebPaid } from "./messages.ts";
import { type SplitRow, claimOnPage, relabel } from "./splits.ts";

/** A payment can be marked, taken back and marked again; after this many times only the app can. */
const MAX_MARKS = 3;
/** Splits read to know what stands between two people. With more, nothing is marked from the web. */
const MAX_SHARED = 2000;

/** What one visitor owes one member for this split. */
export interface WebDebt {
  to: string;
  /** By the split itself. */
  amount: number;
  /**
   * open: can be marked as paid. paid: they marked it. cancelled: the one who
   * was to get the money said it hasn't come. settled: nothing is left
   * between the two, whatever this split says.
   */
  state: "open" | "paid" | "cancelled" | "settled";
  /** What "I paid" would record now. */
  left: number;
  /** What is marked as paid, and when (unix seconds). */
  paid: number;
  paidAt: number | null;
  /** False when there is nothing to mark, or it was taken back too often. */
  canMark: boolean;
}

/** Someone a visitor can be: added by name, not on Telegram. */
export interface WebPerson {
  id: string;
  name: string;
  owed: number;
  paid: number;
  debts: WebDebt[];
}

export interface WebSplit {
  id: string;
  kind: SplitKind;
  /** Only by items does a line belong to somebody. */
  mode: SplitMode;
  title: string;
  emoji: string;
  total: number;
  currency: string;
  date: number;
  /** Who sent the link, and the language their app is in: for a visitor who doesn't say which one they read. */
  from: string;
  lang: string;
  /** Which edition of the split it is: one more with every change. */
  version: number;
  /** The bot's username, for the way into the app. */
  bot: string;
  /** `pay`: where to pay them, in their words (account.ts), if they have said. */
  members: { id: string; name: string; paid: number; owed: number; pay?: string }[];
  transfers: Transfer[];
  lines: SplitLine[];
  /** When it was bought, as the receipt says (core's bought.ts). */
  bought: string | null;
  people: WebPerson[];
  /**
   * It waits for its people to tick what they had of the receipt: who of
   * them is still to. Until then nobody owes anybody. Null for a split
   * that is shared out.
   */
  waiting: string[] | null;
}

interface Mark {
  id: string;
  total: number;
  version: number;
  deleted_at: number | null;
  changed_at: number;
}

interface Opened {
  view: WebSplit;
  /** Who made the link. */
  owner: number;
  marks: ReadonlyMap<string, Mark>;
}

/** A split and the link it was reached by. */
export interface Found {
  split: SplitRow;
  /** Who made the link: their id, their name as they have it, and the language of their app. */
  owner: number;
  inviter: string;
  lang: string;
}

/** The split behind a link. Throws "invite_expired" for a link that doesn't work, whatever the reason. */
export async function openWebSplit(platform: Platform, token: string): Promise<WebSplit> {
  return (await open(platform, token)).view;
}

/** Counts a visit to a page: of a split, or of everything shared with a friend. */
export async function countWebVisit(platform: Platform, page: "split" | "debts" = "split"): Promise<void> {
  const { sql, params } = countEvent(platform.now(), page === "split" ? "web_views" : "web_debts_views");
  await platform.db.run(sql, params);
}

/**
 * "I paid": a payback from `person` to `to`, as if they had handed the money
 * over. It counts at once. The one who gets the money is told and can take
 * it back, in the message or in the app. Marking what is already marked
 * changes nothing.
 */
export async function markPaidOnWeb(
  platform: Platform, token: string, person: string, to: string,
): Promise<{ marked: boolean; view: WebSplit }> {
  const { view, owner, marks } = await open(platform, token);
  const payer = view.people.find(({ id }) => id === person);
  const debt = payer?.debts.find((each) => each.to === to);
  if (!payer || !debt) throw new ApiError("not_found", "person");
  if (!debt.canMark) return { marked: false, view };

  const ms = platform.now();
  const now = Math.floor(ms / 1000);
  const id = markId(view.id, person, to);
  const before = marks.get(id);
  const total = debt.paid + debt.left;
  const write = randomId(16, platform.random);
  // Whoever gets the money sees the payback in their app. When they aren't
  // on Telegram either, the one who sent the link does, and can take it back.
  const receiver = /^u[1-9]\d{0,15}$/.test(to) ? Number(to.slice(1)) : null;
  const told = receiver ?? owner;
  const receiverName = view.members.find((member) => member.id === to)?.name ?? "Someone";
  const members: Member[] = [{ id: person, paid: total, owed: 0 }, { id: to, paid: 0, owed: total }];
  const message: WebPaid = {
    id, name: payer.name, to: receiver === null ? receiverName : null, title: view.title, amount: total, currency: view.currency,
  };
  const guard = "EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)";
  const statements: Statement[] = [
    {
      sql: `INSERT INTO splits (id, kind, mode, title, emoji, category, note, currency, total, date, members, lines,
                created_by, created_at, updated_by, changed_at, version, write_id)
            VALUES (:id, 'payback', 'amounts', '', '💸', 'payback', :note, :currency, :total, :now, :members, NULL,
                0, :now, 0, :ms, 1, :write)
            ON CONFLICT (id) DO UPDATE SET total = excluded.total, members = excluded.members, date = excluded.date,
                note = excluded.note, deleted_at = NULL, updated_by = 0, changed_at = excluded.changed_at,
                version = splits.version + 1, write_id = excluded.write_id
             WHERE splits.version = :base AND splits.created_by = 0 AND splits.kind = 'payback'`,
      params: {
        id, write, now, ms, total, currency: view.currency, members: JSON.stringify(members), base: before?.version ?? 0,
        note: `${payer.name} marked this as paid on the web page of “${view.title || "a split"}”.`,
      },
    },
    {
      sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
            SELECT :id, j.value,
                   CASE WHEN j.value LIKE 'u%' THEN CAST(substr(j.value, 2) AS INTEGER)
                        ELSE (SELECT user_id FROM people WHERE id = j.value) END,
                   0, :ms
              FROM json_each(:people) j WHERE ${guard}
            ON CONFLICT (split_id, person) DO UPDATE SET gone = 0, user_id = excluded.user_id, changed_at = excluded.changed_at`,
      params: { id, write, ms, people: JSON.stringify([...new Set([person, to, `u${told}`])]) },
    },
    // Paid in the group the split is in, for those who have it in one.
    {
      sql: `UPDATE split_people SET group_id = (SELECT max(paid.group_id) FROM split_people paid WHERE paid.split_id = :of AND paid.user_id = split_people.user_id AND paid.gone = 0)
             WHERE split_id = :id AND user_id IS NOT NULL AND ${guard}`,
      params: { id, write, of: view.id },
    },
    {
      sql: `INSERT INTO changes (split_id, version, at, by_user, kind, diff)
            SELECT :id, :version, :now, 0, :kind, :diff WHERE ${guard}
            ON CONFLICT (split_id, version) DO NOTHING`,
      params: {
        id, write, now, version: (before?.version ?? 0) + 1, diff: JSON.stringify([["web", null, person]]),
        kind: !before ? "created" : before.deleted_at === null ? "edited" : "restored",
      },
    },
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT :key, :told, 'web_paid', :ref, 0, :now WHERE ${guard}
            ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, ref = excluded.ref, actor = 0, attempts = 0, send_at = excluded.send_at`,
      params: { id, write, now, told, key: `${told}/split/${id}`, ref: JSON.stringify(message) },
    },
    countEvent(ms, "web_paid"),
  ];
  const [saved] = await platform.db.batch(statements);
  // Someone was quicker with the same payment: nothing to add.
  return { marked: saved !== 0, view: await openWebSplit(platform, token) };
}

/**
 * "These were mine", on the page of a split that waits for its people to
 * tick their own: what one of them without Telegram had of the receipt. The
 * same word as in the app (splits.ts), under the name they picked on the
 * page; they may say it again for as long as the split waits. Throws
 * "conflict" once it waits no more.
 */
export async function claimOnWeb(platform: Platform, token: string, person: string, items: readonly unknown[]): Promise<void> {
  const { view } = await open(platform, token);
  const me = view.people.find(({ id }) => id === person);
  if (!me) throw new ApiError("not_found", "person");
  await claimOnPage(platform, view.id, person, me.name, items);
}

/** The payback that stands for "this person paid that one for this split". There is one. */
function markId(split: string, person: string, to: string): string {
  return stableId("w", split, person, to);
}

/** The split a link leads to, with the time zone of whoever made the link. */
export async function findSplit(platform: Platform, token: string): Promise<Found & { zone: string | null }> {
  const now = Math.floor(platform.now() / 1000);
  if (!ID.test(token)) throw new ApiError("invite_expired");
  const split = await platform.db.get<SplitRow & { inviter: string; owner: number; lang: string; zone: string | null }>(
    `SELECT s.*, u.name AS inviter, u.lang, u.zone, i.owner FROM invites i JOIN splits s ON s.id = i.split_id AND s.deleted_at IS NULL
       JOIN users u ON u.id = i.owner
      WHERE i.token = :token AND i.expires_at > :now AND s.kind = 'expense'`,
    { token, now },
  );
  if (!split) throw new ApiError("invite_expired");
  return { split, owner: split.owner, inviter: split.inviter, lang: split.lang, zone: split.zone };
}

const open = async (platform: Platform, token: string): Promise<Opened> => viewOf(platform, await findSplit(platform, token));

/** Somebody in a split or in a group, with every name there is for them. */
export interface NamedRow { id: string; user_id: number | null; contact: string | null; owner: number | null; telegram: string | null; own: string | null }

/**
 * What everyone is called on what a link shows, by the ids of today: what
 * the one who sent the link (`owner`) calls them, then what they call
 * themselves.
 */
export function namesFor(rows: readonly NamedRow[], owner: number): ReadonlyMap<string, { name: string }> {
  const names = new Map<string, { name: string; rank: number }>();
  for (const row of rows) {
    const id = row.user_id === null ? row.id : `u${row.user_id}`;
    const [name, rank] =
      row.owner === owner && row.contact ? [row.contact, 0]
      : row.own ? [row.own, 1]
      : row.telegram ? [row.telegram, 2]
      : [row.contact ?? "Someone", 3];
    const known = names.get(id);
    if (!known || rank < known.rank) names.set(id, { name, rank });
  }
  return names;
}

/**
 * Who is in a split, each of them once, however many of their names are in
 * it. `names`: see `namesFor`. `pay`: where to pay those who have said.
 */
async function membersOf(platform: Platform, split: SplitRow, owner: number): Promise<{
  members: Member[]; current: (id: string) => string; names: ReadonlyMap<string, { name: string }>; pay: ReadonlyMap<string, string>;
}> {
  const rows = await platform.db.all<NamedRow & { details: string | null }>(
    `SELECT sp.person AS id, sp.user_id, p.name AS contact, p.owner, u.name AS telegram, u.details,
            (SELECT c.name FROM people c WHERE c.owner = :owner AND c.user_id = sp.user_id ORDER BY c.created_at, c.id LIMIT 1) AS own
       FROM split_people sp LEFT JOIN people p ON p.id = sp.person LEFT JOIN users u ON u.id = sp.user_id
      WHERE sp.split_id = :split AND sp.gone = 0`,
    { split: split.id, owner },
  );
  const users = new Map(rows.map((row) => [row.id, row.user_id]));
  const current = (id: string) => {
    const user = users.get(id);
    return user === null || user === undefined ? id : `u${user}`;
  };
  const pay = new Map(rows.flatMap((row) => (row.details ? [[current(row.id), row.details] as const] : [])));
  return { members: mergeMembers(JSON.parse(split.members) as Member[], current), current, names: namesFor(rows, owner), pay };
}

/**
 * What a split's page shows. With `only`, the visitor is known to be that
 * one of its people: nobody else can be picked on the page.
 */
export async function viewOf(platform: Platform, { split, owner, inviter, lang }: Found, only?: string): Promise<Opened> {
  const { db } = platform;
  const now = Math.floor(platform.now() / 1000);
  const { members, current, names, pay } = await membersOf(platform, split, owner);
  const nameOf = (id: string) => names.get(id)?.name ?? "Someone";
  const owes = transfers(members);
  const free = members.filter((member) => member.id.startsWith("p") && (only === undefined || member.id === only));
  const debtsOf = (person: string) => owes.filter((transfer) => transfer.from === person);

  // What stands between each of them and whoever they owe, over everything
  // they share: a debt that was settled in the app is not open here.
  const standing = new Map<string, number>();
  const shared = free.length === 0 ? [] : await db.all<{ person: string; members: string; people: string }>(
    `SELECT sp.person, s.members,
            (SELECT json_group_array(json_array(x.person, x.user_id)) FROM split_people x
              WHERE x.split_id = s.id AND x.gone = 0) AS people
       FROM split_people sp JOIN splits s ON s.id = sp.split_id
      WHERE sp.person IN (SELECT value FROM json_each(:ids)) AND sp.gone = 0 AND s.deleted_at IS NULL
        AND s.currency = :currency AND (s.date <= :now OR s.id = :split)
      LIMIT :limit`,
    { ids: JSON.stringify(free.map((member) => member.id)), currency: split.currency, now, split: split.id, limit: MAX_SHARED + 1 },
  );
  for (const row of shared) {
    const there = new Map(JSON.parse(row.people) as [string, number | null][]);
    const merged = mergeMembers(JSON.parse(row.members) as Member[], (id) => {
      const user = there.get(id);
      return user === null || user === undefined ? id : `u${user}`;
    });
    for (const { to } of debtsOf(row.person)) {
      const key = `${row.person} ${to}`;
      standing.set(key, (standing.get(key) ?? 0) + between(merged, to, row.person));
    }
  }
  const tooMany = shared.length > MAX_SHARED;

  const wanted = free.flatMap((member) => debtsOf(member.id).map(({ to }) => markId(split.id, member.id, to)));
  const marks = new Map((wanted.length === 0 ? [] : await db.all<Mark>(
    `SELECT id, total, version, deleted_at, changed_at FROM splits
      WHERE id IN (SELECT value FROM json_each(:ids)) AND created_by = 0 AND kind = 'payback'`,
    { ids: JSON.stringify(wanted) },
  )).map((mark) => [mark.id, mark]));

  const people = free.map((member): WebPerson => ({
    id: member.id, name: nameOf(member.id), owed: member.owed, paid: member.paid,
    debts: debtsOf(member.id).map(({ to, amount }): WebDebt => {
      const mark = marks.get(markId(split.id, member.id, to));
      const live = mark && mark.deleted_at === null ? mark : null;
      const open = Math.max(0, standing.get(`${member.id} ${to}`) ?? 0);
      const left = Math.min(Math.max(0, amount - (live?.total ?? 0)), open);
      return {
        to, amount, left,
        state: live ? "paid" : left === 0 ? "settled" : mark ? "cancelled" : "open",
        paid: live?.total ?? 0,
        paidAt: live ? Math.floor(live.changed_at / 1000) : null,
        canMark: left > 0 && !tooMany && (mark?.version ?? 0) < MAX_MARKS * 2,
      };
    }),
  }));

  const lines = relabel(JSON.parse(split.lines ?? "[]") as SplitLine[], current)
    .map((line) => ({ ...line, assignees: [...new Set(line.assignees)] }));
  return {
    owner, marks,
    view: {
      id: split.id, kind: split.kind, mode: split.mode, title: split.title, emoji: split.emoji, total: split.total, currency: split.currency,
      date: split.date, from: inviter, lang, version: split.version, bot: platform.bot,
      members: members.map((member) => ({ ...member, name: nameOf(member.id), ...(pay.has(member.id) ? { pay: pay.get(member.id) } : {}) })),
      transfers: owes, lines, bought: split.bought, people,
      waiting: split.waiting ? [...new Set((JSON.parse(split.waiting) as Waiting).todo.map(current))] : null,
    },
  };
}
