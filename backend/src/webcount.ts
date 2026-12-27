/** One of the forms a word has after a number, as the language counts: 1 строка, 2 строки, 5 строк. */
export function counted(locale: string, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }): (n: number) => string {
  const rules = new Intl.PluralRules(locale);
  return (n) => forms[rules.select(n)] ?? forms.other;
}
