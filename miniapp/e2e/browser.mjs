// What the browser checks share. They use the Chrome of the machine, or the
// one CHROMIUM points to.

import { chromium } from "playwright-core";

export const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });

let failed = 0;

/** Runs every check on a page of its own, all at the same time, and exits with 1 if any fails. ONLY=words runs those with the words in their name. */
export async function run(checks) {
  const wanted = Object.entries(checks).filter(([name]) => name.includes(process.env.ONLY ?? ""));
  await Promise.all(wanted.map(async ([name, check]) => {
    const started = Date.now();
    try {
      await check();
      console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL  ${name}\n${String(error.stack ?? error).split("\n").slice(0, process.env.ONLY ? 60 : 8).join("\n")}`);
    }
  }));
}

export async function finish() {
  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

/** A phone-sized page. An error in the console of the page fails the check that reads `errors`. */
export async function open(url, { before } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, reducedMotion: "no-preference" });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  await before?.(page);
  await page.goto(url);
  return page;
}

export function same(actual, expected, what) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
}

/** Waits until `read` gives what is expected: screens settle in their own time. */
export async function becomes(read, expected, what, timeout = 6000) {
  const until = Date.now() + timeout;
  let last;
  do {
    last = await read().catch((error) => String(error).split("\n")[0]);
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 80));
  } while (Date.now() < until);
  same(last, expected, what);
}
