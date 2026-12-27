import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { language as de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { language as es } from "../src/i18n/es.ts";
import { language as fr } from "../src/i18n/fr.ts";
import { language as ru } from "../src/i18n/ru.ts";

// The picture the app opens with stands in the page itself and can't ask the
// app for anything: what it repeats from there is held together here.

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const page = read("index.html");
const styles = read("src/styles/base.css");

/** The colours of the app by their names, by day and by night. */
const [day, night] = [":root {", ':root[data-shade="dark"] {'].map((start) => {
  const from = styles.indexOf(`\n${start}`);
  return new Map([...styles.slice(from, styles.indexOf("\n}", from)).matchAll(/(--[\w-]+): (#[0-9a-f]{6});/g)].map(([, name, color]) => [name, color]));
}) as [Map<string, string>, Map<string, string>];

describe("the picture the app opens with", () => {
  it("has the sky of the first page, so that nothing changes behind the cat when the app comes", () => {
    const sky = (colors: Map<string, string>) => `--sky: ${colors.get("--field")}, ${colors.get("--field-2")} 46%, ${colors.get("--low")};`;
    expect(read("src/screens/home.css")).toContain("linear-gradient(var(--field), var(--field-2) 46%, var(--low))");
    expect(page).toContain(`#splash { ${sky(day)}`);
    expect(page).toContain(`[data-shade="dark"] #splash { ${sky(night)}`);
  });
  it("gives the bars of Telegram the colours of its two edges", () => {
    expect(page).toContain(`dark ? ["${night.get("--field")}", "${night.get("--low")}"] : ["${day.get("--field")}", "${day.get("--low")}"]`);
  });
  it("says that the app can't be fetched in the words of the app", () => {
    for (const [code, words] of Object.entries({ en, de: de.words, es: es.words, fr: fr.words, ru: ru.words })) expect(page).toContain(`${code}: ["${words.later.title}", "${words.tryAgain}"]`);
  });
  it("is the balloon that takes the cat up on the first page", () => {
    const [balloon] = /M2 0h4v1h-4z[^"]+/.exec(page)!;
    expect(read("src/screens/Walk.tsx")).toContain(balloon);
  });
});
