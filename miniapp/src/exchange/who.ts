// Who the names of a file are among the user's friends, as far as it can
// be told before the user says so.

import { type Foreign, nameKey } from "@nonbank/core/exchange";

/** What the user's log remembers a name of an earlier file as, when it was the user's own. */
export const ME = "me";

export type Person = { id: string; name: string; aliases: readonly string[] };

/** "Boris Ivanov" in one app is "Boris" in another. */
const first = (key: string): string => key.split(" ")[0]!;

/**
 * Which of the names is the user, and which friend each of the others is:
 * by what was said of the name the last time, then by a friend called the
 * same, then by the first name where it is nobody else's, neither in the
 * file nor among the friends. One friend is one name.
 */
export function guessed(foreign: Foreign, people: readonly Person[], mine: string, said: Readonly<Record<string, string>>): { me: number | null; who: (string | null)[] } {
  const keys = foreign.people.map(nameKey);
  const names = people.map((person) => nameKey(person.name));
  /** The one name of the file that begins as this one does. */
  const alone = (name: string): number => {
    const like = keys.flatMap((key, index) => (first(key) === first(name) ? [index] : []));
    return like.length === 1 ? like[0]! : -1;
  };
  const told = keys.findIndex((key) => said[key] === ME);
  const exact = keys.findIndex((key) => said[key] === undefined && key === nameKey(mine));
  const near = alone(nameKey(mine));
  // A name that is a friend's to the letter is that friend, however the user is called.
  const me = told >= 0 ? told : exact >= 0 ? exact : near >= 0 && said[keys[near]!] === undefined && !names.includes(keys[near]!) ? near : -1;

  const who: (string | null)[] = keys.map(() => null);
  const taken = new Set<string>();
  const take = (index: number, friend: Person | undefined) => {
    if (index === me || who[index] !== null || !friend || taken.has(friend.id)) return;
    taken.add(friend.id);
    who[index] = friend.id;
  };
  keys.forEach((key, index) => {
    const before = said[key];
    if (before && before !== ME) take(index, people.find((person) => person.id === before || person.aliases.includes(before)));
  });
  keys.forEach((key, index) => take(index, people.find((person) => nameKey(person.name) === key)));
  people.forEach((person, at) => {
    const index = alone(names[at]!);
    if (index >= 0 && names.filter((name) => first(name) === first(names[at]!)).length === 1) take(index, person);
  });
  return { me: me >= 0 ? me : null, who };
}
