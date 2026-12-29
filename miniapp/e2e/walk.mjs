// A finger with no plan: npm run demo && npm run e2e:walk -- [seconds] [first seed]
//
// The other checks go the ways somebody has thought of. This one taps, pulls
// and goes back at random, often before the last thing has ended, and each
// time all of it has come to rest it looks whether everything is where it
// belongs: one screen in front and in its place, no step half aside over
// another one, no sheet that never left. While the steps turn it looks at
// every frame for one that stands across the cats. It tells what it finds with
// the way that led there, and with a picture. The same seed goes the same way,
// as far as the machine is as fast.
//
// Half of the walks begin on the first page, and half on the steps of a split
// that one or two people paid for: those are gone through in more orders than
// any other screens, and that is where a step was left standing across the
// cats, twice.
//
// It is not among the checks of every push, for it may find a thing one time
// and not the next. It is for after a change in how things move.

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browser } from "./browser.mjs";

const [seconds = "60", firstSeed = String(Date.now() % 100_000)] = process.argv.slice(2);
const until = Date.now() + Number(seconds) * 1000;
/** As many at once as leave the machine time to draw them. */
const WALKS = 4;
/** After so many steps another walk begins: from there on it only goes around where it has got to. */
const STEPS = 60;
/** What leads out of the demo or ends it. */
const NOT_FOR_US = /start over|everything|delete|forget|leave|telegram|website/i;

const html = readFileSync(new URL("../dist-demo/index.html", import.meta.url), "utf8").replace(/data-least="\d+"/, 'data-least="0"');
const server = createServer((_, response) => response.writeHead(200, { "content-type": "text/html" }).end(html)).listen(0);
const url = `http://localhost:${server.address().port}/`;

/** The same numbers for the same seed (mulberry32). */
const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

// These four run in the page.

/** What a finger can press right now: whatever is on top at its own middle. */
const targets = () => {
  const app = document.querySelector(".app");
  const all = app.getBoundingClientRect();
  return [...app.querySelectorAll("button, a[href], input, textarea, .row, [role=tab], [role=radio]")].flatMap((node) => {
    const { left, top, width, height } = node.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    if (node.disabled || width < 4 || height < 4 || x < all.left || x > all.right || y < all.top + 2 || y > all.bottom - 2) return [];
    if (!node.contains(document.elementFromPoint(x, y))) return [];
    const within = (what) => node.closest(what) !== null;
    return [{
      x, y, words: (node.getAttribute("aria-label") ?? node.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
      sheet: within(".sheet"), step: within(".flow"), on: within(".step-foot"), leads: node.matches(".who, .way-line"),
    }];
  });
};
/** Whether something that is moved as a whole still moves. */
const moves = () => document.getAnimations().some(({ playState, effect }) => playState === "running" && effect?.getTiming().iterations !== Infinity
  && effect?.target?.matches?.(".layer, .layer-shade, .flow, .sheet, .sheet-shade"));
/**
 * What stands across the cats while they are in sight, over a sheet: in any frame, also as the steps turn. The step that makes room for the
 * sheet is on its way then, right beside it. One that stands still farther to the right has been left there. Told once for each time.
 */
const watch = () => {
  window.across = [];
  let told = "";
  const look = () => {
    const app = document.querySelector(".app");
    let now = "";
    for (const run of app?.querySelectorAll(".flow:not([inert])") ?? []) {
      const steps = [...run.querySelectorAll(":scope > .layer")];
      const sheet = steps.find((node) => !node.inert && node.classList.contains("low"));
      if (!sheet) continue;
      const all = app.getBoundingClientRect();
      const free = Math.max(all.left, sheet.getBoundingClientRect().left) + 2;
      for (const node of steps) {
        if (node === sheet || node.classList.contains("low")) continue;
        const { left, right } = node.getBoundingClientRect();
        if (right <= free || left >= all.right || node.getAnimations().some(({ playState }) => playState === "running")) continue;
        now = `"${node.querySelector(".step-title")?.textContent}" stands across the cats, over "${sheet.querySelector(".step-title")?.textContent}"`;
      }
    }
    if (now && now !== told) window.across.push(now);
    told = now;
    requestAnimationFrame(look);
  };
  look();
};
/** What is not where it belongs, now that all of it rests. */
const amiss = () => {
  const app = document.querySelector(".app");
  if (!app) return ["the app is gone"];
  const all = app.getBoundingClientRect();
  const found = [];
  const at = (node) => {
    const { left, right, top } = node.getBoundingClientRect();
    return { left: Math.round(left - all.left), right: Math.round(right - all.left), top: Math.round(top - all.top) };
  };
  const named = (node) => `"${(node.querySelector(".step-title, h1, h2")?.textContent || node.className).slice(0, 40)}"`;
  /** The one of these that answers a finger: it is alone in that, stands in its place, and no finger has it any more. */
  const front = (nodes, what) => {
    const answer = nodes.filter((node) => !node.inert);
    if (answer.length !== 1) found.push(`${answer.length} ${what} answer: ${nodes.map(named).join(", ")}`);
    for (const node of answer) if (at(node).left !== 0) found.push(`${named(node)}, in front, is at ${at(node).left}`);
    for (const node of nodes) if (node.hasAttribute("data-pulled")) found.push(`${named(node)} is still held`);
    return answer[0];
  };
  const pile = [...app.querySelectorAll(".layer")].filter((node) => !node.parentElement.closest(".layer"));
  front(pile, "screens");
  for (const node of pile) if (node.classList.contains("leaving")) found.push(`${named(node)} never left`);
  for (const run of app.querySelectorAll(".flow")) {
    if (run.closest("[inert]")) continue;
    if (at(run).left !== 0 || at(run).top !== 0 || run.hasAttribute("data-pulled")) found.push(`the steps are at ${at(run).left}, ${at(run).top}, held: ${run.hasAttribute("data-pulled")}`);
    const steps = [...run.querySelectorAll(":scope > .layer")];
    const top = front(steps, "steps");
    if (!top) continue;
    const low = top.classList.contains("low");
    if (low !== at(top).top > 20) found.push(`${named(top)} is ${low ? "a sheet" : "whole"}, and its top is at ${at(top).top}`);
    if (Number(getComputedStyle(top.querySelector(":scope > .layer-shade")).opacity) > 0.01) found.push(`${named(top)}, in front, is pale`);
    // Over a sheet the cats are in sight, and nothing else is.
    for (const node of steps) if (node !== top && low && at(node).top < at(top).top - 1 && at(node).right > 0 && at(node).left < all.width) found.push(`${named(node)} shows over ${named(top)}, from ${at(node).left} to ${at(node).right}`);
    if (steps.length > 2) found.push(`${steps.length} steps are on the page: ${steps.map(named).join(", ")}`);
  }
  for (const frame of app.querySelectorAll(".sheet-frame")) {
    const sheet = frame.querySelector(".sheet");
    const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(sheet).transform);
    if (frame.inert) found.push(`the sheet "${sheet.getAttribute("aria-label")}" never left`);
    else if (Math.abs(m41) > 1 || Math.abs(m42) > 1) found.push(`the sheet "${sheet.getAttribute("aria-label")}" is ${Math.round(m41)}, ${Math.round(m42)} from its place`);
  }
  return found;
};

/** The steps of an expense, by one of the ways to share it: on the last of them, that asks who paid, or how much each of the two did who paid. */
async function onTheSteps(page, way, two) {
  const front = page.locator(".flow").last().locator(":scope > .layer:not([inert])");
  const on = () => front.locator(".step-foot .button").click();
  const person = (name) => front.locator(".roster .row", { hasText: name }).click();
  if (way === "Split by items in receipt") {
    await page.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator(".compose .way-line").click();
    await on();
  } else {
    await page.locator(".fab").click();
    await page.locator(".compose .scenes-dots").getByRole("tab", { name: way, exact: true }).click();
    await page.keyboard.type("90");
    await page.locator(".compose .scenes-slide.on .who").click();
    await person("Mila");
    await on();
    if (way === "Split unevenly") {
      await page.keyboard.type("30");
      await front.locator(".share", { hasText: "Mila" }).locator(".share-row").click();
      await front.locator(".share-status.left").click();
      await page.keyboard.press("Enter");
    }
  }
  if (!two) return front.locator(".step-title", { hasText: "Who paid" }).waitFor();
  await front.getByRole("button", { name: "Someone else, or several people" }).click();
  await person("Mila");
  await on();
  await front.locator(".step-title", { hasText: "How much did each pay?" }).waitFor();
}

/** What was found, by what it says without the numbers and names in it: the same thing is told once. */
const faults = new Map();
const counts = { walks: 0, steps: 0, rests: 0, broken: 0 };

async function walk(seed) {
  const random = dice(seed);
  const chance = (part) => random() < part;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (from, to) => Math.round(from + random() * (to - from));
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, locale: "en-US", timezoneId: "UTC" });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", ({ message }) => errors.push(message));
  /** The way so far. */
  const way = [];
  counts.walks += 1;
  try {
    // With nothing before it in its history the browser has nowhere of its own to go when it is swiped back.
    await page.evaluate((url) => location.replace(url), url);
    await page.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(500);
    await page.evaluate(watch);
    const wire = await context.newCDPSession(page);
    const touch = (type, x, y) => wire.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    const pull = async (x, y, dx, dy, steps) => {
      way.push(`pull (${dx}, ${dy}) from (${x}, ${y}) in ${steps}`);
      await touch("touchStart", x, y);
      for (let i = 1; i <= steps; i += 1) {
        await touch("touchMove", x + (dx * i) / steps, y + (dy * i) / steps);
        await page.waitForTimeout(6);
      }
      await touch("touchEnd");
    };
    const press = async ({ words, x, y }) => { way.push(`tap "${words}"`); await page.touchscreen.tap(x, y); };
    const splits = seed % 2 === 1;
    if (splits) {
      const [by, two] = [pick(["Split evenly", "Split unevenly", "Split by items in receipt"]), chance(0.5)];
      way.push(`${two ? "two have" : "one has"} paid, ${by}`);
      await onTheSteps(page, by, two);
    }
    for (let n = 0; n < STEPS && Date.now() < until; n += 1) {
      counts.steps += 1;
      const here = (await page.evaluate(targets)).filter(({ words }) => !NOT_FOR_US.test(words));
      const steps = here.filter(({ step }) => step);
      const sheet = here.filter((one) => one.sheet);
      const on = steps.filter((one) => one.on || /several people/.test(one.words));
      const leads = here.filter((one) => one.leads);
      const what = random();
      // Who paid is where the cats are in sight again: from there it goes back and on again more often than anywhere else.
      const paid = splits && steps.some(({ words }) => /several people/.test(words));
      if (paid && what < 0.25) { way.push("back"); await page.keyboard.press("Escape"); }
      else if (paid && what < 0.4) await pull(between(20, 200), between(420, 680), between(20, 340), between(0, 8), between(3, 12));
      else if (splits && steps.length > 0 && on.length > 0 && what < 0.45) await press(pick(on));
      else if (splits && steps.length === 0 && leads.length > 0 && what < 0.8) await press(pick(leads));
      else if (what < 0.6 && here.length > 0) await press(pick(sheet.length > 0 ? sheet : steps.length > 0 ? steps : here));
      else if (what < 0.74) { way.push("back"); await page.keyboard.press("Escape"); }
      else if (what < 0.93) await pull(chance(0.3) ? 4 : between(20, 200), between(120, 680), between(20, 340), between(0, 8), between(3, 12));
      else if (what < 0.97) await pull(190, 300, 4, between(60, 360), 6);
      else { const keys = String(between(10, 900)); way.push(`type ${keys}`); await page.keyboard.type(keys); }

      // Not every time does it wait for the end: what comes next may find all of it on its way.
      if (chance(0.4)) { const ms = between(0, 420); way.push(`${ms} ms`); await page.waitForTimeout(ms); continue; }
      const rest = async () => {
        // What has turned makes the next turn ready four tenths of a second later.
        await page.waitForTimeout(430);
        for (let i = 0; i < 25 && (await page.evaluate(moves)); i += 1) await page.waitForTimeout(60);
        await page.waitForTimeout(120);
      };
      await rest();
      counts.rests += 1;
      let wrong = await page.evaluate(amiss);
      // A machine that is busy may only be late.
      if (wrong.length > 0) { await rest(); wrong = await page.evaluate(amiss); }
      wrong.push(...await page.evaluate(() => window.across.splice(0)), ...errors.map((message) => `the page broke: ${message}`));
      if (wrong.length === 0) continue;
      const kind = wrong.join("; ").replace(/"[^"]*"/g, "…").replace(/-?\d+/g, "#");
      const known = faults.get(kind);
      if (known) { known.times += 1; return; }
      const picture = join(tmpdir(), `walk-${seed}.png`);
      await page.screenshot({ path: picture });
      faults.set(kind, { times: 1, seed, wrong, way: way.slice(-14), picture });
      return;
    }
  } catch (error) {
    // Something was tapped away under the finger, or the time is up. More than a few of these, and it is the walk itself that is broken.
    if (Date.now() < until) { counts.broken += 1; console.log(`      ${seed} got lost: ${String(error).split("\n")[0]} after ${way.slice(-3).join(", ")}`); }
  } finally {
    await context.close();
  }
}

let seed = Number(firstSeed);
await Promise.all(Array.from({ length: WALKS }, async () => { while (Date.now() < until) await walk(seed++); }));
await browser.close();
server.close();
console.log(`${counts.walks} walks from seed ${firstSeed}, ${counts.steps} steps; ${counts.rests} times all was at rest and looked at`);
for (const { times, seed, wrong, way, picture } of faults.values()) console.log(`FAIL  ${wrong.join("; ")}\n      ${times} times, first by seed ${seed}: ${way.join(" · ")}\n      ${picture}`);
console.log(faults.size > 0 ? `${faults.size} failed` : "nothing out of its place");
process.exit(faults.size > 0 || counts.broken > counts.walks / 2 ? 1 : 0);
