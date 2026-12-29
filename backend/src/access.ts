// The user's expenses, for whatever they have given the link to: an AI they
// ask about them, an automation on their phone, a spreadsheet, a program of
// their own. All of it only reads.
//
//   GET  /api/<secret>                       everything in short, and where the rest is
//   GET  /api/<secret>/expenses/<period>     every one of a month, a year, …; ?category= ?search= ?page=
//   GET  /api/<secret>/spent/<period>        what they come to, in one sentence
//   GET  /api/<secret>/debts                 who owes whom
//   POST /api/<secret>/mcp                   the same as a connector for an AI service (MCP)
//
// They are texts, and with .json or .csv at the end of the link data.
// What is in them, and which copy they are read from, is in
// packages/server/src/access/.
//
// Nobody signs in here: whoever has the link can read, so it is a secret,
// and is never written to a log. Nothing but the link opens the copy. Off
// (404) until TELEGRAM_BOT_TOKEN is set.

import { type Page, readAccess, setAsPage, talk } from "../../packages/server/src/index.ts";
import { wordsFor } from "../../packages/server/src/words.ts";
import { logEvent } from "./log.ts";
import { type MiniAppEnv, platformOf } from "./miniapp.ts";

/** A question of an AI service is a few hundred bytes. */
const MAX_BODY_BYTES = 64 * 1024;
/**
 * Whoever looks at a link that was sent in a chat, to show what it leads to.
 * By name: an AI's own reader calls itself a bot as well ("ChatGPT-User").
 */
const PREVIEW = /TelegramBot|WhatsApp|facebookexternalhit|Facebot|Twitterbot|Slackbot|Slack-ImgProxy|Discordbot|SkypeUriPreview|LinkedInBot|vkShare|Viber|redditbot|Pinterest/i;

const TYPE: Readonly<Record<Page["form"], string>> = {
  text: "text/plain; charset=utf-8", html: "text/html; charset=utf-8", json: "application/json; charset=utf-8", csv: "text/csv; charset=utf-8",
};
/** Pages of other sites may read it too, once they have been given the link: some AI services and tools run in one. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id",
  "access-control-max-age": "86400",
};
const HEADERS = {
  ...CORS, "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
  // Nothing runs on the page that a browser gets, and nothing is fetched for it.
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** The answer, or null when the path belongs to someone else. */
export async function handleAccess(req: Request, env: MiniAppEnv): Promise<Response | null> {
  const url = new URL(req.url);
  const [whole, secret = "", path = ""] = /^\/api(?:\/([^/.]*)(.*))?$/.exec(url.pathname) ?? [];
  if (whole === undefined || !env.TELEGRAM_BOT_TOKEN) return null;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const lang = req.headers.get("accept-language");
  const { access } = wordsFor(lang);
  const text = (body: string, status = 200, more: Record<string, string> = {}) => new Response(`${body}\n`, { status, headers: { ...HEADERS, "content-type": TYPE.text, ...more } });
  // Somebody in a browser: only there it says so itself.
  const browser = req.headers.get("sec-fetch-dest") === "document";
  const connector = path === "/mcp" || path === "/mcp/";
  try {
    if (secret !== "" && PREVIEW.test(req.headers.get("user-agent") ?? "")) return text(access.shown);
    if (connector) return req.method === "POST" ? await connected(req, env, url, secret) : text(access.connector, 405, { allow: "POST, OPTIONS" });
    const peek = req.method === "HEAD";
    if (req.method !== "GET" && !peek) return text(access.readable, 405, { allow: "GET, HEAD, OPTIONS" });
    const page: Page = secret === ""
      ? { status: 200, form: browser ? "html" : "text", body: browser ? setAsPage("Non Bank", access.about) : `${access.about}\n` }
      : await readAccess(platformOf(env, url.origin), { secret, path, query: Object.fromEntries(url.searchParams), browser, peek, lang });
    return new Response(peek ? null : page.body, {
      status: page.status, headers: { ...HEADERS, "content-type": TYPE[page.form], ...(page.status === 429 && { "retry-after": "60" }) },
    });
  } catch (error) {
    logEvent(env, "error", { route: connector ? "/api/mcp" : "/api", error: error instanceof Error ? error.message : String(error) });
    return connector ? told(500, { jsonrpc: "2.0", id: null, error: { code: -32603, message: access.broken } }) : text(access.broken, 500);
  }
}

const told = (status: number, body: object | null) => new Response(body && JSON.stringify(body), { status, headers: { ...HEADERS, ...(body && { "content-type": TYPE.json }) } });

/** A question of an AI service, and its answer: one message each. */
async function connected(req: Request, env: MiniAppEnv, url: URL, secret: string): Promise<Response> {
  const unread = (status: number, message: string) => told(status, { jsonrpc: "2.0", id: null, error: { code: -32700, message } });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return unread(413, "Too large");
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return unread(413, "Too large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return unread(400, "Parse error");
  }
  const { status, body: answer } = await talk(platformOf(env, url.origin), secret, {
    body, version: req.headers.get("mcp-protocol-version"), method: req.headers.get("mcp-method"), name: req.headers.get("mcp-name"), agent: req.headers.get("user-agent"),
  });
  return told(status, answer);
}
