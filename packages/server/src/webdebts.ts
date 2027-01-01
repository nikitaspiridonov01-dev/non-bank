// Everything one person shares with a friend who isn't on Telegram, in a
// browser: what stands between the two, the splits it comes from, and "I
// paid" for all of it. The link is made for one friend, so the page knows who
// is looking; its token is all they have. Whoever gets the money hears about
// a payment at once and can take it back.

import { type Member, type SplitKind, between, mergeMembers, randomId, stableId } from "../../core/src/index.ts";
import { type Context, type Platform, appLink, countEvent, debtsLink } from "./context.ts";
import type { Statement } from "./db.ts";
import { ApiError } from "./errors.ts";
import { shiftsWith } from "./groups.ts";
import { ID, type Input, PERSON, matching } from "./input.ts";
import type { WebPaid } from "./messages.ts";
import { type SplitRow, claimOnPage } from "./splits.ts";
import { type Found, type WebSplit, viewOf } from "./web.ts";

const LIFETIME = 90 * 86_400;
/** A link that expires within this time is replaced by a fresh one. */
const RENEW = 14 * 86_400;
/** After this many payments marked here were taken back within a month, only the app can mark one. */
const MAX_MARKS = 3;
const MONTH = 30 * 86_400;
/** Splits read to know what stands between the two. With more, nothing is marked from the web. */
const MAX_SHARED = 2000;
/** Splits the page lists, the newest ones. */
const LISTED = 60;

/** The same page by one token: `web` opens it in a browser, `url` in the app, for a friend who is on Telegram after all. */
export interface DebtLink {
  token: string;
  url: string;
  web: string;
}

/** A link to everything the user shares with one friend they added by name. */
export async function createDebtLink(ctx: Context, input: Input): Promise<DebtLink> {
  const person = matching(input, "person", PERSON);
  // A friend who is on Telegram has all of it in their app.
  const named = await ctx.db.get(
    "SELECT 1 FROM people WHERE id = :person AND owner = :user AND user_id IS NULL", { person, user: ctx.user.id },
  );
  if (!named) throw new ApiError("not_found", "person");
  const existing = await ctx.db.get<{ token: string }>(
    "SELECT token FROM invites WHERE owner = :user AND person = :person AND expires_at > :soon ORDER BY expires_at DESC LIMIT 1",
    { user: ctx.user.id, person, soon: ctx.now + RENEW },
  );
  const token = existing?.token ?? ctx.newId(22);
  if (!existing) {
    await ctx.db.run(
      "INSERT INTO invites (token, owner, split_id, person, created_at, expires_at) VALUES (:token, :user, '', :person, :now, :until)",
      { token, user: ctx.user.id, person, now: ctx.now, until: ctx.now + LIFETIME },
    );
  }
  return { token, url: appLink(ctx.bot, `i_${token}`), web: debtsLink(ctx.site, token) };
}

/** What stands between the two in one currency. */
export interface WebSum {
  currency: string;
  /** Positive: the visitor owes the one who sent the link. */
  amount: number;
  /** Whether "I paid" can be recorded for it. */
  canMark: boolean;
  /**
   * The payment marked on this page that explains how things stand: "paid"
   * when nothing has happened since and the two are even; "cancelled" when
   * the one who was to get it took it back and the debt is open again.
   */
  last: { amount: number; at: number; state: "paid" | "cancelled" } | null;
}

/** One of the splits the two share. */
export interface WebShared {
  id: string;
  kind: SplitKind;
  title: string;
  emoji: string;
  /** Unix seconds. */
  date: number;
  currency: string;
  /** What it moved between the two. Positive: the visitor owes more by it. */
  moved: number;
  /** A receipt that waits for its people to tick what they had: nothing has moved by it yet. */
  waits?: true;
}

export interface WebDebts {
  /** Who sent the link, by the name they have, and the language their app is in: for a visitor who doesn't say which one they read. */
  from: string;
  lang: string;
  /** When any of it was last changed, in milliseconds. */
  changed: number;
  /** The visitor, as the one who sent the link calls them. */
  name: string;
  /** The two as the splits name them, for their pictures. */
  owner: string;
  person: string;
  /** The bot's username, for the way into the app. */
  bot: string;
  /** Where to pay the one who sent the link, in their words (account.ts); empty when they haven't said. */
  pay: string;
  /** The friend is on Telegram by now: all of it is in their app, and the page has nothing to show. */
  joined: boolean;
  /** Currencies with something open, and those where the last thing was a payment marked here. */
  sums: WebSum[];
  /**
   * Groups whose debts are put into fewer transfers, by name, where that
   * changes a sum: the visitor owes the one who sent the link what they
   * shared with somebody else, or owes somebody else what these two shared.
   */
  groups: string[];
  /** Newest first. */
  splits: WebShared[];
  /** Older ones that are not listed. */
  more: number;
}

interface Link {
  owner: number;
  person: string;
  sender: string;
  lang: string;
  zone: string | null;
  details: string | null;
  name: string;
  user_id: number | null;
}

interface Opened {
  link: Link;
  view: WebDebts;
}

/** The page behind a link. Throws "invite_expired" for a link that doesn't work, whatever the reason. */
export async function openWebDebts(platform: Platform, token: string): Promise<WebDebts> {
  return (await open(platform, token)).view;
}

/**
 * One of the listed splits, as its own page shows it. Only to read: on the
 * way from this link everything is paid at once, on the page above it. All
 * but a receipt that waits for its people to tick what they had: the
 * visitor says theirs there (`claimOnWebDebts`).
 */
export async function openWebDebtSplit(platform: Platform, token: string, id: string): Promise<{ view: WebSplit; debts: WebDebts }> {
  const { link, view: debts } = await open(platform, token);
  const { view } = await viewOf(platform, await findShared(platform, link, id), link.person);
  return { view, debts };
}

/**
 * "These were mine" on the page of one of the listed splits, a receipt that
 * waits for it: what the friend the link is for had of it. As on the split's
 * own page (web.ts); throws "conflict" once it waits no more.
 */
export async function claimOnWebDebts(platform: Platform, token: string, id: string, items: readonly unknown[]): Promise<void> {
  const link = await findLink(platform, token);
  const { split } = await findShared(platform, link, id);
  await claimOnPage(platform, split.id, link.person, link.name, items);
}

/** One of the splits a link to everything shared gives a look at, with the time zone of whoever made the link. */
export async function findSharedSplit(platform: Platform, token: string, id: string): Promise<Found & { zone: string | null }> {
  const link = await findLink(platform, token);
  return { ...await findShared(platform, link, id), zone: link.zone };
}

async function findShared(platform: Platform, link: Link, id: string): Promise<Found> {
  if (link.user_id !== null || !ID.test(id)) throw new ApiError("invite_expired");
  const split = await platform.db.get<SplitRow>(
    `SELECT s.* FROM splits s JOIN split_people sp ON sp.split_id = s.id
      WHERE s.id = :id AND s.deleted_at IS NULL AND s.kind = 'expense' AND sp.person = :person AND sp.gone = 0`,
    { id, person: link.person },
  );
  if (!split) throw new ApiError("invite_expired");
  return { split, owner: link.owner, inviter: link.sender, lang: link.lang };
}

/**
 * "I paid": a payback from the visitor to the one who sent the link, for what
 * is open between them in one currency, and never more than that. `asked` is
 * what the button said: a split added in the meantime is not paid by it.
 * The one who gets the money is told and can take it back, in the message or
 * in the app. Sent twice, it counts once.
 */
export async function markDebtsPaidOnWeb(
  platform: Platform, token: string, currency: string, asked: number,
): Promise<{ marked: boolean; view: WebDebts }> {
  const { link, view } = await open(platform, token);
  const sum = view.sums.find((each) => each.currency === currency);
  if (!sum?.canMark || !Number.isSafeInteger(asked) || asked <= 0) return { marked: false, view };

  const now = Math.floor(platform.now() / 1000);
  // Later than anything the two share, also when the clock hasn't moved since: the next one is named after it.
  const ms = Math.max(platform.now(), view.changed + 1);
  const total = Math.min(asked, sum.amount);
  const to = `u${link.owner}`;
  // Named after what it was marked on: sent twice, or from two windows at once, it is one payback.
  const id = stableId("d", String(link.owner), link.person, currency, String(view.changed));
  const write = randomId(16, platform.random);
  const members: Member[] = [{ id: link.person, paid: total, owed: 0 }, { id: to, paid: 0, owed: total }];
  const message: WebPaid = { id, name: link.name, to: null, title: "", amount: total, currency, all: true };
  const guard = "EXISTS (SELECT 1 FROM splits WHERE id = :id AND write_id = :write)";
  const statements: Statement[] = [
    {
      sql: `INSERT INTO splits (id, kind, mode, title, emoji, category, note, currency, total, date, members, lines,
                created_by, created_at, updated_by, changed_at, version, write_id)
            VALUES (:id, 'payback', 'amounts', '', '💸', 'payback', :note, :currency, :total, :now, :members, NULL,
                0, :now, 0, :ms, 1, :write)
            ON CONFLICT (id) DO NOTHING`,
      params: {
        id, write, now, ms, total, currency, members: JSON.stringify(members),
        note: `${link.name} marked this as paid on the web page of everything you share.`,
      },
    },
    {
      sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
            SELECT :id, j.value, CASE WHEN j.value LIKE 'u%' THEN CAST(substr(j.value, 2) AS INTEGER) ELSE NULL END, 0, :ms
              FROM json_each(:people) j WHERE ${guard}
            ON CONFLICT (split_id, person) DO NOTHING`,
      params: { id, write, ms, people: JSON.stringify([link.person, to]) },
    },
    {
      sql: `INSERT INTO changes (split_id, version, at, by_user, kind, diff)
            SELECT :id, 1, :now, 0, 'created', :diff WHERE ${guard}
            ON CONFLICT (split_id, version) DO NOTHING`,
      params: { id, write, now, diff: JSON.stringify([["web", null, link.person]]) },
    },
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT :key, :told, 'web_paid', :ref, 0, :now WHERE ${guard}
            ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, ref = excluded.ref, actor = 0, attempts = 0, send_at = excluded.send_at`,
      params: { id, write, now, told: link.owner, key: `${link.owner}/split/${id}`, ref: JSON.stringify(message) },
    },
    countEvent(ms, "web_paid"),
  ];
  const [saved] = await platform.db.batch(statements);
  return { marked: saved !== 0, view: await openWebDebts(platform, token) };
}

/** A payback that "I paid" on this page has made. */
const madeHere = (row: { id: string; kind: string; created_by: number }): boolean =>
  row.created_by === 0 && row.kind === "payback" && row.id.startsWith("d");

async function findLink(platform: Platform, token: string): Promise<Link> {
  if (!ID.test(token)) throw new ApiError("invite_expired");
  const link = await platform.db.get<Link>(
    `SELECT i.owner, i.person, u.name AS sender, u.lang, u.zone, u.details, p.name, p.user_id
       FROM invites i JOIN users u ON u.id = i.owner JOIN people p ON p.id = i.person AND p.owner = i.owner
      WHERE i.token = :token AND i.expires_at > :now AND i.person IS NOT NULL`,
    { token, now: Math.floor(platform.now() / 1000) },
  );
  if (!link) throw new ApiError("invite_expired");
  return link;
}

async function open(platform: Platform, token: string): Promise<Opened> {
  const { db } = platform;
  const now = Math.floor(platform.now() / 1000);
  const link = await findLink(platform, token);
  const owner = `u${link.owner}`;
  const view: WebDebts = {
    from: link.sender, lang: link.lang, changed: 0, name: link.name, owner, person: link.person, bot: platform.bot, pay: link.user_id === null ? link.details ?? "" : "",
    joined: link.user_id !== null, sums: [], groups: [], splits: [], more: 0,
  };
  if (view.joined) return { link, view };

  // What the two share, the newest first. Payments marked here are read even when they were taken back: the page says so.
  const rows = await db.all<{
    id: string; kind: SplitKind; title: string; emoji: string; currency: string; date: number; members: string;
    created_by: number; deleted_at: number | null; changed_at: number; people: string; waiting: string | null;
  }>(
    `SELECT s.id, s.kind, s.title, s.emoji, s.currency, s.date, s.members, s.created_by, s.deleted_at, s.changed_at, s.waiting,
            (SELECT json_group_array(json_array(x.person, x.user_id)) FROM split_people x
              WHERE x.split_id = s.id AND x.gone = 0) AS people
       FROM split_people sp JOIN splits s ON s.id = sp.split_id
      WHERE sp.person = :person AND sp.gone = 0 AND s.date <= :now
        AND (s.deleted_at IS NULL OR (s.created_by = 0 AND s.kind = 'payback'))
      ORDER BY s.date DESC, s.id DESC LIMIT :limit`,
    { person: link.person, now, limit: MAX_SHARED + 1 },
  );
  const tooMany = rows.length > MAX_SHARED;

  const open = new Map<string, number>();
  const last = new Map<string, NonNullable<WebSum["last"]> & { changed: number }>();
  /** By currency: the latest change of anything that counts, and of a payment by the visitor. */
  const latest = new Map<string, number>();
  const paidBack = new Map<string, number>();
  let takenBack = 0;
  for (const row of rows) {
    view.changed = Math.max(view.changed, row.changed_at);
    const total = () => (JSON.parse(row.members) as Member[]).reduce((sum, member) => sum + member.paid, 0);
    if (madeHere(row)) {
      const known = last.get(row.currency);
      if (!known || row.changed_at > known.changed) {
        last.set(row.currency, {
          amount: total(), at: Math.floor(row.changed_at / 1000), state: row.deleted_at === null ? "paid" : "cancelled", changed: row.changed_at,
        });
      }
      if (row.deleted_at !== null && row.deleted_at > now - MONTH) takenBack += 1;
    }
    if (row.deleted_at !== null) continue;
    const there = new Map(JSON.parse(row.people) as [string, number | null][]);
    const members = mergeMembers(JSON.parse(row.members) as Member[], (id) => {
      const user = there.get(id);
      return user === null || user === undefined ? id : `u${user}`;
    });
    // A split the one who sent the link has no part in is between the friend and others.
    if (!members.some((member) => member.id === owner)) continue;
    const moved = between(members, owner, link.person);
    open.set(row.currency, (open.get(row.currency) ?? 0) + moved);
    latest.set(row.currency, Math.max(latest.get(row.currency) ?? 0, row.changed_at));
    if (row.kind === "payback" && moved < 0) paidBack.set(row.currency, Math.max(paidBack.get(row.currency) ?? 0, row.changed_at));
    if (view.splits.length < LISTED) {
      view.splits.push({ id: row.id, kind: row.kind, title: row.title, emoji: row.emoji, date: row.date, currency: row.currency, moved, ...(row.waiting === null ? {} : { waits: true as const }) });
    } else {
      view.more += 1;
    }
  }

  // As the app of the one who sent the link has it: with what the plans of their groups move to this friend, or away from them.
  const moved = await shiftsWith(db, link.owner, link.person);
  for (const [currency, amount] of Object.entries(moved.sums)) open.set(currency, (open.get(currency) ?? 0) + amount);
  view.groups = moved.groups;

  for (const [currency, amount] of open) {
    const marked = last.get(currency);
    // A payment marked here is worth a word while it is the last thing that happened: the two are even by it,
    // or it was taken back not long ago and nothing was paid since.
    const tells = marked !== undefined && (marked.state === "paid"
      ? amount === 0 && marked.changed >= (latest.get(currency) ?? 0)
      : amount > 0 && marked.changed > (paidBack.get(currency) ?? 0) && marked.at > now - MONTH);
    // Even, and not by a payment marked here: there is nothing to say about this currency.
    if (amount === 0 && !tells) continue;
    view.sums.push({
      currency, amount, canMark: amount > 0 && !tooMany && takenBack < MAX_MARKS,
      last: tells ? { amount: marked.amount, at: marked.at, state: marked.state } : null,
    });
  }
  // What the visitor owes first, then what they are owed, then what is even.
  const rank = ({ amount }: WebSum) => (amount > 0 ? 0 : amount < 0 ? 1 : 2);
  view.sums.sort((a, b) => rank(a) - rank(b) || (a.currency < b.currency ? -1 : 1));
  return { link, view };
}
