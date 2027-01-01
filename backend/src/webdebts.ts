// Everything shared with one friend, in a browser, for a friend without
// Telegram:
//
//   GET  /d/<token>           the page: what stands between the two, and the splits it comes from
//   GET  /d/<token>/<split>   one of those splits, to read
//   POST /d/<token>/<split>/mine   what the visitor had of it, when it is a receipt that waits for everyone's ticks
//   POST /d/<token>/paid      "I paid" for all of one currency; answers with a redirect back
//   GET  …/card.png           the picture messengers show a link to either page with
//
// Plain HTML and a form, like the page of a split (websplit.ts), whose looks
// it shares. What it shows and what "I paid" does is in
// packages/server/src/webdebts.ts. Off (404) until TELEGRAM_BOT_TOKEN is set.
// Its words are with the split page's (webwords.ts), in the visitor's language.

import { formatMoney } from "../../packages/core/src/index.ts";
import {
  ApiError, type WebDebts, type WebShared, type WebSum, appLink, claimOnWebDebts, countWebVisit, debtsPicture, markDebtsPaidOnWeb, openWebDebtSplit, openWebDebts,
  pictureLink, sharedSplitPicture,
} from "../../packages/server/src/index.ts";
import { platformOf, send } from "./miniapp.ts";
import {
  PAGE_SCRIPT, STYLE, type WebSplitEnv, cat, day, esc, failed, formOf, html, newNonce, notice, picture, picturePage, redirect, shownAs, splitPage, tooBusy,
  where, wordsFor,
} from "./websplit.ts";
import type { WebWords } from "./webwords.ts";

/** The answer, or null when the path belongs to someone else. */
export async function handleWebDebts(req: Request, env: WebSplitEnv, ctx: ExecutionContext): Promise<Response | null> {
  const url = new URL(req.url);
  const match = /^\/d\/([^/]+?)(?:\/([^/]+?))??(\/card\.png|\/mine)?$/.exec(url.pathname);
  if (!match || !env.TELEGRAM_BOT_TOKEN) return null;
  const [, token = "", part, last] = match;
  const pictured = last === "/card.png";
  const paying = part === "paid";
  // The ticks are of one split: there is no such form on the page of them all.
  const ticking = last === "/mine" && part !== undefined && !paying;
  if (last === "/mine" && !ticking) return null;
  if (paying || ticking ? req.method !== "POST" || pictured : req.method !== "GET" && req.method !== "HEAD") return null;
  if (pictured) {
    const platform = platformOf(env);
    return picturePage(env, "/d", part === undefined ? debtsPicture(platform, token) : sharedSplitPicture(platform, token, part));
  }

  const busy = await tooBusy(req, env);
  if (busy) return busy;

  const platform = platformOf(env, url.origin);
  const home = `/d/${token}`;
  try {
    if (paying) {
      const form = await formOf(req);
      await markDebtsPaidOnWeb(platform, token, String(form?.get("currency") ?? ""), Number(form?.get("amount") ?? Number.NaN));
      // The message to whoever gets the money: now, not with the next cron.
      ctx.waitUntil(send(env));
      return redirect(home);
    }
    if (ticking && part !== undefined) {
      const form = await formOf(req);
      try {
        await claimOnWebDebts(platform, token, part, form?.getAll("item") ?? []);
        // With the last ticks it is shared out, and everyone hears what it comes to: now.
        ctx.waitUntil(send(env));
      } catch (error) {
        // Shared out by a hand meanwhile: the page says how it stands now.
        if (!(error instanceof ApiError && error.code === "conflict")) throw error;
      }
      return redirect(`${home}/${part}`);
    }
    const nonce = newNonce();
    if (part !== undefined) {
      const { view, debts } = await openWebDebtSplit(platform, token, part);
      const SHARED = wordsFor(req, view.lang);
      const above = { href: home, text: SHARED.debts.all(debts.from), pay: SHARED.debts.payAll };
      return html(splitPage(view, { path: `${home}/${part}`, token, asked: null, above }, url.origin, nonce, SHARED), 200, nonce);
    }
    const view = await openWebDebts(platform, token);
    ctx.waitUntil(countWebVisit(platform, "debts").catch(() => undefined));
    const SHARED = wordsFor(req, view.lang);
    if (view.joined) {
      return html(notice(SHARED.debts.joined(view.name), SHARED.debts.joinedNote(view.from), SHARED.lang, { href: appLink(view.bot), text: SHARED.openTelegram }), 200);
    }
    return html(page(view, token, url.origin, nonce, SHARED), 200, nonce);
  } catch (error) {
    return failed(env, "/d", error, wordsFor(req));
  }
}

function page(view: WebDebts, token: string, origin: string, nonce: string, SHARED: WebWords): string {
  const TEXT = SHARED.debts;
  const path = `/d/${token}`;
  const from = esc(view.from);
  const heading = `${TEXT.title(view.from)} · Non Bank`;
  const money = (amount: number, currency: string) => esc(formatMoney(Math.abs(amount), currency, { locale: SHARED.locale }));
  const time = (seconds: number) => `<time datetime="${new Date(seconds * 1000).toISOString()}" data-day>${day(seconds, SHARED)}</time>`;

  const pay = ({ currency, amount }: WebSum) => `
    <details class="pay">
      <summary><span class="button main">${esc(TEXT.iPaid(view.from))}</span><span class="link">${SHARED.notYet}</span></summary>
      <p class="note">${SHARED.ask(from, money(amount, currency))}</p>
      <form method="post" action="${path}/paid">
        <input type="hidden" name="currency" value="${esc(currency)}"><input type="hidden" name="amount" value="${amount}">
        <button class="button main" type="submit">${SHARED.yes(money(amount, currency))}</button>
      </form>
    </details>`;
  const sum = (each: WebSum) => {
    const { currency, amount, last, canMark } = each;
    const body =
      amount > 0 ? `${last?.state === "cancelled" ? `<p class="state warn">${TEXT.cancelled(from, money(last.amount, currency))}</p>` : ""}
        <p class="sum-label">${esc(TEXT.owe(view.from))}</p><b class="sum-amount">${money(amount, currency)}</b>${
          canMark ? pay(each) : `<p class="note">${SHARED.noMore(from)}</p>`}`
      : amount < 0 ? `<p class="sum-label">${esc(TEXT.owed(view.from))}</p><b class="sum-amount plus">${money(amount, currency)}</b>`
      : `<p class="state ok">✓ ${SHARED.paid(from, money(last?.amount ?? 0, currency))}${last ? ` · ${time(last.at)}` : ""}</p>
        <p class="note">${SHARED.paidNote(from)}</p>`;
    return `<div class="card pad debt">${body}</div>`;
  };

  const row = (split: WebShared) => {
    const { kind, moved, currency } = split;
    const payback = kind === "payback";
    const title = payback ? TEXT.payback : split.title || TEXT.split;
    const note = split.waits ? TEXT.rowWaits : moved === 0 ? TEXT.rowEven
      : payback ? (moved < 0 ? TEXT.youPaid : TEXT.theyPaid(view.from))
      : moved > 0 ? TEXT.rowOwe : TEXT.rowOwed;
    const inside = `<span class="tile">${picture(split.emoji, 32)}</span><span class="name">${esc(title)}<small>${time(split.date)}</small></span>`
      + `<span class="money${payback || moved === 0 ? "" : moved > 0 ? " minus" : " plus"}">${moved === 0 ? "" : money(moved, currency)}<small>${esc(note)}</small></span>`;
    // What was paid back has nothing more to show than its line.
    return payback ? `<div class="row">${inside}</div>` : `<a class="row" href="${path}/${esc(split.id)}">${inside}</a>`;
  };

  return `<!doctype html>
<html lang="${SHARED.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(heading)}</title>
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#cfbdf5" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#35265b" media="(prefers-color-scheme: dark)">
${shownAs(heading, TEXT.description(view.from), pictureLink(`${origin}${path}`, view.changed))}
<link rel="icon" href="/favicon.ico">
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
<header class="hero">
  <div class="pair">${cat(view.person, 64)}${cat(view.owner, 64)}</div>
  <h1>${esc(TEXT.title(view.from))}</h1>
  <p class="from">${esc(TEXT.hello(view.name, view.from))}</p>
</header>
<section class="mine">
  ${view.sums.length > 0 ? view.sums.map(sum).join("\n  ") : `<div class="card pad debt"><p class="state ok">✓ ${esc(TEXT.even(view.from))}</p></div>`}${
    view.pay && view.sums.some(({ amount }) => amount > 0) ? `\n  ${where(esc(TEXT.where(view.from)), view.pay)}` : ""}${
    view.groups.length > 0 ? `\n  <p class="hint">${esc(TEXT.simplified(view.groups.map((name) => TEXT.quoted(name)).join(", "), view.groups.length > 1))}</p>` : ""}
</section>
<section>
  <h2>${TEXT.shared}</h2>
  ${view.splits.length === 0 ? `<p class="hint">${TEXT.nothing}</p>` : `<div class="card">${view.splits.map(row).join("")}</div>`}${
    view.more > 0 ? `\n  <p class="hint">${TEXT.earlier(view.more)}</p>` : ""}
</section>
<section class="cta">
  <p><b>${SHARED.telegram}</b> ${TEXT.telegramNote}</p>
  <a class="button quiet" href="${esc(appLink(view.bot, view.splits.some(({ kind }) => kind === "expense") ? `i_${token}` : "home"))}">${SHARED.openTelegram}</a>
</section>
<footer><a href="/">${SHARED.tagline}</a> · <a href="/privacy">${SHARED.privacy}</a></footer>
</div>
<script nonce="${nonce}">${PAGE_SCRIPT}</script>
</body>
</html>`;
}
