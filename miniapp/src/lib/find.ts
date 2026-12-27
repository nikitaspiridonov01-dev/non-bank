// Looking things up by what is typed.

/** Letters that don't come apart into a plain one and an accent. */
const PLAIN: Readonly<Record<string, string>> = { đ: "d", ł: "l", ø: "o", ı: "i", ß: "ss", æ: "ae", œ: "oe" };

/** Without capitals and accents: "Đorđe Petrović" reads "dorde petrovic". */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[đłøıßæœ]/g, (letter) => PLAIN[letter] ?? letter);
}

/** The texts a thing is found by, made ready to be looked through. With thousands of things this is most of the work, and it is the same for every letter typed. */
export const findable = (...texts: string[]): string => texts.map(plain).join("\n");

/**
 * Says whether a thing with these texts, made ready by `findable`, is what
 * was typed: every typed word has to be somewhere in them. Null when
 * nothing was typed, and everything is meant.
 */
export function sought(typed: string): ((ready: string) => boolean) | null {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  return words.length === 0 ? null : (ready) => words.every((word) => ready.includes(word));
}

/** The same for a few things, whose texts are taken as they are. */
export function finder(typed: string): ((...texts: string[]) => boolean) | null {
  const found = sought(typed);
  return found && ((...texts) => found(findable(...texts)));
}
