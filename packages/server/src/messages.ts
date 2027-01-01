import { type GroupRule, type Member, type Waiting, formatMoney } from "../../core/src/index.ts";
import type { PlanEnded } from "./plans.ts";
import type { Change } from "./splits.ts";
import { type Words, wordsFor } from "./words.ts";

// What the bot writes of what happened: which sentence, and what stands in
// it. The sentences themselves are in words.ts, in each language the bot
// speaks, and every message is in the language of the one it goes to.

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
  /** It comes without a sound: the reader has just done what it is about. */
  quiet?: boolean;
}

/** A row of the outbox with everything its message needs. */
export interface Pending {
  key: string;
  user_id: number;
  kind: string;
  ref: string;
  attempts: number;
  send_at: number;
  /** Who it is about; 0 for someone without Telegram, null where it isn't said. */
  actor?: number | null;
  actor_name: string | null;
  can_write: number | null;
  muted: number | null;
  /** The language the reader's app is in, or their Telegram: see words.ts. */
  lang?: string | null;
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
  /** Who it still waits for, to say what they had of its receipt (core's `Waiting`), and how many of its items are nobody's yet. */
  waiting?: string | null;
  loose?: number | null;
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

/** What a "settled" row of the outbox carries: every debt between the two was closed at once (settle.ts). "unsettled": all of it was taken back. */
export interface Settled {
  /** What the ids of the paybacks begin with. */
  id: string;
  /** Each debt that was closed, in its own currency. */
  sums: [currency: string, amount: number][];
  /** What was handed over for all of it. `mine`: by the one who closed them, and so to the reader. */
  paid: { currency: string; amount: number; mine: boolean } | null;
}

/** What a "group_joined" row of the outbox carries: someone came into a group by the reader's link. */
export interface GroupJoined {
  id: string;
  name: string;
  /** What the reader has them as, where it isn't their own name. */
  as: string | null;
  /** The reader's friend they say they are, if they have just said so: they may be wrong. */
  said: string | null;
}

/** What a "group_rule" row of the outbox carries: someone has set another rule for a group that the reader sees (groups.ts). */
export interface GroupRuled {
  id: string;
  name: string;
  /** Which splits come into the group by themselves now. */
  rule: GroupRule;
  /** The rule the reader knows it by: the one it had before the first change they were not told of yet. */
  was: GroupRule;
  /** Nobody is in the group but the reader and the one who set the rule: the two rules that take anything are one then. */
  pair: boolean;
}

/** What a "group_simple" row of the outbox carries: someone has turned the simplifying of a group's debts on or off (groups.ts). */
export interface GroupSimpled {
  id: string;
  name: string;
  /** Its debts are put into fewer transfers now. */
  simple: boolean;
  /** As the reader knows it: what it was before the first change they were not told of yet. */
  was: boolean;
}

/** What a "purchase" row of the outbox carries: the reader's phone told of a payment (purchases.ts). */
export interface Purchased {
  id: string;
  /** Either may be empty: the phone didn't say. */
  shop: string;
  sum: string;
}

/** The message, or null when there is nothing left to say. */
export function render(row: Pending): Message | null {
  const w = wordsFor(row.lang);
  const bold = (name: string | null) => `<b>${escape(name ?? w.someone)}</b>`;
  const quoted = (title: string | null) => w.quote(escape(title || w.split));
  const money = (amount: number, currency: string) => escape(formatMoney(amount, currency, { locale: w.locale }));
  /** Debts in several currencies, one after another: a plus between them would read as a sum. */
  const each = (sums: readonly [string, number][]) =>
    new Intl.ListFormat(w.locale, { type: "conjunction" }).format(sums.map(([currency, amount]) => money(amount, currency)));
  const who = bold(row.actor_name);
  if (row.kind === "reminder") {
    const { id, emoji, text } = JSON.parse(row.ref) as { id: string; emoji: string; text: string };
    return { text: w.reminder(escape(emoji), escape(text || w.plannedExpense)), buttons: [{ text: w.open, open: `r_${id}` }] };
  }
  if (row.kind === "joined") {
    // The name the reader knows them by, unless it is their own: "Dan joined as Dan" says nothing.
    const as = row.person_name === row.actor_name ? null : row.person_name;
    return {
      text: w.joined(who, as === null ? null : escape(as)),
      buttons: [{ text: w.open, open: "home" }, { text: w.notThem, action: `unlink ${row.ref}` }],
    };
  }
  if (row.kind === "group_joined") {
    const { id, name, as, said } = JSON.parse(row.ref) as GroupJoined;
    return {
      text: w.groupJoined(who, w.quote(escape(name)), as === null ? null : escape(as)),
      buttons: [{ text: w.open, open: `g_${id}` }, ...(said === null ? [] : [{ text: w.notThem, action: `unlink ${said}` }])],
    };
  }
  if (row.kind === "group_rule") {
    const { id, name, rule, was, pair } = JSON.parse(row.ref) as GroupRuled;
    const taking = (one: GroupRule) => (one === "marked" ? "marked" : pair ? "pair" : one);
    // Set back before anyone was told of it, or what is the same rule between two people: the group takes what it took.
    if (taking(rule) === taking(was)) return null;
    return { text: w.groupRule[taking(rule)](who, w.quote(escape(name))), buttons: [{ text: w.open, open: `g_${id}` }] };
  }
  if (row.kind === "group_simple") {
    const { id, name, simple, was } = JSON.parse(row.ref) as GroupSimpled;
    // Set back before anyone was told of it.
    if (simple === was) return null;
    return { text: w.groupSimple[simple ? "on" : "off"](who, w.quote(escape(name))), buttons: [{ text: w.open, open: `g_${id}` }] };
  }
  if (row.kind === "web_paid") {
    const { id, name, to, title, amount, currency, all } = JSON.parse(row.ref) as WebPaid;
    return {
      text: w.webPaid(bold(name), money(amount, currency), to === null ? null : bold(to), all ? null : quoted(title)),
      buttons: [{ text: w.open, open: `s_${id}` }, { text: w.wrong, action: `undo ${id}` }],
    };
  }
  if (row.kind === "plan_ended") {
    const { title, emoji, why, name } = JSON.parse(row.ref) as PlanEnded;
    const [picture, what] = [escape(emoji), quoted(title)];
    const text = why === "stopped" ? w.planStopped(picture, what, who) : why === "left" ? w.planLeft(picture, what, bold(name ?? null)) : w.planUnfriended(picture, what);
    return { text, buttons: [{ text: w.open, open: "home" }] };
  }
  if (row.kind === "imported") {
    const { count } = JSON.parse(row.ref) as { count: number };
    return { text: w.imported(who, count), buttons: [{ text: w.open, open: "home" }] };
  }
  if (row.kind === "settled" || row.kind === "unsettled") {
    const { id, sums, paid } = JSON.parse(row.ref) as Settled;
    const all = each(sums);
    const open: Button = { text: w.open, open: row.actor === null ? "home" : `p_u${row.actor}` };
    if (row.kind === "unsettled") return { text: w.settled.cancelled(who, all), buttons: [open] };
    return {
      text: `${w.settled.closed(who, all)}${paid === null ? "" : `\n${(paid.mine ? w.settled.toYou : w.settled.byYou)(money(paid.amount, paid.currency))}`}`,
      buttons: [open, { text: w.wrong, action: `undoall ${id}` }],
    };
  }
  if (row.kind === "purchase") {
    const { id, shop, sum } = JSON.parse(row.ref) as Purchased;
    // As the phone wrote it. Nought is what it says when it doesn't know yet.
    const known = /[1-9\u0661-\u0669\u06f1-\u06f9]/.test(sum);
    return {
      text: w.purchase.told(shop ? bold(shop) : null, known ? escape(sum) : null),
      buttons: known ? [{ text: w.purchase.look, open: `e_${id}` }, { text: w.purchase.split, open: `b_${id}` }] : [{ text: w.purchase.type, open: `b_${id}` }],
      quiet: true,
    };
  }
  if (row.kind === "nudge") {
    const { person, owes } = JSON.parse(row.ref) as { person: string; owes: [string, number][] };
    return { text: w.nudge(who, each(owes)), buttons: [{ text: w.settleUp, open: `p_${person}` }] };
  }

  if (row.title === null || row.currency === null || row.members === null || row.total === null) return null;
  const title = quoted(row.title);
  const total = money(row.total, row.currency);
  const open: Button = { text: w.open, open: `s_${row.ref}` };
  const gone = row.deleted_at !== null;
  const emoji = escape(row.emoji ?? "🧾");
  /** It waits for its people to say what they had of the receipt: who is still to say. */
  const waits = row.waiting ? (JSON.parse(row.waiting) as Waiting).todo : null;
  const own = new Set(JSON.parse(row.mine ?? "[]") as string[]);
  const asked = waits !== null && waits.some((person) => own.has(person));
  /** News of a split that waits is, for someone it waits for, the question of what was theirs: the button leads right to the ticking. */
  const ask = (): Message => asked
    ? { text: w.wait.ask(emoji, who, title, total), buttons: [{ text: w.wait.mark, open: `m_${row.ref}` }] }
    : { text: w.wait.added(emoji, who, title, total), buttons: [open] };
  /** What the split comes to for the reader, on a line of its own under the news. */
  const standing = (): string => {
    const { paid, owed } = me(row);
    const net = paid - owed;
    return net < 0 ? `\n${w.youOwe(money(-net, row.currency!))}` : net > 0 ? `\n${w.youGetBack(money(net, row.currency!))}` : "";
  };
  // Money paid back has no name and no shares: what happens to it is told in words of its own.
  if (row.split_kind === "payback" && (row.kind === "edited" || row.kind === "deleted" || row.kind === "restored")) return paidBack(row, w, who, total, money, open);
  switch (row.kind) {
    case "added":
      // Deleted before the message went out: nothing happened.
      if (gone) return null;
      if (waits) return ask();
      return { text: `${w.added(emoji, who, title, total)}${standing()}`, buttons: [open] };
    // Made by a plan. "Again" only for what repeats; the others of a single planned one read "added you".
    case "repeated":
      if (gone) return null;
      return { text: `${w.repeated(who, title, total)}${standing()}`, buttons: [open] };
    case "repeated_own":
      if (gone) return null;
      return { text: `${w.repeatedOwn(title, total)}${standing()}`, buttons: [open] };
    case "planned_own":
      if (gone) return null;
      return { text: `${w.plannedOwn(emoji, title, total)}${standing()}`, buttons: [open] };
    case "edited": {
      if (gone) return null;
      if (asked) return ask();
      const news = describe(JSON.parse(row.diff ?? "[]") as Change[], row.currency, w, money);
      return { text: `${w.edited(who, title, news)}${standing()}`, buttons: [open] };
    }
    // Someone has said what they had, told to whoever made the split. Shared out by a hand since then: that is other news, and was told.
    case "claim": {
      if (gone || !waits) return null;
      // Said on the web page of the split, by someone without an account: the news of it has their name.
      const web = (JSON.parse(row.diff ?? "[]") as Change[]).find(([field]) => field === "web")?.[1];
      if (waits.length > 0) return { text: w.wait.claimed(typeof web === "string" ? bold(web) : who, title, waits.length), buttons: [open] };
      const loose = row.loose ?? 0;
      return { text: loose > 0 ? w.wait.loose(title, loose) : w.wait.unclear(title), buttons: [{ text: w.wait.finish, open: `s_${row.ref}` }] };
    }
    // All have said theirs, and it waits no more.
    case "claims_done":
      if (gone) return null;
      return { text: `${w.wait.done(emoji, title, total)}${standing()}`, buttons: [open] };
    case "payback": {
      if (gone) return null;
      return {
        text: me(row).owed > 0 ? w.paidYouBack(who, total) : w.markedPaid(who, total),
        buttons: [open, { text: w.wrong, action: `undo ${row.ref}` }],
      };
    }
    case "deleted":
      return { text: w.deleted(who, title), buttons: [open] };
    case "restored":
      return gone ? null : { text: `${w.restored(who, title)}${standing()}`, buttons: [open] };
    case "removed":
      return { text: w.removed(who, title), buttons: [] };
    default:
      return null;
  }
}

type Money = (amount: number, currency: string) => string;

/**
 * News about money that was paid back: changed, taken back, or brought back
 * again. It is between two people, the one this goes to and the other, and
 * which of them paid is said from where the reader stands.
 */
function paidBack(row: Pending, w: Words, who: string, amount: string, money: Money, open: Button): Message | null {
  const gone = row.deleted_at !== null;
  const got = me(row).owed > 0;
  if (row.kind === "deleted") {
    // The card is gone with it: what there is to look at is how the two stand now.
    const ids = new Set(JSON.parse(row.mine ?? "[]") as string[]);
    const other = (JSON.parse(row.members!) as Member[]).find((m) => !ids.has(m.id))?.id;
    return { text: w.payback.cancelled(who, amount), buttons: other ? [{ text: w.open, open: `p_${other}` }] : [] };
  }
  if (gone) return null;
  if (row.kind === "restored") return { text: w.payback.restored(who, amount), buttons: [open] };
  const changes = JSON.parse(row.diff ?? "[]") as Change[];
  const find = (field: string) => changes.find(([name]) => name === field);
  const paid = (value: unknown) => Number((value as [string, number])[1]);
  // Who paid is the other one now.
  if (changes.some(([field, before, after]) => field === "paid" && paid(before) === 0 && paid(after) > 0)) {
    return { text: w.payback.turned(who, amount, got), buttons: [open] };
  }
  const [total, currency] = [find("total"), find("currency")];
  if (total || currency) {
    const before = money(Number(total?.[1] ?? row.total), String(currency?.[1] ?? row.currency));
    return { text: w.payback.total(who, got, before, amount), buttons: [open] };
  }
  return { text: find("date") ? w.payback.day(who, amount, got) : w.payback.something(who, amount, got), buttons: [open] };
}

function me(row: Pending): { paid: number; owed: number } {
  const ids = new Set(JSON.parse(row.mine ?? "[]") as string[]);
  const own = (JSON.parse(row.members!) as Member[]).filter((m) => ids.has(m.id));
  return {
    paid: own.reduce((acc, m) => acc + m.paid, 0),
    owed: own.reduce((acc, m) => acc + m.owed, 0),
  };
}

function describe(changes: readonly Change[], currency: string, w: Words, money: Money): string {
  const find = (field: string) => changes.find(([name]) => name === field);
  const total = find("total");
  if (total) {
    const before = String(find("currency")?.[1] ?? currency);
    return w.news.total(money(Number(total[1]), before), money(Number(total[2]), currency));
  }
  if (find("title")) return w.news.title(w.quote(escape(String(find("title")![1]))));
  if (find("waiting")?.[2] === null) return w.news.counted;
  if (find("owed") || find("joined") || find("left")) return w.news.shares;
  if (find("paid")) return w.news.payer;
  return "";
}

export function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
