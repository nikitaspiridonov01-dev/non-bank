// A split in a browser, for someone without Telegram:
//
//   GET  /s/<token>            the page: the split, the visitor's share, "I paid"
//   POST /s/<token>/paid       the form of that page; answers with a redirect back
//   POST /s/<token>/mine       the other form: what the visitor had of a receipt that waits for everyone's ticks
//   GET  /s/<token>/card.png   the picture messengers show the link with (packages/server/src/cards.ts)
//
// And the picture of a link to a group, which has no page of its own: it
// leads into Telegram (packages/server/src/grouplinks.ts).
//
//   GET  /g/<token>/card.png
//
// Plain HTML and a form, so it works without scripts and in the browser a
// messenger opens links in. What it shows and what "I paid" does is in
// packages/server/src/web.ts. Off (404) until TELEGRAM_BOT_TOKEN is set.
// It speaks the language the visitor's browser asks for (webwords.ts). A
// messenger that reads the page to show the link asks for none: then it is
// the language of the one who sent it.

import {
  type LineSharing, PIXEL_ART_SCRIPT, type PixelArt, type SplitLine, breakdown, formatMoney, ownPicture, pixelCat, sharing,
} from "../../packages/core/src/index.ts";
import { CARD_HIGH, CARD_WIDE } from "../../packages/core/src/card/index.ts";
import {
  ApiError, type WebDebt, type WebPerson, type WebSplit, appLink, claimOnWeb, countWebVisit, groupPicture, markPaidOnWeb, openWebSplit, pictureLink, splitPicture,
} from "../../packages/server/src/index.ts";
import { logEvent } from "./log.ts";
import { type MiniAppEnv, platformOf, send } from "./miniapp.ts";
import { bumpIpShareQuota } from "./quota.ts";
import { hashIpForShare } from "./share.ts";
import { type WebWords, webWords } from "./webwords.ts";

export interface WebSplitEnv extends MiniAppEnv {
  IP_HASH_SALT?: string;
  PER_IP_SHARE_PER_MINUTE_LIMIT?: string;
}

/** The answer, or null when the path belongs to someone else. */
export async function handleWebSplit(req: Request, env: WebSplitEnv, ctx: ExecutionContext): Promise<Response | null> {
  const url = new URL(req.url);
  const match = /^\/s\/([^/]+)(?:\/(paid|mine|card\.png))?$/.exec(url.pathname);
  if (!match || !env.TELEGRAM_BOT_TOKEN) return null;
  const [, token = "", part] = match;
  const paying = part === "paid";
  const ticking = part === "mine";
  if (paying || ticking ? req.method !== "POST" : req.method !== "GET" && req.method !== "HEAD") return null;
  if (part === "card.png") return picturePage(env, "/s", splitPicture(platformOf(env), token));

  const busy = await tooBusy(req, env);
  if (busy) return busy;

  const TEXT = wordsFor(req);
  const platform = platformOf(env, url.origin);
  try {
    if (paying) {
      const form = await formOf(req);
      const me = String(form?.get("me") ?? "");
      await markPaidOnWeb(platform, token, me, String(form?.get("to") ?? ""));
      // The message to whoever gets the money: now, not with the next cron.
      ctx.waitUntil(send(env));
      return redirect(`/s/${token}?me=${encodeURIComponent(me)}`);
    }
    if (ticking) {
      const form = await formOf(req);
      const me = String(form?.get("me") ?? "");
      try {
        await claimOnWeb(platform, token, me, form?.getAll("item") ?? []);
        // With the last ticks it is shared out, and everyone hears what it comes to: now.
        ctx.waitUntil(send(env));
      } catch (error) {
        // Shared out by a hand meanwhile: the page says how it stands now.
        if (!(error instanceof ApiError && error.code === "conflict")) throw error;
      }
      return redirect(`/s/${token}?me=${encodeURIComponent(me)}`);
    }
    const view = await openWebSplit(platform, token);
    ctx.waitUntil(countWebVisit(platform).catch(() => undefined));
    const nonce = newNonce();
    return html(splitPage(view, { path: `/s/${token}`, token, asked: url.searchParams.get("me") }, url.origin, nonce, wordsFor(req, view.lang)), 200, nonce);
  } catch (error) {
    // A name that isn't in the split any more: the page says how it stands now.
    if ((paying || ticking) && error instanceof ApiError && error.code === "not_found") return redirect(`/s/${token}`);
    return failed(env, "/s", error, TEXT);
  }
}

/** The picture of a group, or null when the path belongs to someone else. */
export async function handleGroupPicture(req: Request, env: WebSplitEnv): Promise<Response | null> {
  const token = /^\/g\/([^/]+)\/card\.png$/.exec(new URL(req.url).pathname)?.[1];
  if (token === undefined || !env.TELEGRAM_BOT_TOKEN || (req.method !== "GET" && req.method !== "HEAD")) return null;
  return picturePage(env, "/g", groupPicture(platformOf(env), token));
}

/** The words for whoever asks: in the language their browser reads, or in the one of who sent them the link when they say none. */
export const wordsFor = (req: Request, sender: string | null = null): WebWords => webWords(req.headers.get("accept-language") ?? sender);

/**
 * The picture of a link. A link that leads nowhere has none: whoever asks is
 * a messenger, and has no use for a page that says so. It isn't counted
 * among what one address may ask for: that would take the database longer
 * than the picture does.
 */
export async function picturePage(env: WebSplitEnv, route: string, drawing: Promise<Uint8Array>): Promise<Response> {
  const headers = { "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
  try {
    // Its address changes with what is on it.
    return new Response(await drawing, { headers: { ...headers, "content-type": "image/png", "cache-control": "private, max-age=86400" } });
  } catch (error) {
    const gone = error instanceof ApiError;
    if (!gone) logEvent(env, "error", { route: `${route}/card.png`, error: error instanceof Error ? error.message : String(error) });
    return new Response(null, { status: gone ? 404 : 500, headers: { ...headers, "cache-control": "no-store" } });
  }
}

/** What a messenger shows a link with, for the head of its page: a title, a line under it and the picture. */
export function shownAs(title: string, description: string, picture: string): string {
  return `<meta property="og:type" content="website">
<meta property="og:site_name" content="Non Bank">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(picture)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${CARD_WIDE}">
<meta property="og:image:height" content="${CARD_HIGH}">
<meta name="twitter:card" content="summary_large_image">`;
}

/** The answer when too much comes from one address, or null. */
export async function tooBusy(req: Request, env: WebSplitEnv): Promise<Response | null> {
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const limit = Number.parseInt(env.PER_IP_SHARE_PER_MINUTE_LIMIT ?? "", 10) || 60;
  const gate = await bumpIpShareQuota(
    env.DB, await hashIpForShare(ip, env.IP_HASH_SALT ?? "non-bank-dev-salt"), limit, Math.floor(Date.now() / 1000),
  );
  const TEXT = wordsFor(req);
  return gate.ok ? null : html(notice(TEXT.busy, TEXT.busyNote, TEXT.lang), 429);
}

/** What a small form of a page carries, or null. */
export async function formOf(req: Request): Promise<FormData | null> {
  return Number(req.headers.get("content-length") ?? 0) > 4096 ? null : req.formData().catch(() => null);
}

export const newNonce = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));

/** A link that leads nowhere any more, or something of ours that broke. */
export function failed(env: WebSplitEnv, route: string, error: unknown, TEXT: WebWords): Response {
  if (error instanceof ApiError) return html(notice(TEXT.gone, TEXT.goneNote, TEXT.lang), 404);
  logEvent(env, "error", { route, error: error instanceof Error ? error.message : String(error) });
  return html(notice(TEXT.broken, TEXT.brokenNote, TEXT.lang), 500);
}

/** Where a split's page is, and how it was reached. */
export interface SplitPlace {
  path: string;
  /** The link's token: the way into the app. */
  token: string;
  /** Who the visitor said they are. */
  asked: string | null;
  /**
   * The page of everything shared that this one was opened from. There is
   * the way back, and there everything is paid at once: this page is to read.
   * `text` names that page, `pay` the way to it from a debt.
   */
  above?: { href: string; text: string; pay: string };
}

export function splitPage(view: WebSplit, { path, token, asked, above }: SplitPlace, origin: string, nonce: string, TEXT: WebWords): string {
  const money = (amount: number) => esc(formatMoney(amount, view.currency, { locale: TEXT.locale }));
  const byItems = view.mode === "items";
  const ids = view.members.map((member) => member.id);
  const name = (id: string) => esc(view.members.find((member) => member.id === id)?.name ?? TEXT.someone);
  const title = view.title || TEXT.untitled;
  const me = view.people.find(({ id }) => id === asked) ?? (asked === null && view.people.length === 1 ? view.people[0] : undefined);
  const heading = `${view.emoji} ${title} · ${formatMoney(view.total, view.currency, { locale: TEXT.locale })}`;
  /** A receipt that waits for its people to tick what they had: who is still to. Nobody owes anybody until then, so there are no shares to show. */
  const waits = view.waiting;

  const row = (id: string, right: string, note = "") =>
    `<div class="row">${cat(id, 44)}<span class="name">${name(id)}${note && `<small>${note}</small>`}</span><span class="money">${right}</span></div>`;

  // What the page knows to be paid already says so; of people on Telegram it knows only what the split says.
  const owing = (from: string, to: string) => {
    const debt = view.people.find(({ id }) => id === from)?.debts.find((each) => each.to === to);
    const done = debt && debt.left === 0 ? (debt.state === "paid" ? TEXT.paidTo : debt.state === "settled" ? TEXT.evenWith : null) : null;
    return done ? `<span class="ok">✓ ${done(name(to))}</span>` : TEXT.owes(name(to));
  };

  // Everyone once: the share at the right, and under the name what they paid and whom they owe. A debt's sum is
  // said only where it isn't the share next to it: who paid nothing and owes one person owes just that.
  const about = (member: WebSplit["members"][number]) => {
    const debts = view.transfers.filter(({ from }) => from === member.id);
    return [
      ...(member.paid > 0 ? [TEXT.paidUp(money(member.paid))] : []),
      ...debts.map(({ to, amount }) => `${owing(member.id, to)}${debts.length === 1 && amount === member.owed ? "" : ` ${money(amount)}`}`),
    ].join(" · ");
  };

  const picker = me || view.people.length === 0 ? "" : `
<section>
  <h2>${TEXT.who}</h2>
  <div class="card">${view.people.map((person) =>
    `<a class="row" href="${path}?me=${person.id}">${cat(person.id, 44)}<span class="name">${esc(person.name)}</span><span class="go" aria-hidden="true">›</span></a>`).join("")}
  </div>
  <p class="hint">${waits ? TEXT.tick.who : TEXT.whoNote}</p>
</section>`;

  return `<!doctype html>
<html lang="${TEXT.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(heading)}</title>
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#cfbdf5" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#35265b" media="(prefers-color-scheme: dark)">
${shownAs(heading, TEXT.description(view.from), pictureLink(`${origin}${path}`, view.version))}
<link rel="icon" href="/favicon.ico">
<style>${STYLE}</style>
</head>
<body data-key="nb-s-${token}" data-people="${view.people.map(({ id }) => id).join(" ")}">
<div class="wrap">
<header class="hero">${above ? `
  <a class="back" href="${above.href}">‹ ${esc(above.text)}</a>` : ""}
  <div class="emoji">${picture(view.emoji, 64)}</div>
  <h1>${esc(title)}</h1>
  <p class="sum">${money(view.total)} · <time datetime="${new Date(view.date * 1000).toISOString()}" data-day>${day(view.date, TEXT)}</time></p>
  <p class="from">${esc(TEXT.from(view.from))}</p>
</header>
${picker}${me ? (waits ? ticks(view, me, path, money, name, TEXT) : mine(view, me, path, money, name, above, TEXT)) : ""}${waits ? `
<section>
  <h2>${TEXT.tick.heading}</h2>
  <div class="card">${view.members.map((member) => row(member.id,
    waits.includes(member.id) ? `<span class="pale">${TEXT.tick.todo}</span>` : `<span class="ok">✓ ${TEXT.tick.done}</span>`,
    member.paid > 0 ? TEXT.paidUp(money(member.paid)) : "")).join("")}</div>
  <p class="hint">${waits.length > 0 ? TEXT.tick.until : TEXT.tick.rest(esc(view.from))}</p>
</section>` : `
<section>
  <h2>${TEXT.shares}</h2>
  <div class="card">${view.members.filter((member) => member.owed > 0 || member.paid > 0).map((member) => row(member.id, money(member.owed), about(member))).join("")}</div>
</section>`}
${view.lines.length === 0 ? "" : `<section>
  <details class="card receipt">
    <summary>${TEXT.receipt(view.lines.length)}</summary>${view.bought === null ? "" : `
    <p class="bought"><span>${TEXT.bought}</span>${printed(view.bought, TEXT)}</p>`}
    <ul class="lines">${view.lines.map((line) => `<li${line.kind === "item" ? "" : line.kind === "discount" ? ' class="pale less"' : ' class="pale"'}><span>${esc(line.name || (line.kind === "item" ? "—" : TEXT.charge[line.kind]))}${quantity(line.quantity)}${asPercent(line, TEXT)}${
      byItems ? whose(line, ids, name, TEXT) : ""}</span><b>${money(line.amount)}</b></li>`).join("")}</ul>
  </details>
</section>`}
<section class="cta">
  <p><b>${TEXT.telegram}</b> ${TEXT.telegramNote}</p>
  <a class="button quiet" href="${esc(appLink(view.bot, `i_${token}`))}">${TEXT.openTelegram}</a>
</section>
<footer><a href="/">${TEXT.tagline}</a> · <a href="/privacy">${TEXT.privacy}</a></footer>
</div>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}

/**
 * What the visitor had of a receipt that waits for everyone's ticks: theirs
 * to say, here as in the app. Ticked boxes are what they said before, and
 * under an item stand the others who have it, as in the receipt below.
 * Once they have said it, the button saves changes, and the form says so
 * (`data-again`): the page's script keeps that button off until a box is
 * other than it was (TICKS).
 */
function ticks(
  view: WebSplit, me: WebPerson, path: string, money: (amount: number) => string, name: (id: string) => string, TEXT: WebWords,
): string {
  const asked = view.waiting?.includes(me.id) ?? false;
  const others = (line: SplitLine) => line.assignees.filter((id) => id !== me.id).map(name).join(", ");
  return `
<section class="mine">
  <form class="card" method="post" action="${path}/mine"${asked ? "" : " data-again"}>
    <input type="hidden" name="me" value="${me.id}">
    <div class="me-head">${cat(me.id, 56)}<div class="me-sum"><small><span>${esc(me.name)}</span>${
      view.people.length > 1 ? `<a class="link" href="${path}?me=-">${TEXT.notYou}</a>` : ""}</small><b class="q">${TEXT.tick.title}</b><i>${asked ? TEXT.tick.note : TEXT.tick.saved}</i></div></div>
    <ul class="lines ticks">${view.lines.filter((line) => line.kind === "item").map((line) => `
      <li><label><input type="checkbox" name="item" value="${esc(line.id)}"${line.assignees.includes(me.id) ? " checked" : ""}><span>${esc(line.name || "—")}${quantity(line.quantity)}${
        others(line) && `<small>${others(line)}</small>`}</span><b>${money(line.amount)}</b></label></li>`).join("")}
    </ul>
    <div class="pad"><button class="button main" type="submit">${asked ? TEXT.tick.save : TEXT.tick.again}</button></div>
  </form>
</section>`;
}

/** What the visitor had, what they owe, and the way to say it is paid. */
function mine(
  view: WebSplit, me: WebPerson, path: string, money: (amount: number) => string, name: (id: string) => string,
  above: SplitPlace["above"], TEXT: WebWords,
): string {
  // Shared in any other way, the receipt is only what was bought: no line is anybody's.
  const ids = view.members.map((member) => member.id);
  const part = view.mode === "items" && view.lines.length > 0 ? breakdown(view.lines, ids).get(me.id) : undefined;
  const of = (line: SplitLine | undefined) => {
    const label = line ? partLabel(line, me.id, ids, TEXT) : "";
    return label && `<small>${label}</small>`;
  };
  const had = !part || part.items.length + part.charges.length === 0 ? "" : `
    <ul class="lines">${part.items.map(({ line, amount }) =>
      `<li><span>${esc(line.name || "—")}${quantity(line.quantity)}${of(line)}</span><b>${money(amount)}</b></li>`).join("")}${
      part.charges.map((charge) => `<li class="${charge.kind === "discount" ? "pale less" : "pale"}"><span>${esc(charge.name || TEXT.charge[charge.kind])}${asPercent(charge, TEXT)}${of(charge.line)}</span><b>${money(charge.amount)}</b></li>`).join("")}</ul>`;

  const pay = (debt: WebDebt) => above ? `
    <a class="button quiet above" href="${above.href}">${esc(above.pay)}</a>` : `
    <details class="pay">
      <summary><span class="button main">${TEXT.iPaid(name(debt.to))}</span><span class="link">${TEXT.notYet}</span></summary>
      <p class="note">${TEXT.ask(name(debt.to), money(debt.left))}</p>
      <form method="post" action="${path}/paid">
        <input type="hidden" name="me" value="${me.id}"><input type="hidden" name="to" value="${debt.to}">
        <button class="button main" type="submit">${TEXT.yes(money(debt.left))}</button>
      </form>
    </details>`;
  const debts = me.debts.map((debt) => {
    const who = name(debt.to);
    const body =
      debt.state === "paid" ? `<p class="state ok">✓ ${TEXT.paid(who, money(debt.paid))}${debt.paidAt === null ? "" : ` · <time datetime="${new Date(debt.paidAt * 1000).toISOString()}" data-day>${day(debt.paidAt, TEXT)}</time>`}</p>
        <p class="note">${debt.left > 0 ? TEXT.more(money(debt.left)) : TEXT.paidNote(who)}</p>${debt.canMark ? pay(debt) : ""}`
      : debt.state === "settled" ? `<p class="state ok">✓ ${TEXT.settled(who)}</p>`
      : debt.state === "cancelled" ? `<p class="state warn">${TEXT.cancelled(who)}</p>
        <p class="note">${TEXT.owe(who, money(debt.left))}.${debt.canMark ? "" : ` ${TEXT.noMore(who)}`}</p>${debt.canMark ? pay(debt) : ""}`
      : `<p class="state">${TEXT.owe(who, `<b>${money(debt.left)}</b>`)}</p>${debt.canMark ? pay(debt) : `<p class="note">${TEXT.noMore(who)}</p>`}`;
    return `<div class="card pad debt">${body}</div>`;
  });
  const back = view.transfers.filter(({ to }) => to === me.id)
    .map(({ from, amount }) => `<div class="card pad debt"><p class="state ok">${TEXT.getBack(name(from), money(amount))}</p></div>`);
  // Where to send what is still owed, as those who are owed wrote it themselves.
  const places = [...new Set(me.debts.filter((debt) => debt.left > 0).map((debt) => debt.to))].flatMap((to) => {
    const pay = view.members.find((member) => member.id === to)?.pay;
    return pay ? [where(TEXT.where(name(to)), pay)] : [];
  });
  const standing = [...debts, ...places, ...back];
  const paid = view.members.find((member) => member.id === me.id)?.paid ?? 0;

  return `
<section class="mine">
  <div class="card">
    <div class="me-head">${cat(me.id, 56)}<div class="me-sum"><small><span>${esc(TEXT.share(me.name))}</span>${
      view.people.length > 1 ? `<a class="link" href="${path}?me=-">${TEXT.notYou}</a>` : ""}</small><b>${money(me.owed)}</b>${
      paid > 0 ? `<i>${TEXT.paidUp(money(paid))}</i>` : ""}</div></div>${had}
  </div>
  ${standing.length > 0 ? standing.join("\n  ") : `<div class="card pad debt"><p class="state ok">✓ ${TEXT.even}</p></div>`}
</section>`;
}

/**
 * Where to pay someone, in their own words, line by line as they wrote it.
 * A tap takes all of it, to be copied. The title is already safe to print.
 */
export function where(title: string, text: string): string {
  return `<div class="card pad where"><p class="sum-label">${title}</p><p class="where-text">${esc(text)}</p></div>`;
}

/** A page with one thing to say. */
export function notice(title: string, note: string, lang: string, button: { href: string; text: string } = { href: "/", text: "Non Bank" }): string {
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex,nofollow">
<style>${STYLE}</style>
</head>
<body>
<div class="alone">
  ${cat("p-gone", 80)}
  <h1>${esc(title)}</h1>
  <p>${esc(note)}</p>
  <a class="button quiet" href="${esc(button.href)}">${esc(button.text)}</a>
</div>
</body>
</html>`;
}

/** The person's cat on a tile, as in the app: grey until they are on Telegram. */
export function cat(id: string, size: number): string {
  const grey = !id.startsWith("u");
  const { grid, hue } = pixelCat(id, grey);
  const byColor = new Map<string, string>();
  grid.forEach((row, y) => row.forEach((pixel, x) => {
    if (pixel) byColor.set(pixel.color, `${byColor.get(pixel.color) ?? ""}M${x} ${y}h1v1h-1z`);
  }));
  const inner = Math.round((size * 0.7) / 10) * 10;
  const paths = [...byColor].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join("");
  return `<span class="avatar${grey ? " grey" : ""}" style="width:${size}px;height:${size}px;--hue:${hue}">`
    + `<svg width="${inner}" height="${inner * 0.9}" viewBox="0 0 10 9" shape-rendering="crispEdges" aria-hidden="true">${paths}</svg></span>`;
}

/**
 * The picture of what a split was for, in squares as in the app: never the
 * emoji as a phone draws it. One drawn by hand is in the page as it leaves
 * here. Any other is made of the emoji by the page's script, in the
 * visitor's own browser, the way the app makes it; where no script runs, or
 * the browser won't let a page read what it drew, the emoji stays.
 */
export function picture(emoji: string, size: number): string {
  const own = ownPicture(emoji);
  const box = `class="pic" style="width:${size}px;height:${size}px"`;
  return own ? `<span ${box} role="img" aria-label="${esc(emoji)}">${squares(own, size)}</span>`
    : `<span ${box} data-pic="${esc(emoji)}" data-size="${size}">${esc(emoji)}</span>`;
}

const squares = (art: PixelArt, size: number): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 ${art.size} ${art.size}" shape-rendering="crispEdges" aria-hidden="true">${
    art.shapes.map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join("")}</svg>`;

/** A percent that was typed, as it was typed: 30, 12.5. */
const typedPercent = (hundredths: number, TEXT: WebWords) => TEXT.percent(Number((hundredths / 100).toFixed(2)));

/** The way a line was shared, as the app tells them apart (miniapp/src/lib/lines.ts): parts of one size are equal ones, whatever they were counted in. */
function wayOf(shared: LineSharing): "equal" | "parts" | "percent" {
  if (shared.parts.every((part) => part.weight === shared.parts[0]!.weight)) return "equal";
  return shared.unit === "percent" ? "percent" : "parts";
}

/**
 * One person's part of a line that others have too, as the app says it on
 * the card of a split: "shared by 3", "2 of 3 parts", "30%". Nothing when
 * the line is all theirs.
 */
function partLabel(line: SplitLine, id: string, ids: readonly string[], TEXT: WebWords): string {
  const shared = sharing(line, ids);
  const mine = shared.parts.find((part) => part.id === id);
  if (!mine || shared.parts.length < 2) return "";
  const way = wayOf(shared);
  return way === "equal" ? TEXT.sharedBy(shared.parts.length) : way === "parts" ? TEXT.part(mine.weight, shared.whole) : typedPercent(mine.weight, TEXT);
}

/**
 * Whose a line of the receipt is, under its name. Shared equally, the names
 * say it; otherwise each has their part next to it. A fee, a tip or a
 * discount that follows the items is nobody's by name.
 */
function whose(line: SplitLine, ids: readonly string[], name: (id: string) => string, TEXT: WebWords): string {
  const shared = sharing(line, ids);
  if (shared.parts.length === 0) return "";
  const way = wayOf(shared);
  const each = shared.parts.map((part) => (way === "equal" ? name(part.id)
    : `${name(part.id)} ${way === "percent" ? typedPercent(part.weight, TEXT) : TEXT.parts(part.weight)}`));
  return `<small>${each.join(", ")}</small>`;
}

/** The percent of the receipt a tip or a markup was given as, after its name. Not when the name says it already. */
function asPercent(charge: { name: string | null; percent?: number }, TEXT: WebWords): string {
  if (charge.percent === undefined) return "";
  const text = typedPercent(charge.percent, TEXT);
  return (charge.name ?? "").includes(text) ? "" : ` ${text}`;
}

function quantity(value: number | undefined): string {
  return value === undefined ? "" : ` ×${Number.isInteger(value) ? value : Number(value.toPrecision(6))}`;
}

/** The date as the server knows it; the page's script puts it into the visitor's own time. */
export function day(seconds: number, TEXT: WebWords): string {
  return new Intl.DateTimeFormat(TEXT.dates, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(seconds * 1000);
}

/** When something was bought, as its receipt says: what the clock in the shop showed, and that is the same wherever the page is read. */
function printed(bought: string, TEXT: WebWords): string {
  const time = bought.length > 10;
  const text = new Intl.DateTimeFormat(TEXT.dates, {
    day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "UTC",
  }).format(Date.parse(time ? `${bought}Z` : bought));
  return `<time datetime="${bought}">${text}</time>`;
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function html(body: string, status: number, nonce = ""): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The address is the key to the split: nothing keeps it, nothing gets it passed on.
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'${
          nonce ? `; script-src 'nonce-${nonce}'` : ""}`,
    },
  });
}

export function redirect(to: string): Response {
  return new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

/** Writes dates in the visitor's own time zone, in the language of the page (`dates` of its words: English ones the British way, day first). */
const DATES = `var l=document.documentElement.lang||"en";if(l==="en")l="en-GB";
document.querySelectorAll("time[data-day]").forEach(function(t){var d=new Date(t.dateTime);
if(!isNaN(d))t.textContent=d.toLocaleDateString(l,{day:"numeric",month:"short",year:"numeric"})})`;

/**
 * Makes pictures in squares of the emoji that stand in their places
 * (`picture`): draws each as the visitor's browser has it, and turns that
 * into the art the app would make. First it draws a color and reads it back:
 * a browser that guards what a page can read gives something else, and
 * there the emoji stay as they are.
 */
const PICTURES = `(function(){var e=document.querySelectorAll("[data-pic]");if(!e.length)return;
${PIXEL_ART_SCRIPT}
try{var S=96,c=document.createElement("canvas");c.width=c.height=S;var p=c.getContext("2d",{willReadFrequently:true});if(!p)return;
p.fillStyle="rgb(10,200,30)";p.fillRect(0,0,4,4);var o=p.getImageData(1,1,1,1).data;
if(Math.abs(o[0]-10)>6||Math.abs(o[1]-200)>6||Math.abs(o[2]-30)>6||o[3]<250)return;
p.fillStyle="#000";p.textAlign="center";p.textBaseline="middle";
p.font=Math.round(S*0.72)+'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
var made={};
for(var i=0;i<e.length;i++){var m=e[i].getAttribute("data-pic"),z=e[i].getAttribute("data-size");
if(!(m in made)){p.clearRect(0,0,S,S);p.fillText(m,S/2,S/2);var a=nbPixelArt(p.getImageData(0,0,S,S).data,S),h="";
if(a){for(var j=0;j<a.shapes.length;j++)h+='<path fill="'+a.shapes[j][0]+'" d="'+a.shapes[j][1]+'"/>';h=' viewBox="0 0 '+a.size+" "+a.size+'" shape-rendering="crispEdges" aria-hidden="true">'+h+"</svg>"}
made[m]=h}
if(!made[m])continue;
e[i].innerHTML='<svg width="'+z+'" height="'+z+'"'+made[m];e[i].setAttribute("role","img");e[i].setAttribute("aria-label",m)}}catch(x){}})();`;

/** The script of a page that has only dates and pictures to put right. The page is complete without it. */
export const PAGE_SCRIPT = `(function(){${DATES}})();${PICTURES}`;

/**
 * The button that saves changed ticks is for changes: while every box is as
 * it was saved, there is nothing to save, and it is off. A box ticked and
 * unticked again leaves it off as well. A browser that comes back to the
 * page with boxes as they were left is asked once more. Without the script
 * the button is simply on, as the first one always is: "nothing here is
 * mine" is an answer too.
 */
export const TICKS = `(function(){var f=document.querySelector("form[data-again]");if(!f)return;var b=f.querySelector("button"),x=f.querySelectorAll("input[type=checkbox]");
function s(){var d=false;for(var i=0;i<x.length;i++)if(x[i].checked!==x[i].defaultChecked)d=true;b.disabled=!d}
f.addEventListener("change",s);window.addEventListener("pageshow",s);s()})();`;

// Remembers who the visitor said they are, writes dates in their own time
// zone, keeps the button for changed ticks off until there is a change, and
// makes the picture of the split. The page is complete without it.
const SCRIPT = `(function(){var b=document.body,k=b.dataset.key,u=new URL(location.href),m=u.searchParams.get("me");
try{if(m==="-")localStorage.removeItem(k);else if(m)localStorage.setItem(k,m);else{var s=localStorage.getItem(k);
if(s&&b.dataset.people.split(" ").indexOf(s)>=0&&!document.querySelector(".mine")){u.searchParams.set("me",s);location.replace(u);return}}}catch(e){}
${DATES}})();${TICKS}${PICTURES}`;

// The app's colors and shapes (miniapp/src/styles/base.css), light and dark by the browser's setting.
export const STYLE = `
:root{color-scheme:light dark;--page:#fbf7f1;--card:#fff;--fill:#f2ebe1;--line:#ece3d8;--ink:#29211a;--ink-2:#6b5b4b;--ink-3:#7f6f5f;--field:#cfbdf5;--field-2:#bda7ee;--on-field:#2f1b56;--on-field-2:#57417f;--accent:#6e46b4;--on-accent:#fff;--accent-soft:#efe7fc;--on-soft:#6e46b4;--plus:#17803c;--minus:#a82a55;--lift:0 1px 2px rgb(60 40 20/.06),0 6px 18px rgb(60 40 20/.06);--tile:62% 90%;--display:ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
@media(prefers-color-scheme:dark){:root{--page:#121016;--card:#1d1a24;--fill:#2a2633;--line:#2d2937;--ink:#f4effa;--ink-2:#b9afc6;--ink-3:#948aa3;--field:#35265b;--field-2:#45336f;--on-field:#f0e8ff;--on-field-2:#c3b2e6;--accent:#8b66d4;--accent-soft:#2f2548;--on-soft:#f0e8ff;--plus:#6ee07f;--minus:#f99cb1;--lift:none;--tile:28% 22%}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
h1,h2,p,ul{margin:0;padding:0}
ul{list-style:none}
a{color:inherit}
.wrap{max-width:520px;margin:0 auto;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 36px)}
.hero{padding:calc(env(safe-area-inset-top,0px) + 34px) 24px 28px;border-radius:0 0 32px 32px;background:linear-gradient(var(--field),var(--field-2));color:var(--on-field);text-align:center}
.emoji{font-size:54px;line-height:1}
.pic{display:inline-grid;place-items:center;vertical-align:top;line-height:1}
.pic svg{display:block}
.hero h1{margin-top:8px;font:650 28px/1.15 var(--display);overflow-wrap:anywhere}
.sum{margin-top:6px;font:600 19px/1.25 var(--display)}
.from{margin-top:10px;font-size:15px;color:var(--on-field-2)}
section{margin:24px 16px 0}
h2{margin:0 4px 8px;font:600 19px/1.2 var(--display)}
.hint{margin:8px 4px 0;font-size:14px;color:var(--ink-2)}
.card{border-radius:22px;background:var(--card);box-shadow:var(--lift);overflow:hidden}
.card+.card{margin-top:10px}
.pad{padding:16px}
.row{display:flex;align-items:center;gap:12px;min-height:62px;padding:9px 14px;text-decoration:none}
.row+.row{border-top:1px solid var(--line)}
.name{flex:1;min-width:0;font-weight:550;overflow-wrap:anywhere}
.name small{display:block;font-size:14px;font-weight:400;color:var(--ink-2)}
.money{flex:none;font:600 16px/1.2 var(--display);white-space:nowrap}
.avatar{display:grid;flex:none;place-items:center;border-radius:32%;background:hsl(var(--hue) var(--tile))}
.avatar.grey{background:var(--fill)}
.avatar svg{display:block}
.me-head{display:flex;align-items:center;gap:14px;padding:16px}
.me-sum{flex:1;min-width:0}
.me-sum small{display:flex;justify-content:space-between;gap:12px;font-size:15px;color:var(--ink-2)}
.me-sum small span{min-width:0;overflow-wrap:anywhere}
.me-sum b{display:block;font:650 30px/1.15 var(--display);overflow-wrap:anywhere}
.me-sum i{display:block;font-style:normal;font-size:14px;color:var(--ink-2)}
.go{flex:none;font-size:22px;line-height:1;color:var(--ink-2)}
.link{flex:none;font-size:15px;color:var(--on-soft);text-decoration:none}
.lines li{display:flex;justify-content:space-between;gap:12px;padding:9px 16px;border-top:1px solid var(--line);font-size:15px}
.lines span{min-width:0;overflow-wrap:anywhere;font-weight:500}
.lines .pale span{font-weight:400}
.lines small{display:block;font-size:13px;font-weight:400;color:var(--ink-3)}
.lines b{flex:none;font:600 15px/1.45 var(--display);white-space:nowrap}
.pale{color:var(--ink-2)}
.lines .less b{color:var(--plus)}
.ticks li{padding:0}
.ticks label{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:9px 16px;cursor:pointer}
.ticks input{flex:none;width:24px;height:24px;margin:0;accent-color:var(--accent)}
.ticks label span{flex:1}
.me-sum b.q{font-size:20px;line-height:1.25;margin:2px 0 3px}
.state{font-weight:550}
.ok{color:var(--plus)}
.warn{color:var(--minus)}
.note{margin-top:4px;font-size:15px;color:var(--ink-2)}
.button{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;padding:8px 20px;border:0;border-radius:18px;font:600 17px/1.2 var(--display);text-align:center;text-decoration:none;cursor:pointer;-webkit-appearance:none;appearance:none}
.button.main{background:var(--accent);color:var(--on-accent)}
.button.quiet{background:var(--accent-soft);color:var(--on-soft)}
.button:disabled{background:var(--fill);color:var(--ink-3);cursor:default}
.pay{margin-top:14px}
.pay summary{display:block;list-style:none;cursor:pointer}
.pay summary::-webkit-details-marker{display:none}
.pay summary .link{display:none;padding:6px 0}
.pay[open]{display:flex;flex-direction:column}
.pay[open] summary{order:1;margin-top:8px;text-align:center}
.pay[open] summary .button{display:none}
.pay[open] summary .link{display:inline-block}
.pay form{margin-top:12px}
.above{margin-top:14px}
.back{display:inline-block;margin-bottom:14px;padding:6px 12px;border-radius:14px;background:rgb(255 255 255/.28);font-size:15px;font-weight:550;text-decoration:none}
.pair{display:flex;justify-content:center;gap:10px}
.tile{display:grid;flex:none;place-items:center;width:44px;height:44px;border-radius:32%;background:var(--fill);font-size:22px}
.money small{display:block;margin-top:2px;font:400 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink-2);text-align:right}
.plus{color:var(--plus)}
.minus{color:var(--minus)}
.sum-label{font-size:15px;color:var(--ink-2)}
.where-text{margin-top:4px;font-size:17px;white-space:pre-wrap;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
.warn+.sum-label{margin-top:12px}
.sum-amount{display:block;font:650 34px/1.15 var(--display);overflow-wrap:anywhere}
.receipt summary{padding:16px;font:600 17px/1.2 var(--display);cursor:pointer}
.receipt .lines li:first-child{border-top:1px solid var(--line)}
.bought{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 12px;padding:0 16px 14px;font-size:15px;color:var(--ink-2)}
.cta{text-align:center}
.cta p{margin:0 8px 12px;font-size:15px;color:var(--ink-2)}
.cta p b{color:var(--ink)}
footer{margin:28px 16px 0;text-align:center;font-size:14px;color:var(--ink-2)}
footer a{text-decoration:none}
.alone{display:grid;place-content:center;justify-items:center;gap:10px;min-height:100vh;padding:24px;text-align:center}
.alone h1{margin-top:12px;font:650 26px/1.2 var(--display)}
.alone p{max-width:34ch;color:var(--ink-2)}
.alone .button{width:auto;margin-top:14px}
`;
