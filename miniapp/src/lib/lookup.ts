// Looking a category up by what is typed: by its name, and by what the word
// means, for whoever doesn't know what a taxi is filed under.

import type { Category } from "@nonbank/core";
import { categoryTitle } from "./categories.ts";
import { plain } from "./find.ts";
import { type Past, meant, told } from "./guess.ts";

/** So many letters are enough of a word to look for it inside of others, and to ask what it means. */
const ENOUGH = 3;

/**
 * The categories that are meant, as their places in `kinds`, the likeliest
 * first: those whose name begins like what is typed, those with a word in
 * it that does, those that have it somewhere inside. Then the ones it
 * means: where the user files such a thing, or everyone would. `kinds`
 * come by their use, and of two as likely the one used more is first.
 * While nothing is typed all of them are meant.
 */
export function kindsFor(typed: string, kinds: readonly Category[], past: Past): number[] {
  const asked = plain(typed).trim();
  if (!asked) return kinds.map((_, i) => i);
  const word = asked.length >= ENOUGH;
  const means = word ? [told(typed, past)?.category, ...meant(asked)] : [];
  const far = (kind: Category): number => {
    const name = plain(categoryTitle(kind));
    if (name.startsWith(asked)) return 0;
    if (name.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(asked))) return 1;
    if (word && name.includes(asked)) return 2;
    const at = means.indexOf(kind.id);
    return at < 0 ? Infinity : 3 + at;
  };
  return kinds.map((kind, i) => ({ i, far: far(kind) })).filter(({ far }) => far < Infinity).sort((a, b) => a.far - b.far || a.i - b.i).map(({ i }) => i);
}
