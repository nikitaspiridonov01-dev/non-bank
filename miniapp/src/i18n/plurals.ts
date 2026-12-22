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
