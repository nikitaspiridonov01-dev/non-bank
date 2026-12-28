// What a user keeps about their friends for themselves: a note about each.
// It is a line of their own log (log.ts), so it lives in their Telegram
// cloud, on all their devices, and nobody else reads it:
//
//   n:<person>  the note, a text
//
// A friend who comes to Telegram gets a new id there, and the one they had
// becomes an alias of theirs (the server's people.ts). So a line is looked
// for under every id a friend has had, and written under the one of today.
//
// The groups friends are sorted into were lines there as well:
//
//   g:<group>   { name, people }
//
// Now they are on the server, where others can be in them too (its
// groups.ts). What is still found here, or comes back with an old copy, the
// app hands over to the server under the same id, and takes the line away.

import { GROUP_KEY, MAX_GROUP_NAME, MAX_NOTE, NOTE_KEY } from "./keys.ts";

/** A friend as far as their ids go. */
export interface Known { id: string; aliases: readonly string[] }

/** A group as a line of the log had it. */
export interface KeptGroup {
  id: string;
  name: string;
  /** Under the ids of today, each once, and only friends there still are. */
  people: string[];
}

/** What reads a line of the log by its key. */
type Read = (key: string) => unknown;

/** A note as it is kept: line breaks stay, and it is a few lines at most. */
export function cleanNote(text: string): string {
  return text.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .split("\n").map((line) => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_NOTE);
}

/** The user's note about a friend, or an empty text. */
export function noteAbout(read: Read, { id, aliases }: Known): string {
  for (const one of [id, ...aliases]) {
    const kept = read(NOTE_KEY + one);
    if (typeof kept === "string" && kept.trim()) return kept;
  }
  return "";
}

/**
 * What to write for a new note: the line under the id of today, and the
 * lines under older ids to take away. An empty note takes them all away.
 */
export function noteLines({ id, aliases }: Known, text: string): { put: [key: string, value: string][]; gone: string[] } {
  const note = cleanNote(text);
  const old = aliases.map((alias) => NOTE_KEY + alias);
  return note ? { put: [[NOTE_KEY + id, note]], gone: old } : { put: [], gone: [NOTE_KEY + id, ...old] };
}

export const cleanGroupName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME);

/**
 * The groups there still are lines of, by name. `lines` are those of the
 * log whose keys begin with `GROUP_KEY`; `friends` is everyone the user can
 * split with now: whoever is no longer among them is no longer in a group
 * either.
 */
export function readGroups(lines: Iterable<readonly [key: string, value: unknown]>, friends: readonly Known[]): KeptGroup[] {
  const current = new Map<string, string>();
  for (const { id, aliases } of friends) for (const one of [id, ...aliases]) current.set(one, id);
  const groups: KeptGroup[] = [];
  for (const [key, value] of lines) {
    if (typeof value !== "object" || value === null) continue;
    const { name, people } = value as { name?: unknown; people?: unknown };
    if (typeof name !== "string" || !cleanGroupName(name) || !Array.isArray(people)) continue;
    const here = new Set(people.flatMap((id: unknown) => (typeof id === "string" ? current.get(id) ?? [] : [])));
    groups.push({ id: key.slice(GROUP_KEY.length), name: cleanGroupName(name), people: [...here] });
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}
