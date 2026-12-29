// What the browser checks share. They use the Chrome of the machine, or the
// one CHROMIUM points to.

import { AsyncLocalStorage } from "node:async_hooks";
import { availableParallelism } from "node:os";
import { chromium } from "playwright-core";

export const browser = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" }),
  // The letters of a screen as coarse as this one are smoothed in colours, which takes a page that is one with what is behind it to be
  // drawn anew for every pixel it is scrolled by. No phone has such a screen.
  args: ["--disable-lcd-text"],
});

let failed = 0;

/** The check that is running: the pages it has opened, and how many times it was run before. */
const running = new AsyncLocalStorage();

/**
 * How many times the check that asks was run before: none, as a rule. What
 * a check leaves behind on a server is there when it is run once more, and
 * whoever is new to it has to be somebody else then.
 */
export const before = () => running.getStore()?.before ?? 0;

/** The machines of GitHub are slow, and shared: there everything is waited for longer. What doesn't come at all fails there too, a little later. */
const PATIENCE = process.env.CI ? 2.5 : 1;

/** Until the page draws its next frame. */
export const frame = (page) => page.evaluate(() => new Promise((next) => { requestAnimationFrame(next); }));

/**
 * The mouse goes from one place to another, a step for every frame the page draws. Steps that come faster are one to a page that is
 * busy, and a movement that is over within one frame is none.
 */
export async function glide(page, [x, y], [toX, toY], steps = 10) {
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps);
    await frame(page);
  }
}

/**
 * How many checks run at the same time. Each is a page of its own that
 * starts a whole app; more of them than the machine has cores for, and
 * the last ones don't get to open in time. JOBS=n sets it by hand.
 */
const JOBS = Math.max(2, Number(process.env.JOBS) || Math.min(8, availableParallelism() * 2));

/**
 * Runs every check on a page of its own, a few at a time, and exits with 1
 * if any fails. ONLY=words runs those with the words in their name.
 *
 * One that fails while the others keep the machine busy has it to itself
 * once more in the end: what is wrong with the app is wrong then too. It is
 * told all the same, for a check should not mind how fast a machine is.
 * AGAIN=1 runs every check once more, to see that each of them can be.
 *
 * The pages of a check are closed with it. Left open they went on moving
 * all of their cats and clouds, more and more of them, and the last checks
 * hardly got a turn.
 */
export async function run(checks) {
  const waiting = Object.entries(checks).filter(([name]) => name.includes(process.env.ONLY ?? ""));
  const lost = [];
  const tried = async ([name, check], again = "") => {
    const started = Date.now();
    const pages = [];
    try {
      await running.run({ pages, before: again ? 1 : 0 }, check);
      console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)${again}`);
      return true;
    } catch (error) {
      console.log(`FAIL  ${name}${again}\n${String(error.stack ?? error).split("\n").slice(0, process.env.ONLY ? 60 : 8).join("\n")}`);
      // A check sees only what it looks for. What the app has said besides, what broke on its pages, and what stands on them now may say why.
      for (const page of pages.flatMap((context) => context.pages())) {
        const toasts = await page.evaluate(() => window.toasts).catch(() => undefined) ?? [];
        if (toasts.length || page.errors?.length) console.log(`      The app said ${JSON.stringify(toasts)}, and on its page went wrong ${JSON.stringify(page.errors ?? [])}.`);
        const stands = await page.evaluate(() => [...document.querySelectorAll(".layer, .sheet")].filter((one) => !one.closest("[inert]")).at(-1)?.innerText.replace(/\s+/g, " ").slice(0, 300)).catch(() => undefined);
        if (stands) console.log(`      In front stands: ${stands}`);
      }
      return false;
    } finally {
      await Promise.all(pages.map((page) => page.close()));
    }
  };
  await Promise.all(Array.from({ length: JOBS }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) if (!(await tried(next)) || process.env.AGAIN) lost.push(next);
  }));
  for (const one of lost) if ((process.env.ONLY && !process.env.AGAIN) || !(await tried(one, ", alone"))) failed += 1;
}

/** `about`: what else may say why, asked for when something has failed. */
export async function finish(about = undefined) {
  await browser.close();
  if (failed && about) console.log(about());
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

/**
 * A phone-sized page. An error in the console of the page fails the check
 * that reads `errors`. `where` is the place the phone says it is in: a
 * newcomer's amounts start in the money of that country, so it is the same
 * for every check wherever the checks run.
 */
export async function open(url, { before, where = { locale: "en-US", timezoneId: "UTC" } } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, reducedMotion: "no-preference", ...where });
  running.getStore()?.pages.push(context);
  const page = await context.newPage();
  page.setDefaultTimeout(8000 * PATIENCE);
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  await page.addInitScript(() => {
    window.toasts = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        for (const toast of node.matches(".toast") ? [node] : node.querySelectorAll(".toast")) window.toasts.push(toast.firstElementChild?.textContent ?? "");
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await before?.(page);
  await page.goto(url);
  return page;
}

/**
 * Waits until the app has said this at the bottom of its page. Such a line is gone in three seconds, and on a busy machine nobody may
 * have looked by then: the page keeps what was said, and what was asked for once, with all before it, is not found a second time.
 */
export const toasted = (at, words, timeout = 8000) => (at.page?.() ?? at).waitForFunction((words) => {
  const found = window.toasts.findIndex((said) => said.includes(words));
  return found >= 0 && window.toasts.splice(0, found + 1).length > 0;
}, words, { timeout: timeout * PATIENCE }).catch(async (error) => {
  throw new Error(`the app never said "${words}", but ${JSON.stringify(await (at.page?.() ?? at).evaluate(() => window.toasts))}`, { cause: error });
});

/**
 * What the page copies is kept in the page from here on, for it to paste as
 * well, and the returned function reads the last of it. The clipboard itself belongs to the whole
 * browser: checks that run at the same time would read each other's links.
 */
export async function ownClipboard(page) {
  await page.evaluate(() => {
    window.copied = [];
    navigator.clipboard.writeText = async (text) => { window.copied.push(text); };
    navigator.clipboard.readText = async () => window.copied.at(-1) ?? "";
  });
  return () => page.evaluate(() => window.copied.at(-1));
}

/**
 * Who owes whom on the card of a split that is open, as "From To €N" each.
 * Where several paid, the card lists it. Where one did, everyone else owes
 * that one their share: the card says who paid over that cat, and the
 * shares on the blocks. Where one paid all of it for the only other, the
 * card has their two cats and the words for it in place of blocks.
 */
export const debtsOf = (app) => async () => {
  const listed = await app.locator(".debt").allInnerTexts();
  if (listed.length > 0) return listed.map((row) => row.replace(/\s+/g, " ").trim());
  // One paid all of it for the other: the card tells it with their two cats, who paid on the left, and all of it is the debt.
  const told = app.locator(".split .handover.told");
  if ((await told.count()) === 1) {
    const [payer, whom] = [await told.locator(".handover-cat.from b").innerText(), await told.locator(".handover-cat.to b").innerText()];
    const sum = (await told.locator("xpath=..").locator(".card-amount").innerText()).replace(/\s+/g, " ").trim();
    return [`${whom} ${payer} ${sum}`];
  }
  const podium = app.locator(".split .podium");
  if ((await podium.count()) !== 1) return [];
  return podium.evaluate((blocks) => {
    const places = [...blocks.querySelectorAll(".podium-place")].map((place) => ({
      name: place.querySelector(".podium-name").textContent, share: place.querySelector(".podium-block b").textContent.replace(/\s+/g, " "), paid: place.querySelector(".podium-paid") !== null,
    }));
    const payers = places.filter((place) => place.paid);
    return payers.length !== 1 ? [] : places.filter((place) => !place.paid && /[1-9]/.test(place.share)).map((place) => `${place.name} ${payers[0].name} ${place.share}`);
  });
};

export function same(actual, expected, what) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
}

/**
 * Waits until what `selector` finds has come to rest: drawn in one place for a dozen frames in a row. What opens or moves does it in its
 * own time, on a slow machine long after it was asked to: a place is measured after this, not after so many milliseconds. What the
 * browser has been told to move and hasn't begun with isn't at rest, however long it stands there. What never rests is not waited for
 * longer than `limit`.
 */
export const rest = (page, selector, limit = 5000) => page.evaluate(([selector, limit]) => new Promise((resolve) => {
  const goes = (one) => one !== null && (goes(one.parentElement)
    || one.getAnimations().some((way) => way.playState === "running" && way.timeline === document.timeline && Number.isFinite(way.effect.getComputedTiming().endTime)));
  const places = () => [...document.querySelectorAll(selector)].map((one) => {
    const { left, top, width, height } = one.getBoundingClientRect();
    return [left, top, width, height].map((edge) => edge.toFixed(1)).join(" ") + (goes(one) ? performance.now() : "");
  }).join();
  const until = performance.now() + limit;
  let [last, still] = [places(), 0];
  const look = () => {
    const now = places();
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 12 || performance.now() > until) resolve();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}), [selector, limit]);

/** The same for one thing, before a finger is put on it: `locator` finds it where it stays, and it is no longer on its way there. */
export const still = (locator, limit = 5000) => locator.evaluate((one, limit) => new Promise((resolve) => {
  const place = () => { const { left, top, width, height } = one.getBoundingClientRect(); return [left, top, width, height].map((edge) => edge.toFixed(1)).join(); };
  const until = performance.now() + limit;
  let [last, unmoved] = [place(), 0];
  requestAnimationFrame(function look() {
    const now = place();
    unmoved = now === last ? unmoved + 1 : 0;
    last = now;
    if (unmoved >= 6 || performance.now() > until) resolve();
    else requestAnimationFrame(look);
  });
}), limit);

/** Waits until `read` gives what is expected: screens settle in their own time. */
export async function becomes(read, expected, what, timeout = 6000) {
  const until = Date.now() + timeout * PATIENCE;
  let last;
  do {
    last = await read().catch((error) => String(error).split("\n")[0]);
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 80));
  } while (Date.now() < until);
  same(last, expected, what);
}
