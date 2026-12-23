// Looking things up by what is typed.

/** Letters that don't come apart into a plain one and an accent. */
const PLAIN: Readonly<Record<string, string>> = { đ: "d", ł: "l", ø: "o", ı: "i", ß: "ss", æ: "ae", œ: "oe" };

/** Without capitals and accents: "Đorđe Petrović" reads "dorde petrovic". */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[đłøıßæœ]/g, (letter) => PLAIN[letter] ?? letter);
}

/**
 * Says whether a thing with these texts is what was typed: every typed word
 * has to be somewhere in them. Null when nothing was typed, and everything
 * is meant.
 */
export function finder(typed: string): ((...texts: string[]) => boolean) | null {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return (...texts) => {
    const all = texts.map(plain).join("\n");
    return words.every((word) => all.includes(word));
  };
}
