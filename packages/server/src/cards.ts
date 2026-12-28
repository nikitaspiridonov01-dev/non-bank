// The picture a link is shown with, in a chat or wherever links are shown
// with one: a split as its card in the app has it, what stands between two
// people, or a group around its fire (packages/core/src/card draws them). It
// is made anew each time it is asked for and kept nowhere: messengers keep
// what they were given.
//
// Whoever asks is a messenger and not a reader, so the picture is in the
// language and by the clock of the one who sent the link. The names are the
// ones they use, as on the page of the link (web.ts).

import { debtsCard, groupCard, splitCard } from "../../core/src/card/index.ts";
import { DEFAULT_CATEGORIES, GENERAL, categoryHue } from "../../core/src/index.ts";
import type { Platform } from "./context.ts";
import { ApiError } from "./errors.ts";
import { ID } from "./input.ts";
import { type Found, type NamedRow, findSplit, membersOf, namesFor } from "./web.ts";
import { findSharedSplit, openWebDebts } from "./webdebts.ts";
import { type Words, wordsFor } from "./words.ts";

/** The picture of a split, by a link to it. As a PNG, like all of them. */
export async function splitPicture(platform: Platform, token: string): Promise<Uint8Array> {
  return pictureOf(platform, await findSplit(platform, token));
}

/** The picture of one of the splits that a link to everything shared with a friend shows. */
export async function sharedSplitPicture(platform: Platform, token: string, id: string): Promise<Uint8Array> {
  return pictureOf(platform, await findSharedSplit(platform, token, id));
}

/** The picture of what stands between two people, by a link to everything they share. */
export async function debtsPicture(platform: Platform, token: string): Promise<Uint8Array> {
  const view = await openWebDebts(platform, token);
  // The friend is on Telegram by now, and the page of the link says only that.
  if (view.joined) throw new ApiError("invite_expired");
  const words = wordsFor(view.lang);
  return debtsCard({
    person: { id: view.person, name: view.name }, owner: { id: view.owner, name: view.from },
    sums: view.sums, locale: words.locale, words: { even: words.card.even },
  });
}

/** The picture of a group, by a link to it: whoever sent the link first, then those who see the group, then the others. */
export async function groupPicture(platform: Platform, token: string): Promise<Uint8Array> {
  const group = ID.test(token) ? await platform.db.get<{ id: string; name: string; owner: number; lang: string }>(
    `SELECT g.id, g.name, i.owner, u.lang FROM invites i JOIN groups g ON g.id = i.group_id JOIN users u ON u.id = i.owner
      WHERE i.token = :token AND i.expires_at > :now`,
    { token, now: Math.floor(platform.now() / 1000) },
  ) : null;
  if (!group) throw new ApiError("invite_expired");
  const { owner } = group;
  const rows = await platform.db.all<NamedRow>(
    `SELECT gp.person AS id, gp.user_id, p.name AS contact, p.owner, u.name AS telegram,
            (SELECT c.name FROM people c WHERE c.owner = :owner AND c.user_id = gp.user_id ORDER BY c.created_at, c.id LIMIT 1) AS own
       FROM group_people gp LEFT JOIN people p ON p.id = gp.person LEFT JOIN users u ON u.id = gp.user_id
      WHERE gp.group_id = :group ORDER BY gp.user_id IS :owner DESC, gp.joined DESC, gp.user_id IS NULL, gp.person`,
    { group: group.id, owner },
  );
  return groupCard({
    name: group.name, people: [...namesFor(rows, owner)].map(([id, { name }]) => ({ id, name })), words: { untitled: wordsFor(group.lang).group },
  });
}

async function pictureOf(platform: Platform, { split, owner, lang, zone }: Found & { zone: string | null }): Promise<Uint8Array> {
  const words = wordsFor(lang);
  const { members, names } = await membersOf(platform, split, owner);
  const place = DEFAULT_CATEGORIES.findIndex(({ id }) => id === split.category);
  const kind = split.category === GENERAL ? undefined : words.card.kinds[split.category];
  return splitCard({
    title: split.title, emoji: split.emoji, total: split.total, currency: split.currency, locale: words.locale,
    // A category of the user's own has a name only they see.
    kind: place < 0 || kind === undefined ? null : { title: kind, hue: categoryHue(place, DEFAULT_CATEGORIES.length) },
    day: zone === null ? "" : dayIn(split.date, zone, words, platform.now()),
    people: members.map((member) => ({ ...member, name: names.get(member.id)?.name ?? words.someone })),
    words: { paid: words.card.paid, untitled: words.split },
  });
}

/** "25 December", with the year when it isn't this one. */
function dayIn(seconds: number, zone: string, { card }: Words, now: number): string {
  const full = new Intl.DateTimeFormat(card.dates, { day: "numeric", month: "long", year: "numeric", timeZone: zone });
  const yearOf = (ms: number) => full.formatToParts(ms).find(({ type }) => type === "year")?.value;
  const ms = seconds * 1000;
  return yearOf(ms) === yearOf(now) ? new Intl.DateTimeFormat(card.dates, { day: "numeric", month: "long", timeZone: zone }).format(ms) : full.format(ms);
}
