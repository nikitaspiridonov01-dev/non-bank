// Payments with Apple Pay, told of by the user's own iPhone:
//
//   POST /pay/<token>    what an automation of Apple's Shortcuts sends after
//                        each of them: the shop and the sum, as two texts
//   POST /pay            the same from the shortcut that is given along
//                        ready-made, with what it was answered here last
//
// The address is made in the app and put into the automation once, by hand;
// what becomes of a payment is in packages/server/src/purchases.ts. Nobody
// signs in here: whoever knows the address can add a payment to its owner's
// list and do nothing else, so it is a secret, and is never written to a log.
// Nor is what the ready shortcut goes by.
//
// People set this up by themselves, on phones we have never seen, so what
// comes is read however it was sent: as JSON, as a form, as lines of text or
// in the address itself. The answer is a line of text. Shortcuts shows it
// under the action when it is run by hand, which is how people try whether
// they have done it right.
//
// The ready shortcut reads it too: an answer with "://" in it is a link, which
// it keeps and opens. So no other answer may have that in it.

import { fieldsOf } from "../../packages/core/src/purchase.ts";
import { type Heard, hearPhone, hearShortcut } from "../../packages/server/src/index.ts";
import { logEvent } from "./log.ts";
import { platformOf, send } from "./miniapp.ts";
import { type WebSplitEnv, tooBusy, wordsFor } from "./websplit.ts";

type Field = readonly [name: string, value: string];

/** A shop and a sum take a hundred bytes. */
const MAX_BODY_BYTES = 4096;
const STATUS: Readonly<Record<Heard, number>> = { paid: 200, trial: 200, bare: 400, unknown: 404, often: 429 };
/** Whoever looks at a link that was sent in a chat, to show what it leads to. */
const PREVIEW = /bot\b|crawler|preview|facebookexternalhit|whatsapp/i;

/** The answer, or null when the path belongs to someone else. */
export async function handlePay(req: Request, env: WebSplitEnv, ctx: ExecutionContext): Promise<Response | null> {
  const url = new URL(req.url);
  const [ours, token] = /^\/pay(?:\/([0-9A-Za-z]{22}))?\/?$/.exec(url.pathname) ?? [];
  if (ours === undefined || !env.TELEGRAM_BOT_TOKEN) return null;
  const TEXT = wordsFor(req).phone;
  // Looked at, and not told anything.
  if (req.method === "HEAD" || PREVIEW.test(req.headers.get("user-agent") ?? "")) return said("");
  if (await tooBusy(req, env)) return said(TEXT.often, 429);
  try {
    const platform = platformOf(env, url.origin);
    const fields = [...url.searchParams, ...await fieldsIn(req)];
    const heard = token === undefined ? await hearShortcut(platform, fields) : await hearPhone(platform, token, fields);
    if (typeof heard === "object") return said(heard.open);
    // The bot's message about it: now, not with the next cron.
    if (heard === "paid") ctx.waitUntil(send(env, env.TELEGRAM_BOT_TOKEN, platform));
    return said(token === undefined && heard === "unknown" ? TEXT.unjoined : TEXT[heard], STATUS[heard]);
  } catch (error) {
    logEvent(env, "error", { route: "/pay", error: error instanceof Error ? error.message : String(error) });
    return said(TEXT.broken, 500);
  }
}

const said = (text: string, status = 200): Response => new Response(text, {
  status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" },
});

/** The fields of what was sent, by their names. None when there is nothing in it, or too much. */
async function fieldsIn(req: Request): Promise<Field[]> {
  const body = await bodyOf(req);
  if (body === null || body.byteLength === 0) return [];
  const type = req.headers.get("content-type") ?? "";
  if (/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type)) {
    const form = await new Response(body, { headers: { "content-type": type } }).formData().catch(() => null);
    return [...form ?? []].flatMap(([name, value]) => (typeof value === "string" ? [[name, value] as const] : []));
  }
  const text = new TextDecoder().decode(body);
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "string") return fieldsOf(parsed);
    // A field with nothing in it is a field all the same: that is how it looks when nothing was paid.
    return Object.entries(parsed ?? {}).flatMap(([name, value]) => (value === null || typeof value === "string" || typeof value === "number" ? [[name, String(value ?? "")] as const] : []));
  } catch {
    return fieldsOf(text);
  }
}

/** The body, or null when it is larger than what a phone tells of a payment. It is read only as far as it may go. */
async function bodyOf(req: Request): Promise<Uint8Array | null> {
  if (req.body === null) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = (req.body as ReadableStream<Uint8Array>).getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(part.value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.byteLength;
  }
  return body;
}
