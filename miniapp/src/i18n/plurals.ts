type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** Picks the form a language uses for a number and puts the number in place of "#". */
export function plurals(locale: string): ((n: number, forms: Forms) => string) & { ordinal: (n: number, forms: Forms) => string } {
  const cardinal = new Intl.PluralRules(locale);
  const ordinal = new Intl.PluralRules(locale, { type: "ordinal" });
  const number = new Intl.NumberFormat(locale);
  const pick = (rules: Intl.PluralRules) => (n: number, forms: Forms) =>
    (forms[rules.select(n)] ?? forms.other).replace("#", number.format(n));
  return Object.assign(pick(cardinal), { ordinal: pick(ordinal) });
}

/** "3 expenses, 1 income and 2 payments": what there is any of, in one line. `and` is what the language puts before the last of them. */
export function joined(and: string, all: readonly (readonly [n: number, said: string])[]): string {
  const said = all.filter(([n]) => n > 0).map(([, text]) => text);
  return said.length < 2 ? said.join("") : `${said.slice(0, -1).join(", ")} ${and} ${said.at(-1)!}`;
}
