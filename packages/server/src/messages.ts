import { type Member, formatMoney } from "../../core/src/index.ts";
import type { PlanEnded } from "./plans.ts";
import type { Change } from "./splits.ts";

// What the bot writes. English for now: another language is another table
// with the same keys, picked by the user's Telegram language.

export interface Button {
  text: string;
  /** Opens the Mini App at this place. */
  open?: string;
  /** Sent back to the bot, see bot.ts. */
  action?: string;
}

export interface Message {
  /** Telegram HTML. */
  text: string;
  buttons: Button[];
}

/** A row of the outbox with everything its message needs. */
export interface Pending {
  key: string;
  user_id: number;
  kind: string;
  ref: string;
  attempts: number;
  send_at: number;
  actor_name: string | null;
  can_write: number | null;
  muted: number | null;
  /** The split as it is now. `split_kind`: an expense, or money paid back. */
  split_kind: string | null;
  title: string | null;
  emoji: string | null;
  currency: string | null;
  total: number | null;
  members: string | null;
  deleted_at: number | null;
  /** Ids this user has in the split. */
  mine: string | null;
  /** The latest change of it. */
  diff: string | null;
  /** For "joined": the name the person was added under. */
  person_name: string | null;
}

/** What a "web_paid" row of the outbox carries: someone without Telegram marked a debt as paid. */
export interface WebPaid {
  /** The payback this made. */
  id: string;
  name: string;
  /** Who got the money, when it isn't the one this message goes to. */
  to: string | null;
  title: string;
  amount: number;
  currency: string;
  /** Marked for everything the two share, not for one split. */
  all?: boolean;
}

/** The message, or null when there is nothing left to say. */
export function render(row: Pending): Message | null {
  const who = `<b>${escape(row.actor_name ?? "Someone")}</b>`;
  if (row.kind === "reminder") {
    const { id, emoji, text } = JSON.parse(row.ref) as { id: string; emoji: string; text: string };
    return { text: `${escape(emoji)} ${escape(text || "A planned expense")} is due today.`, buttons: [{ text: "Open", open: `r_${id}` }] };
  }
  if (row.kind === "joined") {
    return {
      text: `👋 ${who} joined as ${escape(row.person_name ?? "your friend")} and now sees the splits you share.`,
      buttons: [{ text: "Open", open: "home" }, { text: "That’s not them", action: `unlink ${row.ref}` }],
    };
  }
  if (row.kind === "web_paid") {
    const { id, name, to, title, amount, currency, all } = JSON.parse(row.ref) as WebPaid;
    const whom = to === null ? "" : ` to <b>${escape(to)}</b>`;
    const where = all ? ", on the web page of everything you share" : ` for “${escape(title || "Split")}”, on its web page`;
    return {
      text: `💸 <b>${escape(name)}</b> marked ${money(amount, currency)} as paid back${whom}${where}.`,
      buttons: [{ text: "Open", open: `s_${id}` }, { text: "That’s wrong", action: `undo ${id}` }],
    };
  }
  if (row.kind === "plan_ended") {
    const { title, emoji, why, name } = JSON.parse(row.ref) as PlanEnded;
    const what = `${escape(emoji)} “${escape(title || "Split")}”`;
    const reason = why === "stopped" ? `${who} stopped it`
      : why === "left" ? `<b>${escape(name ?? "Someone")}</b> deleted their account`
      : "someone in it is no longer among your friends";
    return { text: `${what} won’t be added by itself any more: ${reason}.`, buttons: [{ text: "Open", open: "home" }] };
  }
  if (row.kind === "imported") {
    const { count } = JSON.parse(row.ref) as { count: number };
    const what = count === 1 ? "a split you are in. It is" : `${count} splits you are in. They are`;
    return { text: `📥 ${who} brought their history from another app, with ${what} in your list now.`, buttons: [{ text: "Open", open: "home" }] };
  }
  if (row.kind === "nudge") {
    const { person, owes } = JSON.parse(row.ref) as { person: string; owes: [string, number][] };
    const sum = owes.map(([currency, amount]) => formatMoney(amount, currency)).join(" + ");
    return { text: `👋 ${who} reminds you: you owe ${escape(sum)}.`, buttons: [{ text: "Settle up", open: `p_${person}` }] };
  }

  if (row.title === null || row.currency === null || row.members === null || row.total === null) return null;
  const title = `“${escape(row.title || "Split")}”`;
  const open: Button = { text: "Open", open: `s_${row.ref}` };
  const gone = row.deleted_at !== null;
  // Money paid back has no name and no shares: what happens to it is told in words of its own.
  if (row.split_kind === "payback" && (row.kind === "edited" || row.kind === "deleted" || row.kind === "restored")) return paidBack(row, who, open);
  switch (row.kind) {
    case "added":
      // Deleted before the message went out: nothing happened.
      if (gone) return null;
      return {
        text: `${escape(row.emoji ?? "🧾")} ${who} added you to ${title}, ${money(row.total, row.currency)} in total.${standing(row)}`,
        buttons: [open],
      };
    // Made by a plan. "Again" only for what repeats; the others of a single planned one read "added you".
    case "repeated":
      if (gone) return null;
      return { text: `🔁 ${title} from ${who} is here again, ${money(row.total, row.currency)} in total.${standing(row)}`, buttons: [open] };
    case "repeated_own":
      if (gone) return null;
      return { text: `🔁 ${title} is added again, ${money(row.total, row.currency)} in total.${standing(row)}`, buttons: [open] };
    case "planned_own":
      if (gone) return null;
      return { text: `${escape(row.emoji ?? "🧾")} ${title} is added as planned, ${money(row.total, row.currency)} in total.${standing(row)}`, buttons: [open] };
    case "edited": {
      if (gone) return null;
      const news = describe(JSON.parse(row.diff ?? "[]") as Change[], row.currency);
      return { text: `✏️ ${who} changed ${title}${news}.${standing(row)}`, buttons: [open] };
    }
    case "payback": {
      if (gone) return null;
      const own = me(row);
      const amount = money(row.total, row.currency);
      return {
        text: own.owed > 0 ? `💸 ${who} paid you back ${amount}.` : `✅ ${who} marked your ${amount} as paid back.`,
        buttons: [open, { text: "That’s wrong", action: `undo ${row.ref}` }],
      };
    }
    case "deleted":
      return { text: `🗑 ${who} deleted ${title}.`, buttons: [open] };
    case "restored":
      return gone ? null : { text: `↩️ ${who} brought back ${title}.${standing(row)}`, buttons: [open] };
    case "removed":
      return { text: `${who} took you out of ${title}.`, buttons: [] };
    default:
      return null;
  }
}

/**
 * News about money that was paid back: changed, taken back, or brought back
 * again. It is between two people, the one this goes to and the other, and
 * which of them paid is said from where the reader stands.
 */
function paidBack(row: Pending, who: string, open: Button): Message | null {
  const gone = row.deleted_at !== null;
  const amount = money(row.total!, row.currency!);
  const got = me(row).owed > 0;
  if (row.kind === "deleted") {
    // The card is gone with it: what there is to look at is how the two stand now.
    const ids = new Set(JSON.parse(row.mine ?? "[]") as string[]);
    const other = (JSON.parse(row.members!) as Member[]).find((m) => !ids.has(m.id))?.id;
    return {
      text: `↩️ ${who} cancelled the payback of ${amount}. The debt is as it was before.`,
      buttons: other ? [{ text: "Open", open: `p_${other}` }] : [],
    };
  }
  if (gone) return null;
  if (row.kind === "restored") return { text: `↩️ ${who} brought the payback of ${amount} back. It counts again.`, buttons: [open] };
  const changes = JSON.parse(row.diff ?? "[]") as Change[];
  const find = (field: string) => changes.find(([name]) => name === field);
  const paid = (value: unknown) => Number((value as [string, number])[1]);
  // Who paid is the other one now.
  if (changes.some(([field, before, after]) => field === "paid" && paid(before) === 0 && paid(after) > 0)) {
    return { text: `✏️ ${who} turned a payback around: ${amount} now counts as paid ${got ? "to you" : "by you"}.`, buttons: [open] };
  }
  const [total, currency] = [find("total"), find("currency")];
  if (total || currency) {
    const before = money(Number(total?.[1] ?? row.total), String(currency?.[1] ?? row.currency));
    return { text: `✏️ ${who} changed what ${got ? "was paid back to you" : "you paid back"}: ${before} → ${amount}.`, buttons: [open] };
  }
  const what = `${amount} ${got ? "paid back to you" : "you paid back"}`;
  return { text: find("date") ? `✏️ ${who} changed the day of the ${what}.` : `✏️ ${who} changed something about the ${what}.`, buttons: [open] };
}

function me(row: Pending): { paid: number; owed: number } {
  const ids = new Set(JSON.parse(row.mine ?? "[]") as string[]);
  const own = (JSON.parse(row.members!) as Member[]).filter((m) => ids.has(m.id));
  return {
    paid: own.reduce((acc, m) => acc + m.paid, 0),
    owed: own.reduce((acc, m) => acc + m.owed, 0),
  };
}

function standing(row: Pending): string {
  const { paid, owed } = me(row);
  const net = paid - owed;
  if (net < 0) return `\nYou owe ${money(-net, row.currency!)}.`;
  if (net > 0) return `\nYou get back ${money(net, row.currency!)}.`;
  return "";
}

function describe(changes: readonly Change[], currency: string): string {
  const find = (field: string) => changes.find(([name]) => name === field);
  const total = find("total");
  if (total) {
    const before = String(find("currency")?.[1] ?? currency);
    return `: ${money(Number(total[1]), before)} → ${money(Number(total[2]), currency)}`;
  }
  if (find("title")) return `, it was “${escape(String(find("title")![1]))}”`;
  if (find("owed") || find("joined") || find("left")) return ": the shares are different now";
  if (find("paid")) return ": someone else paid";
  return "";
}

function money(amount: number, currency: string): string {
  return escape(formatMoney(amount, currency));
}

export function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
