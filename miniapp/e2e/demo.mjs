// The screens on demo data: npm run demo && npm run e2e:demo

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { qrCode, qrPath } from "../../packages/core/src/qr.ts";
import { STICKER_NAMES, catStickers } from "../../packages/core/src/stickers/index.ts";
import { becomes, debtsOf, finish, frame, glide, open, ownClipboard, rest, run, same, still, toasted } from "./browser.mjs";

const whole = readFileSync(new URL("../dist-demo/index.html", import.meta.url), "utf8");
/** The picture the app opens with is there to be looked at for a while. Only the check about that waits for it. */
const html = whole.replace(/data-least="\d+"/, 'data-least="0"');
/** The demo as it is shown to somebody: as a page inside another one. */
const inside = '<!doctype html><style>html, body { height: 100%; margin: 0 } iframe { display: block; width: 100%; height: 100%; border: 0 }</style><iframe src="/"></iframe>';
const server = createServer(({ url }, response) => response.writeHead(200, { "content-type": "text/html" }).end(url === "/inside" ? inside : url === "/whole" ? whole : html)).listen(0);
const url = `http://localhost:${server.address().port}/`;

/** The app as Alex, ready to be used. */
async function alex({ framed = false, keys = 0 } = {}) {
  // Framed, the demo draws what Telegram draws over a full-screen app, and leaves it the same room at the top.
  // With `keys` a keyboard that tall is expected whenever a field is typed into, as on a phone.
  const page = await open(framed ? `${url}?framed` : keys ? `${url}?keys=${keys}` : url);
  const app = page.locator(".app");
  await app.locator(".home-page .row").first().waitFor();
  await page.waitForTimeout(900); // the cats have landed
  return { page, app };
}
/**
 * The app as Alex on a phone that is touched, and the finger. `pull` puts it
 * down at (x, y) and moves it by (dx, dy), a step every frame; with `hold`
 * it stays down until `lift`. `resting` is what happens under it before it
 * moves.
 */
async function touched({ before, query = "" } = {}) {
  const page = await open(url + query, { before, where: { locale: "en-US", timezoneId: "UTC", hasTouch: true } });
  const app = page.locator(".app");
  await app.locator(".home-page .row").first().waitFor();
  await page.waitForTimeout(900);
  const wire = await page.context().newCDPSession(page);
  /** When the finger did what it did last, in seconds: the page tells by this how fast it goes. */
  let last = 0;
  const touch = (type, x, y, at = Date.now() / 1000) => {
    last = Math.max(last, at);
    return wire.send("Input.dispatchTouchEvent", { type, timestamp: last, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  };
  const lift = () => touch("touchEnd");
  /** A step of the finger takes a sixtieth of a second, however long the machine is busy with it: a flick is a flick on a slow one too. */
  const pull = async (x, y, dx, dy = 0, { steps = 14, hold = false, resting } = {}) => {
    await touch("touchStart", x, y);
    await resting?.();
    const began = Date.now() / 1000;
    for (let i = 1; i <= steps; i += 1) {
      await frame(page);
      await touch("touchMove", x + (dx * i) / steps, y + (dy * i) / steps, began + i / 60);
    }
    if (!hold) await touch("touchEnd", 0, 0, began + (steps + 0.2) / 60);
  };
  /**
   * A tap of the finger on what `locator` finds, once that has come to where it stays. A finger is not a mouse: it is down
   * and up first, and only then come the press, the release and the click, sent to whatever is under it by then.
   */
  const tap = async (locator) => {
    await still(locator);
    const box = await locator.boundingBox();
    await touch("touchStart", box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(30);
    await lift();
  };
  return { page, app, pull, lift, tap };
}
const scrollHome = (page, top) => page.evaluate((top) => { document.querySelector(".scroll.home").scrollTop = top; }, top);
/** What the user's cat is up to on the first page: "beam" while it holds the seesaw, and "on a card" when it sits on the upper edge of one that is in sight. */
const walker = (page) => page.evaluate(() => {
  const [cat, view] = [document.querySelector(".walk-cat"), document.querySelector(".scroll.home").getBoundingClientRect()];
  if (cat.dataset.is !== "sits") return cat.dataset.is;
  const feet = cat.getBoundingClientRect().bottom;
  const off = Math.min(...[...document.querySelectorAll(".home-page :is(.group-tiles, .list, .month)")].map((card) => Math.abs(card.getBoundingClientRect().top - feet)));
  return off < 1.5 && feet > view.top + 45 && feet < view.bottom ? "on a card" : `${off} from a card, at ${feet - view.top}`;
});
/** Where the screens of the pile stand: each frame, and the screen inside it that a finger pulls. */
const pile = (page) => page.evaluate(() => {
  const left = document.querySelector(".app").getBoundingClientRect().left;
  return [...document.querySelectorAll(".app > .layer")].map((frame) => ({
    frame: Math.round(frame.getBoundingClientRect().left - left),
    screen: Math.round((frame.querySelector(":scope > [data-pull]") ?? frame).getBoundingClientRect().left - left),
    clear: getComputedStyle(frame).backgroundColor === "rgba(0, 0, 0, 0)",
  }));
});
const text = (locator) => async () => (await locator.innerText()).replace(/\s+/g, " ").trim();
const debt = (app, name) => text(app.locator(".home-page .list").first().locator(".row", { hasText: name }));
/** Rows of a long list are on the page only near what is seen: it is moved down, as by a finger, until this one is there. */
const far = async (list, what) => {
  const row = list.locator(".row", { hasText: what }).first();
  for (let turns = 0; turns < 60 && await row.count() === 0; turns += 1) {
    await list.evaluate((node) => node.closest(".scroll").scrollBy(0, 500));
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return row;
};
/** The plus over the page: a new expense, the user's own until someone else is in it. One that was just saved has slid away by then: else there are two on the page. */
const add = async (app) => {
  await app.locator(".compose").waitFor({ state: "detached" });
  await app.locator(".fab").click();
};
/** A new expense. It is the user's own until a way to share it is turned to. */
const split = add;
/** The step in front: the one before it waits under it on the page. While one run of the steps slides away, another may be there already. */
const step = (app) => app.locator(".flow").last().locator(":scope > .layer:not([inert])");
/** What stands on the plank of an expense, in the middle: a tap on it is how its sharing is set up. */
const who = (app) => app.locator(".compose .scenes-slide.on .who");
/** The way in the middle of an expense, by its name; and the group it is of, which stands next to that. */
const middle = (app) => text(app.locator(".compose .way-name > span"));
/** The groups that are lit in the row over the people of a split: the one it is in, if any. */
const litGroups = (app) => () => step(app).locator(".recent-group.on").allInnerTexts();
/** A screen that slid in has come to rest: what is dragged on it is under the finger from the start. */
const arrived = (app, screen) => becomes(() => app.locator(screen).evaluate((element) => Math.round(element.getBoundingClientRect().left - element.closest(".app").getBoundingClientRect().left)), 0, `${screen} has come`);
/** Another way is turned to by its dot under the plank. */
const turn = async (app, name) => {
  await app.locator(".compose .scenes-dots").getByRole("tab", { name, exact: true }).click();
  await becomes(middle(app), name, `turned to "${name}"`);
};
/** Whether the step in front is a sheet under the plank of the expense, not the whole screen. */
const low = (app) => step(app).evaluate((sheet) => sheet.classList.contains("low"));
/** A way of sharing: it is turned to, and a tap on its scene begins its steps. */
const way = async (app, name) => {
  await turn(app, name);
  await who(app).click();
};
/** The page of a group, opened from its tile on the first page. */
const group = async (app, name) => {
  await app.locator(".home-page .group-tile", { hasText: name }).click();
  const place = app.locator(".layer:has(.group-scene)").last();
  await becomes(() => place.evaluate((node) => Math.round(node.getBoundingClientRect().left - node.closest(".app").getBoundingClientRect().left)), 0, "the page of the group has come");
  return place;
};
/** What it says: what the user gets back or owes in all of it, who is in it besides the user with what stands between them, who of them is awake at the fire, and what was shared there. */
const said = (place) => () => place.evaluate((place) => {
  const words = (node) => node.innerText.replace(/\s+/g, " ").trim();
  // Where debts are simplified and others have something to pay each other, that stands between the two: `plan`, and only then.
  const plan = place.querySelector(".group-plan");
  const [people, shared] = [...place.querySelectorAll(".section")].filter((section) => !section.contains(plan));
  return {
    head: words(place.querySelector(".friend-head")),
    people: [...people.querySelectorAll(".row:not(.group-me)")].map(words),
    awake: [...place.querySelectorAll(".group-mate")].filter((mate) => !mate.querySelector(".cat.asleep")).map((mate) => mate.getAttribute("aria-label")),
    shared: [...shared.querySelectorAll(".row .row-title")].map(words),
    ...(plan && { plan: [...plan.querySelectorAll(".row:not(.all-friends)")].map(words) }),
  };
});
/** Everyone in the list of the first page, with what stands between them and the user in all. */
const everyone = (app) => () => app.locator(".home-page .list").first().locator(".row").evaluateAll((rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
/** What is asked before a bin takes something away, answered with yes. */
const yes = (app, question) => app.locator(".sheet", { hasText: question }).getByRole("button", { name: "Delete", exact: true }).click();
const person = (app, name) => step(app).locator(".roster .row", { hasText: name }).click();
const next = (app) => step(app).locator(".step-foot .button").click();
/** Who paid is asked, at the end of the steps whatever they were opened for: with the tick at the one who paid so far. */
const payer = async (app, so) => {
  await becomes(async () => [await text(step(app).locator(".step-title"))(), await step(app).locator(".roster .row.on .row-title").allInnerTexts()], ["Who paid", [so]], "who paid, with the tick at who it was so far");
};
/**
 * The friends who drop in on a receipt of the user's own, once they have all come: how many they are and what they ask; whether they
 * stand at the right edge of the screen, the last of them half behind it, with their question at their left; whether there is air
 * between them and the button; and whether a finger hits each of them and what they ask.
 */
const peeking = (app) => async () => ({
  asks: await text(step(app).locator(".peek"))(),
  ...await step(app).locator(".peek").evaluate((peek) => {
    const place = (one) => one.getBoundingClientRect();
    const [group, says, screen] = [place(peek), place(peek.querySelector(".peek-says")), place(peek.closest(".app"))];
    const button = place(peek.closest(".layer").querySelector(".step-foot .button"));
    const cats = [...peek.querySelectorAll(".cat")].map(place).filter(({ width }) => width > 0);
    const hit = (x, y) => document.elementFromPoint(x, y)?.closest("button") === peek;
    const last = cats.at(-1);
    return {
      cats: cats.length,
      edge: cats.slice(0, -1).every(({ right }) => right <= screen.right) && last.left < screen.right - 20 && last.right > screen.right + 10,
      beside: says.right <= cats[0].left + 6 && says.left >= screen.left + 8,
      clear: button.top - Math.max(...cats.map(({ bottom }) => bottom)) >= 12,
      answers: group.height >= 44 && cats.every(({ left, top, height }) => hit(left + 12, top + height / 2)) && hit(says.left + 20, says.top + says.height / 2),
    };
  }),
});
/** Three of the friends that Alex splits with most. What they ask names the way it leads to, in two lines that are read here as one. */
const PEEK = { asks: "Split by items with friends?", cats: 3, edge: true, beside: true, clear: true, answers: true };
/** Whether the receipt ends over those friends, as they stand now, and whether it is longer than the list it is in. */
const under = (app) => step(app).locator(".peek").evaluate((peek) => {
  const [list, paper] = [peek.closest(".scroll"), peek.closest(".scroll").querySelector(".paper")].map((one) => one.getBoundingClientRect());
  return { under: paper.bottom <= peek.getBoundingClientRect().top, goesOn: peek.closest(".scroll").scrollHeight > Math.ceil(list.height) + 1 };
});
const title = async (app, text) => {
  await app.locator(".compose-title").click();
  await app.locator("#expense-title").fill(text);
  await app.getByRole("button", { name: "Done" }).click();
};
/** The way to a receipt in the corner of a new expense. While nothing is typed its last key is one as well. */
const scan = (app) => app.locator('.compose-tools [aria-label="Scan a receipt"]').click();
/** The day of an expense as its leaf of the calendar is read out; the leaf itself shows the month and the number, and a word next to them. */
const dayOf = (app) => () => app.locator(".compose-date").getAttribute("aria-label");
/** The amount as it is set in the place in front, without the digits on their way out. */
const typedIn = (page, within) => () => page.evaluate((within) => {
  const line = [...document.querySelectorAll(`${within} .typed-line`)].at(-1);
  return [...line.children].filter((part) => getComputedStyle(part).position !== "absolute").map((part) => part.textContent).join("").replace(/\s+/g, " ");
}, within);
/** A friend's page: whose cats stand on its ground, whether they sleep, and how many coins lie there. */
const standing = (app) => () => app.locator(".hero.friend").evaluate((sky) => ({
  cats: [...sky.querySelectorAll(".cat")].map((cat) => `${cat.closest("button")?.getAttribute("aria-label")}${cat.classList.contains("asleep") ? ", asleep" : ""}`),
  coins: sky.querySelectorAll('svg[viewBox="0 0 11 11"]').length,
}));
/**
 * The sheet that settles over the page of a friend: at which end of it that friend stands, and whether the coin lies on the left. Money
 * goes from left to right: whoever pays is on the left with the coin.
 */
const onTheSheet = (app) => () => app.evaluate((app) => {
  const drawn = (cat) => [...cat.querySelectorAll("path")].map((path) => path.outerHTML).join("");
  const row = [...app.querySelectorAll(".sheet .coin-row")].at(-1);
  const [coin, rail] = [row.querySelector(".coin"), row.querySelector(".coin-track")].map((one) => one.getBoundingClientRect());
  const friend = drawn(app.querySelector(".friend-cat .cat"));
  return { friend: [...row.querySelectorAll(".cat")].map((cat) => drawn(cat) === friend), coinOnTheLeft: (coin.left + coin.right) / 2 < (rail.left + rail.right) / 2 };
});
/**
 * Where the row of scenes of an expense stood, frame after frame, from `act`
 * on. A row that turns passes many places; one that is there at once is
 * seen only where it was and where it is.
 */
const passed = async (page, act, ms = 700) => {
  await page.evaluate(() => {
    const track = document.querySelector(".compose .scenes-track");
    window.passed = new Set();
    const look = () => { window.passed.add(Math.round(track.getBoundingClientRect().left)); window.looking = requestAnimationFrame(look); };
    look();
  });
  await act();
  await page.waitForTimeout(ms);
  return page.evaluate(() => { cancelAnimationFrame(window.looking); return [...window.passed]; });
};
/**
 * Counts how often a script rewrites the style of anything within `where`
 * from `act` on. A movement written frame after frame shows as a hundred
 * of them; one handed to the browser as none.
 */
const rewritten = async (page, where, act) => {
  await page.evaluate((where) => {
    window.rewritten = 0;
    window.rewriting?.disconnect();
    window.rewriting = new MutationObserver((records) => { window.rewritten += records.length; });
    for (const within of document.querySelectorAll(where)) window.rewriting.observe(within, { attributes: true, attributeFilter: ["style"], subtree: true });
  }, where);
  await act();
  return () => page.evaluate(() => window.rewritten);
};
/** The key that saves, once nothing lies over the keys. */
const save = async (app) => {
  await app.locator(".flow").waitFor({ state: "detached" });
  // A sheet on its way out is no longer in the way, and another may be leaving along with it: none is waited for one by one.
  await becomes(() => app.locator(".sheet").count(), 0, "no sheet over the keys");
  await app.locator(".compose .keypad-done, .compose-bottom .button").click();
};
const share = (app, name) => step(app).locator(".share", { hasText: name }).locator(".share-row").click();
/** The card of an expense or a split: to its pencil, and on to the screen that changes it. */
const edit = async (app) => {
  await app.getByRole("button", { name: "Edit" }).last().click();
  await app.locator(".compose").waitFor();
};
/** A friend typed in on the screen that is theirs, once it is open; it goes when they are added. */
const befriend = async (app, name) => {
  await app.locator("#new-person").fill(name);
  await app.locator(".newfriend-form .button").click();
  await app.locator(".newfriend").waitFor({ state: "detached" });
};
/** A line of the settings by its title. */
/** The amounts on the page that a finger resting on them would not copy. What a button says it does is none of them. */
const loose = (page) => page.evaluate(() => {
  const sum = /[€$£]\s?\d|\b(?:RSD|GRAM|USDT|USDC|BTC|ETH)\s?\d/;
  return [...document.querySelectorAll(".app *")].filter((at) => {
    const own = [...at.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("");
    return sum.test(own) && !at.closest("[data-copy], .button, .chip, svg") && at.getBoundingClientRect().height > 0;
  }).map((at) => `${at.className || at.parentElement.className}: ${at.textContent.replace(/\s+/g, " ").trim()}`);
});
/** A finger comes down there and rests until an amount lights up. It is lifted, and what lit up is told. */
const rests = async (page, x, y) => {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.locator(".held").waitFor();
  const lit = await page.locator(".held").evaluateAll((held) => held.map((one) => one.dataset.copy).join(" and "));
  await page.mouse.up();
  return lit;
};
const setting = (app, title) => app.locator(".settings .row", { has: app.page().getByText(title, { exact: true }) });
/** What is in the file the bot has just sent. */
const sentFile = async (page, ending) => {
  const file = page.locator(".note-card .note-file", { hasText: ending });
  await file.waitFor();
  return decodeURIComponent((await file.getAttribute("href")).split(",")[1]);
};
/** Only what is in sight is under a finger: a click that had to be tried again may have scrolled the list to try it elsewhere. */
const drag = async (page, from, dx, dy = 0) => {
  await from.scrollIntoViewIfNeeded();
  const box = await from.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await glide(page, [x, y], [x + dx, y + dy]);
  await page.mouse.up();
};

/**
 * On the stage what the bot writes lies over the top of the screen for a
 * while: away with it. The messages come one after another, so this goes
 * on until none has been there for a moment.
 */
const clearNotes = async (page) => {
  for (let quiet = 0, tries = 0; quiet < 3 && tries < 40; tries += 1) {
    const card = page.locator(".note-card").first();
    if ((await card.count()) === 0) {
      quiet += 1;
      await page.waitForTimeout(150);
      continue;
    }
    quiet = 0;
    // One that is just leaving has nothing to take hold of.
    await drag(page, card, 0, -70).catch(() => {});
    await page.waitForTimeout(300);
  }
  same(await page.locator(".note-card").count(), 0, "the messages are pushed away");
};
/** What the phone tells of in the demo, one payment after another: a bakery, flowers, the dinner of the sample receipt, and a ticket it gives no sum for. */
const SHOPS = ["Pekara Kod Branke Beograd", "Flower Corner", "Trattoria Gatto", "City Metro"];
/** Payments with the phone, up to the shop with this name: each is said by the app once it is in the list. */
const paid = async (page, app, upTo) => {
  for (const shop of SHOPS.slice(0, SHOPS.indexOf(upTo) + 1)) {
    await page.locator(".stage-bar > button").click();
    await page.locator(".stage-help").getByRole("button", { name: "Оплатить телефоном" }).click();
    await toasted(app, shop);
  }
};
/** The bot's messages lie over the top of the screen for a while: they aren't shown where they are not what is looked at. */
const unnoticed = (page) => page.addStyleTag({ content: ".note-card { display: none !important; }" });
/** The app is closed as it stands, as if the phone had ended it, and opened anew: the picture is on the stage meanwhile, and no app. */
const reopen = async (page) => {
  await page.locator(".stage-bar > button").click();
  await page.locator(".stage-help").getByRole("button", { name: "Закрыть и открыть" }).click();
  await page.locator(".app").waitFor({ state: "detached" });
  await page.locator(".app .home-page").waitFor();
  await page.locator("#splash").waitFor({ state: "detached" });
};
/** What waits next to the plus to be finished. */
const waits = (app) => () => app.locator(".unfinished-key").evaluateAll((keys) => keys.map((key) => key.getAttribute("aria-label").replace(/\s+/g, " ")));
/** It is opened, and says what it is: `so`. Then it goes on, with nothing over it. */
const resume = async (app, so) => {
  await app.locator(".unfinished-key").click();
  const asks = app.locator(".sheet", { hasText: "Everything you entered is still here." });
  await becomes(text(asks.locator("h2")), so, "what it is that wasn't finished");
  await asks.getByRole("button", { name: "Continue" }).click();
  await app.locator(".sheet").waitFor({ state: "detached" });
};
/** The app of another one of the cast. */
const as = async (page, app, who) => {
  await page.locator(".stage-people button:visible", { hasText: who }).click();
  await app.locator(".home-page").first().waitFor();
};

await run({
  "a pulled row opens settling up, and the coin closes the debt": async () => {
    const { page, app } = await alex();
    await drag(page, app.locator(".home-page .row", { hasText: "Mila" }), -190);
    await app.locator(".coin").waitFor();
    // A finger that comes while the coin moves, up with its sheet or back to its place, would miss it.
    await rest(page, ".sheet, .sheet .coin");
    await drag(page, app.locator(".coin"), 60);
    await rest(page, ".sheet .coin");
    same(await app.locator(".sheet").count(), 1, "a coin let go halfway changes nothing");
    await drag(page, app.locator(".coin"), 260);
    await becomes(debt(app, "Mila"), "Mila settled up", "Mila's row");
    await becomes(text(app.locator(".hero h1 .sr")), "€8.03", "the total turned over");
    await becomes(() => app.locator(".seesaw-seat").count(), 3, "Mila's cat jumped off");
    same(page.errors, [], "errors");
  },

  "what each side of the seesaw comes to is written over the cloud, and is easy to read in the light and in the dark": async () => {
    for (const [locale, colorScheme, width] of [["en-US", "light", 390], ["ru-RU", "dark", 390], ["de-DE", "light", 320], ["es-ES", "dark", 390], ["fr-FR", "dark", 320]]) {
      const page = await open(url, { where: { locale, colorScheme, timezoneId: "UTC", viewport: { width, height: 780 } } });
      await page.locator(".seesaw-side.owe").waitFor();
      // The cats have dropped onto the beam, and it has come to rest.
      await page.waitForTimeout(1500);
      // The letters of the machine these checks run on may be wider than those of any phone: the words are set in the ones the app brings with it.
      await page.addStyleTag({ content: ":root { --text: Rubik; } .seesaw-side > * { color: transparent !important; } .home .cloud, .home .sky i { display: none !important; }" });
      const words = await page.evaluate(async () => {
        await document.fonts.ready;
        // The colour they have when they aren't hidden, and where their letters are.
        return [...document.querySelectorAll(".seesaw-side > *")].map((words) => {
          const range = document.createRange();
          range.selectNodeContents(words);
          const { left, top, right, bottom } = range.getBoundingClientRect();
          words.style.setProperty("color", "");
          const sheet = [...document.styleSheets].flatMap((one) => [...one.cssRules]).filter((rule) => rule.selectorText && words.matches(rule.selectorText) && rule.style.color && !rule.style.color.includes("transparent"));
          return { colour: sheet.at(-1).style.color, box: { x: left, y: top, width: right - left, height: bottom - top } };
        });
      });
      same(words.length, 4, `${locale}, ${width} wide: two sums and their words`);
      for (const { colour, box } of words) {
        const picture = (await page.screenshot({ clip: box })).toString("base64");
        /** How far the letters are from the nearest tone there is behind them, as the rules for readable text count it. */
        const least = await page.evaluate(async ({ picture, colour }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
          const paint = canvas.getContext("2d", { willReadFrequently: true });
          const bright = ([r, g, b]) => {
            const part = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
            return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
          };
          const said = Object.assign(document.querySelector(".seesaw").appendChild(document.createElement("i")), { style: `color: ${colour}` });
          paint.fillStyle = getComputedStyle(said).color;
          said.remove();
          paint.fillRect(0, 0, 1, 1);
          const ink = bright(paint.getImageData(0, 0, 1, 1).data);
          paint.drawImage(image, 0, 0);
          const { data } = paint.getImageData(0, 0, image.width, image.height);
          let least = 99;
          for (let i = 0; i < data.length; i += 4) {
            const ground = bright(data.subarray(i, i + 3));
            least = Math.min(least, (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05));
          }
          return least;
        }, { picture, colour });
        // 4.5 to 1 is what small letters need to be read with ease.
        same(least >= 5.5, true, `${locale}, ${colorScheme}: ${least.toFixed(1)} to 1`);
      }
      same(page.errors, [], "errors");
    }
  },

  "the cats of the seesaw are called by name, and each side says what it comes to": async () => {
    const { page, app } = await alex();
    const tags = () => app.locator(".seesaw-seat b").allInnerTexts();
    // What a friend owes is in the list under the seesaw: over the cats are their names, the heaviest at the end of a side.
    await becomes(tags, ["Mila", "Dan", "Boris", "Vera"], "names over the cats");
    same(await app.locator(".seesaw-seat").evaluateAll((seats) => seats.map((seat) => seat.getAttribute("aria-label"))),
      ["Mila: +€75.77", "Dan: +€33.31", "Boris: −€26.34", "Vera: −€15"], "read aloud with what they owe");
    // The sums it does say are the ones the list has not got: what each side comes to.
    same([await text(app.locator(".seesaw-side.owed"))(), await text(app.locator(".seesaw-side.owe"))()], ["owed to you €109.08", "you owe €41.34"], "the two sides");
    same(await text(app.locator(".hero h1 .sr"))(), "€67.74", "and the total is what is between them: no mark of \"about\" on any of them, the exact debts are in the list");
    const drawn = () => page.evaluate(() => {
      const box = (node) => node.getBoundingClientRect();
      const [plank, me] = [box(document.querySelector(".seesaw-plank")), box(document.querySelector(".seesaw-me"))];
      const seats = [...document.querySelectorAll(".seesaw-seat")].map((seat) => {
        const [tag, cat] = [box(seat.querySelector("b")), box(seat.querySelector(".cat"))];
        return { name: seat.querySelector("b").textContent, left: tag.left, right: tag.right, top: tag.top, bottom: tag.bottom,
          over: Math.abs((tag.left + tag.right) / 2 - (cat.left + cat.right) / 2) <= 3 && tag.bottom <= cat.top + 1,
          whole: seat.querySelector("b").scrollWidth <= seat.querySelector("b").clientWidth, up: seat.classList.contains("up") };
      });
      const [owed, owe] = [box(document.querySelector(".seesaw-side.owed")), box(document.querySelector(".seesaw-side.owe"))];
      // The two layers of cloud: how wide they are, and which rows of squares they fill, from the foot of the seesaw down.
      const layers = ["::before", "::after"].map((layer) => {
        const style = getComputedStyle(document.querySelector(".seesaw"), layer);
        const rows = [...decodeURIComponent(style.maskImage).matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].flatMap(([, , y, run, high]) => Array.from({ length: Number(high) }, (_, i) => [Number(y) + i, Number(run)]));
        const filled = new Map();
        for (const [y, run] of rows) filled.set(y, (filled.get(y) ?? 0) + run);
        return { wide: parseFloat(style.width), top: Math.min(...filled.keys()) * 4 - 28, whole: [...filled].some(([, run]) => run === 98) };
      });
      return {
        seats,
        // The user's cat stands on a bank of cloud from one side of the screen to the other. The nearer layer is before its paws, no higher than those, and under both sums.
        cloud: layers.every(({ wide, whole }) => wide >= innerWidth && whole) && layers[1].top <= 0 && -layers[1].top <= me.height / 9
          && [owed, owe].every((sum) => sum.bottom <= me.bottom + layers[1].top),
        // No tag runs into another, or off the screen.
        apart: seats.every((a, i) => seats.every((b, j) => i >= j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)),
        within: seats.every((seat) => seat.left >= 0 && seat.right <= innerWidth),
        sides: owed.right <= me.left && owe.left >= me.right && owed.left >= 0 && owe.right <= innerWidth && Math.min(owed.top, owe.top) >= plank.top,
      };
    });
    // The seesaw comes to rest first: the cats drop onto it one after another.
    await page.waitForTimeout(1500);
    const first = await drawn();
    same([first.seats.map((seat) => seat.over), first.seats.map((seat) => seat.whole), first.apart, first.within, first.sides],
      [[true, true, true, true], [true, true, true, true], true, true, true], "every name whole over its cat, the sides under the plank by the user's cat");
    same(first.cloud, true, "a cloud under that cat, with its paws in it and the sums over it");
    same(first.seats.map((seat) => seat.up), [false, false, false, false], "short names stand in one row");
    // A long name: its first word, whole, a row over its neighbour instead of cut to its place.
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Dan" }).click();
    await app.getByRole("button", { name: "Rename" }).click();
    await app.locator("#friend-name").fill("Alexander Hamilton");
    await app.locator("#friend-name").press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(tags, ["Mila", "Alexander", "Boris", "Vera"], "the first word of a long name");
    await page.waitForTimeout(700);
    const long = await drawn();
    same([long.seats.map((seat) => seat.whole), long.seats.map((seat) => seat.up), long.apart, long.within],
      [[true, true, true, true], [false, true, false, false], true, true], "whole, a row up, clear of the others");
    same(long.seats[1].over, true, "still over its cat");
    // On a narrow phone too.
    await page.setViewportSize({ width: 320, height: 780 });
    await page.waitForTimeout(500);
    const narrow = await drawn();
    same([narrow.seats.map((seat) => seat.whole), narrow.apart, narrow.within, narrow.sides], [[true, true, true, true], true, true, true], "on a narrow phone");
    // A tap on a cat is still the way to the friend.
    await app.locator(".seesaw-seat", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".friend-head")), "Mila owes you €75.77", "Mila's page");
    // It is her page, so hers is the only cat there: with the user's own across from it, which of the two was the friend had to be worked out. It stands
    // on the ground the sky ends with, large, down to the right of the words that say who owes whom, and clear of them.
    same(await standing(app)(), { cats: ["Mila"], coins: 0 }, "one cat, the friend's, and no coin to wonder about");
    await rest(page, ".friend-cat");
    const place = await app.locator(".hero.friend").evaluate((sky) => {
      const at = (selector) => sky.querySelector(selector).getBoundingClientRect();
      const [cat, sum, ground] = [at(".friend-cat .cat"), at(".friend-head .money"), at(".hero-ground")];
      return { ground: Math.abs(cat.bottom - ground.top) < 6, clear: cat.left > sum.right || cat.top > sum.bottom, large: cat.width >= 90, roomy: at(".friend-scene").height >= 180 };
    });
    same(place, { ground: true, clear: true, large: true, roomy: true }, "on the ground, with room between it and the amount");
    // The way to settle up is a key like the ones amounts are typed with, and on it the coin that will be handed over. The cat, when tapped, jumps.
    same([await app.locator(".friend-actions .pixel-key").allInnerTexts(), await app.locator(".settle-key .settle-key-coin svg").count()], [["Settle up", "Remind"], 1], "two keys, the first with a coin on it");
    await app.locator(".friend-cat").click();
    await becomes(() => app.locator(".friend-cat > span").evaluate((cat) => cat.getAnimations().length), 1, "her cat jumps under the finger");
    // The two meet on the sheet that settles, where money goes from one to the other: whoever owes is on the left with the coin.
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".sheet .coin").waitFor();
    same(await onTheSheet(app)(), { friend: [true, false], coinOnTheLeft: true }, "Mila on the left with the coin, the user on the right");
    same(page.errors, [], "errors");
  },

  "one side of the seesaw alone says no sum twice, and more friends than seats share the last one": async () => {
    const { page, app } = await alex();
    // Alex pays for all four: every one of them owes then.
    await split(app);
    await page.keyboard.type("400");
    await way(app, "Split evenly");
    for (const name of ["Mila", "Dan", "Boris", "Vera"]) await person(app, name);
    await next(app);
    await person(app, "You");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 5, "saved");
    // The bot tells the others about it, over the top of the screen.
    await clearNotes(page);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(app.locator(".hero h1 .sr")), "€387.74", "all of it is owed to Alex");
    await becomes(() => app.locator(".seesaw-seat b").allInnerTexts(), ["Mila", "Dan", "+2"], "two by name, the other two together");
    same(await app.locator(".seesaw-seat").last().getAttribute("aria-label"), "2 more friends", "what the last seat is");
    same(await app.locator(".seesaw-seat").last().locator(".cat").count(), 2, "two small cats on it");
    // With one side only, what it comes to is the total over the seesaw: it is not said again.
    same(await app.locator(".seesaw-side").count(), 0, "no sums of the sides");
    // The seat of the rest leads to the list, where each of them is.
    const top = () => app.locator(".home-page .section").first().evaluate((section) => Math.round(section.getBoundingClientRect().top));
    const before = await top();
    await page.waitForTimeout(1200);
    await app.locator(".seesaw-seat").last().click();
    await becomes(async () => (await top()) < before - 100, true, "the page went to the list of friends");
    await becomes(async () => (await top()) >= 0, true, "which begins on the screen");
    same(await app.locator(".friend-head").count(), 0, "and no friend's page opened");
    same(page.errors, [], "errors");
  },

  "a payback can be undone by the other side": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await page.waitForTimeout(1400);
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await page.locator(".note-card", { hasText: "paid you back €16.15" }).getByRole("button", { name: "Open" }).click();
    // Now it is Boris's phone, on the payback.
    await app.getByRole("button", { name: "This didn’t happen" }).click();
    await app.getByRole("button", { name: "Cancel it" }).click();
    await becomes(debt(app, "Alex"), "Alex owes you €16.15 RSD 1,200", "Alex's debt is back");
    same(page.errors, [], "errors");
  },

  "a debt is paid in another currency by the sign of its amount, at the market rate": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    // Two debts in two currencies, both the same way: said as one sentence, with no sign that could be read as a direction.
    await becomes(text(app.locator(".friend-head")), "You owe Boris €16.15 and RSD 1,200", "both debts, in words");
    same(await app.locator(".friend-head b").evaluateAll((all) => new Set(all.map((one) => getComputedStyle(one).fontSize)).size), 1, "each as large as the other");
    same(await standing(app)(), { cats: ["Boris"], coins: 0 }, "Boris's page has Boris on it, whoever owes");
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    same(await onTheSheet(app)(), { friend: [false, true], coinOnTheLeft: true }, "the user owes, so stands on the left of the sheet, with the coin");
    /** The amount as it is set, without the digits on their way out. */
    const sum = () => app.locator(".settle .typed-line").evaluate((line) =>
      [...line.children].filter((part) => getComputedStyle(part).position !== "absolute").map((part) => part.textContent).join("").replace(/\s+/g, " "));
    const worth = text(app.locator(".settle-worth"));
    const payIn = async (words, name = "") => {
      await app.locator(".settle .typed-currency").click();
      await app.locator("#currency-search").fill(words);
      await app.locator(".currencies .row", { hasText: name }).first().click();
      await app.locator(".currencies").waitFor({ state: "detached" });
    };
    same([await sum(), await app.locator(".settle-worth").count()], ["€16.15", 0], "the debt, in its own currency");
    same(await app.getByRole("button", { name: "Pay in another currency" }).count(), 0, "no button apart from the amount");
    // The sign of the currency is the way to another one: it is a button, called by the letters of the currency.
    same(await app.locator(".settle .typed-currency").getAttribute("aria-label"), "EUR", "the sign is the button");
    await app.locator(".settle .typed-currency").click();
    await app.locator("#currency-search").fill("belize");
    await becomes(text(app.locator(".currencies")), "No market rate for BZD", "a currency CC doesn't know");
    await app.locator("#currency-search").fill("GBP");
    await app.locator(".currencies .row").click();
    await becomes(sum, "£13.51", "the debt in pounds, as the amount");
    same(await worth(), "Counts as €16.15 Market rate: 1 GBP ≈ 1.1951 EUR", "what the debt takes it for, and the rate behind it");
    // The other debt of the same friend, in the currency that was picked.
    await app.locator(".chip", { hasText: "RSD" }).click();
    await becomes(sum, "£8.52", "the other debt in pounds");
    same((await worth()).startsWith("Counts as RSD 1,200 Market rate: 1 GBP ≈ "), true, "counted in dinars");
    // Its own currency takes the choice back.
    await payIn("RSD");
    await becomes(sum, "RSD 1,200", "in dinars again");
    await becomes(() => app.locator(".settle-worth").count(), 0, "nothing to turn into anything");
    same(await app.locator(".settle a").count(), 0, "no links to other services");
    // A round sum of pounds for the euros: it counts as what the rate makes of it.
    await app.locator(".chip", { hasText: "€" }).click();
    await payIn("GBP");
    await becomes(sum, "£13.51", "pounds for the euros");
    await app.locator(".settle-edit").click();
    await app.locator(".settle .keypad").waitFor();
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("Backspace");
    await page.keyboard.type("10");
    await becomes(worth, "Counts as €11.95 Market rate: 1 GBP ≈ 1.1951 EUR", "ten pounds in euros");
    // Typed back to all of it, the debt is paid to the cent, not by the rate there and back.
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("13.51");
    await becomes(worth, "Counts as €16.15 Market rate: 1 GBP ≈ 1.1951 EUR", "all of it again");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await becomes(text(app.locator(".friend-head")), "You owe Boris RSD 1,200", "the euros are paid, to the cent");
    same(page.errors, [], "errors");
  },

  "all the debts with a friend are closed at once, in the currency that is picked, and one button of theirs takes it back": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    await rest(page, ".sheet, .sheet .coin");
    const sum = () => app.locator(".settle .typed-line").evaluate((line) =>
      [...line.children].filter((part) => getComputedStyle(part).position !== "absolute").map((part) => part.textContent).join("").replace(/\s+/g, " "));
    const chips = () => app.locator(".settle .chip").evaluateAll((all) => all.map((chip) => `${chip.textContent.replace(/\s+/g, " ")}${chip.getAttribute("aria-pressed") === "true" ? " ✓" : ""}`));
    // One of them is picked as before; the way to close both stands in front of them.
    same([await chips(), await sum()], [["Both debts", "€16.15 ✓", "RSD 1,200"], "€16.15"], "as the sheet opens");
    await app.locator(".settle .chip", { hasText: "Both debts" }).click();
    await becomes(sum, "€26.34", "both of them, in the currency of the totals");
    same([await chips(), await text(app.locator(".settle-note"))()], [["Both debts ✓", "€16.15", "RSD 1,200"], "Closes both debts in full Added up at the market rate"], "what is paid, and what it does");
    // It isn't typed: the sum shakes its head, and no keys come.
    const digits = await app.locator(".settle-edit").boundingBox();
    await page.mouse.click(digits.x + digits.width * 0.75, digits.y + digits.height / 2);
    await page.waitForTimeout(500);
    same(await app.locator(".settle .keypad").count(), 0, "no keys for a sum that isn't typed");
    // The sign of the currency is the way to any other one.
    await app.locator(".settle .typed-currency").click();
    await app.locator("#currency-search").fill("CHF");
    await app.locator(".currencies .row").first().click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    await becomes(sum, "CHF 24.35", "both in francs");
    // Back to one of them, and to both again: the francs stay picked.
    await app.locator(".settle .chip", { hasText: "€16.15" }).click();
    await becomes(sum, "CHF 14.93", "the euros alone, in francs");
    await app.locator(".settle .chip", { hasText: "Both debts" }).click();
    await becomes(sum, "CHF 24.35", "both again");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await becomes(text(app.locator(".friend-head")), "You’re all square", "nothing is left between the two");
    // The friend hears of it once, and one button of that message brings both debts back.
    const note = page.locator(".note-card", { hasText: "Alex settled everything between you: €16.15 and RSD 1,200." });
    await note.waitFor();
    same([await page.locator(".note-card").count(), (await text(note)()).includes("Paid to you for all of it: CHF 24.35.")], [1, true], "one message, with what was handed over");
    await note.getByRole("button", { name: "That’s wrong" }).click();
    await becomes(text(app.locator(".friend-head")), "You owe Boris €16.15 and RSD 1,200", "both debts are back on Alex's screen");
    same(page.errors, [], "errors");
  },

  "a debt can be paid with the wallet of Telegram, in its coin, and the coin of the app counts it": async () => {
    const { page, app } = await alex();
    // The row of where the friend said to pay them is of the same make, and is not this one.
    const row = app.locator(".settle-wallet:not(.settle-where)");
    const note = text(app.locator(".settle-note"));
    const settle = async (name) => {
      await app.locator(".home-page .list").first().locator(".row", { hasText: name }).click();
      await app.getByRole("button", { name: "Settle up" }).click();
      await app.locator(".coin").waitFor();
    };
    /** Back to the home page, and there before anything else is touched. */
    const home = async () => {
      await app.getByRole("button", { name: "Back", exact: true }).last().click();
      await becomes(async () => (await pile(page)).length, 1, "only the home page is left");
    };
    const away = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".sheet").waitFor({ state: "detached" });
      await home();
    };
    // Boris has a username in Telegram, and the user owes him: Telegram's wallet can send it. It has one coin, Gram, so the row says
    // how much of it the debt comes to; the amount of the sheet stays the debt's, which is what gets counted.
    await settle("Boris");
    await becomes(text(row), "Pay with Telegram wallet GRAM 23.52 at the market rate", "the way to pay, and what it would send");
    await becomes(() => row.locator(".tile svg").count(), 1, "the coin of Gram, drawn");
    same([await note(), await text(app.locator(".coin-hint"))()], ["It counts at once. The other side gets a message and can cancel it.", "Slide to pay Boris"], "the sheet as it was, around it");
    same(await row.evaluate((button) => button.tagName), "BUTTON", "a button of the app: the link is Telegram's to open");
    // The other debt of the same friend, and a part of the first.
    await app.locator(".chip", { hasText: "RSD" }).click();
    await becomes(text(row), "Pay with Telegram wallet GRAM 14.83 at the market rate", "the dinars in Gram");
    await app.locator(".chip", { hasText: "€" }).click();
    await app.locator(".settle-edit").click();
    await app.locator(".settle .keypad").waitFor();
    await becomes(() => row.count(), 0, "with the keys open the row is away: they are for the amount");
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("Backspace");
    await page.keyboard.type("8");
    await app.locator(".settle .keypad-done").click();
    await becomes(text(row), "Pay with Telegram wallet GRAM 11.65 at the market rate", "eight euros of it");
    // A browser has no wallet to open: the app says what Telegram does here. From then on the sheet asks for the one thing left to do,
    // because nothing comes back from that form.
    await row.click();
    await toasted(app, "Telegram opens its wallet here, with the sum filled in");
    same([await note(), await text(app.locator(".coin-hint"))()], ["Sent it? Slide the coin to count it: the transfer can’t be seen from here.", "Slide once it’s sent"], "what is left to do");
    same(await app.locator(".settle-worth").count(), 0, "the amount is still euros, and counts as itself");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    // What is left of the euros is less than the dinars now, and the larger debt is said first.
    await becomes(text(app.locator(".friend-head")), "You owe Boris RSD 1,200 and €8.15", "eight euros are counted as paid");
    // On the stage what the bot tells Boris lies over the top of the screen for a while.
    await clearNotes(page);
    await home();

    // Mila has a username too, but it is she who owes: she pays from her own app, and nothing is offered here.
    await settle("Mila");
    same([await text(app.locator(".coin-hint"))(), await row.count()], ["Slide when Mila has paid", 0], "no wallet where the user is paid");
    await away();
    // Vera was added by name and is not on Telegram: there is nobody for its wallet to send to.
    await settle("Vera");
    same([await text(app.locator(".coin-hint"))(), await row.count()], ["Slide to pay Vera", 0], "no wallet for a friend Telegram doesn't know");
    same(page.errors, [], "errors");
  },

  "with nothing owed, what is paid ahead is in the currency picked at its amount": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Vera" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    await page.waitForTimeout(1300);
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await becomes(text(app.locator(".friend-head")), "You’re all square", "nothing between them any more");
    same(await standing(app)(), { cats: ["Vera, asleep"], coins: 0 }, "with nothing owed her cat sleeps");
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    // Who pays is asked over the amount, by a plate as wide as the sheet: there is air under it too.
    await rest(page, ".settle-amount");
    same(await app.locator(".settle").evaluate((sheet) => Math.round(sheet.querySelector(".settle-amount").getBoundingClientRect().top - sheet.querySelector(".segmented").getBoundingClientRect().bottom)), 24, "from who pays to the amount");
    const sum = () => app.locator(".settle .typed-line").evaluate((line) =>
      [...line.children].filter((part) => getComputedStyle(part).position !== "absolute").map((part) => part.textContent).join("").replace(/\s+/g, " "));
    const payIn = async (words, name = "") => {
      await app.locator(".settle .typed-currency").click();
      await app.locator("#currency-search").fill(words);
      await app.locator(".currencies .row", { hasText: name }).first().click();
      await app.locator(".currencies").waitFor({ state: "detached" });
    };
    await page.keyboard.type("5.25");
    await becomes(sum, "€5.25", "in the user's own currency to begin with");
    same(await app.getByRole("button", { name: "Pay in another currency" }).count(), 0, "no button apart from the amount");
    // Any currency, also one without a market rate: nothing is turned into anything.
    await payIn("belize");
    await becomes(sum, "BZD 5.25", "the same sum in the currency that was picked");
    same(await app.locator(".settle-worth").count(), 0, "it counts as what it is");
    // Yen have no hundredths: the sum is what it comes to there, and the screen stays.
    await payIn("yen");
    await becomes(sum, "¥5", "without the cents");
    await payIn("franc", "Swiss Franc");
    await becomes(sum, "CHF 5", "francs");
    await page.keyboard.type(".5");
    await becomes(sum, "CHF 5.50", "typed on in francs, with the place still to come");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await becomes(text(app.locator(".friend-head")), "Vera owes you CHF 5.50", "paid ahead in francs");
    same(page.errors, [], "errors");
  },

  "a debt in a currency without a rate keeps its direction, and the total says it is left out": async () => {
    const { page, app } = await alex();
    await split(app);
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "Mila paid, split evenly between 2 people", "how it is shared");
    await page.keyboard.type("50");
    // The sign of the currency is the button that changes it: the currency is said once.
    const amount = async () => (await app.locator(".compose-sum").innerText()).replace(/\s+/g, "");
    await becomes(amount, "€50", "the sign, once, before the digits");
    same([await text(app.locator(".typed-currency"))(), await app.locator(".typed-currency").getAttribute("aria-label")], ["€", "EUR"], "the button is the sign, and is called by the currency's letters");
    await app.locator(".typed-currency").click();
    await app.locator("#currency-search").fill("belize");
    await app.locator(".currencies .row").click();
    await becomes(amount, "BZD50", "a currency without a sign of its own is its letters");
    await title(app, "Reef trip");
    await save(app);
    await becomes(debtsOf(app), ["You Mila BZD 25"], "the split is saved");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(app.locator(".hero h1 .sr").first()), "€67.74", "the total");
    same(await text(app.locator(".hero-head p").last())(), "BZD not counted: no market rate", "what is not in it");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".friend-head")), "Mila owes you €75.77 You owe Mila BZD 25", "both ways");
    same([await standing(app)(), await app.locator(".friend-head b").evaluateAll((all) => new Set(all.map((one) => getComputedStyle(one).fontSize)).size)], [{ cats: ["Mila"], coins: 0 }, 1], "one cat for a debt each way as well, and the two amounts of one size");
    same(page.errors, [], "errors");
  },

  "a split by amounts, with two payers, is saved and edited": async () => {
    const { page, app } = await alex();
    await add(app);
    same(await app.locator(".flow").count(), 0, "nothing is asked: an expense is the user's own until someone else is in it");
    await page.keyboard.type("90");
    await title(app, "Sushi night");
    same(await text(app.locator(".compose-kind"))(), "🍽️ Food", "the category is guessed");
    // The free place next to the user's cat asks who else is in it. The scene behind the question stays what it was: how it is shared
    // is said in the steps, and nothing turns to a way nobody chose.
    await who(app).click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it comes first");
    same(await middle(app)(), "Your own expense", "the scene is not turned to another way behind the question");
    // Left without anyone in it, the expense is the user's own as it was.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await middle(app)(), "Your own expense", "the user's own, as before");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await next(app);
    await page.keyboard.type("40");
    await becomes(text(step(app).locator(".share-status")), "€50 left", "what is still to share");
    await share(app, "Mila");
    await step(app).locator(".share-status.left").click();
    await becomes(text(step(app).locator(".share-status")), "Adds up", "the rest is Mila's");
    await page.keyboard.press("Enter");
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    await person(app, "Mila");
    await next(app);
    // Several people paid the same each until someone says otherwise; here someone does.
    await becomes(() => step(app).getByRole("radio", { name: "Equally" }).getAttribute("aria-checked"), "true", "the same each, to begin with");
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await page.keyboard.type("60");
    await share(app, "Mila");
    await page.keyboard.type("35");
    await becomes(text(step(app).locator(".share-status")), "€5 too much", "more than the expense");
    await page.keyboard.press("Enter");
    await app.getByRole("button", { name: "Go back and edit" }).click();
    await page.keyboard.press("Backspace");
    await page.keyboard.type("0");
    await page.keyboard.press("Enter");
    await becomes(text(app.locator(".way-line")), "2 people paid, split by amount between 2 people", "back on the expense");
    same(await text(app.locator(".compose-kind"))(), "🍣 Food", "a split has a picture of its own");
    await save(app);
    await becomes(text(app.locator(".debt")), "Mila You €20", "who owes whom");
    // The card says what it means for the one who looks, who put in how much, and how the bill was divided.
    same(await text(app.locator(".split-stand"))(), "You lent €20", "where the user stands");
    // It is said in the ink of the card: green is for what comes back in all, on the first screen. Held, it is copied like any other amount.
    same(await app.locator(".split-stand").evaluate((plate) => [getComputedStyle(plate).color === getComputedStyle(document.querySelector(".card-amount")).color, plate.dataset.copy]), [true, "20"],
      "the plate is of the colour of the amount over it, and gives its own amount to a finger that rests on it");
    // Who paid how much stands over their cats on the blocks: the card says it once.
    same(await app.locator(".payer").count(), 0, "no list of who paid besides");
    // The blocks stand by share, the bigger first: Mila's, then the user's own.
    same(await app.locator(".podium-place").evaluateAll((places) => places.map((place) => `${place.querySelector(".podium-name").textContent}: ${place.querySelector(".podium-paid")?.textContent.replace(/\s+/g, " ") ?? "nothing"}`)), ["Mila: paid €30", "You: paid €60"], "who paid how much, over their cats on the blocks");
    // The marks stand over the cats with air above them: they are not one more line of what the card says over the blocks.
    await becomes(() => app.locator(".podium").evaluate((podium) => {
      const plate = document.querySelector(".split-stand").getBoundingClientRect().bottom;
      return [...podium.querySelectorAll(".podium-paid")].every((mark) => mark.getBoundingClientRect().top - plate >= 12);
    }), true, "there is air between the plate and the marks of who paid");
    same(await text(app.locator(".split-mode"))(), "Split by amounts between 2", "how it was divided");
    // Someone's part is always open under the blocks: the user's own to begin with, with what it comes to at its foot.
    await becomes(text(app.locator(".split-part")), "You 44% of the bill Share €40 paid €60 You get €20 back", "the user's own part: what is theirs and what they paid, each said once");
    same(await app.locator(".podium-place.on .podium-name").innerText(), "You", "their block is the one picked");
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".split-part")), "Mila 56% of the bill Share €50 paid €30 Owes you €20", "Mila's part of it");
    // A tap on the block that is open leaves it open.
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await page.waitForTimeout(300);
    same(await app.locator(".split-part").count(), 1, "one part stays open");
    await app.getByRole("button", { name: "Edit" }).last().click();
    await title(app, "Ramen night");
    await save(app);
    await becomes(text(app.locator(".split-head h1").last()), "Ramen night", "the new name");
    // Without its time: the minute may turn between the change and the look at it.
    await becomes(async () => (await text(app.locator(".history li").first())()).replace(/ Today, .*$/, ""), "You changed it Name: Sushi night → Ramen night", "history");
    same(page.errors, [], "errors");
  },

  "shares that no longer add up lead back to the step that fixes them": async () => {
    const { page, app } = await alex();
    await split(app);
    await way(app, "Split unevenly");
    await person(app, "Boris");
    await next(app);
    // No amount yet: nothing to divide, so the shares wait.
    await becomes(text(step(app).locator(".step-title")), "Who paid", "straight to who paid");
    await person(app, "You");
    await page.keyboard.type("30");
    await becomes(text(app.locator(".way-line")), "Set each person’s share", "what is missing");
    await page.keyboard.press("Enter");
    await becomes(text(step(app).locator(".step-title")), "How much is each share?", "saving leads there");
    await page.keyboard.type("10");
    await share(app, "Boris");
    await step(app).locator(".share-status.left").click();
    await page.keyboard.press("Enter");
    // The steps are the same ones whatever they were opened for: who paid is known already, and is seen all the same.
    await payer(app, "You");
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by amount between 2 people", "ready");
    await page.keyboard.type("0");
    await becomes(text(app.locator(".way-line")), "Shares don’t add up to €300", "the total changed under the shares");
    await page.keyboard.press("Backspace");
    await save(app);
    await becomes(debtsOf(app), ["Boris You €20"], "saved");
    same(page.errors, [], "errors");
  },

  "several people who paid are taken to have paid the same, and that follows the total": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("90");
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    await person(app, "Mila");
    await next(app);
    // Nothing to type: the usual case is there already, each row an answer.
    await becomes(text(step(app).locator(".step-title")), "How much did each pay?", "what each of them paid");
    same(await step(app).getByRole("radiogroup", { name: "What they paid" }).getByRole("radio").evaluateAll((all) => all.map((one) => `${one.textContent}${one.getAttribute("aria-checked") === "true" ? " ✓" : ""}`)),
      ["Equally ✓", "Amounts"], "the same each, or an amount each");
    same(await text(step(app).locator(".shares-list"))(), "You €45 Mila €45", "the total in equal parts");
    same(await step(app).locator(".keypad").count(), 0, "no keys: there is nothing to type");
    // The other way is a tap away, and nothing is lost by looking at it.
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await step(app).locator(".keypad").waitFor();
    await step(app).getByRole("radio", { name: "Equally" }).click();
    await next(app);
    await becomes(text(app.locator(".way-line")), "2 people paid, split evenly between 2 people", "back on the expense");
    // A dearer evening: what each paid follows the total, nothing has to be put right.
    await page.keyboard.type("0");
    await becomes(text(app.locator(".way-line")), "2 people paid, split evenly between 2 people", "nothing is wrong with it");
    await save(app);
    await becomes(() => app.locator(".podium-paid").allInnerTexts().then((marks) => marks.map((mark) => mark.replace(/\s+/g, " ")).join(", ")), "paid €450, paid €450", "half of it each");
    // Opened again it is still "the same each", not two amounts that happen to be alike.
    await edit(app);
    await who(app).click();
    // With several payers already, what each of them paid comes right after who is in it; who they are is a step back.
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "How much did each pay?", "what each of them paid");
    await becomes(() => step(app).getByRole("radio", { name: "Equally" }).getAttribute("aria-checked"), "true", "the same each, as it was saved");
    same(await text(step(app).locator(".shares-list"))(), "You €450 Mila €450", "half of the new total each");
    same(page.errors, [], "errors");
  },

  "payments that no longer add up lead to the shares first, then to who paid how much": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("100");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await next(app);
    await step(app).getByRole("radio", { name: "Percent" }).click();
    await page.keyboard.type("60");
    await share(app, "Mila");
    await step(app).locator(".share-status.left").click();
    await becomes(text(step(app).locator(".share-status")), "Adds up", "the rest is Mila's");
    await page.keyboard.press("Enter");
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    await person(app, "Mila");
    await next(app);
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await page.keyboard.type("70");
    await share(app, "Mila");
    await page.keyboard.type("30");
    await page.keyboard.press("Enter");
    await becomes(text(app.locator(".way-line")), "2 people paid, split by percent between 2 people", "back on the expense");
    // A dearer evening: the percents follow the total, what each one paid does not.
    await page.keyboard.type("0");
    await becomes(text(app.locator(".way-line")), "Payments don’t add up to €1,000", "the total changed under the payments");
    await app.locator(".way-line").click();
    // As when the walk is made anew: how it is shared is in sight first, who paid how much comes after it.
    await becomes(text(step(app).locator(".step-title")), "How much is each share?", "the shares come first");
    same(await text(step(app).locator(".shares-list"))(), "You €600 60% Adds up Mila €400 40%", "they followed the total, and are only looked at");
    await page.keyboard.press("Enter");
    await becomes(text(step(app).locator(".step-title")), "How much did each pay?", "then who paid how much");
    await page.keyboard.type("0");
    await share(app, "Mila");
    await page.keyboard.type("0");
    await becomes(text(step(app).locator(".share-status")), "Adds up", "ten times each");
    await page.keyboard.press("Enter");
    await becomes(text(app.locator(".way-line")), "2 people paid, split by percent between 2 people", "put right");
    // Shared evenly there are no shares to look at: who is in it comes first, and who paid how much right after.
    await turn(app, "Split evenly");
    await becomes(text(app.locator(".way-line")), "Confirm who is in it", "the same company, to be shared evenly once that is confirmed");
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".step-foot .button")), "Continue · 2 selected", "on to who paid");
    await next(app);
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(step(app).locator(".shares-list"))()], ["How much did each pay?", "You €700 Adds up Mila €300"], "who paid how much, as it was said for the other way");
    await page.keyboard.press("Enter");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(text(app.locator(".way-line")), "2 people paid, split evenly between 2 people", "shared evenly, and who paid is as it was");
    await page.keyboard.press("Backspace");
    await becomes(text(app.locator(".way-line")), "Payments don’t add up to €100", "the total changed again");
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it comes first");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "How much did each pay?", "and who paid how much after it");
    same(page.errors, [], "errors");
  },

  "shares as percent follow the total, and parts are a tap each": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("120");
    await title(app, "Cabin");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    same(await step(app).getByRole("radio", { name: "Amounts" }).getAttribute("aria-checked"), "true", "amounts first, as before");
    await step(app).getByRole("radio", { name: "Percent" }).click();
    await becomes(text(step(app).locator(".share-status")), "Enter up to 100%", "a hundred to hand out");
    await page.keyboard.type("50");
    await becomes(text(step(app).locator(".share.on")), "You €60 50% 50% left", "what the percent comes to, and what is left");
    await page.keyboard.press("Enter");
    same(await text(step(app).locator(".step-title"))(), "How much is each share?", "half a hundred is no answer");
    await share(app, "Mila");
    await page.keyboard.type("33.5");
    await becomes(text(step(app).locator(".share.on")), "Mila €40.20 33.5% 16.5% left", "a percent with a fraction");
    await page.keyboard.type("999");
    same(await text(step(app).locator(".share.on .share-sum"))(), "33.59%", "two decimals and no more");
    await page.keyboard.press("Backspace");
    await share(app, "Boris");
    await step(app).locator(".share-status.left").click();
    await becomes(text(step(app).locator(".share.on")), "Boris €19.80 16.5% Adds up", "the rest is Boris's");
    // The other two keep what was put into them: nothing among the amounts, one part each.
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await becomes(text(step(app).locator(".share-status")), "Enter up to €120", "nothing typed as amounts");
    await step(app).getByRole("radio", { name: "Percent" }).click();
    await becomes(text(step(app).locator(".share-status")), "Adds up", "the percents are still there");
    await page.keyboard.press("Enter");
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by percent between 3 people", "back on the expense");
    // A dearer cabin: the percents stay, so there is nothing to put right.
    await page.keyboard.type("0");
    await becomes(text(app.locator(".way-line")), "You paid, split by percent between 3 people", "the shares followed the total");
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".share", { hasText: "Mila" })), "Mila €402 33.5%", "the same percent of the new total");
    await step(app).getByRole("radio", { name: "Parts" }).click();
    await becomes(text(step(app).locator(".parts-one")), "1 part is €400", "one part each to begin with");
    await step(app).locator(".share", { hasText: "You" }).getByRole("button", { name: "One part more" }).click();
    await becomes(text(step(app).locator(".shares-list")), "You €600 2 Mila €300 1 Boris €300 1", "two parts are twice one");
    same(await text(step(app).locator(".parts-one"))(), "1 part is €300", "what a part costs");
    await step(app).locator(".share", { hasText: "Boris" }).getByRole("button", { name: "One part fewer" }).click();
    await becomes(text(step(app).locator(".shares-list")), "You €800 2 Mila €400 1 Boris €0 0", "no part, nothing to pay");
    same(await step(app).locator(".share", { hasText: "Boris" }).getByRole("button", { name: "One part fewer" }).isDisabled(), true, "fewer than none there is not");
    await step(app).getByRole("button", { name: "Reset all" }).click();
    await becomes(text(step(app).locator(".parts-one")), "1 part is €400", "one each again");
    await step(app).locator(".share", { hasText: "You" }).getByRole("button", { name: "One part more" }).click();
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by parts between 3 people", "by parts now");
    await save(app);
    const debts = debtsOf(app);
    await becomes(debts, ["Mila You €300", "Boris You €300"], "who owes what");
    // The amounts are what everyone agreed to; next to them the split keeps how they were typed.
    await becomes(text(app.locator(".split-mode")), "Split by parts between 3", "how it was divided");
    await becomes(text(app.locator(".split-part-who")), "You 2 parts of 4", "a share in the words it was given in");
    await page.locator(".note-card").first().waitFor();
    await clearNotes(page);

    // It opens for changes the way it was made: in parts, each with as many as before.
    await app.getByRole("button", { name: "Edit" }).last().click();
    await becomes(text(app.locator(".way-line")), "You paid, split by parts between 3 people", "the expense says so too");
    await app.locator(".way-line").click();
    same(await step(app).getByRole("radio", { name: "Parts" }).getAttribute("aria-checked"), "true", "parts are what was saved");
    await becomes(text(step(app).locator(".shares-list")), "You €600 2 Mila €300 1 Boris €300 1", "the parts as they were");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    // The cabin got dearer: a new total, and nobody types a share again.
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("600");
    await becomes(text(app.locator(".way-line")), "You paid, split by parts between 3 people", "still by parts");
    await save(app);
    await becomes(debts, ["Mila You €400", "Boris You €400"], "the same parts of the new total");
    same(await text(app.locator(".split-mode"))(), "Split by parts between 3", "by parts as before");
    await clearNotes(page);

    // A friend sees it the same way, and can change it the same way.
    await as(page, app, "Boris");
    await app.locator(".home-page .row", { hasText: "Cabin" }).first().click();
    await becomes(text(app.locator(".split-mode")), "Split by parts between 3", "for Boris too");
    await becomes(text(app.locator(".split-part-who")), "You 1 part of 4", "his own share");
    await app.getByRole("button", { name: "Edit" }).last().click();
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".shares-list")), "Alex €800 2 Mila €400 1 You €400 1", "the same parts, from his side");
    // As amounts from now on: the sums are there already, and the history says that the way of sharing changed.
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await becomes(async () => (await text(step(app).locator(".shares-list"))()).replace(" Adds up", ""), "Alex €800 Mila €400 You €400", "the sums the parts came to");
    await becomes(text(step(app).locator(".share-status")), "Adds up", "nothing to put right");
    await page.keyboard.press("Enter");
    await person(app, "Alex");
    await becomes(text(app.locator(".way-line")), "Alex paid, split by amount between 3 people", "by amounts now");
    await save(app);
    await becomes(text(app.locator(".split-mode")), "Split by amounts between 3", "the card follows");
    await becomes(async () => (await text(app.locator(".history li").first())()).includes("Shares: by amounts now"), true, "the history tells of it");
    same(page.errors, [], "errors");
  },

  "rent is shared by the days each one was there for": async () => {
    const { page, app } = await alex();
    const whole = () => text(step(app).locator(".share.whole .share-sum"));
    const one = () => text(step(app).locator(".parts-one"));
    const people = () => step(app).locator(".share:not(.whole)").evaluateAll((rows) => rows.map((row) => row.querySelector(".share-row").innerText.replace(/\s+/g, " ").trim()));
    await add(app);
    await page.keyboard.type("900");
    await title(app, "Rent");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    same(await step(app).locator(".segmented").getByRole("radio").allInnerTexts(), ["Amounts", "Percent", "Parts", "Time"], "the ways to give the shares");
    await step(app).getByRole("radio", { name: "Time", exact: true }).click();
    // How long it was about comes first: the month of the expense until someone says, and here someone does.
    await becomes(() => step(app).locator("[data-time=whole]").getAttribute("aria-checked"), "true", "the whole time is what is typed first");
    same(await step(app).locator(".time-units").getByRole("button", { pressed: true }).allInnerTexts(), ["Days"], "counted in days");
    await page.keyboard.type("30");
    await becomes(whole(), "30 days", "the first key types the number anew");
    same(await people(), ["You €300 30 days", "Mila €300 30 days", "Boris €300 30 days"], "everyone was there all along, to begin with");
    same(await one()(), "1 day is €10 each", "what a day costs each of them");
    // Boris was away for most of it. One row at a time is the card the keys type into: the whole time is one while it is typed, and an outline around
    // its units afterwards, as tall as it was.
    const looks = () => step(app).evaluate((within) => {
      const whole = within.querySelector(".share.whole");
      const on = within.querySelectorAll(".share.on");
      const look = (one) => { const style = getComputedStyle(one); return [style.backgroundColor, style.boxShadow.includes("inset")]; };
      const box = (one) => { const { top, height } = one.getBoundingClientRect(); return [Math.round(top * 10) / 10, Math.round(height * 10) / 10]; };
      return {
        tall: box(whole)[1], whole: look(whole), on: on.length, typed: on.length === 1 ? look(on[0]) : null, name: on[0]?.querySelector(".share-name")?.textContent ?? "",
        // Where every row of the list stands under the first of them, and how tall it is; and how much there is to scroll through. A row tapped at the
        // edge of the list is brought into view whole, so where the list itself stands is not part of it.
        rows: [...within.querySelectorAll(".shares-list .share")].map(box).map(([top, tall], _, all) => [Math.round((top - all[0][0]) * 10) / 10, tall]),
        long: within.querySelector(".shares-list").closest(".scroll").scrollHeight,
      };
    });
    // A colour on its way from one look to the other is neither: the looks are read once they have come to rest.
    await page.waitForTimeout(300);
    const typedWhole = await looks();
    same([typedWhole.on, typedWhole.name, typedWhole.whole[1]], [1, "The whole time", false], "the whole time is the one row typed into, a card");
    await share(app, "Boris");
    await becomes(text(step(app).locator(".share.on .share-status")), "All along. Type fewer if not.", "nothing of his own yet");
    // Long enough for a list that was to move to have moved.
    await page.waitForTimeout(600);
    const typedBoris = await looks();
    same([typedBoris.on, typedBoris.name, typedBoris.whole, typedBoris.typed, typedBoris.tall], [1, "Boris", ["rgba(0, 0, 0, 0)", true], typedWhole.whole, typedWhole.tall],
      "now the row of Boris is the card, the whole time is only outlined, and it is as tall as before");
    same([typedBoris.rows, typedBoris.long], [typedWhole.rows, typedWhole.long], "no row of the list has moved against the others or grown: what is said to Boris stands inside his row");
    // What is said there keeps clear of the amount it shares the line with.
    same(await step(app).locator(".share.on").evaluate((row) => {
      const status = row.querySelector(".share-status");
      const [said, amount] = [status.getBoundingClientRect(), row.querySelector(".share-who > small").firstElementChild.getBoundingClientRect()];
      // The words of it, without the empty edge under them.
      const words = said.bottom - parseFloat(getComputedStyle(status).paddingBottom);
      return [said.left >= amount.right + 4, said.bottom <= row.getBoundingClientRect().bottom, Math.abs(words - amount.bottom) <= 4];
    }), [true, true, true], "it stands right of the amount, in its line");
    await page.keyboard.type("12");
    await becomes(people, ["You €375 30 days", "Mila €375 30 days", "Boris €150 12 days"], "twelve days of thirty");
    same(await one()(), "1 day is €12.50 each", "fewer days to pay for it: each one costs more");
    await page.keyboard.type("9");
    same(await text(step(app).locator(".share.on .share-sum"))(), "12 days", "nobody was there for longer than it lasted");
    // In weeks it is another count, begun anew; the days keep what was put into them.
    await step(app).locator(".time-units").getByRole("button", { name: "Weeks", exact: true }).click();
    await becomes(whole(), "4 weeks", "four weeks to begin with");
    same(await people(), ["You €300 4 weeks", "Mila €300 4 weeks", "Boris €300 4 weeks"], "all of them for everyone");
    await step(app).locator(".time-units").getByRole("button", { name: "Days", exact: true }).click();
    await becomes(people, ["You €375 30 days", "Mila €375 30 days", "Boris €150 12 days"], "the days are as they were");
    // One tap takes someone back to the whole time, and a shorter month takes everyone along. The way back is of the colour of what is tapped here, the choice
    // of how time is counted among it, not of what warns that something is left over or too much.
    const colours = await step(app).evaluate((within) => {
      const colour = (one) => (one ? getComputedStyle(one).color : "");
      const probe = (name) => { const one = within.appendChild(Object.assign(document.createElement("span"), { className: name })); const found = colour(one); one.remove(); return found; };
      return { back: colour(within.querySelector(".share-status.back")), link: probe("link"), left: probe("share-status left"), over: probe("share-status over") };
    });
    same([colours.back === colours.link, colours.back !== colours.left, colours.back !== colours.over, await text(step(app).locator(".share-status.back"))()], [true, true, true, "Back to the whole time"],
      "the way back reads as a way, not as a mistake");
    await step(app).locator(".share-status.back").click();
    await becomes(people, ["You €300 30 days", "Mila €300 30 days", "Boris €300 30 days"], "Boris was there all along after all");
    await page.keyboard.type("12");
    await step(app).locator("[data-time=whole]").click();
    await page.keyboard.type("28");
    await becomes(people, ["You €370.59 28 days", "Mila €370.59 28 days", "Boris €158.82 12 days"], "a month of twenty-eight days");
    same(await one()(), "1 day is about €13.24 each", "not to the cent, and it says so");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await becomes(one(), "Type how long it was", "no time at all is no answer");
    await page.keyboard.press("Enter");
    same(await text(step(app).locator(".step-title"))(), "How much is each share?", "it stays to be answered");
    await page.keyboard.type("30");
    await becomes(people, ["You €375 30 days", "Mila €375 30 days", "Boris €150 12 days"], "thirty days again, and Boris's twelve were kept");
    await page.keyboard.press("Enter");
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by time between 3 people", "back on the expense");
    await save(app);
    const debts = debtsOf(app);
    await becomes(debts, ["Mila You €375", "Boris You €150"], "who owes what");
    // The card says how it was divided, and each share in the words it was given in.
    await becomes(text(app.locator(".split-mode")), "Split by time between 3", "how it was divided");
    await becomes(text(app.locator(".split-part-who")), "You all 30 days", "there all along");
    await app.locator(".podium-place", { hasText: "Boris" }).click();
    await becomes(text(app.locator(".split-part-who")), "Boris 12 days of 30", "and for a part of it");
    await page.locator(".note-card").first().waitFor();
    await clearNotes(page);

    // It opens for changes the way it was made, and a dearer month needs no counting again.
    await app.getByRole("button", { name: "Edit" }).last().click();
    await becomes(text(app.locator(".way-line")), "You paid, split by time between 3 people", "the expense says so too");
    await app.locator(".way-line").click();
    same(await step(app).getByRole("radio", { name: "Time", exact: true }).getAttribute("aria-checked"), "true", "time is what was saved");
    same([await whole()(), await people()], ["30 days", ["You €375 30 days", "Mila €375 30 days", "Boris €150 12 days"]], "the days as they were");
    await page.keyboard.press("Enter");
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("960");
    await becomes(text(app.locator(".way-line")), "You paid, split by time between 3 people", "still by time");
    await save(app);
    await becomes(debts, ["Mila You €400", "Boris You €160"], "the same days of the new total");
    await clearNotes(page);

    // A friend sees his own days, and the history tells when the way of sharing changes.
    await as(page, app, "Boris");
    await app.locator(".home-page .row", { hasText: "Rent" }).first().click();
    await becomes(text(app.locator(".split-mode")), "Split by time between 3", "for Boris too");
    await becomes(text(app.locator(".split-part-who")), "You 12 days of 30", "his own share");
    await app.getByRole("button", { name: "Edit" }).last().click();
    await app.locator(".way-line").click();
    await step(app).getByRole("radio", { name: "Parts", exact: true }).click();
    await becomes(one(), "1 part is €320", "one part each");
    await next(app);
    await person(app, "Alex");
    await becomes(text(app.locator(".way-line")), "Alex paid, split by parts between 3 people", "by parts now");
    await save(app);
    await becomes(text(app.locator(".split-mode")), "Split by parts between 3", "the card follows");
    await becomes(async () => (await text(app.locator(".history li").first())()).includes("Shares: by parts now"), true, "the history tells of it");
    same(page.errors, [], "errors");
  },

  "leaving a half-typed expense asks first": async () => {
    const { page, app } = await alex();
    await split(app);
    await way(app, "Split evenly");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => app.locator(".flow").count(), 0, "the question is gone, the expense is still there");
    same([await app.locator(".compose").count(), await middle(app)()], [1, "Split evenly"], "the expense, on the way it was turned to");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "nothing typed: gone at once");
    await add(app);
    await page.keyboard.type("5");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.getByRole("button", { name: "Keep editing" }).click();
    await becomes(() => app.locator(".sheet").count(), 0, "still here");
    await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Leave", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "left");
    same(page.errors, [], "errors");
  },

  "what was being typed when the app was closed waits next to the plus, goes on as it was, and is gone once it is saved, left or deleted": async () => {
    const { page, app } = await alex();
    await add(app);
    // Only looked at: there is nothing to go on with.
    await reopen(page);
    await page.waitForTimeout(900);
    same(await waits(app)(), [], "nothing was typed");

    await add(app);
    await page.keyboard.type("12.5");
    await title(app, "Cab home");
    const kind = await text(app.locator(".compose-kind"))();
    await reopen(page);
    await becomes(waits(app), ["Not finished: €12.50 · Cab home"], "it waits, and says what it is");
    // It stands beside the plus, as tall as that, and nothing of it is behind it.
    await rest(page, ".unfinished");
    const [key, plus] = [await app.locator(".unfinished-key").boundingBox(), await app.locator(".fab").boundingBox()];
    same([Math.round(key.y) - Math.round(plus.y), Math.round(key.height), Math.round(plus.x - key.x - key.width)], [0, 60, 10], "next to the plus");
    // It says so in words for a while, and folds up to its picture: the list under it is what the page is for.
    await becomes(async () => Math.round((await app.locator(".unfinished-key").boundingBox()).width), 60, "as large as the plus", 9000);
    await resume(app, "You didn’t finish this expense");
    same([await text(app.locator(".compose-title"))(), await typedIn(page, ".compose")(), await middle(app)(), await text(app.locator(".compose-kind"))()], ["Cab home", "€12.50", "Your own expense", kind], "all of it is there");
    await page.keyboard.type("5");
    await becomes(typedIn(page, ".compose"), "€12.55", "and it is typed on");
    // Closed once more in the middle of it, there is one of it, as it was left last.
    await reopen(page);
    await becomes(waits(app), ["Not finished: €12.55 · Cab home"], "the same one");
    await resume(app, "You didn’t finish this expense");
    await save(app);
    await becomes(() => app.locator(".feed .row", { hasText: "Cab home" }).count(), 1, "saved");
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "and nothing waits");
    await reopen(page);
    await page.waitForTimeout(900);
    same([await waits(app)(), await app.locator(".feed .row", { hasText: "Cab home" }).count()], [[], 1], "nor after the app was closed again, and it is in the list once");

    // Left with a yes, it is over. So it is when that is said on the sheet that opens over it, and that can be taken back.
    await add(app);
    await turn(app, "Income");
    await page.keyboard.type("300");
    await reopen(page);
    await becomes(waits(app), ["Not finished: +€300"], "money that came in");
    await resume(app, "You didn’t finish this income");
    same([await middle(app)(), await typedIn(page, ".compose")()], ["Income", "+€300"], "as it was");
    await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Leave", exact: true }).click();
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "left, and that is that");
    await add(app);
    await page.keyboard.type("7");
    await reopen(page);
    await app.locator(".unfinished-key").click();
    await app.getByRole("button", { name: "Delete the draft" }).click();
    await app.locator(".compose").waitFor({ state: "detached" });
    same(await waits(app)(), [], "deleted");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(waits(app), ["Not finished: €7"], "and there again");
    same(page.errors, [], "errors");
  },

  "the steps of a split go on where they stood when the app was closed: who was ticked, shares half typed, and who had what of a receipt": async () => {
    const { page, app } = await alex();
    const at = () => text(step(app).locator(".step-title"))();
    await add(app);
    await page.keyboard.type("90");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await person(app, "Dan");
    // Not said yet by the button of the step, and there all the same.
    await reopen(page);
    await becomes(waits(app), ["Not finished: €90"], "it waits");
    await resume(app, "You didn’t finish this split");
    same([await at(), await step(app).locator(".roster .row.on .row-title").allInnerTexts()], ["Who to split with", ["You", "Mila", "Dan"]], "the step it was on, with who was ticked");
    await next(app);
    await becomes(at, "How much is each share?", "on to the shares");
    await page.keyboard.type("40");
    await share(app, "Mila");
    await page.keyboard.type("15");
    await becomes(text(step(app).locator(".share-status")), "€35 left", "two of three");
    await reopen(page);
    await becomes(waits(app), ["Not finished: €90"], "it waits again");
    await resume(app, "You didn’t finish this split");
    same([await at(), await step(app).locator(".share .share-sum").allInnerTexts().then((all) => all.map((one) => one.replace(/\s+/g, " ")))], ["How much is each share?", ["€40", "€15", "€0"]], "the shares as far as they were typed");
    await share(app, "Dan");
    await step(app).locator(".share-status.left").click();
    await page.keyboard.press("Enter");
    await payer(app, "You");
    // The steps before it are there to turn back to.
    await page.keyboard.press("Escape");
    await becomes(at, "How much is each share?", "a step back");
    await page.keyboard.press("Enter");
    await payer(app, "You");
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "Mila paid, split by amount between 3 people", "all of it is said");
    // Everything is said, and it isn't saved: it opens on the expense itself.
    await reopen(page);
    await resume(app, "You didn’t finish this split");
    same([await app.locator(".flow").count(), await text(app.locator(".way-line"))(), await typedIn(page, ".compose")()], [0, "Mila paid, split by amount between 3 people", "€90"], "no step is left to answer");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 3, "saved");
    for (; await app.locator(".home-page").evaluate((page) => page.closest(".layer").inert);) await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "nothing waits");

    // A receipt that is being handed out: with its goods, who had them so far, and whose turn it is.
    await add(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await person(app, "Boris");
    await next(app);
    await becomes(at, "Which items did you have?", "the user first");
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await next(app);
    await becomes(at, "Which items did Boris have?", "then Boris");
    await step(app).locator(".pick-main", { hasText: "Diavola" }).click();
    const ticks = () => step(app).locator(".pick").evaluateAll((picks) => picks.map((pick) => pick.innerText.replace(/\s+/g, " ").trim() + (pick.querySelector('[aria-pressed="true"], [aria-checked="true"]') ? " ✓" : "")));
    const before = await ticks();
    await reopen(page);
    await becomes(waits(app), ["Not finished: €84.15 · Trattoria Gatto"], "named by its receipt");
    await resume(app, "You didn’t finish this split");
    same([await at(), await text(step(app).locator(".step-head p"))(), await ticks()], ["Which items did Boris have?", "Step 2 of 2", before], "his turn, with what was ticked");
    await page.keyboard.press("Escape");
    await becomes(at, "Which items did you have?", "and the user's own step under it");
    await next(app);
    await step(app).locator(".step-tools .link").click();
    await next(app);
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 2 people", "to the end");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "saved");
    same(page.errors, [], "errors");
  },

  "a change of a split waits as well, and opens over its card; once somebody else has changed the split, it is shown as it is now": async () => {
    const { page, app } = await alex();
    const card = text(app.locator(".split-head h1").last());
    const change = async (name) => {
      await (await far(app.locator(".feed"), "Trattoria Gatto")).click();
      await edit(app);
      await title(app, name);
    };
    await change("Pizza with friends");
    await reopen(page);
    await becomes(waits(app), ["Not finished: €84.15 · Pizza with friends"], "the change waits");
    await resume(app, "You didn’t finish this change");
    same(await text(app.locator(".compose-title"))(), "Pizza with friends", "with the name it was given");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    same(await card(), "Pizza with friends", "saved, and its card is under it");
    await page.keyboard.press("Escape");
    await app.locator(".split-head").waitFor({ state: "detached" });
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "nothing waits");

    await (await far(app.locator(".feed"), "Pizza with friends")).click();
    await edit(app);
    await title(app, "Pizza, once more");
    await reopen(page);
    await becomes(waits(app), ["Not finished: €84.15 · Pizza, once more"], "another change");
    await as(page, app, "Boris");
    await (await far(app.locator(".feed"), "Pizza with friends")).click();
    await edit(app);
    await title(app, "The place by the river");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    same(await card(), "The place by the river", "somebody else was sooner");
    await as(page, app, "Alex");
    await becomes(waits(app), ["Not finished: €84.15 · Pizza, once more"], "it waits still");
    await app.locator(".unfinished-key").click();
    await toasted(app, "This split has changed in the meantime. This is how it is now.");
    await becomes(text(app.locator(".compose-title")), "The place by the river", "as it is now");
    await page.keyboard.press("Escape");
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "and what was to be changed is no more");
    same(page.errors, [], "errors");
  },

  "a payback the app was closed over waits with its friend, and its coin closes the debt": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".settle-edit").click();
    await app.locator(".settle .keypad").waitFor();
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("Backspace");
    await page.keyboard.type("50");
    await becomes(typedIn(page, ".settle"), "€50", "a part of it");
    await reopen(page);
    await becomes(waits(app), ["Not finished: €50 · Mila"], "it waits");
    await app.locator(".unfinished-key").click();
    const sheet = app.locator(".sheet");
    await becomes(text(sheet.locator("h2")), "You didn’t finish this payback", "what it is");
    same([await typedIn(page, ".settle")(), await app.locator(".home-page").evaluate((page) => page.closest(".layer").inert)], ["€50", false], "with the sum, over the first page");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await sheet.waitFor({ state: "detached" });
    await becomes(debt(app, "Mila"), "Mila owes you €25.77", "it was paid");
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "nothing waits");

    // Closed by the user, the sheet is done with; and what is paid back by someone else in the meantime needs no payback any more.
    const settle = async () => {
      await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
      await app.getByRole("button", { name: "Settle up" }).click();
      await app.locator(".coin").waitFor();
    };
    await settle();
    await page.waitForTimeout(600);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    same(await waits(app)(), [], "closed is closed");
    await settle();
    await page.waitForTimeout(600);
    await reopen(page);
    await becomes(waits(app), ["Not finished: €25.77 · Mila"], "what is left of it");
    await drag(page, app.locator(".home-page .row", { hasText: "Mila" }).first(), -190);
    await app.locator(".coin").waitFor();
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await sheet.waitFor({ state: "detached" });
    await becomes(debt(app, "Mila"), "Mila settled up", "settled another way");
    await becomes(waits(app), [], "and there is nothing left to finish");
    same(page.errors, [], "errors");
  },

  "a scanned receipt is handed out person by person": async () => {
    const { page, app } = await alex();
    await split(app);
    await turn(app, "Split by items in receipt");
    same(await text(app.locator(".way-line"))(), "Scan a receipt to assign items", "no receipt yet");
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await becomes(text(app.locator(".paper-total")), "Total €84.15", "what was read");
    await next(app);
    await person(app, "Boris");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Which items did you have?", "the user first");
    same(await text(step(app).locator(".step-head p"))(), "Step 1 of 2", "where in the walk");
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await step(app).locator(".pick-main", { hasText: "Diavola" }).click();
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Which items did Boris have?", "then Boris");
    // What keeps the walk from going on is said by the button itself, so nothing comes and goes over it: the list keeps its height.
    const room = () => step(app).locator(".scroll.step").evaluate((list) => [list.clientHeight, Math.round(list.getBoundingClientRect().bottom)]);
    const before = await room();
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await becomes(text(step(app).locator(".step-foot .button")), "6 items still have no owner", "nobody has the rest");
    same(await step(app).locator(".step-foot .button").isDisabled(), true, "no way on with items left over");
    // Under it there is the quiet way out, as there was before the tick: what he had can be left to Boris himself to say.
    same([await step(app).locator(".step-foot").evaluate((foot) => foot.children.length), await text(step(app).locator(".step-foot .items-wait"))()], [2, "Ask Boris to tick their own"],
      "the button and the quiet link are all there is under the list");
    same(await step(app).locator(".pick.orphan").count(), 6, "they are marked");
    same(await room(), before, "the list is as tall as it was");
    await step(app).locator(".step-tools .link").click();
    await becomes(text(step(app).locator(".step-foot .button")), "Continue", "everything has an owner: the way on");
    // The quiet link is still under it, though nobody has to be waited for now: Boris may say himself whether it is so.
    same([await room(), await text(step(app).locator(".step-foot .items-wait"))()], [before, "Ask Boris to tick their own"], "and still as tall, with the same under it");
    await next(app);
    // Two pizzas shared with Boris, who had a part of everything; the service follows the items.
    await becomes(text(app.locator(".review .row").first()), "You 2 items · 13% €11.28", "the user's share");
    await becomes(text(app.locator(".review .row").last()), "Boris 8 items · 87% €72.87", "Boris's share");
    await app.locator(".review .row").first().click();
    await becomes(text(app.locator(".breakdown")), "Margherita shared by 2 €4.50 Diavola shared by 2 €5.75 Service 10% €1.03 Total €11.28", "what it is made of");
    await page.keyboard.press("Escape");
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 2 people", "back on the expense");
    same(await text(app.locator(".compose-title"))(), "Trattoria Gatto", "the receipt names it");
    await becomes(text(app.locator(".compose-bottom .button")), "Split €84.15", "the amount is the receipt's");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "saved");
    same(page.errors, [], "errors");
  },

  "a line of a receipt is shared by parts or by percent, and its service charge between the two who wanted it": async () => {
    const { page, app } = await alex();
    const clean = (texts) => texts.map((one) => one.replace(/\s+/g, " ").trim());
    const rows = (within) => () => step(app).locator(within).allInnerTexts().then(clean);
    const pick = (name) => step(app).locator(".pick", { hasText: name });
    /** A service charge, a tip or a discount under the items of a step: not ticked, it says how it is shared. */
    const extra = (name) => step(app).locator(".extra", { hasText: name });
    const unit = (name) => step(app).getByRole("radio", { name, exact: true });
    await split(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    for (const name of ["Margherita", "Aperol", "Tiramisu"]) await pick(name).locator(".pick-main").click();
    same(await step(app).locator(".pick-others").count(), 0, "nobody else has anything yet");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Which items did Mila have?", "then Mila");
    for (const name of ["Diavola", "Aperol", "Tiramisu", "Lemonade"]) await pick(name).locator(".pick-main").click();
    // A line someone else has too is shared equally to begin with. Who they are stands at its end, and nothing more is said of it.
    await becomes(async () => [await text(pick("Aperol").locator(".pick-main"))(), await text(pick("Aperol").locator(".pick-others"))(), await pick("Aperol").locator(".pick-others .avatar").count()],
      ["Aperol spritz ×2 €15", "", 1], "shared equally with the user: a cat, and no words");
    same([await text(pick("Diavola").locator(".pick-main"))(), await pick("Diavola").locator(".pick-others").count()], ["Diavola €11.50", 0], "a line that is all hers has nobody at its end");

    // Who else has it stands at its end, and is the way to how it is shared: a step of its own. The list is left scrolled as it is.
    const list = () => step(app).locator(".scroll.step");
    const scrolled = () => list().evaluate((box) => Math.round(box.scrollTop));
    await page.setViewportSize({ width: 390, height: 600 });
    await list().evaluate((box) => { box.scrollTop = 150; });
    same(await scrolled(), 150, "the items are scrolled down a little");
    /** To how a line is shared. A click by its name may scroll the list to it first, on a slow machine: where the list is left is where it is as the click comes. */
    const toShare = async (name) => {
      await list().evaluate((box) => box.addEventListener("pointerdown", () => { window.leftAt = Math.round(box.scrollTop); }, { capture: true }));
      await pick(name).getByRole("button", { name: `How ${name} spritz is shared` }).click();
      await becomes(text(step(app).locator(".step-title")), `${name} spritz ×2`, "the line");
      const at = await page.evaluate(() => window.leftAt);
      same(at > 40, true, "it was left scrolled down");
      return at;
    };
    // What the step says at its top is in the middle of the screen, whatever stands at its sides: here the way back, and nothing.
    const off = () => step(app).locator(".step-head").evaluate((head) => {
      const [row, words] = [head.getBoundingClientRect(), head.querySelector("p").getBoundingClientRect()];
      return Math.round((words.left + words.right - row.left - row.right) / 2);
    });
    same([await text(step(app).locator(".step-head p"))(), await off()], ["Step 2 of 3", 0], "which step it is stands in the middle of its head");
    let left = await toShare("Aperol");
    same([await text(step(app).locator(".step-head p"))(), await off()], ["€15", 0], "and what it costs, in the middle too");
    // Back from it by the way back, the list is where it was left: not at its top.
    await page.keyboard.press("Escape");
    await becomes(text(step(app).locator(".step-title")), "Which items did Mila have?", "back on her items");
    await becomes(scrolled, left, "scrolled as they were left");
    await page.waitForTimeout(500);
    same(await scrolled(), left, "and they stay there once the step has come to rest");
    left = await toShare("Aperol");
    same(await step(app).locator(".segmented").getByRole("radio").allInnerTexts(), ["Equally", "Parts", "Percent"], "the ways to share an item");
    same(await rows(".share")(), ["You €7.50", "Mila €7.50", "Boris"], "equally between the two who have it");
    // Two glasses of which one person had... not quite: by parts, two of three are the user's.
    await unit("Parts").click();
    await becomes(rows(".share"), ["You €7.50 1", "Mila €7.50 1", "Boris 0"], "whoever has it starts with one part");
    await step(app).locator(".share", { hasText: "You" }).getByRole("button", { name: "One part more" }).click();
    await becomes(rows(".share"), ["You €10 2", "Mila €5 1", "Boris 0"], "two parts of three");
    same(await text(step(app).locator(".parts-one"))(), "1 part is €5", "what a part is worth");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Which items did Mila have?", "back where it was asked from");
    await becomes(scrolled, left, "and by its button too the list is where it was left");
    await page.waitForTimeout(500);
    same(await scrolled(), left, "for good");
    await page.setViewportSize({ width: 390, height: 780 });
    // Not equally now: one word next to who else has it says how. What her part comes to was said on the step it was shared on.
    await becomes(async () => [await text(pick("Aperol").locator(".pick-main"))(), await text(pick("Aperol").locator(".pick-others"))()], ["Aperol spritz ×2 €15", "by parts"], "shared by parts, in a word");
    await next(app);
    for (const name of ["Quattro", "Caesar", "Sparkling", "Tiramisu"]) await pick(name).locator(".pick-main").click();
    // Someone who takes a part of a line shared by parts gets one; here the cake is still shared equally, by three now.
    await becomes(async () => [await text(pick("Tiramisu").locator(".pick-main"))(), await text(pick("Tiramisu").locator(".pick-others"))(), await pick("Tiramisu").locator(".pick-others .avatar").count()],
      ["Tiramisu ×2 €12", "", 2], "the cake is shared by three, equally: the two others, and no words");
    // What nobody ticks stands under the items all the same: the service says how it is shared, where a tick would be it has a sign of its own.
    same([await text(extra("Service"))(), await extra("Service").locator(".tick").count(), await step(app).locator(".extra").count()], ["% Service 10% In proportion to items €7.65", 0, 1],
      "the service follows the items, and is not for ticking");
    same(await text(step(app).locator(".step-tools span"))(), "4 of 8 selected", "nor is it counted among what is");
    // The cake by percent: half, thirty, and whatever is left. Who else has a line is the way to how it is shared.
    await pick("Tiramisu").getByRole("button", { name: "How Tiramisu is shared" }).click();
    await becomes(rows(".share"), ["You €4", "Mila €4", "Boris €4"], "equally so far");
    await unit("Percent").click();
    await page.keyboard.type("50");
    await becomes(text(step(app).locator(".share.on")), "You €6 50% 50% left", "half of it, and what is still to hand out");
    same(await step(app).locator(".keypad-done").getAttribute("class"), "keypad-done", "not done before it is a hundred");
    await step(app).locator(".keypad-done").click();
    same(await text(step(app).locator(".step-title"))(), "Tiramisu ×2", "and the key leads nowhere until then");
    await share(app, "Mila");
    await page.keyboard.type("30");
    await share(app, "Boris");
    await step(app).locator(".share-status.left").click();
    await becomes(rows(".share"), ["You €6 50%", "Mila €3.60 30%", "Boris €2.40 20% Adds up"], "a hundred, and what each part comes to");
    same(await step(app).locator(".keypad-done").getAttribute("class"), "keypad-done ready", "now it is done");
    await step(app).locator(".keypad-done").click();
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(pick("Tiramisu").locator(".pick-others"))()], ["Which items did Boris have?", "by percent"],
      "back on the step it was asked from, which says it in a word");

    // The service follows the items until it is given to people: equally to the two who wanted to leave it.
    await extra("Service").click();
    same(await step(app).locator(".segmented").getByRole("radio").allInnerTexts(), ["By items", "Equally", "Parts", "Percent"], "a fee can also follow the items");
    same(await text(step(app).locator(".line-follows"))(), "Shared by everyone in proportion to their items.", "what that means, in the words the card of a split has for it");
    await becomes(rows(".share"), ["You 33% €2.50", "Mila 32% €2.46", "Boris 35% €2.69"], "by what each had: who had more pays more of it");
    await unit("Equally").click();
    await becomes(rows(".share"), ["You €2.55", "Mila €2.55", "Boris €2.55"], "the same for everyone");
    await step(app).locator(".share", { hasText: "Boris" }).click();
    await becomes(rows(".share"), ["You €3.83", "Mila €3.82", "Boris"], "between the two of them");
    await next(app);
    await becomes(text(extra("Service")), "% Service 10% You and Mila, equally €7.65", "said where it stands, under the items");
    await next(app);

    // Everyone's amount, and under them the way to the whole receipt: every line with the cats of who had it, to read.
    await becomes(rows(".review .row"), ["You 3 items · 34% €28.83", "Mila 4 items · 34% €28.42", "Boris 4 items · 32% €26.90"], "what everyone owes");
    same(await step(app).locator(".section").count(), 0, "no list of lines to go through a second time");
    same(await text(step(app).locator(".review-receipt"))(), "The whole receipt 9 lines, and who had each", "the way to the receipt");
    await step(app).locator(".review-receipt").click();
    const read = app.locator(".sheet", { hasText: "The whole receipt, 9 lines" });
    await read.waitFor();
    const said = (name) => read.locator(".paper-line", { hasText: name });
    same([await text(said("Aperol"))(), await said("Aperol").locator(".avatar").count()], ["Aperol spritz 2 × €7.50 by parts €15", 2], "the spritz with the two who had it, and one word for how");
    same([await text(said("Tiramisu"))(), await said("Tiramisu").locator(".avatar").count()], ["Tiramisu 2 × €6 by percent €12", 3], "the cake of all three, by percent");
    same([await said("Service").locator(".avatar").count(), await said("Margherita").locator(".avatar").count(), await read.locator("button.paper-line", { hasText: "Margherita" }).count()], [2, 1, 0],
      "the service of the two who left it, and a pizza that was one person's");
    // A line of several people leads to a sheet of its own, over the receipt: the way it was shared, and what each part comes to.
    await said("Tiramisu").click();
    const cake = app.locator(".sheet", { has: page.locator(".shared-line") });
    await becomes(text(cake), "Tiramisu €12 2 × €6 Split by percent You 50% €6 Mila 30% €3.60 Boris 20% €2.40", "how the cake was shared, and what each part comes to");
    same(await text(read.locator(".paper-total"))(), "Total €84.15", "and what the receipt comes to");
    await page.keyboard.press("Escape");
    await cake.waitFor({ state: "detached" });
    same(await read.count(), 1, "the receipt stays under it");
    await page.keyboard.press("Escape");
    await read.waitFor({ state: "detached" });
    await app.locator(".review .row").first().click();
    await becomes(text(app.locator(".breakdown")), "Margherita €9 Aperol spritz 2 of 3 parts €10 Tiramisu 50% €6 Service 10% shared by 2 €3.83 Total €28.83", "what the user's share is made of");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 3 people", "back on the expense");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 3, "saved");

    // On the card each one's slip says how much of a shared line is theirs.
    const slip = text(app.locator(".split-part"));
    await becomes(async () => {
      const said = await slip();
      return ["Aperol spritz ×2 2 of 3 parts €10", "Tiramisu ×2 50% €6", "Service 10% shared by 2 €3.83"].filter((line) => !said.includes(line));
    }, [], "the user's parts");
    // The receipt on the card is its first lines, and says under them how many more there are: that is the way to all of it.
    same(await text(app.locator(".split-page .paper-more"))(), "6 more lines", "how much of the receipt is not on the card");
    same(await app.locator(".split-page .section", { hasText: "Receipt" }).locator(".link").count(), 0, "and no second way to it over the receipt");
    await app.locator(".split-page .paper-more").click();
    const sheet = app.locator(".sheet", { hasText: "The whole receipt, 9 lines" });
    await sheet.waitFor();
    const line = (name) => sheet.locator(".paper-line", { hasText: name });
    same(await text(line("Aperol"))(), "Aperol spritz 2 × €7.50 by parts €15", "a line shared unevenly says so in one word");
    same(await text(line("Tiramisu"))(), "Tiramisu 2 × €6 by percent €12", "parts or percent");
    same(await text(line("Service"))(), "Service 10% €7.65", "and nothing where it was shared equally");
    same(await sheet.locator(".paper-more").count(), 0, "all of it is here: nothing more to open");
    // A line of several people leads to a sheet of its own, which says how it was shared and what that came to for each of them.
    const shared = app.locator(".sheet", { has: page.locator(".shared-line") });
    const how = async (name) => {
      await line(name).click();
      await shared.waitFor();
      const said = await text(shared)();
      same(await sheet.count(), 1, `the receipt stays under how ${name} was shared`);
      await page.keyboard.press("Escape");
      await shared.waitFor({ state: "detached" });
      return said;
    };
    same(await how("Aperol"), "Aperol spritz €15 2 × €7.50 Split by parts You 2 parts €10 Mila 1 part €5", "who had the spritz");
    same(await how("Tiramisu"), "Tiramisu €12 2 × €6 Split by percent You 50% €6 Mila 30% €3.60 Boris 20% €2.40", "who had the cake");
    same(await how("Service"), "Service 10% €7.65 Split equally between 2 You €3.83 Mila €3.82", "who left the service: nothing next to a name where the parts are equal");
    // A line of one person leads nowhere: its cat says whose it is, and its amount stands in the column of the others.
    same([await sheet.locator("button.paper-line", { hasText: "Margherita" }).count(), await line("Margherita").locator(".avatar").count()], [0, 1], "the pizza was one person's: a cat, and no arrow");
    same(await sheet.locator(".paper-line > .money").evaluateAll((sums) => new Set(sums.map((sum) => Math.round(sum.getBoundingClientRect().right))).size), 1, "every amount ends at the same place");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });

    // Boris sees his part of it, by the same numbers.
    await as(page, app, "Boris");
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).first().click();
    const his = text(app.locator(".split-part"));
    await becomes(async () => (await his()).includes("Tiramisu ×2 20% €2.40"), true, "a fifth of the cake");
    same((await his()).includes("Service"), false, "and none of the service");
    await as(page, app, "Alex");

    // Changed later, the line is found as it was left: by parts.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).first().click();
    await edit(app);
    await who(app).click();
    await becomes(text(step(app).locator(".step-title")), "Review the split", "the shares, as they are");
    // How a line is shared is changed where it was handed out: a step back, at who else has it.
    await step(app).getByRole("button", { name: "Back", exact: true }).click();
    await becomes(text(step(app).locator(".step-title")), "Which items did Boris have?", "the last one who was asked");
    same(await text(pick("Aperol").locator(".pick-others"))(), "by parts", "the spritz is still shared by parts");
    await pick("Aperol").getByRole("button", { name: "How Aperol spritz is shared" }).click();
    await becomes(() => unit("Parts").getAttribute("aria-checked"), "true", "it was shared by parts");
    same(await rows(".share")(), ["You €10 2", "Mila €5 1", "Boris 0"], "the parts as they were given");
    // Equally again: the weights are gone, and the two who had it share it.
    await unit("Equally").click();
    await becomes(rows(".share"), ["You €7.50", "Mila €7.50", "Boris"], "the same for both");
    await next(app);
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(pick("Aperol").locator(".pick-others"))()], ["Which items did Boris have?", ""], "equally again: no word next to who has it");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Review the split", "on to the review again");
    await next(app);
    await person(app, "You");
    await save(app);
    await becomes(async () => (await text(app.locator(".split-part").last())()).includes("Aperol spritz ×2 shared by 2 €7.50"), true, "half of it again");
    same(page.errors, [], "errors");
  },

  "a receipt is handed out by the app where its people shared one like it before, and the next one as a hand put this one right": async () => {
    const { page, app } = await alex();
    const clean = (texts) => texts.map((one) => one.replace(/\s+/g, " ").trim());
    const rows = (within) => () => step(app).locator(within).allInnerTexts().then(clean);
    const magic = () => step(app).locator(".magic");
    const line = (name) => step(app).locator(".handed .paper-line", { hasText: name });
    /** A receipt like the dinner of the story, and who it is shared with: as far as the first of them. */
    const dinner = async (...people) => {
      await split(app);
      await way(app, "Split by items in receipt");
      await app.getByRole("button", { name: "Try a sample receipt" }).click();
      await app.locator(".paper-line").first().waitFor();
      await next(app);
      for (const name of people) await person(app, name);
      await next(app);
      await becomes(text(step(app).locator(".step-title")), "Which items did you have?", "the first of them");
    };
    await dinner("Mila", "Boris", "Dan");
    // The four of the dinner before it: the app knows whose every item was. The way to have it hand them out stands over the button
    // that goes on, where its coming and going moves no line, and nothing is ticked until it is asked for.
    await becomes(text(magic()), "Split automatically Based on your past expenses", "the offer, and what it goes by");
    same(await text(step(app).locator(".step-tools span").first())(), "0 of 8 selected", "nothing is ticked before it is asked for");
    const [card, button, list] = await Promise.all([magic().boundingBox(), step(app).locator(".step-foot .button").boundingBox(), step(app).locator(".scroll.step").boundingBox()]);
    same([card.y >= list.y + list.height - 1, card.y + card.height <= button.y], [true, true], "under the list and over the button");
    // The ticks land one after another, as if a hand set them.
    await step(app).evaluate((sheet) => {
      window.landed = [];
      new MutationObserver(() => {
        const now = sheet.querySelectorAll(".pick.on, .pick-others").length;
        if (window.landed.at(-1) !== now) window.landed.push(now);
      }).observe(sheet, { subtree: true, childList: true, attributes: true });
    });
    await magic().click();
    // What it came to: everyone's amount, and the receipt itself with whose each line is, the app's own with a star.
    await becomes(text(step(app).locator(".step-title")), "Review the split", "straight to what it came to");
    same((await page.evaluate(() => window.landed)).length >= 4, true, "the lines were handed out one by one");
    await becomes(rows(".review .row"), ["You 4 items · 32% €26.82", "Mila 3 items · 27% €22.97", "Boris 3 items · 26% €21.85", "Dan 3 items · 15% €12.51"], "shared as the dinner before it was");
    same(await rows(".step-label, .handed-key")(), ["The whole receipt", "automatic"], "the receipt is on the page, and says what the star means");
    same([await step(app).locator(".review-receipt").count(), await step(app).locator(".handed .paper-line").count(), await step(app).locator(".handed .spark").count()], [0, 9, 8],
      "every line of it, the eight items with a star");
    same(await text(step(app).locator(".step-foot .button"))(), "Confirm", "nothing is left to hand out");
    same([await line("Aperol").locator(".avatar").count(), await line("Sparkling").locator(".avatar").count(), await line("Service").locator(".avatar").count()], [2, 4, 0], "whose each line is, by their cats");
    same(await text(line("Service"))(), "Service 10% Shared by everyone in proportion €7.65", "and what follows the items says so");

    // A line is one tap from being put right: the salad was Mila's this time.
    await line("Caesar").click();
    await becomes(text(step(app).locator(".step-title")), "Caesar salad", "the step that says who shares it");
    await becomes(rows(".share"), ["You €8.50", "Mila", "Boris", "Dan"], "as the app handed it out");
    await share(app, "Mila");
    await share(app, "You");
    await becomes(rows(".share"), ["You", "Mila €8.50", "Boris", "Dan"], "hers alone");
    await next(app);
    const fixed = ["You 3 items · 21% €17.47", "Mila 4 items · 38% €32.32", "Boris 3 items · 26% €21.85", "Dan 3 items · 15% €12.51"];
    await becomes(rows(".review .row"), fixed, "what that makes of the shares");
    same([await line("Caesar").locator(".spark").count(), await step(app).locator(".handed .spark").count()], [0, 7], "the line a hand put right has no star any more");

    // Back leads through the people, as it always does: each with what they got ticked.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(step(app).locator(".step-head p"))(), await text(step(app).locator(".step-tools span").first())()],
      ["Which items did Dan have?", "Step 4 of 4", "3 of 8 selected"], "the last of them, with his three");
    same([await magic().count(), await step(app).locator(".pick .spark").count()], [0, 7], "nothing more to offer there, and the stars of what the app handed out");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Review the split", "and on to what it came to again");
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 4 people", "back on the expense");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 4, "saved");
    await clearNotes(page);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // The next receipt of the four is handed out as that one was put right. Nothing moves for whoever asked the phone for that:
    // it is handed out at once.
    await dinner("Mila", "Boris", "Dan");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await magic().click();
    await becomes(text(step(app).locator(".step-title")), "Review the split", "handed out again");
    await becomes(rows(".review .row"), fixed, "as it was put right the last time");
    same([await line("Caesar").locator(".avatar").count(), await line("Caesar").locator(".spark").count(), await step(app).locator(".handed .spark").count()], [1, 1, 8], "the salad is Mila's by the app's own doing now");
    same(page.errors, [], "errors");
  },

  "the app hands out what it knows of a receipt and the walk through the people goes on for the rest, and it offers nothing among people it knows too little of": async () => {
    const { page, app } = await alex();
    const clean = (texts) => texts.map((one) => one.replace(/\s+/g, " ").trim());
    const rows = (within) => () => step(app).locator(within).allInnerTexts().then(clean);
    const magic = () => step(app).locator(".magic");
    const pick = (name) => step(app).locator(".pick", { hasText: name });
    await split(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    // Two things the dinner before this one didn't have.
    for (const [name, price] of [["Bread", "2.5"], ["Olives", "3"]]) {
      await app.locator(".paper-add").click();
      await app.locator("#line-name").fill(name);
      await app.locator("#line-name").blur();
      await page.keyboard.type(price);
      await app.locator(".sheet").getByRole("button", { name: "Save" }).click();
      await becomes(() => app.locator(".flow .paper-line", { hasText: name }).count(), 1, `${name} is on the receipt`);
    }
    await next(app);
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Which items did you have?", "the first of them");
    // One evening with a fourth person says too little about the three of them: nothing is offered, the receipt is ticked as ever.
    await page.waitForTimeout(600);
    same([await magic().count(), await text(step(app).locator(".step-foot"))()], [0, "Skip this person Ask friends to tick their own"], "no offer among other people than before");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await person(app, "Dan");
    await next(app);
    // With all four of that evening most of the receipt is known: eight of its ten items.
    await becomes(text(magic()), "Split automatically Partly: 8 of 10 items", "that it would be a part of the receipt, and how much of it the app would hand out");
    // What a hand ticks first stays as it is, and counts as handed out.
    await pick("Bread").locator(".pick-main").click();
    await becomes(text(magic()), "Split automatically Partly: 9 of 10 items", "with the bread a hand has taken");
    // Something is left that the app doesn't know: the walk through the people goes on from this first step as ever, with the
    // app's ticks in it, and the step is one like any other again once they have landed.
    const here = async () => [await text(step(app).locator(".step-title"))(), await text(step(app).locator(".step-head p"))(), await text(step(app).locator(".step-tools span").first())()];
    const button = () => step(app).locator(".step-foot .button");
    await magic().click();
    await becomes(async () => [await magic().count(), await step(app).locator(".picks.magic-lands").count(), ...(await here())],
      [0, 0, "Which items did you have?", "Step 1 of 4", "5 of 10 selected"], "still the first of them, with what the app ticked for them and the bread");
    same([await step(app).locator(".pick .spark").count(), await pick("Bread").locator(".spark").count(), await pick("Olives").locator(".pick-main").getAttribute("aria-checked")], [8, 0, "false"],
      "the eight items the app handed out have its star, the bread a hand ticked has none, and the olives are nobody's");
    same([await text(button())(), await button().isDisabled()], ["Continue", false], "and it goes on as ever");
    // Everyone after them has what the app ticked for them, and whose the rest is is asked of the last, as ever.
    await next(app);
    await becomes(here, ["Which items did Mila have?", "Step 2 of 4", "3 of 10 selected"], "hers are ticked already");
    await next(app);
    await becomes(here, ["Which items did Boris have?", "Step 3 of 4", "3 of 10 selected"], "and his");
    await next(app);
    await becomes(here, ["Which items did Dan have?", "Step 4 of 4", "3 of 10 selected"], "and the last one's");
    same([await rows(".pick.orphan")(), await text(button())(), await button().isDisabled()], [["Olives €3"], "1 item still has no owner", true], "the walk doesn't go on while an item is nobody's");
    await pick("Olives").locator(".pick-main").click();
    await becomes(async () => [await text(button())(), await button().isDisabled()], ["Continue", false], "it has an owner now");
    await next(app);
    // What it came to shows the receipt itself, as wherever the app handed out some of it.
    await becomes(text(step(app).locator(".step-title")), "Review the split", "what it came to");
    same(await rows(".step-label, .handed-key")(), ["The whole receipt", "automatic"], "all of it is somebody's, and the star is explained");
    same([await step(app).locator(".pick.orphan").count(), await step(app).locator(".handed .paper-line").count(), await step(app).locator(".handed .spark").count(),
      await step(app).locator(".handed .paper-line", { hasText: "Bread" }).locator(".spark").count(), await step(app).locator(".handed .paper-line", { hasText: "Olives" }).locator(".spark").count()], [0, 11, 8, 0, 0],
      "every line of the receipt, the two a hand ticked without a star");
    same([await text(button())(), await button().isDisabled()], ["Confirm", false], "and it can be confirmed");
    same(page.errors, [], "errors");
  },

  "the rest of a receipt is left to the friends, who tick their own items on their own phones: it is saved to wait with nobody owing anybody, the bot asks each of them, what they tick is seen by all, and a hand can still share it out": async () => {
    const { page, app } = await alex();
    const foot = () => text(step(app).locator(".step-foot"))();
    const title = () => text(step(app).locator(".step-title"))();
    const card = () => app.locator(".layer.split").last();
    const says = async () => [await text(card().locator(".split-stand"))(), await text(card().locator(".notice.waits p"))(), await text(card().locator(".footer"))()];
    /** What can be done about the waiting apart from sending it, each where it belongs: under what it waits for, and at the heading of the receipt. */
    const ways = async () => [await card().locator(".notice.waits .waits-skip").allInnerTexts(), await text(card().locator(".section > header", { hasText: "Receipt" }))()];
    const row = () => app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).first();
    const before = await everyone(app)();
    await split(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    await becomes(title, "Which items did you have?", "the user's own come first, as ever");
    // Under the button of the step there is a quiet way out: the friends say what they had themselves.
    await becomes(foot, "Skip this person Ask friends to tick their own", "the way to leave the receipt to them");
    for (const at of [0, 1]) await step(app).locator(".picks .pick-main").nth(at).click();
    await becomes(foot, "Continue Ask friends to tick their own", "with the user's own ticked");
    await step(app).locator(".items-wait").click();
    // Who paid is still asked, and nothing else: there is nothing to look over yet.
    await payer(app, "You");
    await step(app).locator(".roster .row").first().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(text(app.locator(".way-line")), "They tick their own items: Mila and Boris", "what the expense says of it");
    await save(app);
    await card().waitFor();
    await becomes(says, ["Waiting for everyone’s ticks", "Still to tick their items: Mila and Boris. Until then nobody owes anything.", "Send to friends"],
      "the card of a split that waits: what for, and at its foot only the way to send it");
    // The two other things to do are about different matters, and stand where each belongs: not to wait is said under what it waits for, and
    // the user's own ticks are changed at the receipt they are in.
    same(await ways(), [["Don’t wait: tick for the others"], "Receipt Change my ticks"], "the way not to wait in the notice, the user's own ticks at the receipt");
    same(await card().locator(".footer .link").count(), 0, "no small links at the foot of the card");
    // Both of them have the app, and the bot asks each there: there is nobody to show a code on the screen to.
    same(await card().locator(".code-key").count(), 0, "no key for a code by the button that sends it");
    // The bot asks whoever is on Telegram, with a button that leads straight to the ticking.
    const asks = page.locator(".note-card", { hasText: "asks which items" });
    await becomes(text(asks), "Бот пишет: Boris 🍕 Alex asks which items of “Trattoria Gatto” were yours, €84.15 in total. Tick my items", "what Boris is asked");
    await asks.getByRole("button", { name: "Tick my items" }).click();
    const mark = app.locator(".layer.mark");
    await mark.locator(".picks").waitFor();
    same([await text(mark.locator(".step-title"))(), await text(mark.locator(".step-foot"))()], ["Which items did you have?", "Nothing here is mine"], "Boris is asked the same of himself alone");
    for (const at of [2, 3, 0]) await mark.locator(".picks .pick-main").nth(at).click();
    await becomes(text(mark.locator(".step-foot")), "Done, 3 ticked", "three of them are his");
    await mark.locator(".step-foot .button").click();
    await toasted(app, "Your items are ticked");
    await becomes(says, ["Waiting for everyone’s ticks", "Still to tick their items: Mila. Until then nobody owes anything.", "Send to friends"], "it waits for Mila alone now");
    same(await ways(), [["Don’t wait: tick for the others"], "Receipt Change my ticks"], "Boris has the same two ways as whoever made it");
    // Whoever made it hears of that, and sees it in the list and on the card.
    await becomes(text(page.locator(".note-card", { hasText: "ticked their items" })), "Бот пишет: Alex ✅ Boris ticked their items in “Trattoria Gatto”. Waiting for 1 more person. Open", "what Alex is told");
    await clearNotes(page);
    await as(page, app, "Alex");
    await becomes(text(row()), "🍕 Trattoria Gatto €84.15 waiting for ticks", "in the list it says that it waits");
    same(await everyone(app)(), before, "and nobody owes anybody anything for it");
    await row().click();
    await card().waitFor();
    await becomes(says, ["Waiting for everyone’s ticks", "Still to tick their items: Mila. Until then nobody owes anything.", "Send to friends"], "the same on the card of who made it");
    // Mila has no Telegram at hand: anyone in it can say the rest for her. The steps open where there is still something to say.
    await card().locator(".waits-skip").click();
    await becomes(async () => [await title(), await foot()], ["Which items did Mila have?", "Skip this person Ask Mila to tick their own"], "the steps, at the first one who is still to tick");
    const picks = step(app).locator(".picks .pick-main");
    for (let at = 4, all = await picks.count(); at < all; at += 1) await picks.nth(at).click();
    // The quiet link stays where it was, whatever is ticked: she may still be left to say it herself, and the button over it doesn't move.
    await becomes(foot, "Continue Ask Mila to tick their own", "with the rest of the receipt hers the walk goes on");
    await next(app);
    await becomes(title, "Which items did Boris have?", "what Boris ticked himself is next");
    same([await step(app).locator(".picks .pick.on").count(), await foot()], [3, "Continue Ask Mila to tick their own"], "his three, as he ticked them: he is not asked again");
    await next(app);
    await becomes(title, "Review the split", "and it is looked over like any other");
    await next(app);
    await payer(app, "You");
    await step(app).locator(".roster .row").first().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await save(app);
    await card().waitFor();
    await becomes(() => card().locator(".notice.waits").count(), 0, "it waits no more");
    // The user's own: half a pizza and a whole one, 4.50 + 11.50, and a tenth on top for the service.
    await becomes(text(card().locator(".split-stand")), "You lent €66.55", "and comes to what the ticks say");
    await becomes(text(page.locator(".note-card", { hasText: "shared out now" })), "Бот пишет: Boris ✏️ Alex changed “Trattoria Gatto”: it is shared out now. You owe €28.05. Open", "the others are told that it is shared out, and what it comes to for them");
    same(page.errors, [], "errors");
  },

  "a receipt that waits is shown to the people at the table as a code: while somebody asked has no app, the ways that need no Telegram stand in a line of their own under the button that sends it, the code is the very link that goes to a friend without Telegram, and sending it to a chat stays": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    const card = () => app.locator(".layer.split").last();
    const key = () => card().locator(".code-key");
    // A sample receipt left to Dan and Boris. Dan has no app: the bot can't ask him. Sitting at the same table, he can be shown the screen.
    await split(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    for (const name of ["Dan", "Boris"]) await person(app, name);
    await next(app);
    for (const at of [0, 1]) await step(app).locator(".picks .pick-main").nth(at).click();
    await step(app).locator(".items-wait").click();
    await payer(app, "You");
    await step(app).locator(".roster .row").first().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await save(app);
    await card().waitFor();
    await becomes(text(card().locator(".footer")), "Dan can’t see this yet Send in Telegram Without Telegram: Link QR code", "the card of one that waits for somebody without the app");
    same([await key().count(), await text(key())()], [1, "QR code"], "the way to the code, by its name");
    await still(key());
    // The code works outside Telegram, and doesn't stand by the button that sends the split there as if it were a second way of that: the
    // button is alone in its line and as wide as the card, and under it one line says what needs no Telegram, the link and the code.
    const web = card().locator(".waits-web");
    const [button, line, plain, square] = [await card().locator(".footer .button").boundingBox(), await web.boundingBox(), await web.locator(".link:not(.code-key)").boundingBox(), await key().boundingBox()];
    same([Math.round(button.x * 2 + button.width), line.y >= button.y + button.height, plain.y === square.y, plain.x + plain.width < square.x, Math.min(plain.height, square.height) >= 36],
      [390, true, true, true, true], "the button as wide as the card; under it the link and the code in one line, each tall enough for a finger");
    same(await web.evaluate((row) => { const box = row.getBoundingClientRect(); return [...row.children].map((one) => one.getBoundingClientRect()).every(({ left, right, height }) => left >= box.left && right <= box.right && height <= 36); }),
      true, "all of it in one line, within the card");
    same(await card().locator(".send-note .link").count(), 0, "the link is not said twice");
    // The link for a friend without Telegram goes as it always did.
    await web.locator(".link:not(.code-key)").click();
    await toasted(app, "Link copied. It opens in any browser.");
    const link = await copied();
    same(/^https:\/\/non-bank\.app\/s\/[\w-]{22}$/.test(link), true, "the link to the split's page in a browser");
    await key().click();
    const sheet = app.locator(".sheet");
    const drawn = sheet.locator(".code-plate > svg");
    await drawn.waitFor();
    same([await text(sheet.locator("h2"))(), await text(sheet.locator(".code-note"))(), await drawn.getAttribute("aria-label")],
      ["Show this code to friends", "They point a phone camera at it and tick their own items. No Telegram needed.", "QR code"], "the sheet says what to do with it");
    // The code is that very link, its squares a whole number of pixels each, with the empty margin a reader needs around it.
    const code = qrCode(link);
    same(await drawn.locator("path").getAttribute("d") === qrPath(code), true, "the squares are those of the link");
    await still(drawn);
    const { width, height } = await drawn.boundingBox();
    same([await drawn.getAttribute("viewBox"), width, height, width % (code.size + 8)], [`0 0 ${code.size + 8} ${code.size + 8}`, 287, 287, 0], "seven pixels a square, four empty squares around");
    same(await drawn.evaluate((svg) => [getComputedStyle(svg).fill, getComputedStyle(svg.parentElement).backgroundColor]), ["rgb(0, 0, 0)", "rgb(255, 255, 255)"], "black on white, whatever the shade");
    // Who it is shown to sits on it: Dan alone, Boris has the app.
    same(await sheet.locator(".code-cats .cat").count(), 1, "Dan's cat on the code");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    // A second look needs no asking, and the button over it still sends the split to a chat.
    await key().click();
    await drawn.waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Send in Telegram" }).click();
    const message = page.locator(".stage-chat");
    await becomes(text(message.locator("figure > span")), "Tick my items", "the message for a chat, with the button that leads to the ticking");
    same(page.errors, [], "errors");
  },

  "a friend asks what of a receipt was the user's own: the bot's button leads to the ticking, what nobody ticked waits for a hand, and the last ticks share the receipt out": async () => {
    const { page, app } = await alex();
    const card = () => app.locator(".layer.split").last();
    const mark = app.locator(".layer.mark");
    const says = async () => [await text(card().locator(".split-stand"))(), await text(card().locator(".notice.waits"))(), await text(card().locator(".footer"))()];
    const again = () => card().locator(".section > header .waits-again");
    const tick = (name) => mark.locator(".picks .pick", { hasText: name }).locator(".pick-main").click();
    const before = await everyone(app)();
    await page.locator(".stage-bar > button").click();
    await page.locator(".stage-help").getByRole("button", { name: "Друг просит отметить своё" }).click();
    const asks = page.locator(".note-card", { hasText: "asks which items" });
    await becomes(text(asks), "Бот пишет вам 🍣 Boris asks which items of “Sushi Neko” were yours, €55.60 in total. Tick my items", "what the bot asks");
    await becomes(text(app.locator(".home-page .row", { hasText: "Sushi Neko" }).first()), "🍣 Sushi Neko €55.60 waiting for ticks", "it is in the list, and says that it waits");
    same(await everyone(app)(), before, "nobody owes anybody for it yet");
    await asks.getByRole("button", { name: "Tick my items" }).click();
    await mark.locator(".picks").waitFor();
    same([await text(mark.locator(".step-title"))(), await text(mark.locator(".step-foot"))()], ["Which items did you have?", "Nothing here is mine"], "the receipt, and the user alone to tick");
    await tick("California roll");
    await tick("Miso soup");
    await becomes(text(mark.locator(".step-foot")), "Done, 2 ticked", "the roll, and the soup that the others had too");
    await mark.locator(".step-foot .button").click();
    // Everyone has ticked, and the mochi is nobody's: it waits for a hand, whoever's that is.
    await becomes(says, ["Waiting for everyone’s ticks", "Everyone has ticked, but 1 item is still nobody’s. Share it out to finish the split.", "Share out the rest"], "what is left over, and the way to finish");
    // Nobody is waited for: there is nothing to skip. The user's own ticks are changed at the receipt, as ever.
    same([await card().locator(".waits-skip").count(), await text(again())()], [0, "Change my ticks"], "no way not to wait, and the user's own ticks at the heading of the receipt");
    await becomes(text(page.locator(".note-card", { hasText: "still nobody’s" })),
      "Бот пишет: Boris 🧾 Everyone ticked their items in “Sushi Neko”, but 1 item is still nobody’s. Share it out, and the split is done. Finish the split", "who made it is told what is missing");
    same(await everyone(app)(), before, "and still nobody owes anybody");
    await clearNotes(page);
    // The mochi was the user's after all: their own ticks can be changed for as long as it waits.
    await again().click();
    await mark.locator(".picks").waitFor();
    await becomes(text(mark.locator(".step-foot")), "Done, 2 ticked", "what was ticked before is ticked");
    await tick("Mochi");
    await becomes(text(mark.locator(".step-foot")), "Done, 3 ticked", "and the mochi");
    await mark.locator(".step-foot .button").click();
    await toasted(app, "Everyone has ticked: the split is worked out");
    // The roll and the mochi, and a third of the soup: 8.90 + 5.40 + 3.60.
    await becomes(text(card().locator(".split-stand")), "You owe €17.90", "what it comes to for the user");
    same(await card().locator(".notice.waits").count(), 0, "nothing waits any more");
    await becomes(text(page.locator(".note-card", { hasText: "Everyone ticked" })), "Бот пишет: Boris 🍣 Everyone ticked their items in “Sushi Neko”, €55.60 in total. You get back €35.90. Open", "what Boris is told");
    same(page.errors, [], "errors");
  },

  "a tip or what paying cost is added to a receipt by hand, as a percent of it or as an amount, and follows the receipt": async () => {
    const { page, app } = await alex();
    await split(app);
    await turn(app, "Split by items in receipt");
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await becomes(text(app.locator(".paper-total")), "Total €84.15", "what was read");
    // Under the lines there are two ways to add one: a thing that was bought, and what no receipt prints.
    same(await text(app.locator(".paper-adds"))(), "Add a line % Tip or markup", "what can be added");
    const sheet = app.locator(".line-sheet");
    const kinds = () => sheet.locator(".line-kinds [role=radio]").evaluateAll((all) => all.map((one) => `${one.textContent}${one.getAttribute("aria-checked") === "true" ? "*" : ""}`).join(" "));
    const tools = () => sheet.locator(".keys-tools").evaluate((row) => [...row.children].map((child) => child.className.split(" ")[0]));
    const worth = text(sheet.locator(".line-worth"));
    const unit = (name) => sheet.locator(".line-unit").getByRole("radio", { name, exact: true }).click();

    await app.locator(".paper-extra").click();
    await sheet.locator(".keypad").waitFor();
    same(await kinds(), "Item Service Tip* Discount Markup", "it is a tip first");
    same(await sheet.locator("#line-name").getAttribute("placeholder"), "Tip", "called what it is unless it is given a name");
    same(await tools(), ["line-unit", "line-worth", "erase"], "over the keys: percent or amount, what it comes to, and the key that takes a digit back");
    // It is asked as an amount, like any price: a percent is what the user turns to, never what they are turned to.
    await becomes(typedIn(page, ".line-sheet"), "€0", "it is asked as an amount");
    same([await sheet.locator(".line-unit [role=radio]").evaluateAll((all) => all.map((one) => `${one.textContent}${one.getAttribute("aria-checked") === "true" ? "*" : ""}`).join(" ")), await worth()], ["€* %", "0% of €84.15"],
      "the amount comes first and is the one that is on, and next to it what part of the receipt that is");
    same(await sheet.locator(".keypad-done").evaluate((key) => key.classList.contains("ready")), false, "nothing to save yet");
    await unit("%");
    await becomes(typedIn(page, ".line-sheet"), "0%", "as a percent once that is asked for");
    same(await worth(), "€0 of €84.15", "of what the receipt comes to");
    await page.keyboard.type("10");
    await becomes(typedIn(page, ".line-sheet"), "10%", "ten percent");
    await becomes(worth, "€8.42 of €84.15", "and what that comes to");
    // The same said as an amount, and as a percent again: ten, not the 10.01 that is nearest to the cents.
    await unit("€");
    await becomes(typedIn(page, ".line-sheet"), "€8.42", "the same as an amount");
    same(await worth(), "10% of €84.15", "which says what percent it is");
    await page.keyboard.type("1");
    await becomes(typedIn(page, ".line-sheet"), "€8.42", "an amount has two places, as everywhere");
    await sheet.locator(".erase").click();
    await sheet.locator(".erase").click();
    await page.keyboard.type("5");
    await becomes(worth, "10.1% of €84.15", "another amount is another percent");
    await sheet.locator(".erase").click();
    await page.keyboard.type("42");
    await unit("%");
    await becomes(typedIn(page, ".line-sheet"), "10%", "as a percent again");
    await sheet.locator(".keypad-done").click();
    await becomes(text(app.locator(".paper-total")), "Total €92.57", "the tip is on the receipt");
    await becomes(text(app.locator(".paper-line.charge").last()), "Tip 10% €8.42", "with its percent; how it is shared is asked later, and nothing is said of it here");
    same(await app.locator(".receipt-mismatch").count(), 0, "what is added by hand is no mistake in the receipt");

    // With a tip there, what is added next is what paying cost: a percent of all of it, the tip too.
    await app.locator(".paper-extra").click();
    await sheet.locator(".keypad").waitFor();
    same(await kinds(), "Item Service Tip Discount Markup*", "a markup now");
    same(await sheet.locator("#line-name").getAttribute("placeholder"), "Markup: card fee, bank rate", "what a markup is for");
    await becomes(typedIn(page, ".line-sheet"), "€0", "an amount again: the percent of the tip is not carried over");
    // Another kind of line doesn't make it a percent either, while nothing is typed.
    await sheet.locator(".line-kinds").getByRole("radio", { name: "Tip" }).click();
    await sheet.locator(".line-kinds").getByRole("radio", { name: "Markup" }).click();
    same([await typedIn(page, ".line-sheet")(), await kinds()], ["€0", "Item Service Tip Discount Markup*"], "what the line is changes nothing about how its price is given");
    await unit("%");
    await page.keyboard.type("2");
    await becomes(worth, "€1.85 of €92.57", "two percent of the receipt with its tip");
    // What a thing is decides what its percent is of: a discount is taken off what was bought, before anything is added.
    await sheet.locator(".line-kinds").getByRole("radio", { name: "Discount" }).click();
    await becomes(worth, "€1.53 of €76.50", "as a discount it is two percent of the items");
    // A thing that was bought is no percent of anything: it keeps what it came to.
    await sheet.locator(".line-kinds").getByRole("radio", { name: "Item" }).click();
    await becomes(typedIn(page, ".line-sheet"), "€1.53", "as an item it is an amount");
    same(await tools(), ["erase"], "and there is no percent to choose");
    await sheet.locator(".line-kinds").getByRole("radio", { name: "Markup" }).click();
    same(await tools(), ["line-unit", "line-worth", "erase"], "a markup can be one again");
    await unit("%");
    await sheet.locator(".erase").click();
    await sheet.locator(".erase").click();
    await sheet.locator(".erase").click();
    await sheet.locator(".erase").click();
    await page.keyboard.type("2");
    await becomes(worth, "€1.85 of €92.57", "two percent again");
    await sheet.locator("#line-name").fill("Card fee");
    await sheet.locator("#line-name").blur();
    await sheet.locator(".keypad-done").click();
    await becomes(text(app.locator(".paper-total")), "Total €94.42", "both are on the receipt");
    await becomes(text(app.locator(".paper-line.charge").last()), "Card fee 2% €1.85", "the fee under its name");

    // A line goes: what was given as a percent follows the receipt. The service the receipt printed was an amount, and stays one.
    await app.locator(".paper-line", { hasText: "Lemonade" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €89.37", "less was bought, and the tip and the fee are less");
    same(await app.locator(".paper-line.charge").evaluateAll((all) => all.map((one) => one.querySelector(".money").textContent)), ["€7.65", "€7.97", "€1.75"], "each of them");

    // Handed out: both follow the items, like the service the receipt printed.
    await next(app);
    await person(app, "Boris");
    await next(app);
    await step(app).locator(".step-tools .link").click();
    const extras = step(app).locator(".extra");
    same([await text(extras.nth(0))(), await text(extras.nth(1))(), await text(extras.nth(2))(), await extras.count()],
      ["% Service 10% In proportion to items €7.65", "% Tip 10% In proportion to items €7.97", "% Card fee 2% In proportion to items €1.75", 3], "what follows the items, under them");
    await next(app);
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await next(app);
    await becomes(text(app.locator(".review .row").last()), "Boris 1 item · 6.3% €5.59", "Boris's share");
    await app.locator(".review .row").last().click();
    await becomes(text(app.locator(".breakdown")), "Margherita shared by 2 €4.50 Service 10% €0.48 Tip 10% €0.50 Card fee 2% €0.11 Total €5.59", "with his part of the tip and of the fee");
    await page.keyboard.press("Escape");
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".compose-bottom .button")), "Split €89.37", "the amount is the receipt's");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "saved");

    // Kept as it was given: on the card the percent stands by the name, and to change it is to change the percent.
    await becomes(async () => (await text(app.locator(".split-part").last())()).includes("Service 10% €7.17 Tip 10% €7.47 Card fee 2% €1.64"), true, "the user's part of each on the card");
    await clearNotes(page);
    await app.getByRole("button", { name: "Edit", exact: true }).click();
    await app.locator(".compose-receipt").click();
    await becomes(text(app.locator(".paper-line.charge", { hasText: "Tip" })), "Tip 10% €7.97", "the tip is still ten percent");
    await app.locator(".paper-line.charge", { hasText: "Tip" }).click();
    await sheet.locator(".keypad").waitFor();
    await becomes(typedIn(page, ".line-sheet"), "10%", "it opens as the percent it is");
    same(await kinds(), "Item Service Tip* Discount Markup", "a tip");
    await sheet.locator(".erase").click();
    await page.keyboard.type("5");
    await becomes(worth, "€11.95 of €79.65", "fifteen percent");
    await sheet.locator(".keypad-done").click();
    // 72.00 of items, 7.65 of service, 11.95 of tip, and two percent of those 91.60 for the card.
    await becomes(text(app.locator(".paper-total")), "Total €93.43", "the fee follows the larger tip");
    same(page.errors, [], "errors");
  },

  "a receipt can be corrected, and a line without an owner asks for one": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 4 people", "how it is shared now");
    await app.locator(".compose-receipt").click();
    await app.locator(".paper-add").click();
    await app.locator("#line-name").fill("Espresso");
    await app.locator("#line-name").blur();
    await page.keyboard.type("2.5");
    await app.locator(".sheet").getByRole("button", { name: "Save" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €86.65", "the receipt with one more line");
    await next(app);
    await becomes(text(app.locator(".way-line")), "1 item has no owner yet", "what keeps it from being saved");
    await save(app);
    // The last person of the walk: whoever is still without an owner can be taken here.
    await becomes(text(step(app).locator(".step-head p")), "Step 4 of 4", "where saving leads");
    await step(app).locator(".pick.orphan .pick-main").click();
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Review the split", "the shares once more");
    await next(app);
    await payer(app, "You");
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 4 people", "nothing is missing");
    await save(app);
    await becomes(text(app.locator(".split .card-amount").last()), "€86.65", "saved with the new total");
    same(page.errors, [], "errors");
  },

  "paying for someone is a split of two, and one's own expense can become it": async () => {
    const { page, app } = await alex();
    await add(app);
    same(await app.locator(".flow").count(), 0, "a new expense is one's own: nothing is asked");
    await page.keyboard.type("30");
    await title(app, "Ticket for Mila");
    await way(app, "Pay for someone");
    await person(app, "You");
    await becomes(text(step(app).locator(".step-title")), "Who is it for", "the second question");
    same(await step(app).locator(".roster .row", { hasText: "You" }).count(), 0, "not for oneself");
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "You paid for Mila", "who owes it");
    await save(app);
    await becomes(debtsOf(app), ["Mila You €30"], "Mila owes all of it");
    // Its card has nothing to divide, so there are no blocks of shares on it: the two of them, who paid on the left, and the words for it between them.
    const card = app.locator(".layer.split").last();
    const scene = card.locator(".handover.told");
    same([await card.locator(".podium").count(), await card.locator(".split-stand").count(), await card.locator(".split-mode").count(), await card.locator(".split-part-head").count()], [0, 0, 0, 0],
      "no blocks, and nothing that would say the same amount again");
    same([await scene.getAttribute("aria-label"), await scene.locator(".handover-cat b").allInnerTexts(), await text(scene.locator(".handover-word"))(), await scene.locator(".way-step").count()],
      ["You paid for Mila", ["You", "Mila"], "paid for", 3], "who paid, the words for it, and for whom");
    same(await scene.evaluate((box) => {
      const [from, word, to] = [".handover-cat.from", ".handover-word", ".handover-cat.to"].map((part) => box.querySelector(part).getBoundingClientRect());
      const [named, steps] = [box.querySelector(".handover-cat.from b").getBoundingClientRect(), box.querySelector(".handover-way").getBoundingClientRect()];
      // Read from left to right as one line, with the steps under the words and between the cats.
      return [from.right <= word.left, word.right <= to.left, Math.abs((word.top + word.bottom) / 2 - (named.top + named.bottom) / 2) <= 2, steps.left >= from.right - 12 && steps.right <= to.left + 12 && steps.top >= word.bottom];
    }), [true, true, true, true], "the three stand in one line, and the steps lead from the one to the other");
    // What it comes to is one line under them, with the name in it, and it leads to that friend.
    same([await card.locator(".split-part-upshot").allInnerTexts(), await card.locator(".split-part-upshot.plus").count()], [["Mila owes you €30"], 1], "one debt, said in full, in the colour of money that comes");
    await card.locator(".split-part-upshot").click();
    await becomes(text(app.locator(".friend-head")), "Mila owes you €105.77", "it opens the page of the friend it is with, where this is part of what she owes");
    await page.keyboard.press("Escape");
    await app.locator(".hero.friend").waitFor({ state: "detached" });
    // The other way round it is the user who owes, and the line says so.
    await page.keyboard.press("Escape");
    await app.locator(".layer.split").waitFor({ state: "detached" });
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("12.5");
    await way(app, "Pay for someone");
    await person(app, "Mila");
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "Mila paid for you", "who owes it now");
    await save(app);
    await becomes(debtsOf(app), ["You Mila €12.50"], "the user owes all of it");
    const other = app.locator(".layer.split").last();
    same([await other.locator(".handover.told").getAttribute("aria-label"), await other.locator(".handover-cat b").allInnerTexts(), await other.locator(".split-part-upshot").allInnerTexts(), await other.locator(".split-part-upshot.minus").count(), await other.locator(".podium").count()],
      ["Mila paid for You", ["Mila", "You"], ["You owe Mila €12.50"], 1, 0], "who paid stands on the left again, and the debt is the user's");
    same(page.errors, [], "errors");
  },

  "people shared with lately are one tap in the step that asks who is in it, and the way back leads through the steps": async () => {
    const { page, app } = await alex();
    await split(app);
    await way(app, "Split evenly");
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it");
    // The companies of the last weeks stand over the list, after the groups the user named: a tap ticks all of one.
    await step(app).locator(".recent-group", { hasText: "Mila and Dan" }).click();
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila", "Dan"], "the people of that company are ticked");
    same(await step(app).locator(".recent-group.on").allInnerTexts(), ["Mila and Dan"], "and it is the one marked");
    // The company that is a group of the user's is said once, by the name they gave it.
    same([await step(app).locator(".recent-group.named").allInnerTexts(), await step(app).locator(".recent-group", { hasText: "Mila and Boris" }).count()], [["Weekend crew"], 0], "a group is not said twice");
    await step(app).locator(".recent-group.named").click();
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila", "Boris"], "a tap on the group ticks all of it, and nobody else");
    same(await step(app).locator(".recent-group.on").allInnerTexts(), ["Weekend crew"], "and it is the one marked now");
    await becomes(() => app.locator(".compose .scenes-slide.on .bench-seat").count(), 3, "their cats are on the plank of the expense already");
    // One of them less, and it is an expense of that group still. Taken out of the group, whoever is ticked stays so.
    await person(app, "Boris");
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila"], "without him");
    same(await step(app).locator(".recent-group.on").allInnerTexts(), ["Weekend crew"], "it is of the group still");
    await step(app).locator(".recent-group.named").click();
    await becomes(() => step(app).locator(".recent-group.on").count(), 0, "and then it isn't");
    same(await step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila"], "with the same people in it");
    // A step slides as a movement of the browser's own, not written by a script frame after frame: it goes on evenly while the page draws the step that comes.
    await page.evaluate(() => {
      const { animate } = Element.prototype;
      window.slid = new Set();
      Element.prototype.animate = function (frames, how) {
        if (this.matches(".flow > .layer") && frames[0]?.transform) window.slid.add(this);
        return animate.call(this, frames, how);
      };
    });
    /** The browser is given both steps to slide. On a slow machine that is a moment after the key. */
    const slid = async (what) => {
      await becomes(() => page.evaluate(() => window.slid.size), 2, what);
      await page.evaluate(() => window.slid.clear());
    };
    const written = await rewritten(page, ".flow", () => next(app));
    await slid("the step that leaves and the one that comes are both slid by the browser");
    await becomes(text(step(app).locator(".step-title")), "Who paid", "on to who paid");
    same(await written() < 12, true, "and no script moved them meanwhile");
    // Turned back from before it has moved at all, a step has nowhere to slide from.
    await arrived(app, ".flow > .layer:not([inert])");
    await page.keyboard.press("Escape");
    await slid("the same on the way back");
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "one step back");
    same(await step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila"], "as it was left");
    await next(app);
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "Mila paid, split evenly between 2 people", "as chosen on the way");
    await page.keyboard.type("30");
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "a tap on the sentence opens what it is about");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".flow").count(), 0, "leaving the questions changes nothing");
    same(await text(app.locator(".way-line"))(), "Mila paid, split evenly between 2 people", "as it was");
    await save(app);
    await becomes(debtsOf(app), ["You Mila €15"], "saved");
    same(page.errors, [], "errors");
  },

  "a split becomes one's own expense only after asking": async () => {
    const { page, app } = await alex();
    const before = await debt(app, "Mila")();
    await (await far(app.locator(".home-page"), "Concert tickets")).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 3 people", "the split as it is");
    same(await middle(app)(), "Split evenly", "it opens on its way");
    // The user's own expense is a turn away, and the split is still there to turn back to.
    await turn(app, "Your own expense");
    await becomes(() => app.locator(".compose .scenes-slide.on .bench-seat").count(), 1, "nobody else is in it now");
    await turn(app, "Split evenly");
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 3 people", "turned back, the split is as it was");
    await turn(app, "Your own expense");
    await save(app);
    await app.getByRole("button", { name: "Keep editing" }).click();
    same(await app.locator(".compose").count(), 1, "nothing happened yet");
    await save(app);
    await app.getByRole("button", { name: "Make it mine" }).click();
    // In the list it is the user's own now, to be swiped away like any other, and no split of that name is left.
    await becomes(text(app.locator(".feed .swipe .row", { hasText: "Concert tickets" })), "🍿 Concert tickets €96", "among the user's own expenses");
    // The row of the split is on its way out of the list when the expense comes into it.
    await becomes(() => app.locator(".feed .row", { hasText: "Concert tickets" }).count(), 1, "no longer a split");
    same(await debt(app, "Mila")() === before, false, "and the debts are without it");
    same(page.errors, [], "errors");
  },

  "the name of a way leads where the plate under the amount does, and its scene": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("60");
    const [name, words] = [app.locator(".compose .way-name"), app.locator(".compose button.way-line")];
    /** What has opened: a step under the plank or over the whole screen, or the sheet a receipt is read on. */
    const opened = async () => {
      if (await app.locator(".scan-sheet").count()) return "a receipt is asked for";
      return `${await text(step(app).locator(".step-title"))()}${(await low(app)) ? ", under the plank" : ""}`;
    };
    const back = async () => {
      await page.keyboard.press("Escape");
      for (const what of [".flow", ".sheet"]) await app.locator(what).waitFor({ state: "detached" });
    };
    for (const [way, leads] of [
      ["Your own expense", "Who to split with, under the plank"], ["Split evenly", "Who to split with, under the plank"], ["Split by items in receipt", "a receipt is asked for"],
      ["Split unevenly", "Who to split with, under the plank"], ["Pay for someone", "Who pays, under the plank"],
    ]) {
      await turn(app, way);
      const own = way === "Your own expense";
      for (const [what, tapped] of [["its name", name], ...(own ? [] : [["its plate", words]]), ["its scene", who(app)]]) {
        await tapped.click();
        await app.locator(".flow, .scan-sheet").first().waitFor();
        same(await opened(), leads, `${way}: a tap on ${what}`);
        await back();
      }
      // What an expense of one's own has under its amount are words, and no key.
      if (own) {
        const said = await app.locator(".compose .way-line").boundingBox();
        await page.mouse.click(said.x + said.width / 2, said.y + said.height / 2);
        await page.waitForTimeout(400);
        same([await words.count(), await app.locator(".flow, .sheet").count()], [0, 0], "a tap on the words leads nowhere");
      } else await still(words);
      // No key is wider than what is said on it: beside them the ways are swiped, and a tap is no choice.
      const keys = await app.locator(".compose .way-name, .compose button.way-line").evaluateAll((all) => all.map((key) => {
        const said = document.createRange();
        said.selectNodeContents(key);
        const [box, text] = [key.getBoundingClientRect(), said.getBoundingClientRect()];
        return { close: box.width - text.width <= 20, within: box.left >= 16 && box.right <= innerWidth - 16 };
      }));
      same(keys, Array(own ? 1 : 2).fill({ close: true, within: true }), `${way}: its keys`);
    }
    // With the categories open it is one more place that puts them away.
    await app.locator(".compose-kind").click();
    await becomes(() => app.locator(".compose.kinds").count(), 1, "the categories are open");
    await name.click();
    await becomes(async () => [await app.locator(".compose.kinds").count(), await app.locator(".flow").count()], [0, 0], "a tap on the name puts them away, and that is all");
    // Money that came in isn't shared: there is nothing its name could lead to.
    await turn(app, "Income");
    same(await name.evaluate((name) => name.closest("button").getAttribute("aria-disabled")), "true", "the name of income is not to be tapped");
    const box = await name.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(400);
    same(await app.locator(".flow, .sheet").count(), 0, "a tap on it does nothing");
    same(page.errors, [], "errors");
  },

  "a world with a great deal in it is whole on a phone of any size: twenty friends, a dozen currencies, a dinner for fifteen": async () => {
    await Promise.all([[320, 568], [393, 852]].map(async ([width, height]) => {
      const page = await open(`${url}?data=crowd`, { where: { locale: "en-US", timezoneId: "UTC", viewport: { width, height } } });
      const app = page.locator(".app");
      const at = `at ${width}`;
      await app.locator(".home-page .row").nth(4).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(900);
      // No words go past the edge of the screen, but in a row that scrolls sideways, and nobody on a plank stands past its ends.
      const out = () => page.evaluate(() => {
        const edge = document.querySelector(".app").getBoundingClientRect();
        const past = (one) => { const box = one.getBoundingClientRect(); return box.width > 0 && (box.left < edge.left - 0.5 || box.right > edge.right + 0.5); };
        const said = (one) => [...one.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() !== "");
        const cut = (one, page) => { for (let at = one.parentElement; at && at !== page; at = at.parentElement) if (getComputedStyle(at).overflowX !== "visible") return true; return false; };
        const words = [...document.querySelectorAll(".app .scroll")].filter((page) => !page.closest("[inert]")).flatMap((page) => [...page.querySelectorAll("*")].filter((one) => said(one) && past(one) && !cut(one, page)));
        const cats = [...document.querySelectorAll(".scenes-slide.on :is(.bench-seat, .bench-more, .bench-thing)")].filter(past);
        return [...words, ...cats].map((one) => `${one.className}: ${one.textContent}`);
      });
      same([await app.locator(".note-card").count(), await out()], [0, []], `${at}: the first screen, with no messages left to come`);
      const back = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(500); };

      await app.locator(".home-page .section .link").first().click();
      await app.locator(".friends-page .row").nth(12).waitFor();
      await page.waitForTimeout(400);
      same(await out(), [], `${at}: everyone`);
      await back();

      // The list draws what is seen of it: down to where that evening is.
      const dinner = app.locator(".home-page .row", { hasText: "New Year’s dinner" }).first();
      for (let top = 900; (await dinner.count()) === 0 && top < 4000; top += 400) { await scrollHome(page, top); await page.waitForTimeout(150); }
      await dinner.click();
      await app.locator(".podium").waitFor();
      await page.waitForTimeout(500);
      same([await out(), await text(app.locator(".send-note > span"))()], [[], "12 people can’t see this yet"], `${at}: the dinner, and not twelve names in a row`);
      await app.getByRole("button", { name: "Edit", exact: true }).click();
      await app.locator(".compose .scenes-slide.on .bench-more").waitFor();
      await page.waitForTimeout(700);
      const [cats, more] = [await app.locator(".compose .scenes-slide.on .bench-seat").count(), await text(app.locator(".compose .scenes-slide.on .bench-more"))()];
      same([cats + Number(more), await out()], [15, []], `${at}: fifteen on the plank, ${cats} of them drawn`);
      await app.locator(".compose .way-line").click();
      await app.locator(".flow .step-title").waitFor();
      await page.waitForTimeout(500);
      same(await out(), [], `${at}: what each of them pays`);
      same(page.errors, [], `${at}: errors`);
      await page.close();
    }));
  },

  "one way is what the expense is, and its dot says so; any other asks for its steps first, and only they move the mark": async () => {
    const { page, app } = await alex();
    /** What the plate under the amount is, whether it has its tick, and what it says; nothing, where there is none. */
    const stands = async () => {
      const plate = app.locator(".compose .way-line");
      return (await plate.count()) === 0 ? [] : [(await plate.getAttribute("class")).split(" ")[1], await plate.locator(".way-tick").count(), await text(plate)()];
    };
    const thing = () => app.locator(".compose .scenes-slide.on .bench-thing :is(.quarters, .balance, .tossed, .scene-paper)").evaluateAll((all) => all.map((one) => one.getAttribute("class")));
    const ready = () => app.locator(".compose .keypad-done.ready").count();
    /** The dots with a mark: the way in the middle, and the one the expense is. */
    const dots = () => app.locator(".compose .scenes-dots button").evaluateAll((all) => all.flatMap((dot) => {
      const marks = [dot.classList.contains("on") ? "in the middle" : "", dot.getAttribute("aria-current") === "true" ? "is this" : ""].filter(Boolean);
      return marks.length ? [`${dot.getAttribute("aria-label")}: ${marks.join(", ")}`] : [];
    }));
    /** The colours of the dots: how many there are, and how many dots have the commonest of them, which is that of a dot with no mark. */
    const colours = () => app.locator(".compose .scenes-dots button").evaluateAll((all) => {
      const of = all.map((dot) => getComputedStyle(dot).backgroundColor);
      return [new Set(of).size, Math.max(...of.map((one) => of.filter((other) => other === one).length))];
    });
    await add(app);
    await page.keyboard.type("60");
    await becomes(stands, ["plain", 0, "Track your expense or swipe to split"], "an expense of one's own has nothing to set");
    // The amount stays where it is, whatever stands under it, or nothing does.
    const place = () => app.locator(".compose .typed").evaluate((sum) => Math.round(sum.getBoundingClientRect().top));
    const stood = await place();
    await turn(app, "Split evenly");
    await becomes(stands, ["call", 0, "Choose who is in it"], "nobody is in it yet: a button for that");
    same([await ready(), await dots()], [0, ["Split evenly: in the middle"]], "it can't be saved, and nothing has been told about it yet");
    // Once a way to share it was in the middle there is no more to be said under one's own, nor under what came in.
    for (const alone of ["Your own expense", "Income"]) {
      await turn(app, alone);
      await becomes(stands, [], `${alone}: nothing under the amount`);
      same([await place(), await ready()], [stood, 1], `${alone}: the amount is where it was, and it can be saved`);
    }
    await way(app, "Split evenly");
    await person(app, "Mila");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(stands, ["set", 1, "You paid, split evenly between 3 people"], "set, with a tick");
    same([await thing(), await ready(), await dots()], [["quarters"], 1, ["Split evenly: in the middle, is this"]], "a coin in equal pieces next to the cats, and it can be saved");
    // The same people in another way: what is still to be said there, and the picture of that way in place of the last one.
    for (const [way, asks, picture] of [["Split by items in receipt", "Scan a receipt to assign items", "scene-paper"], ["Split unevenly", "Set each person’s share", "balance"]]) {
      await turn(app, way);
      await becomes(stands, ["call", 0, asks], `${way}: what it asks for`);
      await becomes(thing, [picture], `${way}: its picture stays when the cats are there`);
      same([await ready(), await dots()], [0, ["Split evenly: is this", `${way}: in the middle`]], `${way}: not to be saved yet, and the dots know which way it is`);
      await becomes(colours, [3, 4], `${way}: both can be told from the others, and from each other`);
    }
    // Its steps gone through, it is that way, and no longer the other: that one has its people still, and only has to be confirmed.
    await app.locator(".compose .way-line").click();
    await page.keyboard.type("30");
    for (const [name, sum] of [["Mila", "20"], ["Boris", "10"]]) {
      await share(app, name);
      await page.keyboard.type(sum);
    }
    await page.keyboard.press("Enter");
    // Who paid was said the first time. It is asked again all the same: the steps don't end sooner here than there.
    await payer(app, "You");
    await person(app, "Mila");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(stands, ["set", 1, "Mila paid, split by amount between 3 people"], "by amounts now, and as it was said last");
    same([await ready(), await dots()], [1, ["Split unevenly: in the middle, is this"]], "and the mark went over to it");
    await turn(app, "Split evenly");
    await becomes(stands, ["call", 0, "Confirm who is in it"], "set up before, and not what the expense is");
    same([await ready(), await dots(), await place()], [0, ["Split evenly: in the middle", "Split unevenly: is this"], stood], "one mark at a time");
    // Turning to one's own moves no mark before it is saved.
    await turn(app, "Your own expense");
    await becomes(stands, [], "nothing under it");
    same(await dots(), ["Your own expense: in the middle", "Split unevenly: is this"], "it is still shared by amounts");
    await turn(app, "Split evenly");
    // The key that saves leads to what is still to be confirmed: the same steps as the first time, with what is known filled in.
    await save(app);
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "the question of this way");
    await becomes(text(step(app).locator(".step-foot .button")), "Continue · 3 selected", "the same three");
    await next(app);
    // This way was told that it was the user, and since then the other one that it was Mila: who paid is the same whatever the way.
    await payer(app, "Mila");
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(stands, ["set", 1, "You paid, split evenly between 3 people"], "evenly again");
    same(await dots(), ["Split evenly: in the middle, is this"], "and marked as that");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").getByRole("button", { name: "Leave", exact: true }).click();
    await app.locator(".compose").waitFor({ state: "detached" });
    // One that was saved is what it was saved as. The button that saves it says what it becomes, and waits, pale, for what is to be confirmed.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    const button = async () => [await text(app.locator(".compose-bottom .button"))(), await app.locator(".compose-bottom .button.main").count()];
    await becomes(stands, ["set", 1, "You paid, split by items between 4 people"], "as it was saved");
    same([await thing(), await button(), await dots()], [["scene-paper"], ["Save", 1], ["Split by items in receipt: in the middle, is this"]], "with its receipt, and nothing to change");
    await turn(app, "Split evenly");
    await becomes(stands, ["call", 0, "Confirm who is in it"], "the same people, to be confirmed");
    await becomes(button, ["Save as split evenly", 0], "and the button waits");
    await turn(app, "Your own expense");
    await becomes(stands, [], "the user's own has nothing to confirm");
    await becomes(button, ["Save as my own expense", 1], "saved as that");
    await turn(app, "Split unevenly");
    await becomes(stands, ["call", 0, "Set each person’s share"], "a way that asks for more says that");
    await becomes(button, ["Save as split unevenly", 0], "and the button waits");
    await turn(app, "Split by items in receipt");
    await becomes(stands, ["set", 1, "You paid, split by items between 4 people"], "turned back, nothing has changed");
    await becomes(button, ["Save", 1], "and it can be saved as it is");
    // Confirmed, it is shared evenly, and by items is what would have to be confirmed.
    await turn(app, "Split evenly");
    await app.locator(".compose .way-line").click();
    await next(app);
    await payer(app, "You");
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(stands, ["set", 1, "You paid, split evenly between 4 people"], "evenly");
    await becomes(button, ["Save as split evenly", 1], "ready to be saved as that");
    await turn(app, "Split by items in receipt");
    await becomes(stands, ["call", 0, "Confirm who had what"], "who had what is known still");
    await becomes(button, ["Save as split by items", 0], "what it was saved as, and is no more: it says what it would be again");
    await app.locator(".compose .way-line").click();
    await becomes(text(step(app).locator(".step-title")), "Review the split", "all of it in one look");
    await next(app);
    await payer(app, "You");
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(stands, ["set", 1, "You paid, split by items between 4 people"], "by items, as it was");
    same([await button(), await dots()], [["Save", 1], ["Split by items in receipt: in the middle, is this"]], "nothing to change after all");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").getByRole("button", { name: "Leave", exact: true }).click();
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".podium").waitFor({ state: "detached" });
    // The user's own that was saved, and what came in, are marked as well.
    for (const [row, is] of [["Coffee and a croissant", "Your own expense"], ["Salary", "Income"]]) {
      const saved = await far(app.locator(".home-page"), row);
      await saved.click();
      await app.getByRole("button", { name: "Edit" }).click();
      await becomes(dots, [`${is}: in the middle, is this`], `${row}: what it was saved as`);
      await turn(app, "Split evenly");
      same([await dots(), await ready()], [[`${is}: is this`, "Split evenly: in the middle"], 0], `${row}: that is what it is until somebody is in it`);
      await page.keyboard.press("Escape");
      await app.locator(".compose").waitFor({ state: "detached" });
      await app.getByRole("button", { name: "Back", exact: true }).last().click();
      await app.locator(".expense").waitFor({ state: "detached" });
    }
    same(page.errors, [], "errors");
  },

  "an expense of one's own that was shared since it was opened says what it goes back to, and not just that it is saved": async () => {
    const { page, app } = await alex();
    const button = async () => [await text(app.locator(".compose-bottom .button"))(), await app.locator(".compose-bottom .button.main").count()];
    const row = app.locator(".feed .swipe .row", { hasText: "Maxi" });
    const own = "🛒 Maxi 6 items €18.70";
    same(await text(row)(), own, "one's own, with its receipt");
    /** By its items with Mila, half of everything each, through all of its steps. */
    const shared = async () => {
      await app.locator(".compose .way-line").click();
      await person(app, "Mila");
      await next(app);
      for (const who of ["you", "Mila"]) {
        await becomes(text(step(app).locator(".step-title")), `Which items did ${who} have?`, "one after the other");
        await step(app).getByRole("button", { name: "Select all" }).click();
        await next(app);
      }
      await becomes(text(step(app).locator(".step-title")), "Review the split", "all of it");
      await next(app);
      await payer(app, "You");
      await person(app, "You");
      await app.locator(".flow").waitFor({ state: "detached" });
      await becomes(button, ["Save as split by items", 1], "it is a split now, and saved as one");
    };
    const left = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".sheet").getByRole("button", { name: "Leave", exact: true }).click();
      await app.locator(".compose").waitFor({ state: "detached" });
    };
    // Opened to be changed.
    await row.click();
    await edit(app);
    await becomes(button, ["Save", 1], "nothing has changed: it is saved as it is");
    await turn(app, "Split by items in receipt");
    await becomes(button, ["Save as split by items", 0], "another way, and not told yet who is in it");
    await shared();
    await turn(app, "Your own expense");
    await becomes(button, ["Save as my own expense", 1], "turned back it was just “Save”, and one couldn’t tell which of the two that saves");
    await turn(app, "Income");
    await becomes(button, ["Save as income", 1], "the same at any other way");
    await turn(app, "Split by items in receipt");
    await becomes(button, ["Save as split by items", 1], "and the split is as it was left");
    await left();
    // Opened from its card to be shared.
    await app.getByRole("button", { name: "Split it with friends" }).click();
    await becomes(button, ["Save as split by items", 0], "by its items, once it is told who is in it");
    await turn(app, "Your own expense");
    await becomes(button, ["Save", 1], "one's own still: nothing has been shared");
    await turn(app, "Split by items in receipt");
    await shared();
    await turn(app, "Your own expense");
    await becomes(button, ["Save as my own expense", 1], "what it goes back to");
    // Saved like that it is what it was.
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".expense").waitFor({ state: "detached" });
    same([await text(row)(), await app.locator(".feed .row", { hasText: "Maxi" }).count()], [own, 1], "one's own, and no split of it");
    // Without a receipt the key that saves is a tick. What it does is what it is called.
    const key = () => app.locator(".compose .keypad-done").getAttribute("aria-label");
    await (await far(app.locator(".home-page"), "Coffee and a croissant")).click();
    await edit(app);
    await becomes(key, "Save", "as it is");
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await payer(app, "You");
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(key, "Save as split evenly", "a split now");
    await turn(app, "Your own expense");
    await becomes(key, "Save as my own expense", "and back");
    same(page.errors, [], "errors");
  },

  "who paid is the same whatever the way: a receipt that was shared before has whoever was said to have paid since": async () => {
    const { page, app } = await alex();
    const plate = text(app.locator(".compose .way-line"));
    /** What the plate leads to, up to who paid: what comes first there is known already, and only has to be agreed to. */
    const through = async (first) => {
      await app.locator(".compose .way-line").click();
      await becomes(text(step(app).locator(".step-title")), first, "the steps of this way");
      await next(app);
    };
    // Saved by items, and the user paid. Now it is shared evenly, and it turns out that Mila and Dan did.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await becomes(plate, "You paid, split by items between 4 people", "as it was saved");
    await turn(app, "Split evenly");
    await through("Who to split with");
    await payer(app, "You");
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    for (const name of ["You", "Mila", "Dan"]) await person(app, name);
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "How much did each pay?", "two of them");
    await next(app);
    await becomes(plate, "2 people paid, split evenly between 4 people", "evenly, and who paid is new");
    // Back by items: who had what is as it was left. Who paid is not what this way was told once, but what was said last.
    await turn(app, "Split by items in receipt");
    await becomes(plate, "Confirm who had what", "to be confirmed");
    await through("Review the split");
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(step(app).locator(".shares-list"))()], ["How much did each pay?", "Mila €42.08 Dan €42.07"], "the two who paid, nobody is asked anew");
    // A step back a tap chooses who paid. In such a list nobody is ticked where several did; they are in the list for several.
    const ticked = async () => [await text(step(app).locator(".step-title"))(), await step(app).locator(".roster .row.on .row-title").allInnerTexts()];
    await page.keyboard.press("Escape");
    await becomes(ticked, ["Who paid", []], "none of the two is ticked where one is chosen");
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    await becomes(ticked, ["Who paid upfront", ["Mila", "Dan"]], "both are, where several are");
    // Left like that nothing has changed.
    await page.keyboard.press("Escape");
    await becomes(ticked, ["Who paid", []], "back where one is chosen");
    await page.keyboard.press("Escape");
    await becomes(text(step(app).locator(".step-title")), "Review the split", "and further back");
    await next(app);
    await becomes(async () => [await text(step(app).locator(".step-title"))(), await text(step(app).locator(".shares-list"))()], ["How much did each pay?", "Mila €42.08 Dan €42.07"], "they are still the two who paid");
    // A tap on one of them makes it one, and then that one is ticked.
    await page.keyboard.press("Escape");
    await becomes(ticked, ["Who paid", []], "nobody yet");
    await person(app, "Dan");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(plate, "Dan paid, split by items between 4 people", "one of them, after all");
    // And it holds the other way round.
    await turn(app, "Split evenly");
    await through("Who to split with");
    await payer(app, "Dan");
    same(page.errors, [], "errors");
  },

  "what stands under the amount is read whole in every language on a small phone, and the amount stays where it is": async () => {
    const languages = [["en-US", "Edit"], ["de-DE", "Bearbeiten"], ["es-ES", "Editar"], ["fr-FR", "Modifier"], ["ru-RU", "Изменить"]];
    await Promise.all(languages.map(async ([locale, edit]) => {
      const page = await open(url, { where: { locale, timezoneId: "UTC", viewport: { width: 320, height: 568 } } });
      const app = page.locator(".app");
      // Set in the letters the app brings with it, which are wider than a phone's: what fits in these fits there, and on any machine that checks it.
      const letters = () => page.addStyleTag({ content: ":root { --text: Rubik; }" });
      await letters();
      await app.locator(".home-page .row").first().waitFor();
      await page.waitForTimeout(700);
      /** Each way in turn, by its dot. */
      const ways = async (what) => {
        const seen = [];
        for (const nth of [2, 3, 4, 5, 6]) {
          const name = await middle(app)();
          await app.locator(`.compose .scenes-dots button:nth-child(${nth})`).click();
          if (nth > 2 || seen.length > 0) await becomes(async () => (await middle(app)()) !== name, true, "the next way");
          // Under the user's own there is nothing any more, once another way has been in the middle.
          if (nth > 2) await still(app.locator(".compose .way-line"));
          seen.push(nth > 2 ? await read() : await page.evaluate(() => ({ sum: Math.round(document.querySelector(".compose .typed").getBoundingClientRect().top), plates: document.querySelectorAll(".compose .way-line").length })));
        }
        same(seen, seen.map((_, i) => ({ sum: seen[0].sum, ...(i > 0 ? whole : { plates: 0 }) })), `${locale}, ${what}`);
      };
      /** Where the amount is, and whether what stands under it is whole and clear of the row of the kind. */
      const read = () => page.evaluate(() => {
        const [plate, row, sum] = [".compose .way-line", ".compose-about", ".compose .typed"].map((one) => document.querySelector(one).getBoundingClientRect());
        const words = document.querySelector(".compose .way-line > span");
        return { sum: Math.round(sum.top), whole: words.scrollWidth <= words.clientWidth && words.scrollHeight <= words.clientHeight + 1, apart: sum.bottom <= plate.top + 1 && plate.bottom <= row.top + 1, within: plate.left >= 16 && plate.right <= innerWidth - 16 };
      });
      const whole = { whole: true, apart: true, within: true };
      await app.locator(".fab").click();
      await app.locator(".compose .keypad").waitFor();
      await page.keyboard.type("42");
      await still(app.locator(".compose .way-line"));
      const { sum: _, ...first } = await read();
      same(first, whole, `${locale}, what a new one says before anything else`);
      await who(app).click();
      for (const name of ["Mila", "Boris"]) await step(app).locator(".roster .row", { hasText: name }).click();
      await step(app).locator(".step-foot .button").click();
      await step(app).locator(".roster .row").first().click();
      await app.locator(".flow").waitFor({ state: "detached" });
      await ways("a new one, over the keys");
      await page.setViewportSize({ width: 375, height: 667 });
      await page.waitForTimeout(300);
      await ways("the same on a wider phone");
      await page.reload();
      await letters();
      await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
      await app.getByRole("button", { name: edit }).click();
      await app.locator(".compose .way-tick").waitFor();
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForTimeout(300);
      await ways("one with a receipt");
      same(page.errors, [], "errors");
      await page.close();
    }));
  },

  "income, and a receipt scanned for oneself": async () => {
    const { page, app } = await alex();
    await add(app);
    // Money that comes in is one turn before the user's own expense.
    await turn(app, "Income");
    same([await who(app).count(), await text(app.locator(".way-line"))()], [0, "Money that came in"], "income isn't shared");
    same(await text(app.locator(".compose-kind"))(), "💰 Salary", "and is a salary until said otherwise");
    await page.keyboard.type("500.");
    same(await app.locator(".typed-ghost").evaluate((ghost) => [ghost.textContent, getComputedStyle(ghost).color === getComputedStyle(ghost.closest(".typed")).color, Number(getComputedStyle(ghost).opacity) < 0.5]),
      ["00", true, true], "the noughts nobody has typed are of the green of the rest, and pale");
    await page.keyboard.press("Backspace");
    await title(app, "Refund");
    await save(app);
    await becomes(text(app.locator(".feed .row", { hasText: "Refund" })), "💰 Refund +€500", "it came in");
    await add(app);
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await app.locator(".paper-line", { hasText: "Lemonade" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €79.65", "without the lemonade");
    await next(app);
    const stands = async () => [(await text(app.locator(".compose-sum"))()).replace(/\s+/g, ""), await text(app.locator(".compose-bottom .button"))()];
    await becomes(stands, ["€79.65", "Add as my own expense"], "the receipt's total, still the user's own, and the button says what it is saved as");
    // A receipt of money that came in is saved as that.
    await turn(app, "Income");
    await becomes(stands, ["+€79.65", "Add as income"], "the same receipt as income");
    await turn(app, "Your own expense");
    same(await text(app.locator(".compose-receipt"))(), "The amount comes from the receipt 7 items, tap to edit", "where the amount is from");
    same(await app.locator(".compose .keypad").count(), 0, "nothing to type");
    await app.locator(".compose-receipt").click();
    await step(app).getByRole("button", { name: "Remove the receipt" }).click();
    await becomes(() => step(app).locator(".paper-line").count(), 0, "no lines left");
    await next(app);
    await becomes(() => app.locator(".compose .keypad").count(), 1, "without the receipt the amount is typed again");
    await save(app);
    // What the receipt came to stayed as the amount. The dinner of the story is in the list too, as a split; this one is the user's own, and can be swiped away.
    await becomes(text(app.locator(".feed .swipe .row", { hasText: "Trattoria Gatto" })), "🍽️ Trattoria Gatto €79.65", "saved as an expense");
    same(await app.locator(".feed .row", { hasText: "Trattoria Gatto" }).count(), 2, "next to the split of the same name");
    same(page.errors, [], "errors");
  },

  "a receipt stays with what it was read for, one's own or shared without its lines": async () => {
    const { page, app } = await alex();
    await add(app);
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    await title(app, "Picnic");
    await becomes(text(app.locator(".compose-bottom .button")), "Add as my own expense", "one's own");
    /** Saved, and the screen it was typed on is gone: the next tap on the row opens the only one there is. */
    const saved = async () => {
      await save(app);
      await app.locator(".compose").waitFor({ state: "detached" });
    };
    await saved();
    // The story has one already: its row says so.
    same(await text(app.locator(".feed .swipe .row", { hasText: "Maxi" }))(), "🛒 Maxi 6 items €18.70", "an expense that came with its receipt");
    // The list says that there is a receipt behind it, and what was bought can be searched for.
    const row = app.locator(".feed .swipe .row", { hasText: "Picnic" });
    await becomes(text(row), "🍽️ Picnic 8 items €84.15", "saved with what was bought");
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("tirami");
    await becomes(() => app.locator(".feed .row").count(), 1, "found by a line of its receipt");
    await app.getByRole("button", { name: "Close" }).click();
    // Its card shows the receipt it was read from: the first lines, and all of them one tap away.
    await row.click();
    await becomes(() => app.locator(".expense .paper .paper-line").count(), 3, "the first lines of the receipt, on the card");
    same(await text(app.locator(".expense .paper-more"))(), "6 more lines", "and how many more it has");
    await app.locator(".expense .paper-more").click();
    await becomes(() => app.locator(".sheet .paper-line").count(), 9, "every line, to read");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    // Opened to be changed it is still from a receipt: the lines are there to correct.
    await edit(app);
    await becomes(text(app.locator(".compose-receipt")), "The amount comes from the receipt 8 items, tap to edit", "the receipt is still with it");
    same(await app.locator(".compose .keypad").count(), 0, "nothing to type");
    await app.locator(".compose-receipt").click();
    await becomes(() => step(app).locator(".paper-line").count(), 9, "every line");
    await step(app).locator(".paper-line", { hasText: "Lemonade" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €79.65", "without the lemonade");
    await next(app);
    await saved();
    // Back on its card, which has the corrected receipt; and so has the list behind it.
    await becomes(text(app.locator(".expense .card-amount")), "€79.65", "the card follows the change");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".expense").waitFor({ state: "detached" });
    await becomes(text(row), "🍽️ Picnic 7 items €79.65", "the corrected receipt is kept");

    // Shared straight from its card, it opens to be split by what is on its receipt.
    await row.click();
    await app.getByRole("button", { name: "Split it with friends" }).click();
    await becomes(middle(app), "Split by items in receipt", "a receipt is split by its items first");
    same(await text(app.locator(".way-line"))(), "Choose who had what", "and there is one to hand out");
    // Shared evenly with Boris all the same: the receipt goes along, and no line is anybody's.
    await way(app, "Split evenly");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 2 people", "how it is shared");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "it is a split now");
    await becomes(() => app.locator(".expense").count(), 0, "the card of the expense it was made way for the card of the split");
    same(await text(app.locator(".split-mode"))(), "Split 50/50", "how it was divided");
    await becomes(() => app.locator(".split-page .paper .paper-line").count(), 3, "the first lines of the receipt, on the card");
    const whole = async () => {
      await app.locator(".split-page .paper-more").click();
      const sheet = app.locator(".sheet", { hasText: "The whole receipt, 8 lines" });
      await sheet.waitFor();
      same(await sheet.locator(".paper-line", { hasText: "Tiramisu" }).count(), 1, "what was bought");
      same(await sheet.locator(".avatar").count(), 0, "no line is anybody's");
      same(await text(sheet.locator(".paper-line.charge"))(), "Service 10% €7.65", "the service is a line like any other");
      same(await text(sheet.locator(".paper-total"))(), "Total €79.65", "and what it comes to");
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
    };
    await whole();
    // A person's part is their share alone: there is nothing of theirs to list.
    await app.locator(".podium-place", { hasText: "Boris" }).click();
    await becomes(text(app.locator(".split-part")), "Boris 50% of the bill Share €39.82 Owes you €39.82", "Boris's part");
    // As Boris: the same receipt.
    await page.locator(".stage-people button:visible", { hasText: "Boris" }).click();
    await app.locator(".home-page .row", { hasText: "Picnic" }).click();
    await becomes(text(app.locator(".split-stand")), "You owe €39.82", "what it means for Boris");
    await whole();
    same(page.errors, [], "errors");
  },

  "a receipt says when it was bought where all of it is read, and nowhere else; an expense takes that day only if Settings say so": async () => {
    const { page, app } = await alex();
    /** A day before today as a receipt has it, with the time its clock showed. */
    const printed = (days, time = "08:47 PM") => {
      const day = new Date();
      day.setDate(day.getDate() - days);
      const year = day.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" };
      return `Date on the receipt ${new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", ...year }).format(day)}, ${time}`;
    };
    const stamp = app.locator(".paper-bought");
    const read = async () => {
      await add(app);
      await scan(app);
      await app.getByRole("button", { name: "Try a sample receipt" }).click();
      await becomes(text(step(app).locator(".paper-bought")), printed(1), "over what was read stands when it was bought", 12_000);
    };
    /**
     * The month of the date sheet with that day in it, and a tap on the day. The sheet opens on the month of the day it has,
     * which on the first days of a month is not the month of today: how far to turn is read off its title.
     */
    const pick = async (days) => {
      const day = new Date();
      day.setDate(day.getDate() - days);
      const head = app.locator(".calendar header");
      const shown = new Date(`1 ${await head.locator("h2").innerText()}`);
      const turns = (day.getFullYear() - shown.getFullYear()) * 12 + day.getMonth() - shown.getMonth();
      same(Number.isFinite(turns) && Math.abs(turns) <= 2, true, `the month the sheet shows is read, and next to the day: ${turns}`);
      for (let turn = 0; turn < Math.abs(turns); turn += 1) await head.getByRole("button", { name: turns < 0 ? "Back" : "Next" }).click();
      await app.locator(".calendar-days button:not(.out)", { hasText: new RegExp(`^${day.getDate()}$`) }).click();
      // The sheet of an expense asks how often as well, and stays for that.
      if (await app.locator(".repeat").count()) await app.locator(".repeat .button").click();
      await app.locator(".calendar").waitFor({ state: "detached" });
    };

    // Read wrong it is put right by a tap, and keeps the time that was read with it.
    await read();
    await step(app).locator(".paper-bought").click();
    await pick(2);
    await becomes(text(step(app).locator(".paper-bought")), printed(2), "another day, at the same time");
    await next(app);
    // The expense itself is of today: when something is written down and when it was bought are told apart.
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await dayOf(app)(), "Today", "the day of the expense is its own");
    await title(app, "Picnic");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await app.locator(".feed .row", { hasText: "Picnic" }).click();
    await app.locator(".expense .paper-line").first().waitFor();
    same([await stamp.count(), (await text(app.locator(".expense .split-when"))()).startsWith("Food Today, ")], [0, true], "its card has the day it was written down, and says nothing of the receipt's");
    await app.locator(".expense .paper-more").click();
    await becomes(text(app.locator(".sheet .paper-bought")), printed(2), "the whole receipt does");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    // Opened to be changed, the receipt still knows.
    await edit(app);
    await app.locator(".compose-receipt").click();
    await becomes(text(step(app).locator(".paper-bought")), printed(2), "among its lines, too");
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".expense").waitFor({ state: "detached" });

    // A split is the same: for everyone in it the day is in the whole receipt.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.locator(".split-page .paper-line").first().waitFor();
    same(await stamp.count(), 0, "nothing on the card of a split");
    await app.locator(".split-page .paper-more").click();
    await becomes(async () => /^Date on the receipt \w{3} \d{1,2}(, \d{4})?, 08:47 PM$/.test(await text(app.locator(".sheet .paper-bought"))()), true, "when they had dinner, by the receipt");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".split-page").waitFor({ state: "detached" });

    // Asked for once in Settings, by a tap anywhere on the row, every receipt gives its day to what it is scanned for.
    await app.getByRole("button", { name: "Settings" }).click();
    const wish = setting(app, "Use the receipt’s date");
    const on = () => wish.getByRole("switch").getAttribute("aria-checked");
    same(await on(), "false", "off until it is asked for");
    await wish.locator(".row-title").click();
    await becomes(on, "true", "on");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.locator(".settings").waitFor({ state: "detached" });
    await read();
    // It follows the receipt while that is looked over.
    await step(app).locator(".paper-bought").click();
    await pick(3);
    await becomes(text(step(app).locator(".paper-bought")), printed(3), "three days ago");
    await step(app).locator(".paper-bought").click();
    await pick(1);
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await dayOf(app)(), "Yesterday", "the expense is of the day it was bought");
    await title(app, "Supper");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await app.locator(".feed .row", { hasText: "Supper" }).click();
    await becomes(async () => (await text(app.locator(".expense .split-when"))()).startsWith("Food Yesterday, 08:47 PM"), true, "at the time of the receipt");
    await page.keyboard.press("Escape");
    await app.locator(".expense").waitFor({ state: "detached" });

    // A day the user has picked is theirs: no receipt takes its place.
    await add(app);
    await app.locator(".compose-date").click();
    await pick(4);
    const picked = await dayOf(app)();
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await becomes(text(step(app).locator(".paper-bought")), printed(1), "the same receipt", 12_000);
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await dayOf(app)(), picked, "the day that was picked stays");
    same(page.errors, [], "errors");
  },

  "a deleted split comes back": async () => {
    const { page, app } = await alex();
    const before = await debt(app, "Mila")();
    await app.locator(".home-page .row", { hasText: "Groceries for the party" }).click();
    await app.getByRole("button", { name: "Delete" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(debt(app, "Mila"), "Mila owes you €54.97", "without the groceries");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(debt(app, "Mila"), before, "with them again");
    same(page.errors, [], "errors");
  },

  "expenses: added, found, repeated, deleted and brought back": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("7.25");
    await title(app, "Taxi home");
    await save(app);
    const row = app.locator(".feed .row", { hasText: "Taxi home" });
    await becomes(text(row), "🚗 Taxi home €7.25", "in the list, with a guessed category");
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("taxi");
    await becomes(() => app.locator(".feed .swipe").count(), 1, "one own expense found");
    // The list is one: the split with a taxi in its name is found along with it.
    same(await text(app.locator(".feed .row", { hasText: "Taxi to the airport" }))(), "🚕 Taxi to the airport RSD 2,400 you owe RSD 1,200", "and a split, by the same word");
    // The list went up for the search, and is at rest there before the search is closed, and again before a row of it is pulled.
    await rest(page, "#expense-search");
    await app.getByRole("button", { name: "Close" }).click();
    await rest(page, ".feed .row");
    await drag(page, row, -200);
    await becomes(() => row.count(), 0, "deleted");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(() => row.count(), 1, "back");
    // A tap opens it to be looked at; changing it is the pencil on its card.
    await row.click();
    await becomes(text(app.locator(".expense .split-head h1")), "Taxi home", "what it was");
    same([await text(app.locator(".expense .split-when .kind-name"))(), (await text(app.locator(".expense .split-when"))()).startsWith("Transport Today, "), await app.locator(".expense-facts").count()],
      ["Transport", true, 0], "of what kind, on its tag in the head as on the card of a split, and when; no line that says the kind again");
    same([await text(app.locator(".expense .card-amount"))(), await app.locator(".compose").count()], ["€7.25", 0], "its amount, large, and nothing to type into");
    same([await app.locator(".expense .bench-seat").count(), await app.locator(".expense .bench-coin").count(), await app.locator(".expense .coin-side.owed").count()], [1, 3, 0], "the user's cat with three coins, all paid");
    same(await text(app.locator(".expense-none"))(), "Yours alone: nobody else sees it.", "nothing more to it");
    await edit(app);
    await becomes(text(app.locator(".compose-title")), "Taxi home", "it opens to be changed");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("9");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await becomes(text(app.locator(".expense .card-amount")), "€7.29", "back on the card, with the new amount");
    // Deleted from where it is changed: the card under that screen goes too.
    await edit(app);
    await app.locator(".compose").getByRole("button", { name: "Delete" }).click();
    await yes(app, "Delete this expense?");
    await app.locator(".expense").waitFor({ state: "detached" });
    await becomes(() => row.count(), 0, "gone from the list");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(text(row), "🚗 Taxi home €7.29", "and back, as it was changed");
    // Deleted from the card itself.
    await row.click();
    // The bin asks first, and says what goes. Told no, it leaves the expense where it is.
    await app.locator(".expense").getByRole("button", { name: "Delete" }).click();
    const asked = app.locator(".sheet", { hasText: "Delete this expense?" });
    await becomes(text(asked.locator(".leave-note")), "It goes from your list and from the month’s total.", "what will be gone");
    await asked.getByRole("button", { name: "Cancel" }).click();
    await asked.waitFor({ state: "detached" });
    same(await app.locator(".expense").count(), 1, "still there");
    await app.locator(".expense").getByRole("button", { name: "Delete" }).click();
    await yes(app, "Delete this expense?");
    await app.locator(".expense").waitFor({ state: "detached" });
    await becomes(() => row.count(), 0, "gone again");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(() => row.count(), 1, "back once more");
    await app.locator(".toast").waitFor({ state: "detached" });
    await app.locator(".plan", { hasText: "Rent" }).click();
    await becomes(dayOf(app), "Monthly on the 1st", "the rule on its own day");
    await app.getByRole("button", { name: "Delete" }).click();
    await yes(app, "Delete this repeating expense?");
    await becomes(() => app.locator(".plan").count(), 1, "the repeat is gone");
    same(page.errors, [], "errors");
  },

  "small things the iPhone app had: a note is searched, a share names its total, a rate and a price for one": async () => {
    const { page, app } = await alex();
    // An expense is found by what its note says.
    await add(app);
    await page.keyboard.type("4.80");
    await app.locator(".compose-title").click();
    await app.locator("#expense-title").fill("Pharmacy");
    await app.locator("#expense-note").fill("ibuprofen for Mila");
    await app.getByRole("button", { name: "Done" }).click();
    await save(app);
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("ibupro");
    await becomes(() => app.locator(".feed .row").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim())),
      ["💊 Pharmacy ibuprofen for Mila €4.80"], "found by its note");
    await app.getByRole("button", { name: "Close" }).click();
    // A split in the list has the whole bill, which is what a purchase is known by, and under it what that did to the debts.
    await becomes(text(app.locator(".feed .row", { hasText: "Trattoria Gatto" })), "🍕 Trattoria Gatto €84.15 you lent €57.33", "a split among the expenses: all that was paid, and what it did to who owes whom");
    same(await text(await far(app.locator(".feed"), "Weekend house"))(), "🏡 Weekend house €360 you owe €120", "one that someone else paid");
    same(await text(await far(app.locator(".feed"), "paid Boris back"))(), "💸 You paid Boris back Paid back €50", "and what was paid back");

    // The list of currencies says what the main one is worth in each.
    await app.getByRole("button", { name: "Settings" }).click();
    await app.getByText("Main currency").click();
    await app.locator("#currency-search").fill("RSD");
    await becomes(async () => /^.*Serbian Dinar RSD · 1 EUR ≈ \d+(\.\d+)? RSD$/.test(await text(app.locator(".currencies .row").first())()), true, "a rate to the main currency");
    await app.locator("#currency-search").fill("Euro");
    same(await text(app.locator(".currencies .row", { hasText: "EUR" }).first())().then((row) => row.includes("≈")), false, "none to itself");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).click();

    // A line of a receipt says how many, and what one costs.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.locator(".split .paper-more").click();
    const spritz = app.locator(".sheet .paper-line", { hasText: "Aperol spritz" });
    await becomes(async () => (await text(spritz)()).startsWith("Aperol spritz 2 × €7.50"), true, "two, at so much each");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // A friend can be added from the first screen, without a split to put them in.
    const friends = app.locator(".home-page .list").first();
    const before = await friends.locator(".row").count();
    await app.locator(".home-add .add-friend").click();
    // A screen of their own. The cat is there before the name, large, on a block that says the name as it is typed.
    await becomes(text(app.locator(".newfriend-block")), "?", "nobody yet");
    same(await app.locator(".newfriend-form .button").isDisabled(), true, "nobody to add without a name");
    await app.locator("#new-person").fill("Zoe");
    await becomes(text(app.locator(".newfriend-block")), "Zoe", "the block under the cat says who it is");
    same(await text(app.locator(".newfriend-form .button"))(), "Add", "the button doesn't say the name once more");
    const drawn = await app.locator(".newfriend-place .cat").innerHTML();
    await befriend(app, "Zoe");
    await becomes(() => friends.locator(".row").count(), before + 1, "one friend more");
    same(await friends.locator(".row", { hasText: "Zoe" }).locator(".cat").innerHTML(), drawn, "with the cat that was on the screen");
    await friends.locator(".row", { hasText: "Zoe" }).waitFor();
    same(page.errors, [], "errors");
  },

  "every amount, wherever it is written, is copied by a finger that rests on it or right beside it": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    /** Where it is once it stands in the middle of the screen: what is at its foot lies under the buttons there. */
    const middleOf = async (locator) => {
      await locator.evaluate((one) => one.scrollIntoView({ block: "center" }));
      await still(locator);
      const { x, y, width, height } = await locator.boundingBox();
      return { x: x + width / 2, y: y + height / 2, width, height };
    };
    same(await loose(page), [], "on the first page");

    // The slip of a split: what one thing cost. The finger is a little under it, where the line of the next thing hasn't begun.
    await app.locator(".home-page .feed .row", { hasText: "Trattoria Gatto" }).first().click();
    await arrived(app, ".layer.split");
    const slip = app.locator(".split-part");
    same(await loose(page), [], "on the card of a split");
    const price = slip.locator("li", { hasText: "Tiramisu" }).locator("b");
    const cost = await middleOf(price);
    same(await rests(page, cost.x, cost.y + cost.height / 2 + 6), "6", "what lights up under it is the amount");
    await becomes(copied, "6", "what it cost is on the clipboard");
    await toasted(app, "Copied 6");
    // What it all comes to for one of them is a sentence: it gives the amount in it, wherever the finger is.
    const upshot = slip.locator(".split-part-upshot > span");
    const mine = await middleOf(upshot);
    same([await text(upshot)(), await rests(page, mine.x, mine.y)], ["You get €57.33 back", "57.33"], "the user's own");
    await becomes(copied, "57.33", "what comes back");
    // That of a friend is a button that leads to them. Held, it copies and leads nowhere; tapped, it leads there as before.
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await becomes(text(upshot), "Owes you €22.97", "Mila's");
    const hers = await middleOf(upshot);
    same(await rests(page, hers.x, hers.y), "22.97", "hers lights up too");
    await becomes(copied, "22.97", "what she owes");
    await page.waitForTimeout(450);
    same(await app.locator(".friend-head").count(), 0, "her page stayed closed");
    await upshot.click();
    await app.locator(".friend-head").waitFor();

    // The sum a debt is paid back with: held, it is copied for the app of a bank, and its keys stay away.
    same(await loose(page), [], "on the page of a friend");
    await app.getByRole("button", { name: "Settle up" }).click();
    const sum = app.locator(".settle-amount");
    const owed = await middleOf(sum);
    same(await loose(page), [], "on the sheet that pays back");
    same(await rests(page, owed.x + 40, owed.y), "75.77", "the sum of the debt");
    await becomes(copied, "75.77", "on the clipboard");
    await page.waitForTimeout(450);
    same(await app.locator(".settle-keys").count(), 0, "the keys didn't come");
    // The sign of the currency is a button of its own: a finger that rests on it copies nothing.
    const sign = await middleOf(sum.locator(".typed-currency"));
    await page.mouse.move(sign.x, sign.y);
    await page.mouse.down();
    await page.waitForTimeout(700);
    same(await page.locator(".held").count(), 0, "nothing lights up for it");
    await page.mouse.up();
    same(page.errors, [], "errors");
  },

  "more small things the iPhone app had: an amount is copied by holding it, a friend is looked up by name, what came by itself is marked": async () => {
    const { page, app } = await alex();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    /** A finger that rests on something for that long, or until the amount under it shows that it is taken. */
    const hold = async (locator, ms) => {
      await still(locator);
      const box = await locator.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      if (ms) await page.waitForTimeout(ms);
      else await becomes(() => locator.evaluate((element) => element.classList.contains("held")), true, "it shows that it is taken");
    };
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await page.evaluate(() => navigator.clipboard.writeText("nothing yet"));

    // What Mila owes, held: it lights up, and lifting the finger copies it as a number a banking app takes.
    const owed = app.locator(".home-page .row", { hasText: "Mila" }).locator(".money").first();
    await hold(owed);
    await page.mouse.up();
    await toasted(app, "Copied 75.77");
    same(await clipboard(), "75.77", "on the clipboard");
    // The tap that ended the hold opened nothing; a tap of its own still does.
    await page.waitForTimeout(450);
    same(await app.getByRole("button", { name: "Back", exact: true }).count(), 0, "Mila's page stayed closed");
    await hold(owed, 120);
    await page.mouse.up();
    await app.locator(".friend-head").waitFor();
    same(await clipboard(), "75.77", "a short tap copies nothing");
    // On her page the debt is copied the same way; a finger that slips is scrolling, not holding.
    const debt = app.locator(".friend-head .money").first();
    const box = await debt.boundingBox();
    await hold(debt, 200);
    await glide(page, [box.x + box.width / 2, box.y + box.height / 2], [box.x + box.width / 2, box.y + 40], 4);
    await page.waitForTimeout(500);
    await page.mouse.up();
    same(await clipboard(), "75.77", "nothing new was copied");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    // The total of the first screen too: all of it, as one number.
    await hold(app.locator(".hero-head h1"));
    await page.mouse.up();
    await becomes(clipboard, "67.74", "the total");
    // What an expense is called as well, on the card of a split and on one's own; only the words light up, not all of the line they stand on.
    for (const name of ["Trattoria Gatto", "Coffee and a croissant"]) {
      await (await far(app, name)).click();
      const called = app.locator(".split-head h1").last();
      await hold(called);
      same(await called.evaluate((element) => {
        const words = document.createRange();
        words.selectNodeContents(element);
        return Math.abs(element.getBoundingClientRect().width - words.getBoundingClientRect().width) < 2;
      }), true, `${name}: no wider than its words`);
      await page.mouse.up();
      await toasted(app, `Copied ${name}`);
      same(await clipboard(), name, "what it is called");
      await app.getByRole("button", { name: "Back", exact: true }).last().click();
      await app.locator(".split-head").waitFor({ state: "detached" });
    }

    // A handful of friends are all on the first page: nothing to search, and no page of everyone to go to.
    const near = () => app.locator(".home-page .section").first().locator(".list .row .row-title").allInnerTexts();
    same([await near(), await app.locator(".all-friends").count()], [["Mila", "Dan", "Boris", "Vera"], 0], "four friends, all of them here");
    for (const name of ["Zoë", "Đorđe Petrović", "Ana", "Petra"]) {
      await app.locator(".home-add .add-friend").click();
      await befriend(app, name);
      // Added here a moment ago, each keeps a row, however long the list has grown: adding someone shows.
      await app.locator(".home-page .list").first().locator(".row", { hasText: name }).waitFor();
    }
    same([(await near()).length, await app.locator(".all-friends").count()], [8, 0], "all eight in sight while the page stays open");
    // Opened anew, the page lists those with a debt, the largest first. Those with nothing owed are a tap away, and it says so.
    await as(page, app, "Boris");
    await as(page, app, "Alex");
    await becomes(near, ["Mila", "Dan", "Boris", "Vera", "All friends"], "the four who owe or are owed, and the way to everyone");
    same([await text(app.locator(".all-friends .row-note"))(), await app.locator(".home-page #find-friend").count()], ["4 settled up", 0], "who is behind it; nothing to search in five rows");
    await app.locator(".all-friends").click();
    // Everyone has a page of their own, those with a debt first. With eight of them there is a field to look one up.
    const friends = () => app.locator(".friends-page .list .row .row-title").allInnerTexts();
    await becomes(async () => (await friends()).slice(0, 4), ["Mila", "Dan", "Boris", "Vera"], "the same four come first");
    same((await friends()).length, 8, "eight friends");
    await app.locator("#find-friend").fill("petrovic");
    await becomes(friends, ["Đorđe Petrović"], "found without the accents");
    await app.locator("#find-friend").fill("ZOE");
    await becomes(friends, ["Zoë"], "and without minding capitals");
    await app.locator("#find-friend").fill("nobody like that");
    await becomes(text(app.locator(".home-none")), "Nothing found", "nobody");
    await app.locator(".home-find .search-clear").click();
    await becomes(async () => (await friends()).length, 8, "all of them again");
    // A row of it leads to the friend, as on the first page.
    await app.locator(".friends-page .row", { hasText: "Petra" }).click();
    await becomes(text(app.locator(".friend-head")), "You’re all square", "Petra's page");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".friends-page").waitFor({ state: "detached" });

    // The same field is over the people of a new split. Whoever is ticked stays ticked while another is looked up.
    await split(app);
    await way(app, "Split evenly");
    await person(app, "Mila");
    same(await low(app), true, "who is in it is a sheet under the plank");
    await step(app).locator("#find-friend").fill("pet");
    // Typed into, the sheet takes the whole screen: the keys of the phone come up over the lower half of it.
    await becomes(() => low(app), false, "the sheet has risen");
    const listed = () => step(app).locator(".roster .row .row-title").allInnerTexts();
    await becomes(async () => (await listed()).sort(), ["Petra", "Đorđe Petrović"].sort(), "two of them");
    same(await step(app).getByText("Select all").count(), 0, "all of them can't be meant while some are out of sight");
    await person(app, "Petra");
    await step(app).locator(".search-clear").click();
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts().then((names) => names.sort()), ["Mila", "Petra", "You"].sort(), "both are still in");
    // Out of the question, and out of the expense nothing was typed into.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "closed");

    // What a repeat has added is marked in the list of everything, and nothing else is.
    const rows = app.locator(".feed .row");
    await rows.first().waitFor();
    // All the way down: the list has on the page only what is near.
    const titles = [new Set(), new Set()];
    for (let end = false; !end;) {
      for (const [title, marked] of await rows.evaluateAll((all) => all.map((row) => [row.querySelector(".row-title").innerText, row.querySelector(".tile-mark") !== null]))) titles[Number(marked)].add(title);
      end = await app.locator(".feed").evaluate((node) => { const page = node.closest(".scroll"); page.scrollBy(0, 700); return page.scrollTop + page.clientHeight >= page.scrollHeight - 1; });
      await page.waitForTimeout(60);
    }
    const marked = [...titles[1]];
    same([marked.length > 0, marked.every((title) => ["Music", "Rent", "Gym"].includes(title)), titles[0].size > 10], [true, true, true], `only what repeats is marked: ${marked.join(", ")}`);
    same(page.errors, [], "errors");
  },

  "an expense that repeats is set up in the date sheet": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("12");
    await title(app, "Gym");
    await app.locator(".compose-date").click();
    await app.locator(".repeat .chip", { hasText: "Monthly" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same((await dayOf(app)()).startsWith("Monthly on the "), true, "the date says how often");
    await save(app);
    await becomes(() => app.locator(".plan").count(), 3, "it is coming up");
    same(page.errors, [], "errors");
  },

  "a split that repeats is set up with its date, changed by its owner and stopped by a friend": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("900");
    await title(app, "Flat");
    // The free place next to the user's cat: who else is in it, evenly.
    await who(app).click();
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".compose-date").click();
    same(await app.locator(".calendar .chip", { hasText: "Tomorrow" }).count(), 1, "a new split may be for a day ahead");
    await app.locator(".repeat .chip", { hasText: "Monthly" }).click();
    same((await text(app.locator(".repeat-remind"))()).startsWith("This one now, the next by itself "), true, "what the choice comes to");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same((await dayOf(app)()).startsWith("Monthly on the "), true, "the date says how often");
    await save(app);
    await becomes(async () => (await text(app.locator(".split-repeats"))()).startsWith("Repeats: Monthly on the "), true, "the card says that it comes back");
    await becomes(debtsOf(app), ["Boris You €450"], "this one is saved like any other");
    await page.locator(".note-card").first().waitFor();
    await clearNotes(page);

    // In the list it is marked as one that comes by itself; a split saved by hand is not.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => app.locator(".home-page .row", { hasText: "Flat" }).first().locator(".tile-mark").count(), 1, "the mark of a split that repeats");
    same(await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).first().locator(".tile-mark").count(), 0, "none on an ordinary one");
    // Among what is coming up, with the whole of it: as in the list, that is the number a purchase is known by.
    const card = app.locator(".plan.shared", { hasText: "Flat" });
    await becomes(async () => / Flat €900 in \d+ days$/.test(await text(card)()), true, "coming up");
    same(await card.getAttribute("aria-label").then((label) => label.startsWith("Flat, split, €900, in ")), true, "a split, and its total");
    await card.click();
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 2 people", "the plan as it was set up");
    same((await dayOf(app)()).startsWith("Monthly on the "), true, "and how often");
    await app.locator(".compose-date").click();
    await becomes(text(app.locator(".repeat-remind")), "Added by itself that day. The bot tells everyone in it.", "it is for a day ahead");
    same(await app.locator(".repeat .chip.on").evaluate((chip) => { const row = chip.parentElement.getBoundingClientRect(); const box = chip.getBoundingClientRect(); return box.left >= row.left && box.right <= row.right; }), true, "the choice made before is in view");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    await page.keyboard.type("0");
    await save(app);
    await toasted(app, "Saved: the next is added");
    await becomes(async () => / Flat €9,000 in \d+ days$/.test(await text(card)()), true, "the next one will be dearer");
    same(await app.locator(".plan.shared").count(), 1, "still one plan");

    // Boris is in it: its card tells him whose it is, and he can stop it.
    await as(page, app, "Boris");
    await app.locator(".home-page .row", { hasText: "Flat" }).first().click();
    await app.locator(".split-repeats").click();
    const sheet = app.locator(".sheet", { hasText: "Added by itself" });
    same(await text(sheet.locator(".leave-note"))(), "Alex set this split up to come back. Each one is added on its day. Anyone in it can stop that.", "whose it is");
    same(await sheet.getByRole("button", { name: "Change what comes next" }).count(), 0, "only its owner changes it");
    await sheet.getByRole("button", { name: "Stop repeating" }).click();
    await toasted(app, "It won’t be added again");
    await becomes(() => app.locator(".split-repeats").count(), 0, "the card no longer says so");
    await page.locator(".note-card", { hasText: "“Flat” won’t be added by itself any more: Boris stopped it." }).waitFor();

    await as(page, app, "Alex");
    await becomes(() => app.locator(".plan.shared").count(), 0, "nothing of it is coming up");
    same(page.errors, [], "errors");
  },

  "a split planned for a day ahead waits among what is coming up": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("60");
    await title(app, "Karaoke");
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".compose-date").click();
    same(await text(app.locator(".repeat-remind"))(), "", "today, once: nothing to add, and the line keeps its place");
    await app.locator(".calendar .chip", { hasText: "Tomorrow" }).click();
    await becomes(text(app.locator(".repeat-remind")), "Added by itself that day. The bot tells everyone in it.", "what a day ahead means");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same([await dayOf(app)(), await text(app.locator(".compose-day"))()], ["Tomorrow", "Tomorrow"], "the day, read out and next to its leaf");
    await save(app);
    await toasted(app, "Planned: it is added Tomorrow");
    const card = app.locator(".plan.shared", { hasText: "Karaoke" });
    await becomes(async () => (await text(card)()).endsWith(" Karaoke €60 Tomorrow"), true, "it waits among what is coming up");
    same(await card.locator(".plan-marks svg").count(), 1, "no sign of repeating: it comes once");
    // Nothing is owed yet, and nobody has been told.
    same(await page.locator(".note-card").count(), 0, "no message");
    same(await app.locator(".feed .row", { hasText: "Karaoke" }).count(), 0, "no split yet");

    // Taken back, and brought back.
    await card.click();
    await app.getByRole("button", { name: "Delete" }).click();
    await yes(app, "Delete this planned split?");
    await toasted(app, "It won’t be added any more");
    await becomes(() => card.count(), 0, "gone");
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await becomes(async () => (await text(card)()).endsWith(" Karaoke €60 Tomorrow"), true, "back");

    // A split that is saved stays on its day: neither ahead nor again.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).last().click();
    await app.locator(".compose-date").click();
    same(await app.locator(".repeat").count(), 0, "no way to make it repeat");
    same(await app.locator(".calendar .chip", { hasText: "Tomorrow" }).count(), 0, "and no day ahead");
    same(page.errors, [], "errors");
  },

  "a receipt is asked for on a sheet at the bottom of the expense, where a thumb is, and what is read opens as a screen": async () => {
    // The sample is read at once for the other checks; here it takes a moment, as a photo does.
    const page = await open(`${url}?scan=1600`);
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    await add(app);
    const scanner = app.locator(".sheet", { has: page.locator(".scan-sheet") });
    const place = () => page.evaluate(() => {
      const [sheet, app] = [document.querySelector(".sheet").getBoundingClientRect(), document.querySelector(".app").getBoundingClientRect()];
      return { top: Math.round(sheet.top - app.top), bottom: Math.round(app.bottom - sheet.bottom), tall: Math.round(app.height) };
    });
    await scan(app);
    await scanner.locator(".scan-choose").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".sheet");
    const chosen = await place();
    same([chosen.bottom, chosen.top > chosen.tall / 2], [0, true], `it stands on the bottom of the screen, all of it in the lower half: ${JSON.stringify(chosen)}`);
    same(await text(scanner)(), "Scan a receipt Up to three photos of one receipt Take a photo Choose from gallery Try a sample receipt Type the items in", "what it is for, and the ways to give one");
    // The expense under it is as it was: the day and the heading are still in its sky.
    same(await app.locator(".compose-tools").count(), 1, "the expense is whole under the sheet");
    // A tap around it puts it away, and the keys are the expense's again.
    await app.locator(".sheet-shade").click({ position: { x: 40, y: 40 } });
    await scanner.waitFor({ state: "detached" });
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("5");
    await becomes(text(app.locator(".compose .typed")), "€ 5", "typed into as before");
    // A receipt is offered while there is no amount: it brings its own.
    await page.keyboard.press("Backspace");
    // While a photo is read the sheet says so in place of its buttons, and grows to that without a jump.
    await scan(app);
    await scanner.locator(".scan-choose").waitFor();
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      window.tops = [];
      const from = performance.now();
      const watch = () => {
        const sheet = document.querySelector(".sheet");
        if (sheet) window.tops.push([Math.round(performance.now() - from), Math.round(sheet.getBoundingClientRect().top)]);
        if (performance.now() - from < 8000) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await scanner.locator(".reading").waitFor();
    await page.waitForTimeout(1200);
    const tops = await page.evaluate(() => window.tops);
    // It takes its time on the way: from the last frame it was seen where it began to the first it was seen where it came to. A jump
    // takes one frame. (Frames are not counted: how many of them a busy machine draws on the way is the machine's business, and where
    // it draws none in a tenth of a second there is nothing to tell a jump by.)
    const [from, to] = [tops[0][1], tops[tops.length - 1][1]];
    const done = (top) => (from - top) / (from - to);
    const left = tops.filter(([, top]) => done(top) <= 0.05).at(-1)[0];
    const came = tops.find(([, top]) => done(top) >= 0.95)[0];
    same([from - to > 40, came - left >= 120], [true, true], `the sheet grew for what is read, and took its time: ${tops.filter(([, top], i) => i === 0 || top !== tops[i - 1][1]).map(([at, top]) => `${at}:${top}`).join(" ")}`);
    same((await place()).bottom, 0, "and still stands on the bottom");
    // A stray tap around it doesn't end the reading.
    await app.locator(".sheet-shade").click({ position: { x: 40, y: 40 } });
    await page.waitForTimeout(300);
    same(await scanner.locator(".reading").count(), 1, "it reads on");
    // What was read is a screen of its own, with the sheet gone; going back is the sheet again, with its choice.
    await becomes(text(step(app).locator(".step-title")), "Receipt", "its lines, to check", 12_000);
    await scanner.waitFor({ state: "detached" });
    same(await app.locator(".compose-tools").count(), 0, "the steps have the screen now");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await scanner.locator(".scan-choose").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".sheet");
    same([(await place()).bottom, await app.locator(".compose-tools").count()], [0, 1], "the sheet over the expense, which is as it was");
    // The lines can be typed in as well: that is a screen too.
    await scanner.getByRole("button", { name: "Type the items in" }).click();
    await becomes(text(step(app).locator(".step-title")), "Receipt", "an empty receipt to write on");
    await scanner.waitFor({ state: "detached" });
    // With nothing on it there is nothing to tip for: one way to add, and all of its row is that button.
    same(await text(app.locator(".paper-adds"))(), "Add a line", "only a line can be added to an empty receipt");
    const row = await app.locator(".paper-adds").boundingBox();
    const button = await app.locator(".paper-add").boundingBox();
    same([Math.round(button.width), Math.round(button.height)], [Math.round(row.width), Math.round(row.height)], "the whole row adds a line, not only its words");
    same([await text(step(app).locator(".step-foot .button"))(), await step(app).locator(".peek").count()], ["Done", 0], "nothing on it that could be anybody's");
    await page.mouse.click(row.x + row.width - 24, row.y + row.height / 2);
    await app.locator(".line-sheet .keypad").waitFor();
    // With a line on it friends ask to be let in, as under a receipt that was read.
    await app.locator("#line-name").fill("Bread");
    await app.locator("#line-name").blur();
    await page.keyboard.type("2");
    await app.locator(".sheet").getByRole("button", { name: "Save" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €2", "a receipt of one line");
    await becomes(peeking(app), PEEK, "now it can be split");
    same(await under(app), { under: true, goesOn: false }, "right under the paper, which ends high above the button");
    same(page.errors, [], "errors");
  },

  "friends drop in under a receipt of one's own, and a tap on them hands its goods out": async () => {
    const { page, app } = await alex();
    const read = async () => {
      await scan(app);
      await app.getByRole("button", { name: "Try a sample receipt" }).click();
      await app.locator(".paper-line").first().waitFor();
    };
    const back = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".flow").waitFor({ state: "detached" });
    };
    /** What the expense is, as it is said under its plank and on its button. */
    const stands = async () => [await middle(app)(), await text(app.locator(".compose .way-line"))(), await text(app.locator(".compose-bottom .button"))()];
    const asked = text(step(app).locator(".step-title"));
    await add(app);
    await read();
    // There is one button under what was bought, as ever. The friends come in from the right, clear of it.
    await becomes(peeking(app), PEEK, "they stand at the edge of the screen");
    same(await step(app).locator(".step-foot .button").allInnerTexts(), ["Done"], "the button says what it always says");
    // The receipt is longer than the screen has room for. It goes on under them, softly; at its end they are right under it, and haven't moved.
    const top = () => step(app).locator(".peek").evaluate((peek) => Math.round(peek.getBoundingClientRect().top));
    same(await under(app), { under: false, goesOn: true }, "the paper goes on under them");
    const stood = await top();
    same(await step(app).locator(".peek-room").evaluate((room) => { const { maskImage, height } = getComputedStyle(room, "::before"); return [/gradient/.test(maskImage), parseFloat(height) >= 60]; }), [true, true], "and fades out behind them: no line of it is cut in half");
    await step(app).locator(".scroll").evaluate((list) => { list.scrollTop = list.scrollHeight; });
    await becomes(() => under(app), { under: true, goesOn: true }, "its end is over them");
    same(await top(), stood, "in the very same place");
    // One of them is as good as what they say.
    await step(app).locator(".peek-cats").click();
    await becomes(asked, "Who to split with", "who is in it comes next, without a turn of the ways");
    same([await text(step(app).locator(".step-note"))(), await low(app)], ["Then you say who had what.", true], "under the plank of the expense, with a word about what follows");
    // Back from there the expense is the user's own still, with its receipt. Nobody asks here once more: what was bought is where they do.
    await back();
    same([await stands(), await app.locator(".peek").count()], [["Your own expense", "Track your expense or swipe to split", "Add as my own expense"], 0], "nothing was turned yet");
    await app.locator(".compose-receipt").click();
    await becomes(peeking(app), PEEK, "under the receipt they are, whenever it is looked at");
    await step(app).locator(".peek-says").click();
    await becomes(asked, "Who to split with", "the same question again");
    await back();
    // The free place next to the cat leads to the same.
    await app.locator(".compose .scenes-slide.on .who").click();
    await becomes(text(step(app).locator(".step-note")), "Then you say who had what.", "by items here too");
    await person(app, "Mila");
    await next(app);
    await becomes(asked, "Which items did you have?", "the user first");
    for (const name of ["Margherita", "Caesar salad"]) await step(app).locator(".pick-main", { hasText: name }).click();
    await next(app);
    await becomes(asked, "Which items did Mila have?", "then the other one");
    await step(app).locator(".step-tools .link").click();
    for (const name of ["Margherita", "Caesar salad"]) await step(app).locator(".pick-main", { hasText: name }).click();
    await becomes(text(step(app).locator(".step-foot .button")), "Continue", "everything has an owner");
    await next(app);
    await becomes(text(app.locator(".review .row").first()), "You 2 items · 23% €19.25", "a pizza, a salad and their part of the service");
    await becomes(text(app.locator(".review .row").last()), "Mila 6 items · 77% €64.90", "and the rest");
    await next(app);
    await person(app, "You");
    await becomes(stands, ["Split by items in receipt", "You paid, split by items between 2 people", "Split €84.15"], "that is what the expense is now");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".compose-receipt").click();
    await becomes(asked, "Receipt", "what was bought");
    same(await app.locator(".peek").count(), 0, "nobody asks to be let in any more");
    await back();
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "saved as a split");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".podium").waitFor({ state: "detached" });

    // Shared evenly, a receipt brings the amount, and could as well be shared by what everyone had. Whoever it is shared with asks for that:
    // Boris alone here, not the three the user splits with most.
    await add(app);
    await way(app, "Split evenly");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await read();
    await becomes(peeking(app), { ...PEEK, cats: 1 }, "Boris asks, at the edge of the screen");
    same(await step(app).locator(".step-foot .button").allInnerTexts(), ["Done"], "and the button says what it always says");
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await stands(), ["Split evenly", "You paid, split evenly between 2 people", "Split €84.15"], "left alone it is as it was, with an amount");
    // Shared in another way, the receipt only brings the amount: nobody asks.
    await turn(app, "Split unevenly");
    await app.locator(".compose-receipt").click();
    await becomes(asked, "Receipt", "what was bought");
    same(await app.locator(".peek").count(), 0, "no question under it");
    await back();
    // A yes to Boris: who is in it is known, and the walk through the receipt begins at once.
    await turn(app, "Split evenly");
    await app.locator(".compose-receipt").click();
    await becomes(peeking(app), { ...PEEK, cats: 1 }, "under the receipt he is, whenever it is looked at");
    await step(app).locator(".peek-says").click();
    await becomes(asked, "Which items did you have?", "by items with the same two, the user first");
    await next(app);
    await becomes(asked, "Which items did Boris have?", "then Boris, with no question of who to split with");
    // Under the walk lies the step of who is in it, ticked as they are: the company can still be changed on the way back.
    await page.keyboard.press("Escape");
    await becomes(asked, "Which items did you have?", "a step back");
    await page.keyboard.press("Escape");
    await becomes(async () => [await asked(), await text(step(app).locator(".step-foot .button"))()], ["Who to split with", "Continue · 2 selected"], "and one more: who to split with, the two of them ticked");
    await back();
    same(await stands(), ["Split evenly", "You paid, split evenly between 2 people", "Split €84.15"], "nothing was turned yet: the walk was left before its end");
    // Walked to its end, the expense is one by items between the same two. Who paid comes last, as in any walk, with the one who paid ticked.
    await app.locator(".compose-receipt").click();
    await step(app).locator(".peek-cats").click();
    await becomes(asked, "Which items did you have?", "Boris himself is as good as what he says");
    for (const name of ["Margherita", "Caesar salad"]) await step(app).locator(".pick-main", { hasText: name }).click();
    await next(app);
    await becomes(asked, "Which items did Boris have?", "his turn");
    await step(app).locator(".step-tools .link").click();
    for (const name of ["Margherita", "Caesar salad"]) await step(app).locator(".pick-main", { hasText: name }).click();
    await becomes(text(step(app).locator(".step-foot .button")), "Continue", "everything has an owner");
    await next(app);
    await becomes(text(app.locator(".review .row").last()), "Boris 6 items · 77% €64.90", "what it comes to for him");
    await next(app);
    await becomes(asked, "Who paid", "and who paid");
    same(await step(app).locator(".roster .row.on").allInnerTexts(), ["You"], "the one who paid when it was shared evenly");
    await person(app, "You");
    await becomes(stands, ["Split by items in receipt", "You paid, split by items between 2 people", "Split €84.15"], "that is what the expense is now");
    await app.locator(".flow").waitFor({ state: "detached" });
    same(page.errors, [], "errors");

    // Someone without friends here is asked by two that could be anybody.
    await page.keyboard.press("Escape");
    await app.locator(".sheet").getByRole("button", { name: "Leave", exact: true }).click();
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("radio", { name: "С чистого листа" }).last().click();
    await app.locator(".tryout").waitFor();
    await add(app);
    await read();
    await becomes(peeking(app), { ...PEEK, cats: 2 }, "two grey ones");
    same(page.errors, [], "errors");
  },

  "while a receipt is read there is no photo of it to look at: pictures in squares turn into one another, and into a tick when it is read": async () => {
    // The sample is read at once for the other checks; here it takes as long as a quick receipt does.
    const page = await open(`${url}?scan=5200`);
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    await add(app);
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    const reading = app.locator(".reading");
    await reading.locator(".things").waitFor();
    same(await reading.locator("img, .sample").count(), 0, "neither the photo nor a drawing of the receipt");
    same([await text(reading.locator("h3"))(), await text(reading.locator("p"))()], ["Reading the receipt", "Usually about ten seconds"], "what is going on, in words");
    // The picture is squares on a board of 12 by 12. The ones that are seen make it; no two of them stand in one place.
    const squares = () => page.evaluate(() => [...document.querySelectorAll(".things i")].map((square) => {
      const inner = square.firstElementChild;
      return { x: Number(square.style.getPropertyValue("--x")), y: Number(inner.style.getPropertyValue("--y")), shown: inner.style.getPropertyValue("--shown") === "1" };
    }));
    const picture = async () => (await squares()).filter(({ shown }) => shown).map(({ x, y }) => `${x},${y}`).sort().join(" ");
    const first = await squares();
    same(first.length > 60, true, "enough squares for a picture");
    same(first.every(({ x, y }) => x >= 0 && x < 12 && y >= 0 && y < 12), true, "all of them on the board");
    const seen = first.filter(({ shown }) => shown).map(({ x, y }) => `${x},${y}`);
    same(new Set(seen).size, seen.length, "no two that are seen stand in one place");
    // Both are measured in one look: the sheet they are on is still growing for them.
    same(await page.evaluate(() => {
      const [stage, board] = [".reading-stage", ".things"].map((one) => document.querySelector(one).getBoundingClientRect());
      return board.left >= stage.left && board.top >= stage.top && board.right <= stage.right && board.bottom <= stage.bottom;
    }), true, "the board is inside its stage");
    // It changes while it is watched, and is made of the same squares.
    const was = await picture();
    await becomes(async () => (await picture()) !== was, true, "another picture after a while", 4000);
    same((await squares()).length, first.length, "made of the same squares");
    same(await app.locator(".things.done").count(), 0, "not read yet");
    // Read: the squares come together as a tick, the stage says so, and the lines come.
    await app.locator(".things.done").waitFor();
    const [found, tick] = await Promise.all([
      page.evaluate(() => [document.querySelector(".reading h3").innerText, document.querySelector(".reading p").innerText, document.querySelectorAll(".reading-stage.found").length]),
      squares(),
    ]);
    same(found, ["9 lines found", "€84.15", 1], "how many lines, what they come to, and a stage that says it is read");
    const ticked = tick.filter(({ shown }) => shown).length;
    same(ticked > 20 && ticked < seen.length, true, "a tick takes fewer squares than a picture");
    await app.locator(".paper-line").first().waitFor();
    same(await app.locator(".paper-line").count() > 3, true, "the lines of the receipt");
    same(page.errors, [], "errors");
  },
  "a photo of a receipt sent to the bot opens the app on its lines, to be split": async () => {
    const { page, app } = await alex();
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("button", { name: "Фото чека боту" }).click();
    const answer = page.locator(".note-card", { hasText: "A receipt? I’ll read what is on it, and you say who had what." });
    await answer.getByRole("button", { name: "Split it" }).click();
    // No question, nothing to choose: it reads, on the sheet that takes a receipt in.
    const scanner = app.locator(".sheet", { has: page.locator(".scan-sheet") });
    await becomes(text(scanner.locator("h2")), "Scan a receipt", "straight to the scanner");
    await scanner.locator(".reading").waitFor();
    same(await scanner.locator(".scan-choose").count(), 0, "nothing to choose");
    await becomes(text(step(app).locator(".step-title")), "Receipt", "its lines, to check", 12_000);
    same(await step(app).locator(".paper-line").count() > 3, true, "the lines of the receipt");
    // Turning back to the scanner is a choice again: the photo is not read a second time by itself.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(scanner.locator("h2")), "Scan a receipt", "back at the scanner");
    await scanner.locator(".scan-choose").waitFor();
    same(await scanner.locator(".reading").count(), 0, "it waits to be told");
    // Behind the scanner is the expense, on the way it was sent for.
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    same([await middle(app)(), await text(app.locator(".way-line"))()], ["Split by items in receipt", "Scan a receipt to assign items"], "to be split by what was bought, once it is read");
    // With the receipt read, it goes on to who had what.
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await becomes(text(step(app).locator(".step-title")), "Receipt", "read again, when asked", 12_000);
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "on to the people");
    same(page.errors, [], "errors");
  },

  "the bars of the month tell what a day cost": async () => {
    const { page, app } = await alex();
    // The month is on a card under the friends: into the middle of the screen with it, clear of the plus.
    await app.locator(".days-bars").evaluate((bars) => bars.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(800);
    const box = await app.locator(".days-bars").boundingBox();
    const today = new Date().getDate();
    const days = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    await page.mouse.move(box.x + (box.width * (today - 0.5)) / days, box.y + 30);
    if (!/^Today €\d/.test(await text(app.locator(".days-label"))())) throw new Error(`label: ${await text(app.locator(".days-label"))()}`);
    same(page.errors, [], "errors");
  },

  "a month of another year says its year, and from any month of before one tap leads back to this one": async () => {
    const { page, app } = await alex();
    const card = app.locator(".month");
    await card.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(800);
    const now = new Date();
    /** The title of the month so many months back: by its name alone in this year, and with the year in another. */
    const of = (back) => {
      const month = new Date(now.getFullYear(), now.getMonth() - back, 1);
      return `Spent in ${month.toLocaleString("en-US", { month: "long" })}${month.getFullYear() === now.getFullYear() ? "" : ` ${month.getFullYear()}`}`;
    };
    const title = text(card.locator(".month-title"));
    const [before, after] = [card.locator("header .icon-button").nth(0), card.locator("header .icon-button").nth(1)];
    const reset = card.locator(".days-now");
    /** Where the bars stand in the card, and how tall the title is: neither may change for a year or for the key. */
    const stands = () => card.evaluate((node) => [Math.round(node.querySelector(".days-bars").getBoundingClientRect().top - node.getBoundingClientRect().top), Math.round(node.querySelector(".month-title").getBoundingClientRect().height)]);
    const stood = await stands();
    same([await title(), await reset.count(), await after.isDisabled()], [of(0), 0, true], "this month by its name alone, with nothing to go back to");
    await before.click();
    await becomes(async () => [await title(), await reset.allInnerTexts(), await after.isDisabled()], [of(1), ["Today"], false], "a month back, and the way to today is there");
    same(await stands(), stood, "nothing has moved for it");
    // On to the last month of the year before: that one says which year it is of.
    for (let month = now.getMonth(); month > 0; month -= 1) await before.click();
    const last = of(now.getMonth() + 1);
    await becomes(title, last, "a month of last year");
    same([last.endsWith(` ${now.getFullYear() - 1}`), await stands(), await card.locator(".month-title").evaluate((node) => node.scrollWidth <= node.clientWidth)], [true, stood, true], "with its year, on one line, and the bars where they were");
    same([await before.getAttribute("aria-label"), await after.getAttribute("aria-label")],
      [new Date(now.getFullYear(), now.getMonth() - now.getMonth() - 2, 1).toLocaleString("en-US", { month: "long" }), now.getMonth() === 0 ? now.toLocaleString("en-US", { month: "long" }) : "January"], "each arrow is called by the month it leads to");
    await reset.click();
    await becomes(async () => [await title(), await reset.count(), await after.isDisabled()], [of(0), 0, true], "one tap, and it is this month again");
    same(await stands(), stood, "as it stood");
    same(page.errors, [], "errors");
  },

  "a long total fits a narrow phone": async () => {
    const { page, app } = await alex();
    await page.setViewportSize({ width: 320, height: 568 });
    await app.getByRole("button", { name: "Settings" }).click();
    await app.getByText("Main currency").click();
    await app.locator("#currency-search").fill("VND");
    await app.locator(".currencies .row").first().click();
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(text(app.locator(".hero h1 .sr").first()), "VND 1,891,918", "the total in dong, by its code: the app's typeface has no shape for its sign");
    const overflow = await app.locator(".hero-head").first().evaluate((head) => {
      const [title, button] = [head.querySelector(".rolling > span:last-child"), head.querySelector("button")];
      return title.getBoundingClientRect().right - button.getBoundingClientRect().left;
    });
    if (overflow > 0) throw new Error(`the total runs ${overflow}px into the button`);
    same(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
    same(page.errors, [], "errors");
  },

  "every way to share stands under the one sky of the app; and only the uneven one has scales, which lean to the heavier pile": async () => {
    const { page, app } = await alex();
    const bar = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--bar"));
    const lavender = await bar();
    await add(app);
    await arrived(app, ".compose");
    /** What the sky is painted with, what is written on it, and what Telegram draws over the app. */
    const sky = async () => [...(await app.locator(".compose .scenes").evaluate((sky) => [getComputedStyle(sky).backgroundImage, getComputedStyle(sky.querySelector(".compose-title")).color])), await bar()];
    const first = await sky();
    same([first[0].startsWith("linear-gradient("), first[2]], [true, lavender], "it is the lavender of the app, and so is what Telegram draws over it");
    for (const name of ["Income", "Your own expense", "Split evenly", "Split by items in receipt", "Split unevenly", "Pay for someone"]) {
      await turn(app, name);
      same(await sky(), first, `the same over "${name}"`);
    }

    // The uneven way has what no other has: a pair of scales between its two cats.
    await turn(app, "Split unevenly");
    same(await app.locator(".compose .scenes-slide").evaluateAll((all) => all.map((slide) => slide.querySelectorAll(".scene-scales").length)), [0, 0, 0, 0, 1, 0], "only this way has scales");
    const uneven = app.locator('.compose .scenes-slide[data-scene="amounts"]');
    const pans = () => uneven.locator(".scene-pan").evaluateAll((all) => all.map((pan) => Math.round(pan.getBoundingClientRect().top)));
    // They lean now to one side, now to the other, as the coins go over.
    const leans = new Set();
    for (let i = 0; i < 40 && leans.size < 2; i += 1) {
      const [mine, theirs] = await pans();
      if (mine !== theirs) leans.add(mine > theirs ? "mine" : "theirs");
      await page.waitForTimeout(150);
    }
    same([...leans].sort(), ["mine", "theirs"], "while it plays they lean to one pile and then to the other");
    // Standing still, beside the one in the middle, they lean to the larger pile, and every pile lies on its pan.
    await turn(app, "Pay for someone");
    await page.waitForTimeout(700);
    const still = await uneven.evaluate((slide) => {
      const box = (element) => element.getBoundingClientRect();
      const pans = [...slide.querySelectorAll(".scene-pan")].map(box);
      const unit = pans[0].width / 14;
      const coins = [...slide.querySelectorAll(".scene-coin")].filter((coin) => Number(getComputedStyle(coin).opacity) > 0.5).map(box);
      return pans.map((pan) => {
        const lying = coins.filter((coin) => coin.left >= pan.left && coin.right <= pan.right);
        // The plate is the last two squares of the pan but one: the lowest coin lies on it.
        return { top: Math.round(pan.top), coins: lying.length, gap: lying.length ? Math.round(Math.max(...lying.map((coin) => coin.bottom)) - (pan.bottom - 2 * unit)) : 0 };
      });
    });
    same([still.map(({ coins }) => coins), still.map(({ gap }) => gap), still[0].top > still[1].top], [[3, 1], [0, 0], true], "three coins on the lower pan, one on the higher, each pile on its plate");

    same(page.errors, [], "errors");
  },

  "the ways to share an expense stand side by side at its top: the one in the middle plays its scene, and is what is saved": async () => {
    const { page, app } = await alex();
    await add(app);
    const slides = app.locator(".compose .scenes-slide");
    await becomes(() => slides.count(), 6, "a scene for each way, and one for money that comes in");
    const line = text(app.locator(".compose .way-line"));
    same([await middle(app)(), await line()], ["Your own expense", "Track your expense or swipe to split"], "a new expense is the user's own");
    same(await app.locator(".scenes-dots [role=tab]").evaluateAll((dots) => dots.map((dot) => `${dot.getAttribute("aria-label")}${dot.getAttribute("aria-selected") === "true" ? " ✓" : ""}`)),
      ["Income", "Your own expense ✓", "Split evenly", "Split by items in receipt", "Split unevenly", "Pay for someone"], "the dots under the plank name them, and one is on");
    same(await slides.evaluateAll((all) => all.map((slide) => slide.inert)), [true, false, true, true, true, true], "only the one in the middle answers a finger");
    // A scene of a way nobody is in yet is a picture and no more. A figure over its coins was read as a share of the expense being typed under it.
    const written = await app.locator(".compose .scenes-slide .scene").evaluateAll((all) => all.map((scene) => scene.textContent.trim()));
    same([written.length, written.join("")], [4, ""], "the scenes of the ways to share have nothing written in them");
    // Where the coins of a scene are, as one line: it changes while the scene plays.
    const coins = (slide) => slide.locator(".scene-coin").evaluateAll((all) => all.map((coin) => `${coin.style.transform}${coin.style.opacity}`).join());
    const playing = async (slide) => {
      const seen = new Set();
      for (let i = 0; i < 12; i += 1) {
        seen.add(await coins(slide));
        await page.waitForTimeout(250);
      }
      return seen.size > 1;
    };

    // Dragged, the plank moves on by one way, however far it was dragged; and nothing is asked by that.
    await arrived(app, ".compose");
    await drag(page, app.locator(".compose .scenes"), -260);
    await becomes(middle(app), "Split evenly", "the next way is in the middle");
    same(await line(), "Choose who is in it", "nobody is in it yet: it asks who");
    same([await playing(slides.nth(2)), await playing(slides.nth(3))], [true, false], "the one in the middle plays, the one beside it stands still");
    // In its scene three cats end up with the same; the two beside the user's are nobody yet.
    same(await slides.nth(2).locator(".scene-seat").count(), 3, "three cats");
    await drag(page, app.locator(".compose .scenes"), -260);
    await becomes(middle(app), "Split by items in receipt", "the third");
    same(await line(), "Scan a receipt to assign items", "by items there is nothing to hand out before a receipt");
    same(await app.locator(".scenes-dots .on").count(), 1, "one dot is on");
    await drag(page, app.locator(".compose .scenes"), 30);
    await page.waitForTimeout(400);
    same(await middle(app)(), "Split by items in receipt", "a short drag falls back");
    // Two drags, the second before the plank has come to rest from the first: two ways back, not one.
    await drag(page, app.locator(".compose .scenes"), 260);
    await drag(page, app.locator(".compose .scenes"), 260);
    await becomes(middle(app), "Your own expense", "a turn made while the plank is still on its way counts as well");
    // Past the last one the plank gives a little and comes back.
    await turn(app, "Pay for someone");
    await drag(page, app.locator(".compose .scenes"), -200);
    await page.waitForTimeout(400);
    same(await middle(app)(), "Pay for someone", "there is nothing after it");
    same(await app.locator(".flow").count(), 0, "letting go of the plank is not a tap on it: nothing was asked");

    // A tap on the scene in the middle is what asks. Who is in it is a sheet under the plank, and whoever is ticked there stands on the plank at once.
    await turn(app, "Split evenly");
    await who(app).click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "a tap on the scene asks who is in it");
    same(await low(app), true, "as a sheet under the plank");
    const cats = () => app.locator(".compose .scenes-slide.on .bench-seat").count();
    await becomes(cats, 1, "the user's cat, ticked from the start");
    await person(app, "Mila");
    await becomes(cats, 2, "Mila's cat is on the plank at once");
    await person(app, "Boris");
    await becomes(cats, 3, "and Boris's");
    await person(app, "Boris");
    await becomes(cats, 2, "and off again");
    await next(app);
    same(await low(app), true, "who paid is a sheet too");
    await person(app, "Mila");
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(line, "Mila paid, split evenly between 2 people", "who is in it, under the name of the way");

    // Each way keeps its own: turning to another takes nothing away, and a way not set up yet begins with the same company.
    await page.keyboard.type("40");
    await turn(app, "Split unevenly");
    await becomes(line, "Set each person’s share", "the same two, and what this way still needs");
    same(await cats(), 2, "both on the plank");
    await turn(app, "Pay for someone");
    await becomes(line, "Confirm who paid, and for whom", "two of them, one paid: it can only be Mila who paid for the user, and that is to be confirmed");
    await turn(app, "Your own expense");
    await becomes(cats, 1, "alone on the plank");
    // The nought that stood there before anything was typed is still seen leaving for a moment.
    await becomes(async () => [(await text(app.locator(".compose-sum"))()).replace(/\s+/g, ""), await app.locator(".compose .scenes-slide.on .bench-free").count()], ["€40", 1], "the amount stays, and there is a free place again");
    await turn(app, "Split evenly");
    await becomes(line, "Mila paid, split evenly between 2 people", "as it was left");
    // What is in the middle is what the key saves.
    await save(app);
    await becomes(debtsOf(app), ["You Mila €20"], "saved as the split it showed");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // A narrow phone has the same scenes, with smaller pictures that still fit.
    await add(app);
    await turn(app, "Split by items in receipt");
    await page.setViewportSize({ width: 320, height: 568 });
    await becomes(() => app.locator(".compose .scenes-slide.on .scene").evaluate((scene) => scene.offsetWidth <= scene.parentElement.clientWidth), true, "the scene fits its slide");
    same(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll of the page");
    same(await app.locator(".compose .keypad").evaluate((keys) => keys.getBoundingClientRect().bottom <= document.querySelector(".app").getBoundingClientRect().bottom + 1), true, "the keys are all on the screen");
    same(page.errors, [], "errors");
  },

  "a keyboard coming up doesn't turn a tall phone into a short one, and what is typed stays where it stands": async () => {
    const { page, app } = await alex();
    const short = () => page.evaluate(() => document.documentElement.hasAttribute("data-short"));
    same(await short(), false, "a tall phone");
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await app.locator(".compose-title").click();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "expense-title", "the title is typed into at once");
    const top = () => page.evaluate(() => [".compose-title", ".compose-paper"].map((part) => Math.round(document.querySelector(part).getBoundingClientRect().top)));
    // The paper of the note is under the heading in a moment.
    await page.waitForTimeout(400);
    await rest(page, ".compose-title, .compose-paper");
    const hung = await top();
    // The keyboard: Telegram leaves the app only the room above the keys.
    await page.setViewportSize({ width: 390, height: 440 });
    await page.waitForTimeout(300);
    same([await short(), await top()], [false, hung], "still a tall phone, and the heading and the paper under it stand where they did");
    same(await page.evaluate(() => document.querySelector("#expense-title").getBoundingClientRect().bottom < innerHeight), true, "the title is above the keys");
    // The keyboard goes, and comes again: nothing changes its mind.
    await page.setViewportSize({ width: 390, height: 780 });
    await page.setViewportSize({ width: 390, height: 440 });
    await page.waitForTimeout(200);
    same(await short(), false, "tall as before");
    // With no field in use the same low window is a short phone, and a tall one when it grows back.
    await page.setViewportSize({ width: 390, height: 780 });
    await app.getByRole("button", { name: "Done" }).click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await page.setViewportSize({ width: 390, height: 600 });
    await becomes(short, true, "a short phone");
    await page.setViewportSize({ width: 390, height: 780 });
    await becomes(short, false, "a tall phone again");
    same(page.errors, [], "errors");
  },

  "under Telegram's own buttons every screen begins right below them: the room for them is counted once": async () => {
    const { page, app } = await alex({ framed: true });
    // What Telegram draws takes a hundred pixels at the top here. Where something of a screen begins, measured from the top of the app.
    const TOP = 100;
    const at = (selector) => page.evaluate((query) => {
      const all = [...document.querySelectorAll(query)].filter((node) => !node.closest("[inert]"));
      const node = all[all.length - 1];
      return node ? Math.round(node.getBoundingClientRect().top - document.querySelector(".app").getBoundingClientRect().top) : null;
    }, selector);
    /** Begins under the buttons, and no further down than `slack` pixels below them. */
    const under = async (selector, slack, what) => {
      await app.locator(selector).last().waitFor();
      await page.waitForTimeout(700);
      await rest(page, selector);
      const top = await at(selector);
      same(top >= TOP && top <= TOP + slack, true, `${what}: begins at ${top}`);
    };
    const back = async () => {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.waitForTimeout(500);
    };
    same(await page.getByRole("button", { name: "Close", exact: true }).count(), 1, "on the first screen Telegram offers the way out");
    await under(".hero-head", 24, "the home page");
    // The card of a split: its pencil and bin, then its name.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await under(".split .header-actions .icon-button", 12, "the buttons of a split");
    await under(".split-head", 70, "the head of a split");
    same(await app.getByRole("button", { name: "Back", exact: true }).count(), 0, "the app draws no way back of its own");
    // A tall sheet hangs right under the buttons: the whole receipt, on a phone too low for it.
    await page.setViewportSize({ width: 390, height: 620 });
    await app.locator(".split .paper-more").click();
    await app.locator(".sheet .paper-total").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".sheet");
    same(await page.evaluate(() => {
      const [sheet, list, app] = [document.querySelector(".sheet"), document.querySelector(".sheet .scroll"), document.querySelector(".app")];
      return { top: Math.round(sheet.getBoundingClientRect().top - app.getBoundingClientRect().top), scrolled: list.scrollHeight > list.clientHeight };
    }), { top: TOP + 8, scrolled: true }, "it begins a little under the buttons, and the rest of the receipt is scrolled to");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await page.setViewportSize({ width: 390, height: 780 });
    await page.waitForTimeout(300);
    await back();
    // The card of an expense of one's own.
    await app.locator(".feed .row", { hasText: "Coffee and a croissant" }).first().click();
    await under(".expense .header-actions .icon-button", 12, "the buttons of an expense");
    await under(".expense .split-head", 70, "the head of an expense");
    await back();
    // A friend's page begins with their name, a new friend's with their cat: a header with nothing to show takes no room.
    await app.locator(".home-page .list .row").first().click();
    await under(".friend .header h1", 20, "the name of a friend");
    await back();
    await app.locator(".add-friend").first().click();
    await under(".newfriend-place", 8, "the cat of a new friend");
    await back();
    // A new expense: its sky lies under what Telegram draws, and what stands in its corners and on its plank begins below that.
    await add(app);
    await under(".compose-tools .icon-button", 12, "the scan button of a new expense");
    await under(".compose .scenes-slide.on .cat", 70, "the cat of a new expense");
    // Who is in it is a sheet under the plank: Telegram draws nothing there, and no room is kept for it.
    await who(app).click();
    await step(app).locator(".step-title").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".compose .scenes, .step-title");
    const plank = await page.evaluate(() => Math.round(document.querySelector(".compose .scenes").getBoundingClientRect().bottom - document.querySelector(".app").getBoundingClientRect().top));
    const asked = await at(".step-title");
    same(asked >= plank && asked <= plank + 24, true, `the question of a sheet begins under the plank: ${asked}, the plank ends at ${plank}`);
    // A step that takes the whole screen begins under the buttons like any screen. The scanner is not one: it is a sheet at the bottom, and what it reads is.
    await back();
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await under(".step-head .icon-button", 12, "the bin of a whole step");
    // What a step says at its top stands in the row of Telegram's buttons, between the two, in the middle of the screen: not above
    // that row, where the phone has its clock, and not in a strip of its own under it.
    // The way back from what was read leads to the sheet it was asked for on, and from there to the expense.
    await back();
    await app.locator(".scan-sheet").waitFor();
    await back();
    await app.locator(".scan-sheet").waitFor({ state: "detached" });
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await becomes(text(step(app).locator(".step-title")), "Receipt", "a receipt to share, read anew");
    await next(app);
    await person(app, "Mila");
    await next(app);
    await becomes(text(step(app).locator(".step-head p")), "Step 1 of 2", "the first of two is asked what they had");
    await page.waitForTimeout(700);
    await rest(page, ".step-head p");
    const said = await step(app).locator(".step-head").evaluate((head) => {
      const [app, row, words] = [head.closest(".app").getBoundingClientRect(), head.getBoundingClientRect(), head.querySelector("p").getBoundingClientRect()];
      return { middle: Math.round((words.left + words.right - app.left - app.right) / 2), from: Math.round(words.top - app.top), to: Math.round(words.bottom - app.top), ends: Math.round(row.bottom - app.top) };
    });
    same(said, { middle: 0, from: 54, to: TOP, ends: TOP }, "it stands in the row of Telegram's buttons, in the middle, and the head ends with that row");
    await under(".items .step-title", 12, "what the step asks");
    same(page.errors, [], "errors");
  },

  "a sheet as tall as what is in it still ends under Telegram's buttons, and the rest of it is scrolled to": async () => {
    const { page, app } = await alex({ framed: true });
    // What Telegram draws takes a hundred pixels at the top here. A sheet ends eight under that, where a tall one hangs from.
    const TOP = 100;
    const sheet = () => page.evaluate(() => {
      const [sheet, list, app] = [document.querySelector(".sheet"), document.querySelector(".sheet .scroll"), document.querySelector(".app").getBoundingClientRect()];
      const box = sheet.getBoundingClientRect();
      return { top: Math.round(box.top - app.top), bottom: Math.round(app.bottom - box.bottom), scrolled: list.scrollHeight > list.clientHeight + 1 };
    });
    // Everything of a receipt is one person's: what their share is made of is a long list.
    await split(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await person(app, "Boris");
    await next(app);
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await next(app);
    await step(app).locator(".step-tools .link").click();
    await next(app);
    await app.locator(".review .row").last().waitFor();
    // On a phone with room for it the sheet is as tall as its list, and nothing of it is scrolled.
    await app.locator(".review .row").last().click();
    await app.locator(".sheet .breakdown-total").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".sheet");
    const whole = await sheet();
    same([whole.top > TOP + 8, whole.bottom, whole.scrolled], [true, 0, false], `with room for it, a sheet is as tall as what is in it: it begins at ${whole.top}`);
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    // On a lower one there is more of the list than room under the buttons: the sheet ends there, and the list is scrolled.
    await page.setViewportSize({ width: 390, height: 560 });
    await page.waitForTimeout(300);
    await app.locator(".review .row").last().click();
    await app.locator(".sheet .breakdown").waitFor();
    await page.waitForTimeout(700);
    await rest(page, ".sheet");
    same(await sheet(), { top: TOP + 8, bottom: 0, scrolled: true }, "a long one ends a little under the buttons, its handle and its name clear of them");
    // The end of the list is reached by scrolling, over the bottom of the phone.
    same(await page.evaluate(() => {
      const list = document.querySelector(".sheet .scroll");
      list.scrollTop = list.scrollHeight;
      return Math.round(document.querySelector(".app").getBoundingClientRect().bottom - document.querySelector(".sheet .breakdown-total").getBoundingClientRect().bottom) > 0;
    }), true, "and what it comes to is the last thing in it");
    same(page.errors, [], "errors");
  },

  "money on its way back is a coin in squares, and a picked block of a split stays on the ground": async () => {
    const { page, app } = await alex();
    // A payback: its card shows the coin going from one cat to the other, drawn like everything else.
    await drag(page, app.locator(".home-page .row", { hasText: "Mila" }), -190);
    await app.locator(".coin").waitFor();
    await page.waitForTimeout(1400);
    await drag(page, app.locator(".coin"), 260);
    await becomes(debt(app, "Mila"), "Mila settled up", "paid back");
    await app.locator(".feed .row", { hasText: "paid you back" }).first().click();
    await app.locator(".handover").waitFor();
    same(await app.locator(".handover-coin svg").count(), 1, "the coin is drawn in squares");
    same(/\p{Extended_Pictographic}/u.test(await app.locator(".handover").innerText()), false, "no emoji as the phone draws it");
    // It is played out, and by the browser: the coin goes across, up and down, and turns over on the way. A tap plays it again.
    same(await app.locator(".handover-toss, .handover-arc, .handover-coin").evaluateAll((parts) => parts.map((part) => part.getAnimations().map((animation) => animation.animationName).join())),
      ["handover-across", "handover-arc", "handover-turn"], "thrown, not rolled: three movements the browser plays together");
    same(await text(app.locator(".handover"))(), "Mila You", "from who paid to who got it, by name");
    same(await app.locator(".split .hero-ground").count(), 1, "the two stand on the ground the card's sky ends with");
    await app.locator(".handover").click();
    await becomes(() => app.locator(".handover.again").count(), 1, "a tap plays it again");
    // The button of a short card comes right after what it says, not across an empty page.
    const gap = await page.evaluate(() => {
      const [page, foot] = [document.querySelector(".split-page"), document.querySelector(".split .footer")];
      return Math.round(foot.getBoundingClientRect().top - page.getBoundingClientRect().bottom);
    });
    same(gap >= 0 && gap < 8, true, `the button follows the card: ${gap}`);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".handover").waitFor({ state: "detached" });

    // What was paid back can be put right, on a sheet of its own: how much it was, and which of the two paid. The other is told in words about a payback.
    await clearNotes(page);
    await (await far(app.locator(".feed"), "You paid Boris back")).click();
    await app.locator(".handover").waitFor();
    same([await text(app.locator(".split .card-amount"))(), await text(app.locator(".handover"))()], ["€50", "You Boris"], "what Alex paid Boris back");
    await app.locator(".split .header").getByRole("button", { name: "Edit" }).click();
    const change = app.locator(".sheet", { hasText: "Change payback" });
    await change.waitFor();
    same(await change.getByRole("radio", { checked: true }).innerText(), "I paid", "who paid, as it was");
    same(await typedIn(page, ".sheet")(), "€50", "and how much");
    await page.keyboard.press("Enter");
    await change.waitFor({ state: "detached" });
    same(await page.locator(".note-card").count(), 0, "nothing changed: nothing saved, nobody told");
    await app.locator(".split .header").getByRole("button", { name: "Edit" }).click();
    await change.waitFor();
    await page.keyboard.press("Backspace");
    await page.keyboard.type("5");
    await page.keyboard.press("Enter");
    await change.waitFor({ state: "detached" });
    await becomes(text(app.locator(".split .card-amount")), "€55", "the new amount on the card");
    await becomes(async () => (await text(app.locator(".history li").first())()).startsWith("You changed it Amount: €50 → €55"), true, "its history says what changed, in words about a payback");
    // Boris is told what it was and what it is, and nothing about owing it.
    await page.locator(".note-card", { hasText: "Alex changed what was paid back to you: €50 → €55." }).waitFor();
    same(await page.locator(".note-card", { hasText: "You owe" }).count(), 0, "no word of a debt in it");
    await clearNotes(page);
    // The other way round: it was Boris who paid.
    await app.locator(".split .header").getByRole("button", { name: "Edit" }).click();
    await change.waitFor();
    await change.getByRole("radio", { name: "Boris paid" }).click();
    await page.keyboard.press("Enter");
    await change.waitFor({ state: "detached" });
    await becomes(text(app.locator(".handover")), "Boris You", "the coin goes the other way");
    await becomes(async () => (await text(app.locator(".history li").first())()).startsWith("You changed it Who paid: You → Boris"), true, "and the history says who paid now");
    await page.locator(".note-card", { hasText: "Alex turned a payback around: €55 now counts as paid by you." }).waitFor();
    await clearNotes(page);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".handover").waitFor({ state: "detached" });

    // A split: a block that is picked changes colour together with the name under it, and doesn't leave the ground.
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.locator(".podium-place").first().waitFor();
    await page.waitForTimeout(1200);
    const dan = app.locator(".podium-place", { hasText: "Dan" });
    const ground = () => dan.evaluate((place) => Math.round(place.getBoundingClientRect().bottom));
    const before = await ground();
    await dan.click();
    same(await ground(), before, "the block stayed where it stands");
    await becomes(() => dan.getAttribute("aria-pressed"), "true", "Dan's block is the one");
    same(await dan.evaluate((place) => {
      const [block, name] = [place.querySelector(".podium-block"), place.querySelector(".podium-name")].map((part) => getComputedStyle(part));
      return [block.transitionDuration, name.transitionDuration.split(",")[0].trim(), block.transitionProperty, name.transitionProperty.split(",")[0].trim()];
    }), ["0.16s", "0.16s", "background-color", "background-color"], "block and name change colour as one");
    await becomes(async () => dan.evaluate((place) => getComputedStyle(place.querySelector(".podium-block")).backgroundColor === getComputedStyle(place.querySelector(".podium-name")).backgroundColor), true, "and end up the same colour");
    // A long sum is written smaller rather than cut off by its block.
    same(await app.locator(".podium-block b").evaluateAll((sums) => sums.every((sum) => sum.scrollWidth <= sum.parentElement.clientWidth)), true, "every sum is within its block");
    // On a long card the button waits at the bottom while the card scrolls under it.
    const stuck = await page.evaluate(() => {
      const [scroll, foot] = [document.querySelector(".split > .scroll"), document.querySelector(".split .footer")];
      return [scroll.scrollHeight > scroll.clientHeight, Math.round(scroll.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom)];
    });
    same(stuck, [true, 0], "the button of a long card stays at the bottom");
    same(page.errors, [], "errors");
  },

  "the sign of the currency is text among the digits, and a long amount gets smaller where it stands": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    const line = () => page.evaluate(() => {
      const row = document.querySelector(".compose .typed");
      const text = row.querySelector(".typed-line");
      const sign = row.querySelector(".typed-currency");
      const [around, box] = [row.getBoundingClientRect(), text.getBoundingClientRect()];
      return {
        // Without the digits on their way out.
        text: [...text.children].filter((part) => getComputedStyle(part).position !== "absolute").map((part) => part.textContent).join(""),
        size: parseFloat(getComputedStyle(text).fontSize),
        sign: parseFloat(getComputedStyle(sign).fontSize),
        plain: getComputedStyle(sign).backgroundColor === "rgba(0, 0, 0, 0)",
        middle: Math.round(box.top + box.height / 2 - around.top),
        centred: Math.abs(box.left - around.left - (around.right - box.right)) <= 1,
        fits: box.left >= around.left - 1 && box.right <= around.right + 1,
      };
    });
    const short = await line();
    same([short.text, short.size, short.sign, short.plain], ["€0", 56, 56, true], "the sign is set like the digits, with no plate under it");
    await page.keyboard.type("123456");
    await becomes(async () => (await line()).text, "€123,456", "six digits");
    same((await line()).size, 56, "still as large: it fits");
    await page.keyboard.type("7.89");
    await becomes(async () => (await line()).text, "€1,234,567.89", "a long amount");
    const long = await line();
    same(long.size < 56 && long.size >= 22, true, `set smaller: ${long.size}`);
    same([long.sign, long.middle, long.centred, long.fits], [long.size, short.middle, true, true], "the sign with it, on the same height, in the middle, within its place");
    // Every digit is as wide as any other: another one in its place moves nothing.
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("11");
    await becomes(async () => (await line()).text, "€1,234,567.11", "other digits");
    same((await line()).size, long.size, "the same size with narrow digits");
    // A narrower place, and the line is set again.
    await page.setViewportSize({ width: 320, height: 780 });
    await becomes(async () => (await line()).size < long.size, true, "smaller on a narrow phone");
    same((await line()).fits, true, "and within its place");
    // Letters where there is no sign are as large as the digits, on their line; the whole line gets smaller for them.
    await page.setViewportSize({ width: 390, height: 780 });
    await app.locator(".typed-currency").click();
    await app.locator("#currency-search").fill("RSD");
    await app.locator(".currencies .row").first().click();
    await becomes(text(app.locator(".typed-currency")), "RSD", "the letters of the dinar");
    const letters = await line();
    same([letters.sign, letters.fits, letters.middle], [letters.size, true, short.middle], "letters as large as the digits, within the line");
    // A currency without hundredths takes a sum with cents as what it comes to there: the screen stays, and shows what will be saved.
    await page.keyboard.press("Backspace");
    await becomes(async () => (await line()).text.replace(/\s+/g, " "), "RSD 1,234,567.10", "one place typed after the point, the other still to come");
    await app.locator(".typed-currency").click();
    await app.locator("#currency-search").fill("yen");
    await app.locator(".currencies .row").first().click();
    await becomes(async () => (await line()).text, "¥1,234,567", "yen have no hundredths");
    same(await app.locator(".compose .keypad").count(), 1, "the screen is still there");
    same(page.errors, [], "errors");
  },

  "the card of a split shows who paid, whose share is what, and the receipt": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await becomes(text(app.locator(".split-stand")), "You lent €57.33", "what it means for Alex");
    // Under what it was called its kind, on the tag the kind has where an expense is typed, and when. What it came to stands large under the head, and what it means for the user on a plate of its own.
    same([await text(app.locator(".split .card-amount"))(), await text(app.locator(".split .split-when .kind-name"))()], ["€84.15", "Food"], "the total, and the category on its tag");
    same(/\d{1,2}:\d\d/.test(await text(app.locator(".split .split-when"))()), true, "the day, with the time of day");
    same(await app.locator(".split-head .split-stand").count(), 0, "the upshot is not among them");
    same(await text(app.locator(".split-mode"))(), "Split by items between 4", "how it was divided");
    // Who paid is said over that cat, and what the others owe is their share on the blocks: neither is listed again under the card.
    same([await app.locator(".payer").count(), await app.locator(".debt").count()], [0, 0], "no lists that repeat the blocks");
    // The receipt: a few lines on the card, all of them one tap away, each with the cats of those who had it.
    await becomes(() => app.locator(".split-page .paper .paper-line").count(), 3, "the first lines of the receipt");
    same(await text(app.locator(".split-page .paper-more"))(), "6 more lines", "and under them, how many more it has");
    await app.locator(".split-page .paper-more").click();
    const sheet = app.locator(".sheet", { hasText: "The whole receipt, 9 lines" });
    await sheet.waitFor();
    same(await sheet.locator(".paper-line").count(), 9, "every line");
    same(await sheet.locator(".paper-line", { hasText: "Sparkling water" }).locator(".avatar").count(), 4, "water was shared by four");
    same(await text(sheet.locator(".paper-line.charge"))(), "Service 10% Shared by everyone in proportion €7.65", "how the service is shared");
    // A line that several people had leads to a sheet over the receipt: the way it was shared, who had it, and what that came to. The reader comes first.
    const shared = app.locator(".sheet", { has: page.locator(".shared-line") });
    const how = async (line) => {
      await sheet.locator(".paper-line", { hasText: line }).click();
      await shared.waitFor();
      const said = [await text(shared)(), await shared.locator(".shared-parts li").count(), await shared.locator(".shared-bar i").count()];
      await page.keyboard.press("Escape");
      await shared.waitFor({ state: "detached" });
      return said;
    };
    same(await how("Aperol spritz"), ["Aperol spritz €15 2 × €7.50 Split equally between 2 Mila €7.50 Boris €7.50", 2, 2], "the two who shared the spritz, with no count of parts that says nothing");
    const water = await how("Sparkling water");
    same([water[0].startsWith("Sparkling water €3.50 Split equally between 4 You €0.8"), water[1], water[2]], [true, 4, 4], "the user first of the four");
    const service = await how("Service");
    same([service[0].startsWith("Service 10% €7.65 Split in proportion to everyone’s items You "), service[1], /\d%/.test(service[0])], [true, 4, true], "everyone's cut of the service, with the percent it is of it");
    same(await text(sheet.locator(".paper-total"))(), "Total €84.15", "and what it comes to");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    // One person's part: what they had, their cut of the service, and the share it adds up to.
    // What it comes to stands at the top of the part, over the list of what they had: a long receipt is not read through to get to it.
    await becomes(async () => (await text(app.locator(".split-part"))()).startsWith("You 32% of the bill Share €26.82 paid €84.15 You get €57.33 back Margherita €9"), true, "the user's own part is open, with what comes back at its top and what that is made of");
    same(await app.locator(".split-part li", { hasText: "paid" }).count(), 0, "what they paid is not a line among what they had");
    same(await app.locator(".split-part-slip > *").evaluateAll((parts) => parts.map((part) => (part.tagName === "UL" ? "what they had" : part.className))), ["split-part-head", "split-part-sum", "what they had"], "the list comes last");
    // Over each cat that paid stands how much: next to a share, the word alone read as if the share were what they paid.
    same(await app.locator(".podium-paid").allInnerTexts().then((marks) => marks.map((mark) => mark.replace(/\s+/g, " "))), ["paid €84.15"], "the one who paid, and how much");
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await becomes(async () => (await text(app.locator(".split-part"))()).startsWith("Mila 27% of the bill Share €22.97 Owes you €22.97 Quattro formaggi €12.50"), true, "Mila's part, with what she owes at its top");
    same((await text(app.locator(".split-part"))()).endsWith("Service 10% €2.09"), true, "and her cut of the service at the end of what she had");
    // The slip points at her block.
    const [point, block] = [await app.locator(".split-part-point").boundingBox(), await app.locator(".podium-place.on").boundingBox()];
    same(Math.abs(point.x + point.width / 2 - (block.x + block.width / 2)) <= 1, true, "it hangs from the block that is picked");
    // What a friend owes leads to that friend: that is where it is paid back.
    await app.locator(".podium-place", { hasText: "Dan" }).click();
    await becomes(text(app.locator(".split-part-upshot")), "Owes you €12.51", "what Dan owes, at the top of his part");
    await app.locator(".split-part-upshot").click();
    await becomes(text(app.locator(".friend-head")), "Dan owes you €33.31", "Dan's page, with all he owes");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    // As Boris: the same split from the other side.
    await page.locator(".stage-people button:visible", { hasText: "Boris" }).click();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await becomes(text(app.locator(".split-stand")), "You owe €21.85", "what it means for Boris");
    same(await text(app.locator(".podium-place", { has: page.locator(".podium-paid") }))(), "paid €84.15 €26.82 Alex", "who paid, by name");
    await becomes(text(app.locator(".split-part-upshot")), "You owe Alex €21.85", "and what Boris owes him, which leads to where it is paid back");
    same(page.errors, [], "errors");
  },

  "a category of one's own: made on the way, renamed, removed and brought back": async () => {
    const { page, app } = await alex();
    const screen = app.locator(".category-screen");
    const saveIt = () => screen.getByRole("button", { name: "Save" });
    const picture = text(app.locator(".category-preview .sr"));
    const button = (emoji) => screen.locator(".pictures-row button", { hasText: emoji }).first();
    const first = text(app.locator(".feed .swipe .row", { hasText: "€42" }));
    await add(app);
    await page.keyboard.type("42");
    await app.locator(".compose-kind").click();
    await app.locator(".category.new").click();
    // It is made on a screen of its own, and not on a sheet. A name that is taken can't be saved.
    // Going back leaves that screen, and only that: the kinds stay where they are.
    await screen.waitFor();
    same(await app.locator(".sheet").count(), 0, "a screen, and no sheet");
    await app.locator("#category-title").fill("food");
    await screen.getByText("There is a category with this name already").waitFor();
    same(await saveIt().isDisabled(), true, "a taken name can't be saved");
    await page.keyboard.press("Escape");
    await screen.waitFor({ state: "detached" });
    same(await app.locator(".bubbles").count(), 1, "the field of categories is still open");

    await app.locator(".category.new").click();
    await app.locator("#category-title").fill("Fishing trips");
    // The name says what the picture is, for as long as nobody has picked one.
    await becomes(picture, "🎣", "a new category gets the picture its name says");
    same(await button("🛒").isDisabled(), true, "a picture another category has can't be taken");
    // A word finds the emoji that is called so: not only the pictures offered, any the phone can draw. Letters alone are no picture.
    const listed = () => screen.locator(".pictures-row button .sr").allInnerTexts();
    await app.locator("#category-emoji").fill("fish");
    await becomes(async () => (await listed()).slice(0, 3), ["🐟", "🍣", "🎣"], "the fish, and what else is known by that word");
    same([await picture(), (await listed()).includes("🛒")], ["🎣", false], "letters change nothing, and what isn't called so is not listed");
    await app.locator("#category-emoji").fill("RENT");
    await becomes(async () => (await listed())[0], "🏠", "a word of money finds what an expense called so would get");
    await app.locator("#category-emoji").fill("no such thing");
    await becomes(text(app.locator(".pictures-empty")), "Nothing found", "nothing is called that");
    await app.locator(".pictures-find .search-clear").click();
    await becomes(async () => (await listed()).slice(0, 2), ["🛒", "🍽️"], "cleared, the field leaves the pictures as they were");
    // The key that ends the typing takes the first one found. It doesn't save the category: that is another button.
    await app.locator("#category-emoji").fill("pizza");
    await becomes(async () => (await listed())[0], "🍕", "found");
    await app.locator("#category-emoji").press("Enter");
    await becomes(picture, "🍕", "Enter takes the first one found");
    same([await app.locator("#category-emoji").inputValue(), await screen.count()], ["", 1], "the word is gone with the choice, and the screen stays");
    // A picture picked by hand is kept, whatever the name goes on to say.
    await app.locator("#category-title").fill("Fishing");
    await page.waitForTimeout(300);
    same(await picture(), "🍕", "the name no longer says what the picture is");
    await app.locator("#category-title").fill("Fishing trips");
    // Any emoji of the keyboard can be the picture as it is.
    await app.locator("#category-emoji").fill("🧑‍🍳");
    await becomes(picture, "🧑‍🍳", "an emoji typed by hand");
    same(await app.locator("#category-emoji").inputValue(), "", "and the field is empty for a word again");
    await button("🎣").click();
    same([await picture(), await button("🎣").getAttribute("aria-pressed")], ["🎣", "true"], "one tap takes a picture, and it is marked among the rest");
    await saveIt().click();
    await becomes(async () => [await screen.count(), await app.locator(".bubbles").count()], [0, 0], "the screen closes, and the field with it");
    await becomes(text(app.locator(".compose-kind")), "🎣 Fishing trips", "the new category is chosen at once");
    await save(app);
    await becomes(first, "🎣 My Fishing trips €42", "the expense has it, and is called after it while it has no name of its own");

    // Renamed in the settings: the expense follows.
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Categories").click();
    const line = (name) => app.locator(".categories-page .row", { hasText: name });
    const rows = app.locator(".categories-page .row");
    same([await text(rows.nth(-2))(), await text(rows.last())()], ["🎣 Fishing trips", "🙂 Other"], "one's own come after the built-in ones, and Other closes the list");
    await line("Fishing trips").click();
    await screen.waitFor();
    await page.waitForTimeout(400);
    same([await page.evaluate(() => document.activeElement?.id ?? ""), await picture()], ["", "🎣"], "one that is there already is shown as it is, and not typed into until asked");
    await app.locator("#category-title").fill("Fishing");
    await page.waitForTimeout(300);
    same(await picture(), "🎣", "the picture it has is its own, whatever the new name says");
    await saveIt().click();
    await screen.waitFor({ state: "detached" });
    await becomes(async () => [await line("Fishing").count(), await line("Fishing trips").count()], [1, 0], "under the new name only");

    // Removed: the expense stays and counts as "Other". Undo brings the category back.
    await line("Fishing").click();
    await screen.getByRole("button", { name: "Delete" }).click();
    await toasted(app, "“Fishing” is removed");
    await screen.waitFor({ state: "detached" });
    same(await line("Fishing").count(), 0, "gone from the list");
    // The screen on top is the one that goes back; the one under it has a button of its own.
    const back = async () => { await app.getByRole("button", { name: "Back", exact: true }).last().click(); await page.waitForTimeout(450); };
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await line("Fishing").waitFor();
    await line("Fishing").click();
    await screen.getByRole("button", { name: "Delete" }).click();
    await toasted(app, "“Fishing” is removed");
    await screen.waitFor({ state: "detached" });
    await back();
    await back();
    await becomes(first, "🙂 My expense €42", "the expense of a removed category is filed under nothing in particular");

    // A built-in one can be renamed and removed as well; "Other" can only be renamed.
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Categories").click();
    await line("Pets").click();
    await screen.waitFor();
    same(await screen.getByRole("button", { name: "Delete" }).count(), 1, "Pets can be removed");
    await page.keyboard.press("Escape");
    await screen.waitFor({ state: "detached" });
    await line("Other").click();
    await screen.waitFor();
    same(await screen.getByRole("button", { name: "Delete" }).count(), 0, "Other can't");
    same(page.errors, [], "errors");
  },

  "a name of one's own, and an account deleted for good": async () => {
    const { page, app } = await alex();
    const look = (who) => as(page, app, who);
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator(".settings-name").click();
    await app.locator("#my-name").fill("Sasha");
    await app.locator(".name-form").getByRole("button", { name: "Save" }).click();
    await becomes(text(app.locator(".settings-name")), "Sasha", "the name in the settings");
    // Boris sees his friend under the new name.
    await look("Boris");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Sasha" }).waitFor();
    same(await app.locator(".home-page .list").first().locator(".row", { hasText: "Alex" }).count(), 0, "and no longer as Alex");

    await look("Alex");
    await app.getByRole("button", { name: "Settings" }).click();
    await becomes(text(app.locator(".settings-name")), "Sasha", "the name is kept");
    await setting(app, "Delete account").click();
    const sheet = app.locator(".sheet", { hasText: "Delete everything?" });
    same((await text(sheet)()).includes("This can’t be undone"), true, "it says what will happen");
    // Cancel is a way out.
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await sheet.waitFor({ state: "detached" });
    await setting(app, "Delete account").click();
    await sheet.getByRole("button", { name: "Delete", exact: true }).click();
    await app.getByText("Everything is deleted").waitFor();
    same(await app.locator(".fab").count(), 0, "nothing else is on the screen");

    // Boris keeps what was between them, under the name his friend had.
    await look("Boris");
    await becomes(async () => (await debt(app, "Sasha")()).includes("€16.15"), true, "the debt is still there");
    // Alex comes back to a clean page, under the name from Telegram.
    await look("Alex");
    await becomes(text(app.locator(".hero-head h1").first()), "Who owes whom?", "a first visit, with its example");
    same(await app.locator(".feed").count(), 0, "no expenses of his own, and no list to show them in");
    same(page.errors, [], "errors");
  },

  "a thank-you in Stars goes through Telegram's payment form, and the app says its thanks once the Stars are taken": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Say thanks").click();
    const sheet = app.locator(".sheet");
    await becomes(text(sheet.locator(".tip-state:not(.away) h2")), "Like Non Bank?", "the sheet asks");
    const sizes = () => sheet.locator(".tip-size").evaluateAll((all) => all.map((size) => [size.getAttribute("aria-label"), size.querySelectorAll("svg").length, size.disabled, size.getAttribute("aria-busy")]));
    same(await sizes(), [["Send 50 Stars", 1, false, "false"], ["Send 150 Stars", 2, false, "false"], ["Send 500 Stars", 3, false, "false"]], "three sizes, each with its pile of stars");
    await sheet.locator(".tip-note").waitFor();
    await becomes(async () => (await sheet.evaluate((node) => node.getAnimations().length)), 0, "the sheet has come up");
    const tall = Math.round((await sheet.boundingBox()).height);
    const drawn = (cat) => cat.locator("path").evaluateAll((all) => all.map((path) => path.outerHTML).join(""));
    same(await drawn(sheet.locator(".tip-state:not(.away) .cat")) === await drawn(page.locator(".stage").getByRole("button", { name: "Alex" }).locator(".cat")), true, "it is Alex's own cat that asks");

    // Telegram's form asks for a yes. Closed without one, nothing is sent and nothing is said.
    await sheet.getByRole("button", { name: "Send 150 Stars" }).click();
    const form = page.locator(".stage-pay");
    await becomes(async () => [await text(form.locator("p b"))(), await text(form.locator("p span"))()], ["Support Non Bank", "150"], "the form says what it is for, and how much");
    same((await sizes()).map(([, , waits, picked]) => [waits, picked]), [[true, "false"], [true, "true"], [true, "false"]], "while it is open the sizes wait, and the one that was picked says so");
    await form.getByRole("button", { name: "Отмена" }).click();
    await form.waitFor({ state: "detached" });
    await becomes(() => sheet.locator(".tip-size:disabled").count(), 0, "the sizes can be picked again");
    same([await sheet.locator(".tip-state.came").count(), await page.locator(".note-card").count(), await app.locator(".toast").count()], [0, 0, 0], "no thanks, no message from the bot, no complaint");

    // With a yes the bot is told, and both it and the app say their thanks.
    await sheet.getByRole("button", { name: "Send 500 Stars" }).click();
    await form.getByRole("button", { name: "Оплатить" }).click();
    await becomes(text(sheet.locator(".tip-state.came h2")), "Thank you!", "the app's thanks");
    same(await text(sheet.locator(".tip-state.came .tip-text"))(), "500 Stars help keep Non Bank free for everyone.", "for what was sent");
    same(await sheet.locator(".tip-state.came .tip-pile svg").count(), 3, "with the pile of its size");
    same([await sheet.locator(".tip-size").first().isVisible(), Math.round((await sheet.boundingBox()).height)], [false, tall], "the sizes are out of sight, and the sheet is as tall as it was");
    await becomes(text(page.locator(".note-card", { hasText: "Stars" }).locator("p")),
      "⭐ Thank you! 500 Stars received: it helps keep Non Bank free for everyone.", "the bot's thanks, in the chat");
    await sheet.getByRole("button", { name: "Done" }).click();
    await sheet.waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "the stickers in Settings are the user's own cat, and the bot makes a set of them that Telegram would open": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    same(await text(setting(app, "Stickers with your cat"))(), "Stickers with your cat For any chat in Telegram", "the way to the stickers");
    const drawn = (cat) => cat.locator("path").evaluateAll((all) => all.map((path) => path.outerHTML).join(""));
    same(await drawn(setting(app, "Stickers with your cat").locator(".cat")) === await drawn(page.locator(".stage-people button:visible", { hasText: "Alex" }).locator(".cat")), true, "with Alex's own cat on it");
    await setting(app, "Stickers with your cat").click();
    const sheet = app.locator(".sheet");
    await becomes(text(sheet.locator(".sheet-grip h2")), "Your cat, in stickers", "the sheet of the stickers");
    same(await text(sheet.locator(".stickers-note"))(), "14 stickers about money between friends, each with your own cat.", "what they are");

    // The pictures are the very files the bot uploads for this person: drawn once, and coloured as their cat.
    const link = (png) => `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
    const shown = (within) => within.locator("img").evaluateAll((all) => all.map((img) => [img.src, img.naturalWidth, img.naturalHeight, img.complete]));
    const of = (id) => catStickers(id).map(({ png }) => [link(png), 512, 512, true]);
    await becomes(() => sheet.locator(".sticker img").evaluateAll((all) => all.filter((img) => img.complete && img.naturalWidth > 0).length), 14, "every picture is drawn");
    same(await shown(sheet.locator(".stickers-strip")), of("u1001"), "Alex's stickers, as core draws them");
    same(await sheet.locator(".sticker").evaluateAll((all) => all.map((one) => one.dataset.sticker)), [...STICKER_NAMES], "in the order of the set");
    await becomes(() => sheet.evaluate((node) => node.getAnimations({ subtree: true }).length), 0, "the sheet has come up, and the stickers have landed on it");
    const strip = sheet.locator(".stickers-strip");
    const [room, whole] = await strip.evaluate((node) => [node.clientWidth, node.scrollWidth]);
    same([whole > room, (await strip.boundingBox()).width], [true, 390], "two rows that go on past the edge of the sheet, from edge to edge");
    const spot = (at) => sheet.locator(".sticker").nth(at).evaluate((one) => { const box = one.getBoundingClientRect(); return [Math.round(box.width), Math.round(box.height)]; });
    same([await spot(0), await spot(13)], [[104, 104], [104, 104]], "each as large as the others");

    // The bot makes the set, which takes a moment, and Telegram is sent to it. Here a card of the demo stands for Telegram.
    await sheet.getByRole("button", { name: "Add to Telegram" }).click();
    const set = page.locator(".stage-set");
    await becomes(text(set.locator("p b")), "My cat · @nonbank_bot", "the set as the bot called it");
    same(await shown(set), of("u1001"), "with the files it was given");
    await sheet.waitFor({ state: "detached" });
    same([await app.locator(".toast").count(), await page.locator(".note-card:not(.stage-set)").count()], [0, 0], "no complaint, and no message from the bot");
    await set.getByRole("button", { name: "Закрыть" }).click();
    await set.waitFor({ state: "detached" });

    // Asked again, the bot has the set already: the same one comes.
    await setting(app, "Stickers with your cat").click();
    await sheet.getByRole("button", { name: "Add to Telegram" }).click();
    await becomes(() => set.locator("img").count(), 14, "the set once more");
    same(await shown(set), of("u1001"), "the very same");
    await set.getByRole("button", { name: "Закрыть" }).click();

    // Someone else has a cat of their own, and so stickers of their own.
    await as(page, app, "Boris");
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Stickers with your cat").click();
    await becomes(() => sheet.locator(".sticker img").evaluateAll((all) => all.filter((img) => img.complete && img.naturalWidth > 0).length), 14, "Boris's pictures are drawn");
    const his = await shown(sheet.locator(".stickers-strip"));
    same(his, of("u1003"), "Boris's stickers");
    same(his.filter(([picture], at) => picture === of("u1001")[at][0]).length, 0, "not one of them is Alex's");
    same(page.errors, [], "errors");
  },

  "an address is watched from Settings: what it holds is shown, and what happened there joins the expenses, named and counted as the user says": async () => {
    const { page, app } = await alex();
    const near = app.locator(".home-page .section", { has: page.getByRole("heading", { name: "Wallets", exact: true }) });
    same(await near.count(), 0, "whoever watches no address is told nothing about wallets on the first page");
    await app.getByRole("button", { name: "Settings" }).click();
    same(await text(setting(app, "Crypto wallets"))(), "Crypto wallets Balances and transfers by address", "the way to the wallets");
    await setting(app, "Crypto wallets").click();
    await becomes(text(app.locator(".wallets .empty h2")), "Watch a wallet", "the page of wallets, with none yet");

    // What is typed is told to be an address or not as it is typed, and nothing under it moves.
    await app.getByRole("button", { name: "Add an address" }).click();
    const sheet = app.locator(".sheet");
    const form = sheet.locator(".wallet-form");
    const add = form.getByRole("button", { name: "Add", exact: true });
    await becomes(() => sheet.evaluate((node) => node.getAnimations().length), 0, "the sheet has come up");
    const at = async () => Math.round((await add.boundingBox()).y);
    const stood = await at();
    // Before there is an address the coins of all six networks stand there: whose addresses can be watched. Here, where nobody has one at hand, five of them are one to try.
    same([await add.isDisabled(), await form.locator(".wallet-kinds .coin-tile").count(), await text(form.locator(".wallet-kinds small"))()], [true, 6, "Try one: TON, Bitcoin, Ethereum, TRON, Solana"], "nothing to add yet, and five addresses to try it on");
    // They stand in the middle of the room that is kept under the field for what an address will say: as much air over them as under, and no more than between any two things on a sheet.
    const air = await form.evaluate((node) => {
      const box = (css) => node.querySelector(css).getBoundingClientRect();
      const [field, coins, names, name] = [box("#wallet-address"), box(".wallet-kinds"), box(".wallet-kinds small"), box("#wallet-name")];
      return [Math.round(coins.top - field.bottom), Math.round(name.top - names.bottom)];
    });
    same([Math.abs(air[0] - air[1]) <= 3, Math.max(...air) <= 24], [true, true], `no gap is left open under them (${air})`);
    await form.locator("#wallet-address").fill("not an address");
    await becomes(text(form.locator(".wallet-found")), "This doesn’t look like an address of a network we can read yet.", "what isn't an address is said not to be one");
    same([await add.isDisabled(), await at()], [true, stood], "and can't be added");
    await form.locator("#wallet-address").fill("");
    // What is said about an address is two lines at most, the longest of them too: the room holds it, and the button stays.
    for (const [chip, says] of [["Bitcoin", "Bitcoin Only this address. A wallet app may use a new one for every payment."], ["Ethereum", "Ethereum Ethereum, BNB Chain and 8 more: their coins, USDT, USDC and a few others."],
      ["TRON", "TRON TRX and USDT."], ["Solana", "Solana SOL and the tokens we know: USDC, USDT, JUP, BONK and others."]]) {
      await form.locator(".wallet-kinds").getByRole("button", { name: chip, exact: true }).click();
      await becomes(text(form.locator(".wallet-found")), says, `an address of ${chip} is known for one`);
      same(await at(), stood, `and nothing has moved for ${chip}`);
      await form.locator("#wallet-address").fill("");
    }
    await form.locator(".wallet-kinds").getByRole("button", { name: "TON", exact: true }).click();
    await becomes(text(form.locator(".wallet-found")), "TON Gram and the tokens we know: USDT, NOT, MAJOR.", "an address of TON is known for one");
    same([await add.isDisabled(), await form.locator("#wallet-name").getAttribute("placeholder"), await at()], [false, "TON wallet", stood],
      "it can be added, under a name or without one, and the button has stayed where it was");
    await add.click();

    // Its page: what it holds, at the market rate, and what happened there.
    const wallet = app.locator(".layer.wallet");
    await becomes(text(wallet.locator(".split-head h1")), "TON wallet", "the page of the wallet");
    await becomes(text(wallet.locator(".card-amount")), "€150.44", "all it holds, in the user's own money");
    same(await text(wallet.locator(".wallet-worth"))(), "at the market rate", "at what rate");
    const lines = (rows) => rows.evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    same(await lines(wallet.locator(".holding")), ["Gram (TON) GRAM GRAM 48.25 €33.13", "Tether USDT USDT 125.50 €117.31"], "each coin it holds");
    const moves = () => wallet.locator(".move-row").evaluateAll((all) => all.map((row) => [row.classList.contains("off") ? "off" : "", row.innerText.replace(/\s+/g, " ").trim()]));
    // Named by what the sender wrote along, or by who it was with. The two halves of a trade count as nothing, and what the index calls a scam isn't there.
    await becomes(moves, [
      ["", "🙂 pizza night −GRAM 12 €8.24"], ["", "🙂 tickets From mila.ton +USDT 40 €37.39"], ["off", "Exchange Dex −GRAM 20.06 €13.77"], ["off", "Exchange Dex +USDT 13.75 €12.85"],
      ["", "🙂 Coffee beans −GRAM 3.50 €2.40"], ["", "🙂 From UQDnxK…gZl2 +GRAM 80 €54.93"],
    ], "what happened at the address, newest first");

    // Who a transfer went to is asked once: every transfer with that address knows from then on.
    await wallet.locator(".move-row", { hasText: "pizza night" }).click();
    const move = app.locator(".layer.move");
    await becomes(text(move.locator(".split-head h1")), "pizza night", "the transfer on a page of its own");
    same([await text(move.locator(".card-amount"))(), await text(move.locator(".wallet-worth"))(), await move.locator(".handover").getAttribute("aria-label")],
      ["−GRAM 12", "€8.24 at today’s rate", "You → UQDUoL…oHYU"], "what left, what it is worth today, and from whom to whom");
    same(await lines(move.locator(".move-facts .row")), ["Who is this? UQDUoL…oHYU", "Count as an expense The same for every transfer to this address.", "🙂 Category Other", "Title and note"],
      "what can be said about it, and the switch says whom else it speaks for");
    await move.locator(".move-who").click();
    // The friends are what it is about, and the keys of a phone would lie over them: the sheet opens without, on the list of all of them, and a tap is the answer.
    const whose = sheet.locator(".who-list .row");
    await whose.first().waitFor();
    await page.waitForTimeout(500);
    same([await page.evaluate(() => document.activeElement?.tagName === "INPUT"), await lines(whose)],
      [false, ["It’s my own address Transfers between your own addresses aren’t spending.", "Boris", "Dan", "Mila", "Vera"]], "nothing is being typed yet, and every friend is in sight");
    // What is typed looks among them, and is a name of its own as well.
    await sheet.locator("#who-name").fill("da");
    same(await lines(whose), ["Dan", "da Call it that"], "a friend with these letters, and the letters themselves");
    await sheet.locator("#who-name").fill("");
    await whose.filter({ hasText: "Dan" }).click();
    await sheet.waitFor({ state: "detached" });
    await becomes(text(move.locator(".move-who")), "Dan UQDUoL…oHYU", "it was Dan");
    same([await move.locator(".handover").getAttribute("aria-label"), await text(move.locator(".split-head h1"))()], ["You → Dan", "pizza night"],
      "his name is over his cat, and the transfer is still called by what it was for");

    // Its category is picked in the same field as anywhere, and a note is the user's own.
    await move.locator(".move-kind").click();
    await app.locator(".bubbles .category").first().waitFor();
    await app.locator('.bubbles .category[aria-label="Food"]').click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await becomes(text(move.locator(".move-kind")), "🍽️ Category Food", "it was food");
    // The plus among them leads to a new one, not to the list of them all; and what is made there is what the transfer was. Going back makes nothing.
    const making = app.locator(".category-screen");
    const begin = async () => {
      await move.locator(".move-kind").click();
      await app.locator(".bubbles .category.new").click();
      await making.waitFor();
      same([await text(making.locator("h1"))(), await app.locator(".categories-page").count()], ["New category", 0], "the screen of a new category, and no list of them");
    };
    await begin();
    await page.keyboard.press("Escape");
    await making.waitFor({ state: "detached" });
    await becomes(async () => [await text(move.locator(".move-kind"))(), await sheet.count()], ["🍽️ Category Food", 0], "back on the transfer, as it was");
    await begin();
    await app.locator("#category-title").fill("Pizza nights");
    await becomes(text(making.locator(".category-preview .sr")), "🍕", "it gets the picture its name says");
    await making.getByRole("button", { name: "Save" }).click();
    await making.waitFor({ state: "detached" });
    await becomes(text(move.locator(".move-kind")), "🍕 Category Pizza nights", "and it is what the transfer was");
    // Looked up by its name or by what it is for, on the very same sheet: a line comes in over the bubbles, and they come together under it.
    await move.locator(".move-kind").click();
    await app.locator(".bubbles .category.find").click();
    await app.locator("#find-kind").fill("pizza");
    same([await sheet.count(), await app.locator(".bubbles").count()], [1, 1], "no other sheet, and no other field");
    await becomes(() => sheet.locator(".category:not([inert])").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")).sort()), ["Food", "New category: Pizza", "Pizza nights"], "the one that is called so, and the one a pizza is filed under");
    await rest(page, ".sheet .category:not([inert])");
    const [line, circles] = [await app.locator(".look").boundingBox(), await sheet.locator(".category:not([inert])").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top))];
    same(Math.min(...circles) >= line.y + line.height, true, "what was found is under the line, and none of it behind it");
    // Going back puts the line away, and only that; the sheet is left by going back once more.
    await page.keyboard.press("Escape");
    await app.locator(".look").waitFor({ state: "detached" });
    same([await sheet.count(), await sheet.locator(".category:not([inert])").count()], [1, 22], "all of them are back, on the same sheet");
    await sheet.locator(".category.find").click();
    await app.locator("#find-kind").fill("pizza");
    await becomes(() => sheet.locator(".category:not([inert])").count(), 3, "looked up anew");
    await rest(page, ".sheet .category:not([inert])");
    await sheet.locator('.category[aria-label="Food"]').click();
    await becomes(() => sheet.count(), 0, "the sheet is gone");
    await becomes(text(move.locator(".move-kind")), "🍽️ Category Food", "and one that was there is what the transfer was again");
    await move.locator(".move-words").click();
    same(await sheet.locator("#move-title").getAttribute("placeholder"), "pizza night", "what it is called by itself is there to be written over");
    await sheet.locator("#move-note").fill("the place by the river");
    await sheet.getByRole("button", { name: "Save" }).click();
    await sheet.waitFor({ state: "detached" });
    await becomes(text(move.locator(".split-note")), "the place by the river", "the note is on the page");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(async () => (await moves())[0], ["", "🍽️ pizza night To Dan · the place by the river −GRAM 12 €8.24"], "the line of the transfer says all of it");

    // All the wallets together, and the same on the first page.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(app.locator(".wallets-total")), "€150.44 in 1 wallet, at the market rate", "what all the wallets hold");
    same(await lines(app.locator(".wallets .wallet-row")), ["TON wallet UQBaF8…6Uk_ €150.44 USDT +1"], "the wallet, by its name and its address written short; of its coins the one that is worth most, and how many more there are");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(async () => (await pile(page)).length, 1, "back on the first page");
    await becomes(() => lines(near.locator(".wallet-row")), ["TON wallet UQBaF8…6Uk_ €150.44 USDT +1"], "the wallet is on the first page now");
    same(await text(near.locator("header .link"))(), "Manage", "with the way to all of them");

    // What counts is among everything else that was spent and earned.
    const fed = (name) => app.locator(".feed .move-row", { hasText: name });
    same(await text(fed("pizza night"))(), "🍽️ pizza night To Dan · the place by the river GRAM 12 €8.24", "what was sent is an expense like any other");
    same(await text(fed("tickets"))(), "🙂 tickets From mila.ton +USDT 40 €37.39", "what came is income");
    same(await fed("Exchange").count(), 0, "a trade is neither");
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("mila.ton");
    await becomes(() => lines(app.locator(".feed .row")), ["🙂 tickets From mila.ton +USDT 40 €37.39"], "a transfer is found by who it was with");
    await app.getByRole("button", { name: "Close" }).click();

    // The user's word is the last one: what they say doesn't count isn't an expense.
    await fed("pizza night").click();
    await becomes(text(move.locator(".split-head h1")), "pizza night", "the transfer opens from the list of everything too");
    await move.locator(".move-counts .switch").click();
    await becomes(() => move.locator(".move-kind").count(), 0, "what doesn't count has no category");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(async () => (await pile(page)).length, 1, "back on the first page");
    await becomes(() => fed("pizza night").count(), 0, "and it isn't among the expenses");
    same(page.errors, [], "errors");
  },
  "what happened at an address long ago is read on by itself, page after page: the end of the list says that it is coming, and then that this is all": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Crypto wallets").click();
    await app.getByRole("button", { name: "Add an address" }).click();
    const form = app.locator(".sheet .wallet-form");
    await form.locator(".wallet-kinds").getByRole("button", { name: "TRON", exact: true }).click();
    await form.getByRole("button", { name: "Add", exact: true }).click();
    const wallet = app.locator(".layer.wallet");
    await becomes(text(wallet.locator(".split-head h1")), "TRON wallet", "the page of the wallet");
    // Paid in dollars for three years, some five hundred transfers. The index gives its latest fifty at once; the rest comes two hundred at a time, while the page is there to be read.
    await becomes(text(wallet.locator(".wallet-earlier")), "Fetching earlier transfers…", "the latest are there, and under them it says that more is coming", 15_000);
    same(await wallet.locator(".wallet-whole").count(), 0, "and not yet that this is all");
    const tall = () => wallet.locator(".long").evaluate((node) => node.offsetHeight);
    const first = await tall();
    await becomes(text(wallet.locator(".wallet-whole")), "That’s the whole history of this address.", "then it says that this is all of it", 40_000);
    same([await wallet.locator(".wallet-earlier").count(), await tall() > first], [0, true], "nothing is coming any more, and the list has grown under what was there");
    // The list goes back to the first of them.
    await wallet.locator(".scroll").evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const oldest = async () => Math.round((Date.now() - Date.parse((await wallet.locator(".day").allInnerTexts()).at(-1))) / 86_400_000 / 365);
    await becomes(oldest, 3, "three years ago");
    // Back on the first page the wallet is there, with all of it among what the user spent and got.
    for (let n = 0; n < 3; n += 1) {
      await app.getByRole("button", { name: "Back", exact: true }).last().click();
      await page.waitForTimeout(450);
    }
    const near = app.locator(".home-page .section", { has: page.getByRole("heading", { name: "Wallets", exact: true }) });
    await becomes(() => near.locator(".row").count(), 1, "the wallet on the first page");
    same(page.errors, [], "errors");
  },

  "a payment in Bitcoin costs what went to others once its change is said to be the user's own; a wallet no longer watched can be brought back": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Crypto wallets").click();
    await app.getByRole("button", { name: "Add an address" }).click();
    const sheet = app.locator(".sheet");
    await sheet.locator(".wallet-kinds").getByRole("button", { name: "Bitcoin", exact: true }).click();
    await sheet.locator("#wallet-name").fill("Savings");
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    const wallet = app.locator(".layer.wallet");
    await becomes(text(wallet.locator(".split-head h1")), "Savings", "the wallet, under the name it was given");
    await becomes(text(wallet.locator(".card-amount")), "€62.92", "what it holds");
    const first = text(wallet.locator(".move-row").first());
    // All that left the address, as far as anyone can tell: to a shop, and to an address nobody has a name for.
    await becomes(first, "🙂 To bc1q9v…kx0l −BTC 0.00235 €109.52", "the payment, as the network shows it");

    await wallet.locator(".move-row").first().click();
    const move = app.locator(".layer.move");
    await becomes(text(move.locator(".card-amount")), "−BTC 0.00235", "the payment on a page of its own");
    same(await text(move.locator(".move-who"))(), "Who is this? bc1q9v…kx0l and 1 more address", "two got something of it");
    const sides = () => move.locator(".move-side").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    same(await sides(), ["bc1qa5…9hz6 BTC 0.0004", "bc1q9v…kx0l BTC 0.001938"], "each of them, with what it got");
    same(await move.locator(".wallet-says", { hasText: "for the change" }).count(), 1, "and a word on what the second one may be");
    await move.locator(".move-side").nth(1).click();
    await sheet.locator(".who-list .row", { hasText: "It’s my own address" }).click();
    await sheet.waitFor({ state: "detached" });
    await becomes(text(move.locator(".card-amount")), "−BTC 0.000412", "what went to the shop, and to the network");
    same([await sides(), await text(move.locator(".split-head h1"))(), await text(move.locator(".move-who"))(), await text(move.locator(".wallet-worth"))()],
      [["bc1qa5…9hz6 BTC 0.0004", "bc1q9v…kx0l yours BTC 0.001938"], "To bc1qa5…9hz6", "Who is this? bc1qa5…9hz6", "€19.20 at today’s rate"],
      "the change is the user's own, and the shop is who was paid");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(first, "🙂 To bc1qa5…9hz6 −BTC 0.000412 €19.20", "the wallet's page says the same");

    // No longer watched, with a way back for a moment.
    await wallet.getByRole("button", { name: "Stop watching" }).click();
    same(await text(sheet.locator("h2"))(), "Stop watching this address?", "it is asked first");
    await sheet.getByRole("button", { name: "Stop watching" }).click();
    await becomes(text(app.locator(".wallets .empty h2")), "Watch a wallet", "no wallet is left");
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await becomes(() => app.locator(".wallets .wallet-row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())),
      ["Savings bc1qw5…f3t4 €62.92 BTC 0.00135"], "it is back, with its name and what it holds");
    await app.locator(".wallets .wallet-row").click();
    await becomes(first, "🙂 To bc1qa5…9hz6 −BTC 0.000412 €19.20", "and what was said about the change still holds");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // An address that is good on several networks is asked about on each, and says which coin is where.
    await app.getByRole("button", { name: "Add an address" }).click();
    await sheet.locator(".wallet-kinds").getByRole("button", { name: "Ethereum", exact: true }).click();
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    const other = app.locator(".layer.wallet").last();
    await becomes(text(other.locator(".card-amount")), "€443.68", "on every network together");
    same(await other.locator(".wallet-place").evaluateAll((all) => all.map((place) => place.innerText.replace(/\s+/g, " ").trim())),
      ["Ethereum Ethereum ETH ETH 0.085 €126.02 USD Coin USDC USDC 250 €233.69", "Base Ethereum ETH ETH 0.0062 €9.19 USD Coin USDC USDC 80 €74.78"], "what it holds on each network");
    // By the cat float the coins it holds, each once, however many networks it is on.
    same(await other.locator(".wallet-afloat i").count(), 2, "dollars and ether");
    // What happened on Base our server asks, with a key: there is nothing left to excuse, only when it was all last asked about.
    same(await other.locator(".wallet-says").evaluateAll((all) => all.map((line) => line.className)), ["wallet-says wallet-fresh"], "no network is said to tell only what is held");
    same(await text(other.locator(".move-row").first())(), "🙂 To 0xcafe…cafe Ethereum −USDC 20 €18.70", "a transfer says which network it was on");
    await other.locator(".move-row").first().click();
    await becomes(text(move.locator(".card-amount")), "−USDC 20", "a token sent");
    same(await move.locator(".move-details .row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())).then((rows) => rows.slice(0, 2)),
      ["Network Ethereum", "Network fee ETH 0.000468"], "what the network took is in its own coin, and isn't part of what was spent");

    // Three transfers came from one address, on two networks. Whether they count is said once: of one of them, for all.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await move.waitFor({ state: "detached" });
    const rows = () => other.locator(".move-row").evaluateAll((all) => all.map((row) => [row.classList.contains("off") ? "off" : "", row.innerText.replace(/\s+/g, " ").trim()]));
    same(await rows(), [
      ["", "🙂 To 0xcafe…cafe Ethereum −USDC 20 €18.70"], ["", "🙂 To 0xcafe…cafe Base −USDC 15 €14.02"], ["", "🙂 To 0x5b0f…5b0f Ethereum −ETH 0.012189 €18.07"],
      ["off", "Exchange Base −USDC 10 €9.35"], ["off", "Exchange Base +ETH 0.0063 €9.34"],
      ["", "🙂 From 0xc11e…c11e Ethereum +USDC 250 €233.69"], ["", "🙂 From 0xc11e…c11e Base +USDC 105 €98.15"], ["", "🙂 From 0xc11e…c11e Ethereum +ETH 0.10 €148.26"],
    ], "three were sent, to two addresses, three came from one, and what was changed for another coin is neither spent nor earned");
    await other.locator(".move-row", { hasText: "+ETH 0.10" }).click();
    await becomes(text(move.locator(".card-amount")), "+ETH 0.10", "one of the three that came");
    same(await text(move.locator(".move-counts"))(), "Count as income The same for every transfer from this address.", "the switch says whom else it speaks for");
    await move.locator(".move-counts .switch").click();
    await toasted(app, "The same for 2 more transfers");
    await becomes(() => move.locator(".move-kind").count(), 0, "it doesn't count now");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await move.waitFor({ state: "detached" });
    await becomes(async () => (await rows()).map(([off]) => off), ["", "", "", "off", "off", "off", "off", "off"], "none of the three from that address counts, and what was sent is as it was");
    // Said of another one, it is taken back for all: on Base it is the same address.
    await other.locator(".move-row", { hasText: "+USDC 105" }).click();
    await becomes(text(move.locator(".card-amount")), "+USDC 105", "another of the three");
    same(await move.locator(".move-details .row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())).then((rows) => rows.slice(0, 2)),
      ["Network Base", "Transaction 0xba5e…ba5e"], "where it was; what the network took nobody tells there, and nothing is said of it");
    same(await move.locator(".move-counts .switch").getAttribute("aria-checked"), "false", "it knows what was said of the first");
    await move.locator(".move-counts .switch").click();
    await becomes(() => move.locator(".move-kind").count(), 1, "it counts again");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await move.waitFor({ state: "detached" });
    await becomes(async () => (await rows()).map(([off]) => off), ["", "", "", "off", "off", "", "", ""], "and so do the others");

    // An address said to be one's own: nothing was spent there, and how much went across is all there is to say. That can be taken back later, at the same place.
    await other.locator(".move-row", { hasText: "−USDC 15" }).click();
    await becomes(text(move.locator(".card-amount")), "−USDC 15", "a payment at the cafe");
    await move.locator(".move-who").click();
    await sheet.locator(".who-list .row", { hasText: "It’s my own address" }).click();
    await becomes(text(move.locator(".card-amount")), "USDC 15", "from one to the other");
    await becomes(text(move.locator(".move-who")), "It’s my own address 0xcafe…cafe", "whose the other end was said to be");
    await becomes(async () => (await rows()).slice(0, 2), [["off", "Between your wallets Ethereum −USDC 20 €18.70"], ["off", "Between your wallets Base −USDC 15 €14.02"]], "so for every transfer there");
    await move.locator(".move-who").click();
    same((await sheet.locator(".who-list .row.on").innerText()).split("\n")[0], "It’s my own address", "what was said is ticked");
    await sheet.getByRole("button", { name: "It isn’t my address" }).click();
    await becomes(text(move.locator(".card-amount")), "−USDC 15", "a payment again");
    await becomes(text(move.locator(".move-who")), "Who is this? 0xcafe…cafe", "to somebody unknown");
    await becomes(async () => (await rows()).slice(0, 2).map(([off]) => off), ["", ""], "both count again");
    same(page.errors, [], "errors");
  },

  "an address of Solana tells of its coin and of the tokens it keeps beside it: what came, what was paid, and a trade that counts as nothing": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Crypto wallets").click();
    await app.getByRole("button", { name: "Add an address" }).click();
    const sheet = app.locator(".sheet");
    await sheet.locator(".wallet-kinds").getByRole("button", { name: "Solana", exact: true }).click();
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    const wallet = app.locator(".layer.wallet").last();
    const lines = (rows) => rows.evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    await becomes(text(wallet.locator(".card-amount")), "€257.59", "all it holds, in the user's own money");
    same(await lines(wallet.locator(".holding")), ["Solana SOL SOL 0.45 €25.77", "USD Coin USDC USDC 248 €231.82"], "the coin, and the dollars that are kept in a place of their own");
    same(await wallet.locator(".wallet-says").evaluateAll((all) => all.map((line) => line.className)), ["wallet-says wallet-fresh"], "nothing is said to be missing");
    const rows = () => wallet.locator(".move-row").evaluateAll((all) => all.map((row) => [row.classList.contains("off") ? "off" : "", row.innerText.replace(/\s+/g, " ").trim()]));
    // As much of the list is there as has been scrolled to.
    await becomes(async () => {
      await wallet.locator(".scroll").last().evaluate((all) => { all.scrollTop = all.scrollHeight; });
      return (await rows()).length;
    }, 7, "all that happened, down to the first of it");
    const seen = await rows();
    // The two halves of the trade are of one moment.
    same([...seen.slice(0, 3), ...seen.slice(3, 5).sort((a, b) => (a[1] < b[1] ? 1 : -1)), ...seen.slice(5)], [
      ["", "🙂 To 477V7V…DHYm −USDC 6.40 €5.98"], ["", "🙂 concert ticket −SOL 0.25 €14.32"], ["", "🙂 cinema +USDC 12 €11.22"],
      ["off", "Exchange −SOL 0.50 €28.63"], ["off", "Exchange +USDC 30.40 €28.42"], ["", "🙂 From cCRwE5…gn1f +USDC 212 €198.17"], ["", "🙂 From cCRwE5…gn1f +SOL 1.20 €68.72"],
    ], "what happened there, newest first: a note says what it was for, and otherwise who it was with");

    // Dollars that a friend sent never touch the wallet itself: the network tells of them only where they are kept.
    await wallet.locator(".move-row", { hasText: "cinema" }).click();
    const move = app.locator(".layer.move");
    await becomes(text(move.locator(".card-amount")), "+USDC 12", "what came");
    same(await move.locator(".handover").getAttribute("aria-label"), "5QjyJx…eb56 → You", "from whom");
    same((await lines(move.locator(".move-details .row"))).map((line) => line.replace(/\S+…\S+/, "…")), ["Network Solana", "Comment cinema", "Transaction …"], "the network took nothing from the user for it");
    await move.locator(".move-who").click();
    await sheet.locator(".who-list .row", { hasText: "Mila" }).click();
    await becomes(text(move.locator(".move-who")), "Mila 5QjyJx…eb56", "it was Mila");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await move.waitFor({ state: "detached" });
    // The ticket was paid to the same address, in the coin: that is Mila as well.
    await wallet.locator(".move-row", { hasText: "concert ticket" }).click();
    await becomes(async () => move.locator(".handover").getAttribute("aria-label"), "You → Mila", "known from the other transfer");
    same(page.errors, [], "errors");
  },

  "the bot sends everything as a file, and a table for a spreadsheet": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "Everything" }).click();
    await toasted(app, "The file is in your chat with the bot");
    const copy = JSON.parse(await sentFile(page, ".json"));
    same([copy.app, copy.me.name, copy.expenses.length, copy.repeats.length > 0, copy.splits.length > 3], ["non-bank-telegram", "Alex", 25, true, true], "what the copy holds");
    same(copy.splits.every(({ members }) => members.every(({ name }) => name !== "")), true, "everyone in the splits has a name");
    await app.locator(".sheet").waitFor({ state: "detached" });

    // The same person, the same minute: one file at a time.
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "Table" }).click();
    await toasted(app, "One file at a time");

    // Boris asks for his table.
    await page.locator(".stage-people button:visible", { hasText: "Boris" }).click();
    await app.locator(".home-page .row").first().waitFor();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "Table" }).click();
    const lines = (await sentFile(page, ".csv")).trimEnd().split("\r\n");
    same(lines[0], "\uFEFFdate,type,title,category,emoji,amount,currency,note", "the header of the table");
    same(lines.length > 2, true, "and his shares under it");
    same(lines.slice(1).every((line) => /^\d{4}-\d\d-\d\d \d\d:\d\d,(expense|income|split),/.test(line)), true, `every line is a date and a kind: ${lines[1]}`);
    same(page.errors, [], "errors");

    // In Russian a fraction has a comma, and a spreadsheet of that language wants the file that way.
    const other = await open(url, { where: { locale: "ru-RU", timezoneId: "UTC" } });
    await other.locator(".app .home-page .row").first().waitFor();
    await other.locator(".app").getByRole("button", { name: "Настройки" }).click();
    await setting(other.locator(".app"), "Экспорт").click();
    await other.locator(".app .sheet .row", { hasText: "Таблица" }).click();
    const theirs = (await sentFile(other, ".csv")).trimEnd().split("\r\n");
    same(theirs[0], "\uFEFFdate;type;title;category;emoji;amount;currency;note", "the same header with semicolons");
    same(theirs.some((line) => /;\d+,\d+;[A-Z]{3};/.test(line)) && !theirs.some((line) => /;\d+\.\d+;[A-Z]{3};/.test(line)), true, `and amounts with commas: ${theirs[1]}`);
    same(other.errors, [], "errors in Russian");
  },

  "a group's file from another split app comes in once, its people told apart from the friends there are": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Import").click();
    const sources = app.locator(".import-from");
    await becomes(() => sources.locator(".row-title").allInnerTexts(), ["Non Bank", "Splitwise", "Settle Up", "Spliit", "IHateMoney", "Cospend"], "the apps whose files are read");
    await sources.locator(".import-samples .chip", { hasText: "Splitwise" }).click();

    const file = app.locator(".foreign");
    const mine = () => file.locator(".foreign-chips .chip").evaluateAll((chips) => chips.map((chip) => `${chip.innerText}${chip.getAttribute("aria-checked") === "true" ? " ✓" : ""}`));
    const others = () => file.locator(".foreign-others .row").evaluateAll((rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    await app.getByRole("dialog", { name: "From Splitwise" }).waitFor();
    await sources.waitFor({ state: "detached" });
    await becomes(text(file.locator(".foreign-sum b")), "5 expenses and 1 payment between 4 people", "what the file holds");
    // Alex is known by the name, and so are the two friends called as the file calls them.
    same(await mine(), ["Alex ✓", "Mila", "Boris", "Nora"], "which one the user is");
    same(await others(), ["Mila Your friend", "Boris Your friend", "Nora New friend"], "who the others are");
    same(await text(file.locator(".foreign-foot .button"))(), "Add 6 splits", "what it comes to");

    // Being Mila for a moment forgets nothing of who Mila was.
    await file.locator(".foreign-chips .chip", { hasText: "Mila" }).click();
    await becomes(others, ["Alex New friend", "Boris Your friend", "Nora New friend"], "the name that was the user's is somebody else's now");
    await file.locator(".foreign-chips .chip", { hasText: "Alex" }).click();
    await becomes(others, ["Mila Your friend", "Boris Your friend", "Nora New friend"], "and back");

    // Nora may be a friend who is here under another name: one that no other name of the file is.
    const asked = app.getByRole("dialog", { name: "Who is Nora?" });
    const offered = () => asked.locator(".row").evaluateAll((rows) => rows.map((row) => `${row.innerText.trim()}${row.querySelector(".row-right svg") ? " ✓" : ""}`));
    await file.locator(".foreign-others .row", { hasText: "Nora" }).click();
    await becomes(offered, ["New friend ✓", "Dan", "Vera"], "the friends nobody of the file is yet");
    await asked.locator(".row", { hasText: "Dan" }).click();
    await becomes(others, ["Mila Your friend", "Boris Your friend", "Nora Dan"], "Nora is Dan");
    await asked.waitFor({ state: "detached" });
    await file.locator(".foreign-others .row", { hasText: "Nora" }).click();
    await becomes(offered, ["New friend", "Dan ✓", "Vera"], "the one she is said to be");
    await asked.locator(".row", { hasText: "New friend" }).click();
    await becomes(others, ["Mila Your friend", "Boris Your friend", "Nora New friend"], "or somebody new, after all");
    await asked.waitFor({ state: "detached" });

    await file.locator(".foreign-foot .button").click();
    await toasted(app, "Added 6 splits");
    await file.waitFor({ state: "detached" });
    // Boris is here, and hears of it once: of the five he is in.
    await page.locator(".note-card", { hasText: "Alex brought their history from another app, with 5 splits you are in. They are in your list now." }).waitFor();
    same(await page.locator(".note-card").count(), 1, "one message, and none for each split");

    await clearNotes(page);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    // 120 for the flights and 6 for the taxi, less 32 for the dinner she paid.
    await becomes(debt(app, "Nora"), "Nora owes you €94", "a new friend, with what the file says of her");
    // Mila owed 75.77 before; the file has her 24 up, and the 100 she handed over.
    same(await debt(app, "Mila")(), "Mila you owe €48.23", "a friend there was, with the file's splits next to her own");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Nora" }).click();
    await becomes(text(app.locator(".friend-head")), "Nora owes you €94", "her page");
    const rows = () => app.locator(".split-page", { has: page.locator(".friend-actions") }).locator(".list .row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    // Each with a picture of its own: what the other app filed it under says the kind, what it is called says the picture.
    // The days of the file are of 2026: a day of another year than this one is said with its year.
    const on = (day) => (new Date().getFullYear() === 2026 ? day : `${day}, 2026`);
    same(await rows(), [
      `🚕 Taxi to the airport ${on("Thu, Nov 5")} you lent €6`, `🍽️ Dinner at Ramiro ${on("Wed, Nov 4")} you owe €32`, `🛒 Groceries ${on("Tue, Nov 3")} nothing owed`,
      `🏨 Apartment ${on("Tue, Nov 3")} nothing owed`, `✈️ Flights to Lisbon ${on("Mon, Nov 2")} you lent €120`,
    ], "what the two of them were in");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // The same file again: the names need no telling, and nothing is added twice.
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Import").click();
    await sources.locator(".import-samples .chip", { hasText: "Splitwise" }).click();
    await becomes(others, ["Mila Your friend", "Boris Your friend", "Nora Your friend"], "Nora is a friend by now");
    /** What the button and the line under it say, and how many of the rows have a tick. */
    const nothing = async () => [await text(file.locator(".foreign-foot"))(), await file.locator(".foreign-foot .button").isDisabled(), await file.locator(".brought").count(), await file.locator(".brought.on").count()];
    await becomes(nothing, ["Nothing to add Everything in this file is here already.", true, 6, 0], "and it is all here");
    await page.keyboard.press("Escape");
    await file.waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(debt(app, "Nora"), "Nora owes you €94", "as it was");
    same(await page.locator(".note-card").count(), 0, "and nobody is told again");

    // Boris has the five he is in, and brings the file himself: what a friend in it has brought is not counted twice.
    await as(page, app, "Boris");
    const before = await debt(app, "Alex")();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Import").click();
    await sources.locator(".import-samples .chip", { hasText: "Splitwise" }).click();
    await becomes(mine, ["Alex", "Mila", "Boris ✓", "Nora"], "he is Boris");
    same(await others(), ["Alex Your friend", "Mila Your friend", "Nora Your friend"], "and knows the others, Nora through the splits Alex brought");
    // What Mila handed Alex is nothing he can see, so to him it is new. He gives a tick to one that is here, too: the server knows better.
    await becomes(nothing, ["Add 1 split Bringing the same file again adds only what is new in it.", false, 6, 1], "the five he is in are here");
    await file.locator(".brought", { hasText: "Flights to Lisbon" }).click();
    await becomes(text(file.locator(".foreign-foot .button")), "Add 2 splits", "a tick given by hand");
    await file.locator(".foreign-foot .button").click();
    await toasted(app, "Everything in this file is here already");
    await file.waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    same(await debt(app, "Alex")(), before, "between him and Alex nothing has changed");
    same(page.errors, [], "errors");
  },

  "notes, photos, anything: an AI gets the prompt from the app, and what it answers is looked over row by row before it is added": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    const HEAD = "nonbank-1,date,title,category,amount,currency,paid_by,for,note";
    const [ask, field, file] = [app.getByRole("dialog", { name: "With your AI" }), app.getByRole("dialog", { name: "Paste the answer" }), app.getByRole("dialog", { name: "Check before adding" })];
    const said = (words) => toasted(app, words);
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Import").click();

    // The prompt is copied, with the user's categories and currency in it and nobody's name.
    await app.locator(".import-ai").click();
    await ask.getByRole("button", { name: "Copy the prompt" }).click();
    await said("Copied the prompt");
    const request = await copied();
    same([request.split(HEAD).length - 1, request.includes("Groceries, Food, Transport,"), request.includes("it is EUR."), /Boris|Vera|Alex/.test(request)], [2, true, true, false], "what the AI is told");
    // What is on the clipboard is the prompt still, which is no answer.
    await ask.getByRole("button", { name: "Paste" }).click();
    await said("That is the prompt itself. Paste what your AI has answered.");
    // An answer without a table is none either, and the sheet stays for another try.
    await page.evaluate(() => { window.copied.push("Sure! Which currency do you use?"); });
    await ask.getByRole("button", { name: "Paste" }).click();
    await said("There is no table of this app in it.");

    // Where the phone doesn't let the app look into the clipboard, there is a field, and what is pasted there is read at once.
    await page.evaluate(() => { navigator.clipboard.readText = async () => { throw new DOMException("No", "NotAllowedError"); }; });
    await ask.getByRole("button", { name: "Paste" }).click();
    await field.waitFor();
    const now = new Date();
    const day = (ago) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, 12).toLocaleDateString("sv");
    const answer = [
      "Here it is!", "", "```", HEAD, `expense,${day(1)},Tram tickets,Transport,"3,60",EUR,me,,`, `expense,${day(1)},Pancakes,Food,18.00,EUR,me,me; Mila,`,
      `expense,${day(2)},Old lamp,Tech,,EUR,me,,`, `income,${day(2)},Sold the bike,Other,120.00,EUR,,,`, "```", "I took “yesterday” for the tickets.",
    ].join("\n");
    await field.locator("textarea").evaluate((area, words) => {
      const data = new DataTransfer();
      data.setData("text/plain", words);
      area.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, answer);
    await file.waitFor();
    await ask.waitFor({ state: "detached" });
    same(await text(file.locator(".foreign-sum b"))(), "2 expenses and 1 income", "what there is in it");
    const rows = () => file.locator(".brought").evaluateAll((all) => all.map((row) => `${row.getAttribute("aria-checked") === "true" ? "✓" : "–"} ${row.innerText.replace(/\s+/g, " ").trim()}`));
    const button = file.locator(".foreign-foot .button");
    await becomes(rows, ["✓ 🍽️ Pancakes You and Mila €18 you lent €9", "✓ 🚗 Tram tickets Transport €3.60", "✓ 🙂 Sold the bike Other +€120"], "every row, as it will be");
    // The row that can't be read is named, and goes back to the AI in words.
    same(await text(file.locator(".foreign-wrong ul"))(), "Row 4 · Old lamp no amount", "what is wrong, and where");
    await file.getByRole("button", { name: "Copy for your AI" }).click();
    await becomes(copied, "These rows of the table can’t be read. Mend them and give me the whole table once more, in the same form:\n- Row 4, Old lamp: no amount", "what the AI is to mend");
    // A tick taken away leaves its row out.
    await becomes(text(button), "Add 3 entries", "all of them");
    await file.locator(".brought", { hasText: "Tram tickets" }).click();
    await becomes(text(button), "Add 2 entries", "but one");
    await file.locator(".brought", { hasText: "Tram tickets" }).click();
    await button.click();
    await said("Added 3 entries");
    await file.waitFor({ state: "detached" });

    // The mended table once more: only what is new in it has a tick.
    const again = async (words) => {
      await setting(app, "Import").click();
      await app.locator("#ios-backup").setInputFiles({ name: "nonbank.csv", mimeType: "text/csv", buffer: Buffer.from(words) });
    };
    await again(answer.replace("Tech,,EUR", "Tech,14.00,EUR"));
    await becomes(rows, ["– 🍽️ Pancakes You have it already €18 you lent €9", "– 🚗 Tram tickets You have it already €3.60", "– 🙂 Sold the bike You have it already +€120", "✓ 💻 Old lamp Tech €14"], "one is new");
    await becomes(text(button), "Add 1 expense", "and is an expense of the user's own");
    await button.click();
    await said("Added 1 expense. 3 were here already.");
    await file.waitFor({ state: "detached" });

    // A file nothing here can read leads to the AI, which can.
    await again("coffee 3, lunch with Mila 12");
    await said("The app can’t read this file by itself.");
    await ask.waitFor();
    same(page.errors, [], "errors");
  },

  "the app opens with a picture: a balloon brings the user's cat, lands it under the seesaw and flies off, and is in nobody's way": async () => {
    const { page, app } = await alex();
    const splash = page.locator("#splash");
    const me = app.locator(".seesaw-me");
    const [seen, looks] = [() => me.evaluate((cat) => getComputedStyle(cat).visibility), (cat) => cat.evaluate((svg) => svg.innerHTML)];
    await splash.waitFor({ state: "detached" });
    same([await seen(), await me.locator("svg").count()], ["visible", 1], "the cat it brought is the one under the seesaw");

    // There is nothing to wait for on this stage: a button of its own shows the picture for a while, with the cat of whoever is looked at.
    await as(page, app, "Boris");
    const boris = await looks(me.locator("svg"));
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.locator(".stage-reset:visible", { hasText: "Закрыть и открыть" }).click();
    await splash.locator(".splash-cat > svg").waitFor();
    same([await looks(splash.locator(".splash-cat > svg")), await app.count(), await splash.evaluate((node) => node.parentElement.tagName)], [boris, 0, "MAIN"], "his cat, on the phone of the stage, with no app yet");
    // What is there can be used at once, with the balloon still over it.
    await app.locator(".home-page .row", { hasText: "Alex" }).first().click();
    await app.locator(".friend-head").waitFor();
    await splash.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".friend-head").waitFor({ state: "detached" });
    same([await seen(), page.errors], ["visible", []], "and it stands where it should");
  },

  "the picture the app opens with is there long enough to be seen, even though everything is there at once": async () => {
    const page = await open(`${url}whole`, {
      before: (page) => page.addInitScript(() => {
        window.places = new Set();
        // Where the balloon was on its way as the picture was put on the stage, and where it is right after that.
        const way = (splash) => splash.querySelector(".splash-balloon").getAnimations()[0]?.currentTime;
        const append = Element.prototype.append;
        Element.prototype.append = function (...what) {
          if (what[0]?.id === "splash") window.ways ??= [way(what[0])];
          return append.apply(this, what);
        };
        // When the picture was on the screen, when the first page was there under it, and when the picture began to leave.
        new MutationObserver(() => {
          const splash = document.getElementById("splash");
          if (splash?.style.getPropertyValue("--h")) {
            const { x, y, width, height } = splash.getBoundingClientRect();
            window.places.add([x, y, width, height, splash.style.getPropertyValue("--h")].join(" "));
            if (splash.closest("main") && window.ways.length === 1) window.ways.push(way(splash));
          }
          if (splash?.dataset.since) window.shown ??= performance.now();
          if (document.querySelector(".home-page .row")) window.ready ??= performance.now();
          if (splash?.dataset.over === "") window.left ??= performance.now();
        }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-since", "data-over"] });
      }),
    });
    await page.locator("#splash").waitFor({ state: "detached" });
    const [ready, left] = await page.evaluate(() => [window.ready - window.shown, window.left - window.shown]);
    same([left >= 1690, left < 3500, ready < left], [true, true, true], `it left ${Math.round(left)} ms after it had come, and the page was there after ${Math.round(ready)}`);
    same([await page.locator(".app .seesaw-me").evaluate((cat) => getComputedStyle(cat).visibility), page.errors], ["visible", []], "with the cat at its place");
    // The page is there before its stage is. The picture has the place of the phone on it from the beginning, and isn't seen to move there.
    const places = () => page.evaluate(() => [...window.places]);
    same([await places(), await page.evaluate(() => window.ways.length === 2 && Math.abs(window.ways[1] - window.ways[0]) < 1)], [["0 54 390 726 726px"], true], "it stands where the phone does, and its balloon goes on from where it was");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
    await page.locator("#splash").waitFor({ state: "detached" });
    const phone = await page.locator(".stage > main").boundingBox();
    same(await places(), [`${phone.x} ${phone.y} ${phone.width} ${phone.height} ${phone.height}px`], "and so it does on a computer");
  },

  "the user's cat comes along as the page is scrolled: down over the cards, up again on the way back; petted, it hops, and the page stays": async () => {
    const { page, app } = await alex();
    await app.locator(".walk-cat").waitFor({ state: "attached" });
    const own = () => app.locator(".seesaw-me").evaluate((cat) => getComputedStyle(cat).visibility);
    same([await walker(page), await own()], ["beam", "visible"], "it holds the beam, as ever");
    for (const top of [330, 720, 1100, 1480, 1300, 880, 420]) {
      await scrollHome(page, top);
      await becomes(() => walker(page), "on a card", `with the page at ${top}`);
      same(await own(), "hidden", "there is only one of it");
    }
    // A friend's page and back: it waits where it was.
    await rest(page, ".walk-cat");
    const stood = await app.locator(".walk-cat").boundingBox();
    await app.locator(".home-page .row", { hasText: "Vera" }).first().click();
    await app.locator(".friend-head").waitFor();
    await page.keyboard.press("Escape");
    await app.locator(".friend-head").waitFor({ state: "detached" });
    await becomes(() => app.locator(".walk-cat").boundingBox(), stood, "after another page");

    // Petted, it hops where it sits and a heart comes up from it. The page doesn't move for that.
    const at = () => page.evaluate(() => document.querySelector(".scroll.home").scrollTop);
    const read = await at();
    /** How high it hops and how much is seen of a heart, looked at in every frame of a second. */
    const petted = () => page.evaluate(async () => {
      const [cat, body, hearts] = [".walk-cat", ".walk-cat .walk-body", ".walk-hearts"].map((one) => document.querySelector(one));
      const from = body.getBoundingClientRect().bottom;
      let [high, seen] = [0, 0];
      cat.click();
      for (const start = performance.now(); performance.now() - start < 1300;) {
        await new Promise((next) => requestAnimationFrame(next));
        high = Math.max(high, from - body.getBoundingClientRect().bottom);
        seen = Math.max(seen, ...[...hearts.children].map((heart) => Number(getComputedStyle(heart).opacity)));
      }
      return [high > 15 && high < 40, seen > 0.6, [...hearts.children].every((heart) => getComputedStyle(heart).opacity === "0"), Math.abs(from - body.getBoundingClientRect().bottom) < 1];
    });
    for (let time = 1; time <= 3; time += 1) same(await petted(), [true, true, true, true], `petted ${time} times: a hop, a heart that comes and goes, and it sits as before`);
    same([await at(), await walker(page)], [read, "on a card"], "the page is where it was, and so is the cat");
    await scrollHome(page, 0);
    await becomes(() => walker(page), "beam", "at the top it holds the beam again");
    same([await own(), page.errors], ["visible", []], "as the page draws it");
  },

  "while the page rushes by the cat falls beside it or hangs from a balloon, and lands on a card once it is slow again": async () => {
    const { page, app } = await alex();
    await app.locator(".walk-cat").waitFor({ state: "attached" });
    /**
     * The page goes on by itself as after a flick on a phone. Tells what became of the cat meanwhile. Until it stops, the time of the page
     * goes by 16 ms with every frame, however long that took to draw: a busy machine shows the page in leaps, which is no page rushing by.
     */
    const fling = (speed) => page.evaluate((speed) => new Promise((done) => {
      const list = document.querySelector(".scroll.home");
      const [real, seen, due] = [{ setTimeout, clearTimeout }, new Set(), new Map()];
      let [at, time, last] = [list.scrollTop, performance.now(), 0];
      performance.now = () => time;
      window.setTimeout = (act, ms = 0) => { due.set(last -= 1, { act, when: time + ms }); return last; };
      window.clearTimeout = (id) => { if (!due.delete(id)) real.clearTimeout.call(window, id); };
      requestAnimationFrame(function step() {
        const kept = 0.998 ** 16;
        at += (speed * (1 - kept)) / -Math.log(0.998);
        [speed, time] = [speed * kept, time + 16];
        list.scrollTop = at;
        seen.add(document.querySelector(".walk-air").dataset.is);
        for (const [id, { act, when }] of [...due]) if (when <= time && due.delete(id)) act();
        if (Math.abs(speed) > 0.05) return void requestAnimationFrame(step);
        delete performance.now;
        Object.assign(window, real);
        for (const { act, when } of due.values()) setTimeout(act, when - time);
        done([...seen].filter(Boolean));
      });
    }), speed);
    same((await fling(4))[0], "down", "down the page it falls");
    await becomes(() => walker(page), "on a card", "and lands");
    same((await fling(-3))[0], "up", "up the page a balloon takes it");
    await becomes(() => walker(page), "on a card", "which lets go of it");
    same(await page.evaluate(() => getComputedStyle(document.querySelector(".walk-air")).pointerEvents), "none", "nothing of it is in the way of a finger");
    same(page.errors, [], "errors");
  },

  "the page ends on the ground with the day it all began, where the cat lies down": async () => {
    const { page, app } = await alex({ framed: true });
    const sign = app.locator(".home-sign");
    await sign.waitFor({ state: "attached" });
    await scrollHome(page, 1e6);
    await becomes(() => app.locator(".walk-cat[data-asleep]").count(), 1, "it is asleep");
    const [view, ground, cat, post] = await Promise.all([".scroll.home", ".home-end .hero-ground", ".walk-cat", ".home-sign"].map((part) => app.locator(part).boundingBox()));
    same([Math.abs(cat.y + cat.height - ground.y) < 1.5, cat.x > post.x + post.width, Math.round(ground.y + ground.height) === Math.round(view.y + view.height)], [true, true, true], "on the grass next to the sign, at the very end");
    // The last of the list is the first there was.
    const last = (await app.locator(".feed .day").last().innerText()).replace(/^\w+, /, "");
    // A day of another year than this one has its year in the list; the sign always has.
    const [month, date, year = "20\\d\\d"] = last.replace(",", "").split(" ");
    same(new RegExp(`^It all began ${month}\\w* ${date}, ${year}$`).test((await sign.innerText()).replace(/\s+/g, " ")), true, `the sign and "${last}"`);
    // What is looked for has the page to itself.
    await app.locator(".filters > .icon-button").click();
    await becomes(() => app.locator(".home-end:visible, .walk-cat:visible").count(), 0, "neither while something is looked for");
    await app.locator("#expense-search").fill("lunch");
    await becomes(() => app.locator(".feed .row").count(), 2, "what is found");
    same(page.errors, [], "errors");
  },

  "the chips over the list go out of sight in front of the search little by little: whole at rest, never cut off by an edge": async () => {
    const { page, app } = await alex();
    const chips = app.locator(".filters > .chips");
    await chips.evaluate((row) => row.scrollIntoView({ block: "center" }));
    await becomes(() => chips.evaluate((row) => row.scrollWidth > row.clientWidth + 100), true, "there are more of them than there is room for");
    /** Over how many pixels they are lost, how far the row begins from the key of the search, and the first chip from it. */
    const stand = () => chips.evaluate((row) => {
      const { maskImage } = getComputedStyle(row);
      const key = row.closest(".filters").querySelector(".icon-button").getBoundingClientRect().right;
      return [maskImage === "none" ? 0 : /^linear-gradient\(90deg, rgba\(0, 0, 0, 0\)/.test(maskImage) && parseFloat(getComputedStyle(row).getPropertyValue("--lost")),
        Math.round(row.getBoundingClientRect().left - key), Math.round(row.firstElementChild.getBoundingClientRect().left - key)];
    });
    const push = (to) => chips.evaluate((row, to) => { row.scrollLeft = to; }, to);
    await becomes(stand, [0, 0, 8], "at rest they stand next to the key, whole");
    await push(12);
    await becomes(stand, [12, 0, -4], "pushed on a little, the first of them is lost a little");
    await push(150);
    await becomes(stand, [28, 0, -142], "further on, whatever gets there is lost over 28 pixels");
    await push(0);
    await becomes(stand, [0, 0, 8], "and back at the beginning nothing is");
    same(page.errors, [], "errors");
  },

  "whoever asked their phone for less movement scrolls the page as it is": async () => {
    const page = await open(url, {
      where: { locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce" },
      // Whether the picture the app opens with is ever seen on its way out.
      before: (page) => page.addInitScript(() => { requestAnimationFrame(function look() { window.flown ||= document.querySelector("#splash[data-over]") !== null; requestAnimationFrame(look); }); }),
    });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await becomes(() => page.locator("#splash").count(), 0, "the picture it opened with is gone");
    same(await page.evaluate(() => window.flown), false, "and went without a flight");
    await app.locator(".home-sign").waitFor({ state: "attached" });
    await scrollHome(page, 700);
    await page.waitForTimeout(500);
    same([await app.locator(".walk-cat, .walk-air").count(), await app.locator(".seesaw-me").evaluate((cat) => getComputedStyle(cat).visibility)], [0, "visible"], "the cat stays at its place");
    same(page.errors, [], "errors");
  },

  "a history of hundreds of splits has on the page only what is near, is read to its end, and is come back to where it was left": async () => {
    const { page, app } = await alex();
    // Three years with Mila, from another app: a dinner every fourth day.
    const days = Array.from({ length: 280 }, (_, i) => new Date(Date.UTC(2023, 0, 3) + i * 4 * 86_400_000).toISOString().slice(0, 10));
    const table = ["Date,Description,Category,Cost,Currency,Alex,Mila", "", ...days.map((day, i) => `${day},Dinner ${i + 1},Dining out,20.00,EUR,10.00,-10.00`), ""].join("\n");
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator("#ios-backup").setInputFiles({ name: "history.csv", mimeType: "text/csv", buffer: Buffer.from(table) });
    await app.locator(".foreign-foot .button").click();
    await toasted(app, "Added 280 splits", 60_000);
    // The messages of the bot stay for a while and lie over the page.
    await unnoticed(page);
    await app.locator(".foreign").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".settings").waitFor({ state: "detached" });
    /** How many rows of a list are on the page, and whether it is as tall as all of them. */
    const kept = (list) => list.evaluate((node) => [node.querySelectorAll(".row").length < 80, node.scrollHeight > 280 * 64]);
    await becomes(() => kept(app.locator(".feed")), [true, true], "the first page has the rows that are near, and room for all of them");

    await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
    const hers = app.locator(".layer", { has: page.locator(".friend-head") }).locator(".long");
    await hers.locator(".row").first().waitFor();
    await becomes(() => kept(hers), [true, true], "and so has her page");
    const first = await far(hers, /Dinner 3(?!\d)/);
    await first.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    same([await kept(hers), await first.innerText().then((line) => line.replace(/\s+/g, " ").trim())], [[true, true], "🍽️ Dinner 3 Wed, Jan 11, 2023 you lent €10"], "the list goes back to where it all began, and is no longer for it");
    // From down there into one of them and back: the page is where it was.
    const at = async () => Math.round((await first.boundingBox()).y);
    const stood = await at();
    await first.click();
    await becomes(text(app.locator(".layer.split .split-head h1")), "Dinner 3", "one of the oldest opens");
    await page.keyboard.press("Escape");
    await app.locator(".layer.split").waitFor({ state: "detached" });
    same(await at(), stood, "and leads back to its place in the list");
    // What was years ago is found by its name.
    await page.keyboard.press("Escape");
    await app.locator(".friend-head").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("dinner 279");
    await becomes(() => app.locator(".feed .row-title").allInnerTexts(), ["Dinner 279"], "one of hundreds");
    same(page.errors, [], "errors");
  },

  "a file that names no currency asks for one, and a file nobody knows is said to be so": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    const choose = (name, text, encoding = "utf8") => app.locator("#ios-backup").setInputFiles({ name, mimeType: name.endsWith(".json") ? "application/json" : "text/csv", buffer: Buffer.from(text, encoding) });
    const file = app.locator(".foreign");

    // Settle Up writes two bytes a letter.
    await choose("transactions.csv", "\uFEFF" + [
      '"Who paid","Amount","Currency","For whom","Split amounts","Purpose","Category","Date & time","Timezone","Exchange rate","Converted amount","Type","Receipt"',
      '"Alex","30","EUR","Alex;Vera","15;15","Cinéma","🎬","2026-12-06 20:15:00","+01:00","","","expense",""',
    ].join("\n"), "utf16le");
    await app.getByRole("dialog", { name: "From Settle Up" }).waitFor();
    await becomes(text(file.locator(".foreign-sum b")), "1 expense between 2 people", "what it holds");
    same(await file.locator(".foreign-currency").count(), 0, "it names its currency");
    await page.keyboard.press("Escape");
    await file.waitFor({ state: "detached" });

    // IHateMoney's bills of a project without a currency.
    await choose("bills.csv", [
      "what,bill_type,amount,currency,date,payer_name,payer_weight,owers",
      'Cabin,Expense,300.0,XXX,2026-12-20,Alex,1.0,"Alex, Vera, Zoe"',
      'Firewood,Expense,45.0,XXX,2026-12-21,Zoe,1.0,"Alex, Vera, Zoe"',
      "x,Reimbursement,50.0,XXX,2026-12-22,Vera,1.0,Alex",
      "",
    ].join("\r\n"));
    await app.getByRole("dialog", { name: "From IHateMoney" }).waitFor();
    await becomes(text(file.locator(".foreign-sum b")), "2 expenses and 1 payment between 3 people", "what it holds");
    same(await file.locator(".foreign-others .row").evaluateAll((rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim())), ["Vera Your friend", "Zoe New friend"], "who the others are");
    const currency = file.locator(".foreign-currency .row");
    same(await text(currency)(), "Currency The file doesn’t name one EUR", "the user's own currency, until they say");
    await currency.click();
    await app.locator(".currencies .row", { hasText: "US Dollar" }).first().click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    await becomes(text(currency), "Currency The file doesn’t name one USD", "dollars, then");
    await file.locator(".foreign-foot .button").click();
    await toasted(app, "Added 3 splits");
    await file.waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    // A hundred for the cabin, less fifteen for the firewood.
    await becomes(debt(app, "Zoe"), "Zoe owes you $85", "in dollars");
    // Vera's hundred for the cabin, less the fifty she handed over, next to the euros there were.
    same((await debt(app, "Vera")()).includes("$50"), true, `and Vera's, next to her euros: ${await debt(app, "Vera")()}`);

    // What it can't read, it says so of, and brings nothing: an AI can make it readable, and that is what comes up.
    await app.getByRole("button", { name: "Settings" }).click();
    await choose("notes.csv", "just some notes\nabout nothing");
    await toasted(app, "The app can’t read this file by itself.");
    const ask = app.getByRole("dialog", { name: "With your AI" });
    await ask.waitFor();
    await page.keyboard.press("Escape");
    await ask.waitFor({ state: "detached" });
    await choose("group.csv", "Date,Description,Category,Currency,Cost,Original cost,Original currency,Conversion rate,Is Reimbursement,Split mode,Alex,Vera\n2026-12-06,Coffee,General,EUR,6.00,,,,No,Evenly,3.00,-3.00\n");
    await toasted(app, "Spliit’s table leaves out who paid. Export the group as JSON there and bring that file.");
    same(await file.count(), 0, "and nothing is offered");
    same(page.errors, [], "errors");
  },

  "splits go out as a file other split apps take in: all of them, a group's or one friend's": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "For another app" }).click();
    const sheet = app.getByRole("dialog", { name: "For another app" });
    const chips = sheet.locator(".other-app-chips .chip");
    const count = text(sheet.locator(".other-app-count"));
    await sheet.waitFor();
    same((await chips.allInnerTexts()).slice(0, 3), ["Everyone", "Weekend crew", "Boris"], "whose: everyone's, a group's, a friend's");
    const all = Number((await count()).split(" ")[0]);
    same(all > 6, true, `all the splits there are: ${await count()}`);
    await chips.filter({ hasText: "Weekend crew" }).click();
    await becomes(async () => { const some = Number((await count()).split(" ")[0]); return some > 0 && some < all; }, true, "the group's are some of them");
    await chips.filter({ hasText: "Boris" }).click();
    await becomes(count, "2 splits", "those with Boris alone");
    await sheet.locator(".row", { hasText: "Splitwise table" }).click();
    await toasted(app, "The file is in your chat with the bot");
    await page.locator(".note-card", { hasText: "Your splits, written for another app. Open its import and choose this file." }).waitFor();
    const table = (await sentFile(page, "non-bank-splitwise")).split("\n");
    same(table[0], "Date,Description,Category,Cost,Currency,Alex,Boris", "the head Splitwise writes, with the two of them");
    same([table[1], table[4], table[7]], ["", "", ""], "an empty line after the head, after the rows and after the balances");
    same(/^\d{4}-\d\d-\d\d,Alex paid Boris,Payment,50\.00,EUR,50\.00,-50\.00$/.test(table[2]), true, `a payback as Splitwise has it: ${table[2]}`);
    same(/^\d{4}-\d\d-\d\d,Taxi to the airport,[^,]+,2400\.00,RSD,-1200\.00,1200\.00$/.test(table[3]), true, `an expense, with what each is up or down by: ${table[3]}`);
    same(table.slice(5, 7).map((row) => row.replace(/^\d{4}-\d\d-\d\d/, "")), [",Total balance, , ,EUR,50.00,-50.00", ",Total balance, , ,RSD,-1200.00,1200.00"], "the balance in each currency");
    await becomes(() => app.locator(".sheet").count(), 0, "the sheets are gone");

    // The same minute: one file at a time.
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "For another app" }).click();
    await sheet.locator(".row", { hasText: "IHateMoney bills" }).click();
    await toasted(app, "One file at a time");

    // Boris asks for his bills: one who paid, and those it was for.
    await as(page, app, "Boris");
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "For another app" }).click();
    await chips.filter({ hasText: "Alex" }).click();
    await becomes(count, "2 splits", "the same two, from his side");
    await sheet.locator(".row", { hasText: "IHateMoney bills" }).click();
    const bills = (await sentFile(page, "non-bank-bills")).split("\r\n");
    same(bills[0], "what,bill_type,amount,currency,date,payer_name,payer_weight,owers", "the head of IHateMoney's bills");
    same(bills.slice(1).map((line) => line.replace(/,\d{4}-\d\d-\d\d,/, ",day,")), [
      "Settlement,Reimbursement,50.00,EUR,day,Alex,1.0,Boris", 'Taxi to the airport,Expense,2400.00,RSD,day,Boris,1.0,"Alex, Boris"', "",
    ], "who paid each, and whom it was for");
    same(page.errors, [], "errors");
  },

  "a few moments are heard: a category picked, an expense saved, a debt settled, an expense deleted; with sounds off, nothing": async () => {
    const { page, app } = await alex();
    // Nobody listens to a test: what the page asks its speaker for is written down, each voice by its wave and its pitch.
    await page.evaluate(() => {
      window.heard = [];
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        createOscillator() {
          const voice = super.createOscillator();
          const set = voice.frequency.setValueAtTime.bind(voice.frequency);
          voice.frequency.setValueAtTime = (hz, at) => { window.heard.push(`${voice.type} ${Math.round(hz)}`); return set(hz, at); };
          return voice;
        }
      };
    });
    const heard = () => page.evaluate(() => window.heard.splice(0));
    // The part that makes the sounds comes a moment after the app has opened.
    await page.waitForTimeout(900);

    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await app.locator(".keypad button", { hasText: "7" }).click();
    await title(app, "Sound check");
    same(await heard(), [], "keys and typing are silent");
    await app.locator(".compose-kind .kind-bubble").click();
    await app.locator('.bubbles .category[aria-label="Food"]').click();
    await becomes(heard, ["sine 330"], "a category pops");
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await save(app);
    await becomes(heard, ["triangle 659", "triangle 988"], "saved: two notes, the second higher");
    await app.locator(".compose").waitFor({ state: "detached" });

    // The coin that settles a debt rings as it lands.
    await drag(page, app.locator(".home-page .row", { hasText: "Mila" }), -190);
    await app.locator(".coin").waitFor();
    await page.waitForTimeout(1400);
    await drag(page, app.locator(".coin"), 260);
    await becomes(heard, ["square 880", "square 1319", "square 1760", "triangle 3520"], "the coin: three steps up and a glint");
    await becomes(debt(app, "Mila"), "Mila settled up", "and the debt is closed");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await heard();

    // What is deleted falls.
    const row = app.locator(".feed .row", { hasText: "Sound check" });
    await row.click();
    await app.locator(".expense").getByRole("button", { name: "Delete" }).click();
    await yes(app, "Delete this expense?");
    await becomes(heard, ["triangle 587"], "deleted: a note that falls");
    await app.locator(".expense").waitFor({ state: "detached" });

    // The switch: off, and the same things are silent; on again, it is heard at once.
    await app.getByRole("button", { name: "Settings" }).click();
    const sounds = app.getByRole("switch", { name: "Sounds" });
    same(await sounds.getAttribute("aria-checked"), "true", "sounds are on to begin with");
    await sounds.click();
    await becomes(() => sounds.getAttribute("aria-checked"), "false", "turned off");
    await page.keyboard.press("Escape");
    await app.locator(".settings").waitFor({ state: "detached" });
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await app.locator(".keypad button", { hasText: "3" }).click();
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await page.waitForTimeout(400);
    same(await heard(), [], "nothing is heard");
    await app.getByRole("button", { name: "Settings" }).click();
    await sounds.click();
    await becomes(heard, ["triangle 659", "triangle 988"], "turned on, it says so");
    same(page.errors, [], "errors");
  },

  "a phone in Russian has the app in Russian, and whatever language is picked in Settings instead": async () => {
    const page = await open(url, { where: { locale: "ru-RU", timezoneId: "UTC" } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    const said = () => page.evaluate(() => document.documentElement.lang);
    const kept = () => page.evaluate(() => localStorage.getItem("nb.language"));
    same([await said(), await kept()], ["ru", null], "the page says its language, and nothing was picked");
    await becomes(text(app.locator(".hero-head p").first()), "Вам вернут", "over the total");
    // The total as it is read out; after it the heading has the wheels its digits turn on.
    const total = async () => (await app.locator(".hero-head h1").innerText()).replace(/\s+/g, " ").trim();
    await becomes(async () => /^\d+,\d\d €( |$)/.test(await total()) || await total(), true, "the total is written the Russian way: a comma, and the sign after it");
    same(await app.locator(".home-page .section header").first().innerText(), "Друзья\nГруппы", "the friends");

    // The key between the whole and the rest types what the language writes there.
    await add(app);
    const amount = typedIn(page, ".compose");
    const keys = app.locator(".compose .keypad");
    same(await keys.getByRole("button", { name: ",", exact: true }).count(), 1, "the key is a comma");
    same(await keys.getByRole("button", { name: ".", exact: true }).count(), 0, "and there is no point");
    await keys.getByRole("button", { name: "7", exact: true }).click();
    await keys.getByRole("button", { name: ",", exact: true }).click();
    await keys.getByRole("button", { name: "5", exact: true }).click();
    await becomes(amount, "7,50 €", "typed with the comma");
    // The keys of a keyboard type it either way.
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(".25");
    await becomes(amount, "7,25 €", "a point from a keyboard is the same key");
    await save(app);
    await becomes(() => app.locator(".compose").count(), 0, "saved");
    const newest = app.locator(".feed .row").first();
    await becomes(text(newest.locator(".row-title")), "Моя трата", "an expense nobody named has the name the app gives one, in Russian");
    same((await newest.innerText()).replace(/\s+/g, " ").endsWith("7,25 €"), true, "and its amount");

    // Another language is picked: the whole app is in it at once, and the phone remembers.
    await app.getByRole("button", { name: "Настройки" }).click();
    const language = async () => text(setting(app, await said() === "ru" ? "Язык" : "Language").locator(".settings-value"))();
    await becomes(language, "Русский", "the language in use, under its own name");
    await setting(app, "Язык").click();
    const sheet = app.getByRole("dialog", { name: "Язык" });
    await becomes(() => sheet.locator(".row-title").allInnerTexts(), ["Как в Telegram", "English", "Deutsch", "Español", "Français", "Русский"], "each under its own name, after what Telegram is in");
    same(await sheet.locator(".row").first().locator(".row-note").innerText(), "Русский", "and which one that is");
    await sheet.locator(".row", { hasText: "English" }).click();
    await becomes(said, "en", "the page changes its language");
    await becomes(language, "English", "Settings are still open, in English");
    same(await text(app.locator(".layer:has(> .settings) > .header h1"))(), "Settings", "with their heading");
    same(await kept(), "en", "the phone remembers what was picked");
    await page.keyboard.press("Escape");
    await becomes(text(app.locator(".hero-head p").first()), "You get back", "the screen under it as well");
    await becomes(async () => /^€\d+\.\d\d( |$)/.test(await total()) || await total(), true, "and the money");
    same(await app.locator(".home-page .section header").first().innerText(), "Friends\nGroups", "and the lists");

    // The bot writes to whoever reads it in the language their app is in.
    await add(app);
    await app.locator(".compose .keypad").getByRole("button", { name: "8", exact: true }).click();
    await way(app, "Split evenly");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "a split with Boris is saved");
    await becomes(async () => (await page.locator(".note-card").allInnerTexts()).some((note) => /Alex added you to .Other., €8 in total/.test(note.replace(/\s+/g, " "))), true, "Boris is told in English");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await app.locator(".home-page .row").first().waitFor();

    // Back to what Telegram is in.
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Language").click();
    await app.getByRole("dialog", { name: "Language" }).locator(".row", { hasText: "As in Telegram" }).click();
    await becomes(said, "ru", "Russian again");
    await becomes(language, "Русский", "and Settings with it");
    same(await kept(), null, "nothing is picked any more");
    same(page.errors, [], "errors");
  },

  "the words of a row of choices have room around them, in the languages where they are longest and on the narrowest phone": async () => {
    const sample = { ru: "Попробовать на примере", es: "Probar con un ejemplo", de: "Mit Beispiel testen", fr: "Essayer avec un exemple" };
    /**
     * What is wrong with the choices in front: a word closer to the next one in its row than a finger's width allows, or closer to an end of
     * the row than half of that; one that is cut; letters that aren't as large as anywhere.
     */
    const wrong = async (row) => row.evaluate((element) => {
      const said = [...element.querySelectorAll("[role=radio]")].map((button) => button.lastElementChild);
      const [ends, whole] = [said.map((word) => word.getBoundingClientRect()), element.getBoundingClientRect()];
      return said.flatMap((word, i) => {
        const beside = ends[i + 1]?.top === ends[i].top ? ends[i + 1].left - 20 : whole.right - 10;
        return [
          ...(ends[i].right > beside ? [`"${word.innerText}" is ${Math.round(ends[i].right - beside)} too close to what is beside it`] : []),
          ...(ends[i].left < whole.left + 10 ? [`"${word.innerText}" begins too early`] : []),
          ...(word.scrollWidth > word.clientWidth && word.clientWidth > 0 ? [`"${word.innerText}" is cut`] : []),
          ...(getComputedStyle(word).fontSize === "15px" ? [] : [`"${word.innerText}" is small`]),
        ];
      });
    });
    /** How many rows the choices stand in. */
    const rows = (row) => row.evaluate((element) => new Set([...element.querySelectorAll("[role=radio]")].map((button) => button.getBoundingClientRect().top)).size);
    const tall = (what) => what.evaluate((element) => Math.round(element.getBoundingClientRect().height));
    await Promise.all(Object.entries(sample).map(async ([language, words]) => {
      const page = await open(url, { where: { locale: language, timezoneId: "UTC" } });
      await page.setViewportSize({ width: 320, height: 640 });
      const app = page.locator(".app");
      await app.locator(".home-page .row").first().waitFor();
      await add(app);
      await app.locator(".compose .scenes-dots [role=tab]").nth(3).click();
      await rest(page, ".compose .scenes-slide.on .who");
      await who(app).click();
      await app.getByRole("button", { name: words, exact: true }).click();
      await app.locator(".paper-line").first().waitFor();

      // What a line of the receipt is: five words.
      await app.locator(".paper-line").first().click();
      const kinds = app.locator(".sheet .line-kinds .segmented");
      await kinds.waitFor();
      same(await kinds.locator("[role=radio]").count(), 5, `${language}: five kinds of a line`);
      await becomes(() => wrong(kinds), [], `${language}: the kinds of a line`);
      same(await rows(kinds), 2, `${language}: they stand in two rows`);
      // Whatever is chosen, nothing under it moves; and all of it is on the smallest of screens.
      const sheet = app.locator(".sheet");
      const at = await tall(sheet);
      for (const i of [4, 1, 2, 3]) {
        await kinds.locator("[role=radio]").nth(i).click();
        await becomes(() => kinds.locator("[role=radio][aria-checked=true]").evaluate((one) => [...one.parentElement.querySelectorAll("[role=radio]")].indexOf(one)), i, `${language}: another kind`);
        same(await tall(sheet), at, `${language}: the sheet is as high as before`);
      }
      await page.setViewportSize({ width: 320, height: 568 });
      await becomes(() => sheet.locator(".keypad").evaluate((keys) => keys.getBoundingClientRect().bottom <= innerHeight), true, `${language}: with all of its keys on the screen`);
      same(await kinds.evaluate((row) => row.getBoundingClientRect().top > document.querySelector(".app").getBoundingClientRect().top + 40), true, `${language}: and what the line is called over them`);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.keyboard.press("Escape");
      await becomes(() => app.locator(".sheet").count(), 0, `${language}: the sheet is gone`);

      // How its service charge is shared: four.
      await next(app);
      await step(app).locator(".roster .row", { hasText: "Boris" }).click();
      await next(app);
      await step(app).locator(".extra", { hasText: "Service" }).click();
      const shared = step(app).locator(".segmented");
      await shared.waitFor();
      same(await shared.locator("[role=radio]").count(), 4, `${language}: four ways to share a charge`);
      await becomes(() => wrong(shared), [], `${language}: how a charge is shared`);
      // On a wider screen all four have room side by side.
      await page.setViewportSize({ width: 430, height: 780 });
      await becomes(() => rows(shared), 1, `${language}: where there is room, they stand in one row`);
      await becomes(() => wrong(shared), [], `${language}: and there is as much of it around each`);
      same(page.errors, [], `${language}: errors`);
      await page.context().close();
    }));
  },

  "in Russian an expense is known by its Russian name, and a picture is found by a Russian word": async () => {
    const page = await open(url, { where: { locale: "ru-RU", timezoneId: "UTC" } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("42");
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    const named = async (text) => {
      await app.locator(".compose-title").click();
      await app.locator("#expense-title").fill(text);
      await app.getByRole("button", { name: "Готово" }).click();
    };
    // A word everyone uses, with the ending it has here: nobody is asked.
    await named("За аптеку");
    await becomes(kind, "Категория: Здоровье, выбрана по названию", "known by a word of the language");
    // A dish has no word of its own in the app: a model reads it, and is given the categories by their Russian names.
    await named("Борщ на двоих");
    await becomes(kind, "Категория: Подбираем категорию…", "read by a model");
    await becomes(kind, "Категория: Еда, выбрана по названию", "which knows what it is");
    // English words are known here too: shops and services are called the same everywhere.
    await named("Spotify");
    await becomes(kind, "Категория: Подписки, выбрана по названию", "and so is a name that is the same in every language");

    // A new category: the picture its name says, and the one a word finds.
    await app.locator(".compose-kind").click();
    await app.locator(".category.new").click();
    const picture = text(app.locator(".category-preview .sr"));
    const listed = () => app.locator(".category-screen .pictures-row button .sr").allInnerTexts();
    await app.locator("#category-title").fill("Рыбалка");
    await becomes(picture, "🎣", "the picture a Russian name says");
    await app.locator("#category-emoji").fill("пицца");
    await becomes(async () => (await listed())[0], "🍕", "what is called so in Russian");
    await app.locator("#category-emoji").fill("ёлки");
    await becomes(async () => (await listed()).includes("🎄"), true, "in another form of the word, with its own letters");
    await app.locator("#category-emoji").fill("нет такого");
    await becomes(text(app.locator(".pictures-empty")), "Ничего не найдено", "nothing is called that");
    same(page.errors, [], "errors");
  },

  "someone new is shown how it works with a coin of their own to roll, and where to begin": async () => {
    // A phone in Belgrade, in Polish: the place says what money, not the language. A language the app doesn't speak is English.
    const page = await open(url, { where: { locale: "pl-PL", timezoneId: "Europe/Belgrade" } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("radio", { name: "С чистого листа" }).last().click();
    const card = app.locator(".tryout");
    await card.waitFor();
    const heading = text(app.locator(".hero-head h1"));
    await becomes(heading, "Who owes whom?", "the question the seesaw answers");
    same(await text(app.locator(".hero-head p").first())(), "Hi, Alex!", "by the first name");
    same((await text(card)()).includes("Your friend owes you RSD 2,000 for pizza"), true, "an example in the money of the place, about a friend without a name");
    await becomes(() => app.locator(".seesaw-seat").count(), 1, "the friend of the example is on the seesaw");
    same((await app.locator(".seesaw-seat").getAttribute("aria-label")).replace(/\s+/g, " "), "Friend: +RSD 2,000", "with what they owe");
    // Their cat is nobody's friend: there is no page behind it.
    await app.locator(".seesaw-seat").click();
    await page.waitForTimeout(400);
    same(await app.getByRole("button", { name: "Back", exact: true }).count(), 0, "a tap on it opens nothing");

    // The coin is the real one: let go half-way it rolls back. A finger that comes while it rolls would miss it.
    await rest(page, ".tryout, .tryout .coin");
    await drag(page, card.locator(".coin"), 60);
    await rest(page, ".tryout .coin");
    same([await card.locator(".tryout-done").count(), await heading()], [0, "Who owes whom?"], "half-way changes nothing");
    await drag(page, card.locator(".coin"), 260);
    await becomes(heading, "All square", "settled, as a real debt would be");
    await becomes(() => app.locator(".seesaw-seat").count(), 0, "the cat jumped off");
    await becomes(text(card.locator(".tryout-done b")), "Settled!", "the good news");
    await card.waitFor({ state: "detached", timeout: 8000 });
    // It was a game: nothing of it is anywhere.
    same([await app.locator(".home-page .list").count(), await app.locator(".home-page .person-row").count()], [1, 0], "no friend and no split came of it");

    // Three ways in, each one tap. A receipt opens on the camera's step, with the other ways behind it.
    const begin = (name) => app.locator(".starts .row", { hasText: name }).click();
    same(await app.locator(".starts .row").count(), 3, "the ways to begin");
    await begin("Scan a receipt");
    const scanner = app.locator(".sheet", { has: page.locator(".scan-sheet") });
    await becomes(text(scanner.locator("h2")), "Scan a receipt", "the scanner");
    await scanner.locator(".scan-choose").waitFor();
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await middle(app)(), "Split by items in receipt", "under the scanner is the expense, to be split by what was bought");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "back at the start");
    // A bill opens on a way to share it, and asks nothing before a tap.
    await begin("Split a bill");
    await becomes(middle(app), "Split evenly", "a bill is shared evenly until said otherwise");
    same([await app.locator(".flow").count(), await text(app.locator(".way-line"))()], [0, "Choose who is in it"], "nothing is asked yet");
    // New here, the first amount is in dinars without a visit to the settings.
    same((await text(app.locator(".compose-amount"))()).includes("RSD"), true, "the amount is in the money of the place");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "closed");
    // One's own spending needs no questions: the expense is added, and seen in the list.
    await begin("Track my own spending");
    await app.locator(".compose").waitFor();
    same(await app.locator(".flow").count(), 0, "nothing to ask about one's own");
    await page.keyboard.type("450");
    await save(app);
    await becomes(() => app.locator(".feed .swipe").count(), 1, "it is in the list");
    // With something on the page the ways to begin have done their work: the list has their place, the plus adds, and friends have theirs.
    await becomes(() => app.locator(".starts").count(), 0, "the ways to begin are gone");
    same(await app.locator(".fab").count(), 1, "the plus stays");
    same(await app.locator(".home-add .add-friend").count(), 1, "a first friend can be added from the page");

    // Seen once: coming back, the example is not played again. Someone else has theirs to play.
    await as(page, app, "Boris");
    await app.locator(".tryout").waitFor();
    await app.getByRole("button", { name: "Hide the example" }).click();
    await app.locator(".tryout").waitFor({ state: "detached" });
    await becomes(heading, "No debts yet", "put away without playing");
    await as(page, app, "Alex");
    await becomes(heading, "No debts yet", "Alex is past it");
    same(await app.locator(".tryout").count(), 0, "no example again");
    same(page.errors, [], "errors");
  },

  "the cats of an expense stand on a plank, and a coin drops for every digit typed": async () => {
    const { page, app } = await alex();
    const seats = app.locator(".compose .scenes-slide.on .bench-seat");
    const free = () => app.locator(".compose .scenes-slide.on .bench-free").count();
    const coins = (seat) => seats.nth(seat).locator(".bench-coin").count();
    await add(app);
    // Alone on the plank, with a place next to them for someone else.
    await becomes(() => seats.count(), 1, "the user's cat");
    same([await free(), await coins(0)], [1, 0], "a free place, and no coins before an amount");
    same(await seats.first().locator(".cat").getAttribute("width"), "90", "alone, the cat is large");
    // The coins and the cats are moved by the browser itself, not by a script frame after frame: they go on evenly while the page is busy with the digits.
    const plank = ".compose .scenes-slide.on";
    const playing = () => page.evaluate((plank) => [...new Set(document.querySelector(plank).getAnimations({ subtree: true }).map((one) => one.animationName ?? "slide"))].sort(), plank);
    let written = await rewritten(page, plank, () => page.keyboard.type("1"));
    await becomes(async () => (await playing()).filter((name) => name === "coin-drop" || name === "slide"), ["coin-drop", "slide"], "the first coin drops, and the cat makes room for its pile");
    await page.waitForTimeout(600);
    same(await written() < 12, true, "and no script moved either of them");
    await page.keyboard.type("2");
    await becomes(() => coins(0), 2, "a coin for each digit");
    await page.keyboard.type(".5");
    await becomes(() => coins(0), 3, "the point is no coin");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await becomes(() => coins(0), 2, "erasing takes them away");
    // A key that changes nothing drops nothing: a third digit after the point isn't typed.
    await page.keyboard.type(".505");
    await becomes(() => coins(0), 4, "four digits, four coins");
    // The plank is the way to the others: they stand on it, and the coins lie next to whoever paid.
    // The free place is where they are asked for. While they are picked the scene is the one that was tapped: the place is kept by a pale cat, for whoever comes.
    await who(app).click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it is asked");
    same(await middle(app)(), "Your own expense", "the scene stays the one that was tapped");
    await becomes(() => app.locator(".compose .scenes-slide.on .bench-free.seat .cat").count(), 1, "where the plus was a place is kept: a pale cat, someone is about to sit there");
    written = await rewritten(page, plank, () => person(app, "Mila"));
    await becomes(async () => (await playing()).filter((name) => name === "bench-land" || name === "slide"), ["bench-land", "slide"], "who is ticked lands on the plank, and the one there moves over");
    await person(app, "Boris");
    await becomes(() => seats.count(), 3, "three of them");
    await person(app, "Boris");
    await becomes(async () => (await playing()).includes("bench-leave"), true, "who is unticked is seen going");
    await becomes(() => seats.count(), 2, "and is gone");
    await person(app, "Boris");
    await page.waitForTimeout(600);
    // What is written is the new size of the coins, once for each, when the cats get smaller: moved frame after frame, these would be hundreds.
    same(await written() < 48, true, "all of it without a script moving anything");
    same([await middle(app)(), await seats.count()], ["Your own expense", 3], "they stand on the plank of the scene that was tapped, which is still called what it was");
    await next(app);
    // Who paid is the last of the questions. With it answered the expense is a split, and its scene is there at once with the same cats on it: nothing is seen turning.
    const places = await passed(page, async () => { await person(app, "Mila"); await app.locator(".flow").waitFor({ state: "detached" }); });
    same(places.length <= 2, true, `the scene of the split is there at once, the row passed no place between: ${places}`);
    await becomes(middle(app), "Split evenly", "evenly, as the steps said");
    await becomes(() => seats.count(), 3, "three on the plank");
    await becomes(free, 0, "no free place among company");
    // Everyone's share is a pile, and they are equal. Mila paid: hers is whole, the others are outlines of what they owe her.
    const paid = (seat) => seats.nth(seat).locator(".coin-side:not(.owed)").count();
    await becomes(async () => [await coins(0), await coins(1), await coins(2)], [4, 4, 4], "three equal shares");
    same([await paid(0), await paid(1), await paid(2)], [0, 4, 0], "Mila's is paid, the others are owed");
    // The coins are what says who paid: no word stands over a cat, in the way of the day and the heading in the sky above it.
    same(await app.locator(".compose .paid-tag").count(), 0, "nobody on the plank has a word over them");
    same(await seats.evaluateAll((all) => all.map((seat) => seat.querySelector(".cat").getAttribute("width"))), ["70", "70", "70"], "three cats of one size");
    // Two paid: a pile each, by what each of them put in.
    await app.locator(".way-line").click();
    await next(app);
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    // Mila is ticked already: she is the one who paid so far.
    await person(app, "You");
    await next(app);
    await step(app).getByRole("radio", { name: "Amounts" }).click();
    await page.keyboard.type("2.5");
    await share(app, "Mila");
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");
    await app.locator(".flow").waitFor({ state: "detached" });
    // Two paid €12.50 between them, for three equal shares of €4.17: Mila's is covered, the user's by more than half, Boris's not at all.
    await becomes(async () => [await paid(0), await paid(1), await paid(2)], [2, 4, 0], "each pile is whole as far as its owner paid for it");
    same([await coins(0), await coins(1), await coins(2)], [4, 4, 4], "the shares are still equal");
    same(await app.locator(".compose .paid-tag").count(), 0, "and still no word over anyone");
    // What comes in is nobody else's: the cat stands alone, and its plank leads nowhere.
    await turn(app, "Income");
    await becomes(() => seats.count(), 1, "alone again");
    await becomes(async () => [await free(), await app.locator(".compose .scenes-slide.on button.bench").count()], [0, 0], "no place for anyone, and nothing to tap");
    same(page.errors, [], "errors");
  },

  "a category is picked from a field of bubbles that follows the finger, the middle of it large": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("9");
    await app.locator(".compose-kind").click();
    const field = app.locator(".bubbles");
    await field.locator(".category").first().waitFor();
    await page.waitForTimeout(1000); // they have come in
    /** The room the bubbles stand in: the field without what it keeps free above and below them. */
    const view = await field.evaluate((box) => {
      const [{ x, y, width, height }, { paddingTop, paddingBottom }] = [box.getBoundingClientRect(), getComputedStyle(box)];
      return { x, y: y + parseFloat(paddingTop), width, height: height - parseFloat(paddingTop) - parseFloat(paddingBottom) };
    });
    /** Every bubble as it is drawn: its name, where its middle is from the middle of that, and how wide it is. */
    const drawn = () => field.evaluate((box, view) => [...box.querySelectorAll(".category")].map((one) => {
      const at = one.getBoundingClientRect();
      return { name: one.getAttribute("aria-label"), x: at.left + at.width / 2 - view.x - view.width / 2, y: at.top + at.height / 2 - view.y - view.height / 2, wide: at.width, named: !one.classList.contains("bare"), clear: Number(getComputedStyle(one).opacity) };
    }), view);
    const largest = (all) => all.reduce((a, b) => (b.wide > a.wide ? b : a));
    const inMiddle = ({ x, y }) => Math.abs(x) < 1.5 && Math.abs(y) < 1.5;
    const all = await drawn();
    same(all.length, 21, "nineteen categories, a way to look one up, and a way to a new one");
    // What is used most is in the middle, and the largest: the story is mostly about eating.
    same([largest(all).name, inMiddle(largest(all))], ["Food", true], "the category used most is in the middle, and the largest");
    // They come in the order of their use, and a bubble is as large as what it stands for is used often. None of them is small: the least has room for a finger and a name.
    const kinds = all.slice(0, -2);
    const sizes = kinds.map(({ wide }) => Math.round(wide));
    same(Math.min(...sizes.slice(0, 5)) >= Math.max(...sizes.slice(-5)), true, `what is used most is larger than what is used least: ${sizes.join(" ")}`);
    same([sizes[0] > 1.5 * Math.min(...sizes), Math.min(...sizes) >= 62], [true, true], `the largest and the least: ${sizes[0]} and ${Math.min(...sizes)}`);
    same(kinds.at(-1).name, "Other", "what says nothing is the last of the kinds");
    // After them come the two that are no kinds: a glass to look one up, and a plus to make a new one. They stand down on either side, the plus on
    // that of a thumb, right next to the others and always as large as a finger needs them: their size says nothing.
    const whole = ({ x, y, wide }) => Math.abs(x) + wide / 2 <= view.width / 2 - 4 && Math.abs(y) + wide / 2 <= view.height / 2;
    const [glass, plus] = all.slice(-2);
    same([glass.name, plus.name, await field.locator(".category.way svg.bubble-way").count(), await field.locator(".category.way[aria-pressed]").count()], ["Find", "New", 2, 0], "the ways to one looked up and to a new one are the last, and are no kinds to be in use");
    same([glass.x < 0 && glass.y > 0 && whole(glass), plus.x > 0 && plus.y > 0 && whole(plus)], [true, true], "one stands down and to the left, the other down and to the right");
    for (const way of [glass, plus]) {
      const gap = Math.min(...all.filter((one) => one !== way).map((one) => Math.hypot(one.x - way.x, one.y - way.y) - (one.wide + way.wide) / 2));
      same([gap > 0 && gap < 26, way.wide > 44 && way.wide < 56], [true, true], `${way.name} is ${Math.round(gap)} px from the next one, and ${Math.round(way.wide)} wide`);
    }
    // What is picked daily is whole in sight. The others go on above and below, never at the sides, and a part of every one of them is there to say so.
    same(all.every(({ x, wide }) => Math.abs(x) + wide / 2 <= view.width / 2 - 4), true, "nobody is cut at the sides");
    same(kinds.slice(0, 7).filter((one) => !whole(one)).map(({ name }) => name), [], "what is used most is whole in sight");
    same(kinds.filter(({ y, wide }) => Math.abs(y) - wide / 2 > view.height / 2).map(({ name }) => name), [], "and at least a part of every other one");
    // Those that go on above are pale, and there all the same: whoever looks for one of them sees which way it is. Nobody else is.
    const pale = kinds.filter(({ clear }) => clear < 1);
    same([pale.length > 0, pale.every(({ y, wide, clear }) => clear > 0.12 && y - wide / 4 < -view.height / 2)], [true, true], `the upper ones wait in sight: ${pale.map(({ name, clear }) => `${name} ${clear}`).join(", ")}`);
    const touching = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.wide + b.wide) / 2 - 1).map((b) => `${a.name}/${b.name}`));
    same(touching, [], "no two of them overlap");
    // Each has its name on it, in letters that can be read and inside of its circle, and all of it.
    const names = await field.locator(".category").evaluateAll((every) => every.map((one) => {
      const label = one.querySelector(".bubble-name");
      const [circle, name] = [one.getBoundingClientRect(), label.getBoundingClientRect()];
      return {
        name: label.textContent, clear: Number(getComputedStyle(label).opacity),
        tall: parseFloat(getComputedStyle(label).fontSize) * (circle.width / one.offsetWidth) * (name.width / label.offsetWidth / (circle.width / one.offsetWidth)),
        inside: name.left >= circle.left + 0.08 * circle.width - 1 && name.right <= circle.right - 0.08 * circle.width + 1,
        there: Math.min(1, label.clientWidth / label.scrollWidth),
      };
    }));
    same(names.filter(({ clear, tall, inside, there }) => clear !== 1 || tall < 7.9 || !inside || there < 1), [], "every one has its whole name on it, large enough to be read");
    same(await text(field.locator('.category[aria-label="Food"]'))(), "🍽️ Food", "a picture and a name");
    same(await field.locator('.category[aria-label="Food"] .pic svg').count(), 1, "the picture is drawn in squares, not as the phone draws an emoji");
    same(await field.locator(".category.on").getAttribute("aria-label"), "Other", "what the expense is until something is picked");

    // The field follows the finger, and what it is let go of near the middle is drawn into it.
    const [cx, cy] = [view.x + view.width / 2, view.y + view.height / 2];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await glide(page, [cx, cy], [cx - 150, cy - 70]);
    const held = await drawn();
    same(held.some(inMiddle), false, "while it is held, it is wherever the finger put it");
    same(held.find(({ name }) => name === "Food").wide < largest(all).wide * 0.95, true, "what left the middle got smaller");
    await page.mouse.up();
    /** The one in the middle: its name, whether that can be read, and whether it is as large as reading takes, however seldom it is used. */
    const brought = async () => { const one = (await drawn()).find(inMiddle); return one && [one.name, one.named, one.wide > 0.7 * largest(all).wide]; };
    await becomes(async () => { const one = await brought(); return one && [one[0] !== "Food", one[1], one[2]]; }, [true, true, true], "another bubble came to rest in the middle, and has grown until its name can be read");
    same((await drawn()).flatMap((a, i, now) => now.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.wide + b.wide) / 2 - 1)).length, 0, "still no two overlap");

    // A tap on any of them is the choice: the bubble swells, and the field closes on it. Here one of those used least
    // that is whole in the view now, away from the middle.
    const one = (await drawn()).slice(0, -2).findLast((each) => !inMiddle(each) && whole(each));
    const picked = await text(field.locator(`.category[aria-label="${one.name}"]`))();
    same([one.wide < 0.8 * largest(all).wide, picked.endsWith(` ${one.name}`)], [true, true], `a small one out by the rim: ${picked}, ${Math.round(one.wide)} wide`);
    await page.mouse.click(cx + one.x, cy + one.y);
    await becomes(text(app.locator(".compose-kind")), picked, "the expense has it");
    await field.waitFor({ state: "detached" });
    // Opened again, the field is as it always is: what one has learned to find in its place is there. The one in use is ringed where it stands.
    await app.locator(".compose-kind").click();
    await field.locator(".category").first().waitFor();
    await becomes(async () => (await drawn()).map(({ name, x, y }) => `${name} ${Math.round(x)} ${Math.round(y)}`), all.map(({ name, x, y }) => `${name} ${Math.round(x)} ${Math.round(y)}`), "every one of them is where it was");
    same(await field.locator(".category.on").getAttribute("aria-label"), one.name, "and the one in use is ringed");
    // The ring is whole, wherever that one stands: inside of the field, and on none of the others.
    const ring = await field.evaluate((box, name) => {
      const [edge, of] = [box.getBoundingClientRect(), (node) => node.getBoundingClientRect()];
      const all = [...box.querySelectorAll(".category")];
      const it = all.find((node) => node.getAttribute("aria-label") === name);
      const others = all.filter((node) => node !== it);
      const [ring, circle] = [of(it.querySelector(".bubble-ring")), of(it)];
      const near = others.map(of).map((other) => Math.hypot(other.x + other.width / 2 - circle.x - circle.width / 2, other.y + other.height / 2 - circle.y - circle.height / 2) - (other.width + ring.width) / 2);
      return [ring.width > circle.width + 5, ring.left >= edge.left && ring.right <= edge.right && ring.top >= edge.top, Math.min(...near) > -1];
    }, one.name);
    same(ring, [true, true, true], "wider than the bubble, and neither cut nor on another one");
    // A wheel moves it too, for a hand on a computer.
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, 180);
    await becomes(async () => { const now = await brought(); return now && [now[0] !== "Food", now[1]]; }, [true, true], "wheeled to another one");
    // Keys reach every one of them: the one with the focus comes to the middle, and Enter chooses it.
    await field.locator('.category[aria-label="Gifts"]').focus();
    await becomes(brought, ["Gifts", true, true], "the one with the focus is brought to the middle");
    await page.keyboard.press("Enter");
    await becomes(text(app.locator(".compose-kind")), "🎁 Gifts", "chosen with a key");
    await field.waitFor({ state: "detached" });
    await save(app);
    await becomes(text(app.locator(".feed .swipe .row").first()), "🎁 My Gifts €9", "saved with it");
    same(page.errors, [], "errors");
  },

  "a picture that nothing comes out for at first is there as soon as the phone draws again, and none stays a question mark": async () => {
    const page = await open(url, { before: (page) => page.addInitScript(() => {
      // A phone that has just opened the app: it takes what is to be drawn and hands back an empty sheet.
      const read = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (x, y, wide, high) { return window.draws ? read.call(this, x, y, wide, high) : new ImageData(wide, high); };
    }) });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    /** Of the pictures in there: whether there are any at all, how many are missing, and how many are a tile with a question mark. */
    const pictures = (within) => () => app.locator(`${within} .pic`).evaluateAll((all) => [all.length > 5, all.filter((one) => !one.querySelector("svg")).length, all.filter((one) => one.querySelector('path[d^="M4 2h6v1h1v1h1v6"]')).length]);
    await page.waitForTimeout(800);
    const [some, missing, unknown] = await pictures(".home-page")();
    same([some, missing > 5, unknown], [true, true, 0], `nothing in their places yet, and no question marks: ${missing} are missing`);
    await page.evaluate(() => { window.draws = true; });
    await becomes(pictures(".home-page"), [true, 0, 0], "all of them, as soon as the phone draws");
    // It stops drawing once more: what is drawn already stays, and what is new comes later.
    await page.evaluate(() => { window.draws = false; });
    await app.locator(".fab").click();
    await app.locator(".compose-kind").click();
    await app.locator(".compose .bubbles .category").nth(12).waitFor();
    same((await pictures(".compose .bubbles")())[2], 0, "no question marks among the bubbles either");
    await page.evaluate(() => { window.draws = true; });
    await becomes(pictures(".compose .bubbles"), [true, 0, 0], "every bubble with its picture");
    same(page.errors, [], "errors");
  },

  "cats blink and flick their tail now and then, where they are looked at, and nothing runs for that in between": async () => {
    const { page, app } = await alex();
    await page.evaluate(() => {
      window.stirred = [];
      new MutationObserver((records) => {
        for (const { target } of records) for (const what of ["blinks", "flicks"]) if (target.classList.contains(what)) window.stirred.push(`${what}${target.closest("[inert]") ? " unseen" : ""}`);
      }).observe(document.querySelector(".app"), { subtree: true, attributeFilter: ["class"] });
    });
    const stirred = async () => [...new Set(await page.evaluate(() => window.stirred))].sort();
    await becomes(stirred, ["blinks", "flicks"], "both, sooner or later", 12_000);
    // An animation that never ends makes a picture of its own of everything it moves: with a hundred cats the phone had hundreds to put together on every frame.
    same(await page.evaluate(() => document.getAnimations().filter((one) => one.effect.target?.closest(".cat") && one.effect.getTiming().iterations === Infinity).length), 0, "no animation of theirs runs on and on");
    // Under another screen they sit still.
    await app.getByRole("button", { name: "Settings" }).click();
    await arrived(app, ".settings");
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.stirred = []; });
    await page.waitForTimeout(2500);
    same((await stirred()).filter((what) => what.endsWith("unseen")), [], "none of those that aren’t seen");
    same(page.errors, [], "errors");
  },

  "a category is looked up from among the bubbles: by its name, by what it is for, and what isn't there is made with the word that was typed": async () => {
    const { page, app } = await alex();
    const [field, screen, line] = [app.locator(".compose .bubbles"), app.locator(".category-screen"), app.locator("#find-kind")];
    const kind = text(app.locator(".compose-kind"));
    /** What can be picked, as it is drawn, the likeliest first: the one in the middle is that. */
    const there = () => field.evaluate((box) => {
      const view = box.getBoundingClientRect();
      const all = [...box.querySelectorAll(".category:not([inert])")].map((one) => {
        const at = one.getBoundingClientRect();
        return { name: one.getAttribute("aria-label"), x: at.left + at.width / 2, y: at.top + at.height / 2, wide: at.width, top: at.top - view.top };
      });
      return { names: all.map(({ name }) => name), all };
    });
    const names = async () => (await there()).names;
    const look = async () => {
      await field.locator(".category.find").click();
      await line.waitFor();
      await becomes(() => page.evaluate(() => document.activeElement?.id), "find-kind", "it is typed into at once");
    };
    const rested = () => rest(page, ".compose .category:not([inert])");
    await add(app);
    await page.keyboard.type("12");
    await app.locator(".compose-kind").click();
    await look();
    same((await names()).length, 20, "all of them are there while nothing is typed, and the way to a new one");
    // By the letters its name begins with. The others are gone, and those that are left come together under the line.
    await page.keyboard.type("re");
    await becomes(names, ["Rent", "Repairs", "New category: Re"], "what begins so");
    await rested();
    const { all } = await there();
    same([all.every(({ wide }) => wide > 44), all.slice(0, 2).every(({ wide }) => wide > 90)], [true, true], "large, with so much room for them");
    same(Math.min(...all.map(({ top }) => top)) < 60, true, "right under the line that is typed into");
    same(all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.wide + b.wide) / 2 - 1)).length, 0, "and none over another");
    // By what a word is for: a taxi is filed under transport. With something found the key that ends the typing only puts the keyboard away.
    await line.fill("taxi");
    await becomes(names, ["Transport", "New category: Taxi"], "what a taxi is");
    await page.keyboard.press("Enter");
    await becomes(() => page.evaluate(() => document.activeElement?.id ?? ""), "", "the line is let go of");
    same(await line.inputValue(), "taxi", "and what was found stays to be picked");
    await rested();
    await field.locator('.category[aria-label="Transport"]').click();
    await field.waitFor({ state: "detached" });
    same([await kind(), await line.count()], ["🚗 Transport", 0], "one tap picks it, and the field is gone with the line");
    same((await text(app.locator(".compose-sum"))()).replace(/ /g, ""), "€12", "the sum is back over the keys");

    // What isn't there is made: the plus takes the word along. Going back from there finds what was typed as it was left.
    await app.locator(".compose-kind").click();
    await look();
    await page.keyboard.type("fishing");
    await becomes(names, ["New category: Fishing"], "nothing is called that");
    await rested();
    await field.locator(".category.new").click();
    await screen.waitFor();
    same([await app.locator("#category-title").inputValue(), await text(screen.locator(".category-preview .sr"))()], ["Fishing", "🎣"], "the new category is called so already, and has the picture its name says");
    await page.keyboard.press("Escape");
    await screen.waitFor({ state: "detached" });
    same([await line.inputValue(), await names()], ["fishing", ["New category: Fishing"]], "back among the bubbles, and at what was looked for");
    await rested();
    // With nothing found the key that ends the typing does what the plus does, and doesn't wait for the bubbles to come to their places.
    await line.fill("");
    await page.keyboard.type("fishing");
    await page.keyboard.down("Enter");
    await screen.waitFor();
    same([await app.locator("#category-title").inputValue(), await page.evaluate(() => document.activeElement?.id)], ["Fishing", "category-title"], "the new category is there at once, and its name is typed on");
    await page.keyboard.down("Enter");
    same(await app.locator(".layer:not([inert]) > .category-screen").count(), 1, "the key held a little longer is still the same press");
    await page.keyboard.up("Enter");
    await page.keyboard.press("Enter");
    await screen.waitFor({ state: "detached" });
    await becomes(kind, "🎣 Fishing", "pressed once more it saves: that is what the expense is");
    same([await app.locator(".bubbles").count(), await line.count()], [0, 0], "and the field is gone with it");
    // It is found from now on, and one that is called just so is not offered a second time.
    await app.locator(".compose-kind").click();
    await look();
    same(await line.inputValue(), "", "looked up anew, nothing is typed yet");
    await page.keyboard.type("Fish");
    await becomes(names, ["Fishing", "New category: Fish"], "found by how it begins");
    await page.keyboard.type("ing");
    await becomes(names, ["Fishing"], "there is one called so: no other is offered");
    // Going back leaves the line, and only that.
    await page.keyboard.press("Escape");
    await line.waitFor({ state: "detached" });
    same([await field.count(), (await names()).length, await kind()], [1, 22, "🎣 Fishing"], "all the bubbles are there, and nothing has changed");
    same(page.errors, [], "errors");
  },

  "a category is chosen while its name is still being typed: the browser moves the bubbles and the bits by itself, however much the page has to do, and the keyboard goes at once": async () => {
    const { page, app } = await alex({ keys: 336 });
    const [field, kind] = [app.locator(".compose .bubbles"), app.locator(".compose-kind")];
    /** From the next tap on: what is typed into right after it, what the browser was told to move and how much larger that gets, and what is still moved by hand until the field is gone. */
    const watched = () => page.evaluate(() => {
      const seen = window.seen = { canvases: 0, bits: [], byHand: 0 };
      const field = document.querySelector(".compose .bubbles");
      const body = new MutationObserver((all) => {
        for (const node of all.flatMap(({ addedNodes }) => [...addedNodes])) {
          if (node.matches("canvas")) seen.canvases += 1;
          else seen.bits.push([...node.querySelectorAll("i")].filter((bit) => bit.getAnimations().length === 1).length);
        }
      });
      body.observe(document.body, { childList: true });
      addEventListener("pointerup", () => setTimeout(() => {
        const large = ({ transform }) => Number(transform.match(/scale\(([\d.]+)\)/)[1]);
        seen.typed = document.activeElement?.id ?? "";
        seen.went = Object.fromEntries([...field.querySelectorAll(".category:not([inert])")].map((one) => {
          const ways = one.getAnimations().filter((way) => way.effect.getKeyframes().every(({ transform }) => transform)).map((way) => way.effect.getKeyframes());
          return [one.getAttribute("aria-label"), ways.map((frames) => Math.round((100 * large(frames.at(-1))) / large(frames[0]))).join()];
        }));
        new MutationObserver((all) => { seen.byHand += all.length; }).observe(field, { subtree: true, attributes: true, attributeFilter: ["style"] });
      }), { once: true, capture: true });
    });
    /** One of them is tapped; what came of it once the field is gone. */
    const choose = async (name) => {
      await rest(page, ".compose .category:not([inert])");
      await watched();
      await field.getByRole("button", { name, exact: true }).click();
      await field.waitFor({ state: "detached" });
      const { went, ...seen } = await page.evaluate(() => window.seen);
      const { [name]: chosen, ...others } = went;
      return { ...seen, chosen, others: [...new Set(Object.values(others))] };
    };
    const [swells, gone] = ["124", ["0"]];
    await add(app);
    await page.keyboard.type("12");
    await kind.click();
    await rest(page, ".compose .category");
    await field.locator(".category.find").click();
    await app.locator(".look").waitFor();
    await page.keyboard.type("re");
    await becomes(() => field.locator(".category:not([inert])").count(), 3, "Rent, Repairs, and the way to a new one");
    same(await choose("Rent"), { canvases: 0, bits: [18], byHand: 0, typed: "", chosen: swells, others: gone }, "looked up");
    await becomes(text(kind), "🏠 Rent", "it is chosen");
    same(await app.locator(".compose").evaluate((node) => node.closest(".layer").style.getPropertyValue("--keyboard")), "", "no room is kept for the keyboard");
    await kind.click();
    await rest(page, ".compose .category");
    same(await choose("Food"), { canvases: 0, bits: [18], byHand: 0, typed: "", chosen: swells, others: gone }, "from the whole field");
    await becomes(text(kind), "🍽️ Food", "and the other one");
    same(page.errors, [], "errors");
  },
  "looking a category up is the field itself turned into it: the glass flies up and is the line, the bubbles stay the same ones, and nothing opens over them": async () => {
    // Under a keyboard as tall as that of a large iPhone.
    const { page, app } = await alex({ keys: 336 });
    const [field, line] = [app.locator(".compose .bubbles"), app.locator(".look")];
    /** Everything that is drawn there and has a name, where it stands on the screen. */
    const where = () => field.locator(".category:not([inert])").evaluateAll((all) => all.map((one) => { const at = one.getBoundingClientRect(); return `${one.getAttribute("aria-label")} ${Math.round(at.x)} ${Math.round(at.y)} ${Math.round(at.width)}`; }));
    const seen = (selector) => app.locator(selector).evaluate((node) => { const at = node.getBoundingClientRect(); return [Math.round(at.x), Math.round(at.y)]; });
    /** What of the screen is out of sight while one is looked up. */
    const hidden = () => app.locator(".compose-top, .scenes-dots, .compose-about").evaluateAll((all) => all.map((one) => getComputedStyle(one).visibility));
    await page.evaluate(() => {
      const { animate } = Element.prototype;
      window.flown = [];
      Element.prototype.animate = function (frames, how) {
        const at = this.getBoundingClientRect();
        if (this.matches(".look-ground")) window.flown.push({ x: at.x, y: at.y, frames: frames.map(({ transform, clipPath }) => transform ?? clipPath) });
        return animate.call(this, frames, how);
      };
    });
    /** Where the ground of the line was flown from and to, as circles as wide as the round end of it. */
    const flown = () => page.evaluate(() => {
      const [{ x, y, frames }] = window.flown.splice(0).filter(({ frames }) => frames[0].startsWith("translate"));
      return frames.map((frame) => { const [dx, dy, scale] = frame.match(/-?[\d.]+(?=px|\))/g).map(Number); return [x + dx + 24, y + dy + 24, scale * 48]; });
    });
    const near = (a, b) => a.every((each, i) => Math.abs(each - b[i]) < 3);
    const circle = (box) => [box.x + box.width / 2, box.y + box.width / 2, box.width];
    /** From now on and while it all moves: how high up the strip of sky is in every frame, the row about the expense, and some of the bubbles. */
    const watched = () => page.evaluate(() => {
      const nodes = [...document.querySelectorAll(".compose .scenes, .compose-about, .compose .category:nth-child(-n + 6)")];
      const went = nodes.map(() => []);
      window.went = went;
      const look = () => {
        nodes.forEach((node, i) => went[i].push(node.getBoundingClientRect().top));
        // Until it is asked what came of it.
        if (window.went === went) requestAnimationFrame(look);
      };
      look();
    });
    /** Which way they went, and by how many pixels one of them started or stopped on the wrong side at most. */
    const against = () => page.evaluate(() => {
      const { went } = window;
      window.went = null;
      const ways = new Set(went.map((tops) => Math.sign(tops.at(-1) - tops[0])));
      return [[...ways], Math.max(...went.map((tops) => Math.max(0, ...tops.slice(1).map((top, i) => (tops[i] - top) * Math.sign(tops.at(-1) - tops[0])))))];
    });
    await add(app);
    await page.keyboard.type("12");
    await app.locator(".compose-kind").click();
    await rest(page, ".compose .category");
    const [stood, glass, heading, leaf] = [await where(), circle(await field.locator(".category.find").boundingBox()), await seen(".compose-title"), await seen(".compose-date")];
    await field.evaluate((box) => { window.those = [...box.querySelectorAll(".category")]; });

    await watched();
    await field.locator(".category.find").click();
    await line.waitFor();
    same([await app.locator(".sheet").count(), await field.count()], [0, 1], "no sheet, and no second field");
    const [from, to] = await flown();
    await rest(page, ".compose .category:not([inert])");
    const [up, wrong] = await against();
    same([up, wrong < 2], [[-1], true], `all of it goes up at once, and nothing jumps the other way first: ${wrong} px`);
    const at = await line.boundingBox();
    same([near(from, glass), near(to, [at.x + 24, at.y + 24, 48])], [true, true], `the glass flew from where it was among the bubbles to the left end of the line: ${from} to ${to}`);
    same(await field.evaluate((box) => [...box.querySelectorAll(".category")].every((one, i) => one === window.those[i])), true, "the bubbles are the ones they were");
    await becomes(hidden, ["hidden", "hidden", "hidden"], "what stood over the field has made way for it");
    same([await seen(".compose-title"), await seen(".compose-date")], [heading, leaf], "the heading is where it was");
    // With nothing typed they stand to each other as they did. The keyboard lies over the lower ones; the plus is whole over it.
    const places = (list) => Object.fromEntries(list.map((each) => { const [, name, x, y] = each.match(/^(.*) (-?\d+) (-?\d+) \d+$/); return [name, [Number(x), Number(y)]]; }));
    const [then, now] = [places(stood), places(await where())];
    const apart = (all, name) => [all[name][0] - all.Food[0], all[name][1] - all.Food[1]];
    for (const name of ["Groceries", "Transport", "Rent"]) same(apart(then, name).every((each, i) => Math.abs(each - apart(now, name)[i]) < 14), true, `${name} is where it was next to Food: ${apart(then, name)} and ${apart(now, name)}`);
    const keys = 780 - 336;
    const plus = await field.locator(".category.new").boundingBox();
    same([at.y + at.height < keys - 150, plus.y + plus.height <= keys - 3, plus.y + plus.height > keys - 60], [true, true, true], `the line at ${at.y}, and the plus down to ${plus.y + plus.height} over keys from ${keys}`);

    // The cross takes away what is typed; with nothing typed, the line. The glass flies back to its place, and everything is as it was.
    await page.keyboard.type("ta");
    await line.getByRole("button", { name: "Erase" }).click();
    same([await app.locator("#find-kind").inputValue(), await page.evaluate(() => document.activeElement?.id)], ["", "find-kind"], "what was typed is gone, and the line is typed into");
    // All of them are on their way back from what was found.
    await rest(page, ".compose .category:not([inert])");
    await watched();
    await line.getByRole("button", { name: "Close" }).click();
    await line.waitFor({ state: "detached" });
    const [off, home] = await flown();
    same([near(off, [at.x + 24, at.y + 24, 48]), near(home, glass)], [true, true], `it flew from the line to where the glass is among the bubbles: ${off} to ${home}`);
    await app.locator(".look-ground").waitFor({ state: "detached" });
    await becomes(where, stood, "every one of them is where it was");
    await rest(page, ".compose .category:not([inert])");
    const [down, astray] = await against();
    same([down, astray < 2], [[1], true], `down again, and nothing went up on the way: ${astray} px`);
    same(await hidden(), ["visible", "visible", "visible"], "and so is all that stands over them");

    // A tap on what is over the line only puts the line away: the day isn't asked about.
    await field.locator(".category.find").click();
    await line.waitFor();
    await page.mouse.click(leaf[0] + 20, leaf[1] + 20);
    await line.waitFor({ state: "detached" });
    same([await app.locator(".sheet").count(), await field.count()], [0, 1], "no sheet of days, and the bubbles are there");
    // Going back twice is the keys.
    await field.locator(".category.find").click();
    await line.waitFor();
    await page.keyboard.press("Escape");
    await line.waitFor({ state: "detached" });
    same(await field.count(), 1, "first to the bubbles");
    await page.keyboard.press("Escape");
    await field.waitFor({ state: "detached" });
    same([await app.locator(".compose").count(), (await text(app.locator(".compose-sum"))()).replace(/ /g, "")], [1, "€12"], "then to the sum and its keys");
    same(page.errors, [], "errors");
  },

  "the title and the note are one text: its first line is the heading, typed where it stands, and the rest is on a paper under it": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.type("48");
    await app.locator(".compose-title").click();
    const [head, body] = [app.locator("#expense-title"), app.locator("#expense-note")];
    const paper = async () => [await head.inputValue(), await body.inputValue()];
    const focused = () => page.evaluate(() => document.activeElement?.id);
    await becomes(focused, "expense-title", "the first line is where one begins");
    same(await head.getAttribute("enterkeyhint"), "done", "the key that ends a line says what it does here");
    // In the name that key ends the typing, as the button that says so does: the paper is put away, and nothing else is done by it.
    await page.keyboard.type("Taxi");
    await page.keyboard.press("Enter");
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    same([await text(app.locator(".compose-title"))(), await typedIn(page, ".compose")(), await app.locator(".compose .keypad").count()], ["Taxi", "€48", 1], "the name is done, and the expense is still being written");
    await becomes(text(app.locator(".compose-kind")), "🚗 Transport", "and filed by its name, as after the button");
    // In the note the same key begins a new line, as in any text, and the paper stays.
    await app.locator(".compose-title").click();
    await body.click();
    await becomes(focused, "expense-note", "the note is typed into where it is tapped");
    await page.keyboard.type("with Mila,");
    await page.keyboard.press("Enter");
    await page.keyboard.type("after the cinema");
    same([await paper(), await focused(), await app.locator(".compose-paper").count()], [["Taxi", "with Mila,\nafter the cinema"], "expense-note", 1], "a new line of the note");
    // Erasing at the start of the note joins its first line to the title, as in any text.
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("Backspace");
    await becomes(paper, ["Taxiwith Mila,", "after the cinema"], "one line again");
    same([await focused(), await head.evaluate((field) => field.selectionStart)], ["expense-title", 4], "the caret is where the two met");
    // A text pasted with line breaks in it is taken apart: there the breaks are where the note begins.
    await head.fill("Groceries for the week\nmilk\neggs");
    await becomes(paper, ["Groceries for the week", "milk\neggs\nafter the cinema"], "its first line is the title, the others go over the note");
    same(await text(app.locator(".compose-kind"))(), "🚗 Transport", "what it is filed under waits for the paper to be put away");
    // A long title stays one line where the heading stands: it runs on under its own end, and the paper under it stays where it hangs.
    const stood = async () => (await Promise.all([head.boundingBox(), app.locator(".compose-paper").boundingBox()])).map(({ y, height }) => [Math.round(y), Math.round(height)]);
    const before = await stood();
    await head.fill("A very long name for a dinner that nobody will ever read to the end");
    same((await head.inputValue()).length, 60, "a title is as long as it could be before");
    same([await stood(), await head.evaluate((field) => field.scrollWidth > field.clientWidth)], [before, true], "one line of it, longer than its room, and nothing has moved");
    await head.fill("Dinner");
    await app.getByRole("button", { name: "Done" }).click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await becomes(text(app.locator(".compose-kind")), "🍽️ Food", "and then goes by what the title came to be");
    // On the expense the title is the heading in the sky, and the first line of the note is a slip under it, after the word of the day.
    same([await text(app.locator(".compose-title"))(), await text(app.locator(".compose-note"))()], ["Dinner", "milk"], "the title, and the note's first line");
    await save(app);
    await becomes(text(app.locator(".feed .swipe .row").first()), "🍽️ Dinner milk eggs after the cinema €48", "saved with both");
    same(page.errors, [], "errors");
  },

  "a friend without Telegram gets one link to everything they share": async () => {
    const { page, app } = await alex();
    const last = await ownClipboard(page);
    await app.locator(".home-page .row", { hasText: "Dan" }).first().click();
    await becomes(text(app.locator(".send-card p")), "Dan isn’t in Non Bank yet. Send a link so they see what you share.", "Dan is only a name");
    const copied = async () => {
      await app.locator(".send-card .link", { hasText: "No Telegram? All of it in a browser" }).click();
      await toasted(app, "Link copied. It opens in any browser.");
      return last();
    };
    const link = await copied();
    same(/^https:\/\/non-bank\.app\/d\/[0-9A-Za-z]{22}$/.test(link), true, `the link: ${link}`);
    // It is Dan's for a while: asked for again, it is the same one.
    await app.locator(".toast").waitFor({ state: "detached" });
    same(await copied(), link, "the same link the second time");
    // A friend who is on Telegram has the app instead.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    // Dan's page slides away first: for a moment two of them are on the page.
    await app.locator(".friend-head").waitFor({ state: "detached" });
    await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
    await app.locator(".friend-head").waitFor();
    same(await app.locator(".send-card").count(), 0, "nothing to send to Mila");
    same(page.errors, [], "errors");
  },

  "a finger pulls a screen back from anywhere on it, and the screen under it shows meanwhile": async () => {
    const { page, app, pull, lift } = await touched();
    const mila = async () => {
      await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
      await app.locator(".friend-head").waitFor();
      await becomes(async () => (await pile(page))[1]?.frame, 0, "her page is in");
    };
    await mila();
    same((await pile(page))[0].frame, -86, "the home page waits aside");

    // From the middle of the page, not from its edge.
    await pull(200, 400, 190, 6, { hold: true });
    const held = await pile(page);
    same(held[1].screen > 150, true, `the page follows the finger: ${held[1].screen}`);
    same(held[1].frame, held[1].screen, "all of it does: no blank is left where the page was");
    same(held[0].frame > -60 && held[0].frame < 0, true, `the home page comes back by as much: ${held[0].frame}`);
    await lift();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    await becomes(() => pile(page), [{ frame: 0, screen: 0, clear: false }], "only the home page, in place");

    // A short pull, let go at rest, is a change of mind.
    await mila();
    await pull(200, 400, 60, 0, { steps: 20, hold: true });
    await page.waitForTimeout(200);
    await lift();
    await becomes(async () => (await pile(page))[1]?.screen, 0, "her page falls back");
    await becomes(async () => (await pile(page))[0].frame, -86, "and the home page goes aside again");

    // Up and down is the list's.
    const list = app.locator(".friend-head").locator("xpath=ancestor::*[contains(@class, 'scroll')][1]");
    await pull(200, 520, 5, -240);
    await becomes(async () => (await list.evaluate((el) => el.scrollTop)) > 0, true, "the list has scrolled");
    same((await pile(page))[1].screen, 0, "and the page stayed");

    // From the very edge, where the pull begins at once.
    await list.evaluate((el) => { el.scrollTop = 0; });
    await pull(6, 300, 200, 0, { steps: 8 });
    await app.locator(".friend-head").waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "the steps of a split are pulled back one by one, and the first of them leaves to the expense under it": async () => {
    const { page, app, pull, lift } = await touched();
    const steps = () => page.evaluate(() => [...document.querySelectorAll(".flow > .layer")].map((layer) => ({
      title: layer.querySelector(".step-title")?.textContent ?? "", at: Math.round(layer.getBoundingClientRect().left), waits: layer.inert,
    })));
    const stand = async () => (await steps()).map(({ title, at }) => [title, at]);
    await split(app);
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    // The first one waits under the second, a quarter of the screen aside: a finger that pulls the second one finds it drawn.
    await becomes(stand, [["Who to split with", -101], ["Who paid", 0]], "the second step, and the first one under it");

    await pull(220, 520, 200, 4, { hold: true });
    const held = await steps();
    same(held.map(({ title, waits }) => [title, waits]), [["Who to split with", true], ["Who paid", false]], "the step before shows under the pulled one");
    same(held[1].at > 150, true, `the step follows the finger: ${held[1].at}`);
    same(held[0].at > -101 && held[0].at < 0, true, `the one before comes closer: ${held[0].at}`);
    await lift();
    await becomes(stand, [["Who to split with", 0]], "back on the first step, which has no other under it");
    same(await step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila"], "with who was ticked there");

    // A short pull is taken back, and the step under it goes back to where it waits.
    await next(app);
    await becomes(stand, [["Who to split with", -101], ["Who paid", 0]], "forward again");
    await pull(220, 520, 50, 0, { steps: 20, hold: true });
    await page.waitForTimeout(200);
    await lift();
    await becomes(stand, [["Who to split with", -101], ["Who paid", 0]], "the step fell back");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(stand, [["Who to split with", 0]], "the back button still leads one step back");

    // The first step has the expense under it: pulled, the whole run follows the finger.
    await pull(220, 520, 200, 0, { hold: true });
    same(await page.evaluate(() => Math.round(document.querySelector(".flow").getBoundingClientRect().left)) > 150, true, "the whole run follows the finger");
    same(await app.locator(".compose .keypad").isVisible(), true, "the keys of the expense under it");
    await lift();
    await app.locator(".flow").waitFor({ state: "detached" });
    same([await app.locator(".compose").count(), await middle(app)()], [1, "Split evenly"], "the expense stays, on the way it was turned to");
    same(page.errors, [], "errors");
  },

  "a step turned back with a finger and gone on to again before it is out of sight stands in its place, and never an empty screen": async () => {
    const { page, app, pull } = await touched();
    /** What the step in front is called, how far it is from its place, and whether it is what is seen in the middle of the screen. */
    const front = () => page.evaluate(() => {
      const { left, top, width, height } = document.querySelector(".app").getBoundingClientRect();
      const [step, ...more] = document.querySelectorAll(".flow > .layer:not([inert])");
      if (!step || more.length > 0) return [`${more.length + (step ? 1 : 0)} steps in front`];
      return [step.querySelector(".step-title").textContent, Math.round(step.getBoundingClientRect().left - left), step.contains(document.elementFromPoint(left + width / 2, top + height * 0.6))];
    });
    await add(app);
    await way(app, "Split by items in receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    for (const name of ["Mila", "Boris"]) await person(app, name);
    await next(app);
    const [mine, theirs] = [["Which items did you have?", 0, true], ["Which items did Mila have?", 0, true]];
    await becomes(front, mine, "what the user had");
    await next(app);
    await becomes(front, theirs, "what the next one had");
    // On again at once, while the step pulled off is still leaving, and right after it has left.
    for (const wait of [0, 150, 300, 450]) {
      await page.waitForTimeout(700);
      await pull(120, 520, 220, 4, { steps: 6 });
      await becomes(async () => (await front())[0], mine[0], "back by a finger");
      await page.waitForTimeout(wait);
      await next(app);
      await becomes(front, theirs, `on again ${wait} ms later`);
    }
    // Back twice in a row, and on again.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await becomes(front, ["Who to split with", 0, true], "two steps back");
    await next(app);
    await becomes(front, mine, "and on");
    same(page.errors, [], "errors");
  },

  "a sheet of a split pulled off a step that takes the whole screen leaves that step beside it, one edge from top to bottom": async () => {
    const { page, app, pull, lift } = await touched();
    // Each step as it stands: its name, where its left and right edges are, whether it is pale, and whether it waits for the one in front.
    const steps = () => page.evaluate(() => [...document.querySelectorAll(".flow > .layer")].map((layer) => {
      const box = layer.getBoundingClientRect();
      return {
        title: layer.querySelector(".step-title")?.textContent ?? "", left: Math.round(box.left), right: Math.round(box.right), top: Math.round(box.top),
        pale: Number(getComputedStyle(layer.querySelector(":scope > .layer-shade")).opacity) > 0, waits: layer.inert,
      };
    }));
    const wide = page.viewportSize().width;
    const stand = async () => (await steps()).map(({ title, left }) => [title, left]);
    const besides = [["How much is each share?", -wide], ["Who paid", 0]];
    const over = [["Who to split with", -101], ["How much is each share?", 0]];
    await split(app);
    await page.keyboard.type("90");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await next(app);
    await page.keyboard.type("30");
    await share(app, "Mila");
    await step(app).locator(".share-status.left").click();
    await becomes(text(step(app).locator(".share-status")), "Adds up", "the shares add up");
    await page.keyboard.press("Enter");
    await becomes(stand, besides, "who paid, a sheet under the cats");
    same(await low(app), true, "it leaves the cats in sight");

    // The shares took the whole screen, and over the sheet the cats show: there is nothing there for the shares to lie under.
    // Pale and half aside, their heading stood across the cats. They come beside the sheet instead, as they are.
    await pull(220, 520, 200, 4, { hold: true });
    const [shares, paid] = await steps();
    same([shares.title, shares.waits, paid.title, paid.waits], ["How much is each share?", true, "Who paid", false], "the shares show while the sheet is pulled");
    same(paid.left > 150, true, `the sheet follows the finger: ${paid.left}`);
    same(shares.right, paid.left, "the shares end where the sheet begins: one edge");
    same(shares.right - shares.left, wide, "all of them, not a part under the sheet");
    same(shares.pale, false, "and they are not pale");
    same(shares.top < paid.top, true, "they are the higher of the two: over the cats they go alone");
    await lift();
    await becomes(stand, over, "back on the shares, which lie over the step before them");
    same((await steps()).map(({ pale }) => pale), [true, false], "and that one is pale under them");

    // By the keys, the same two go the same way: side by side.
    await page.keyboard.press("Enter");
    await page.waitForTimeout(90);
    const turning = (await steps()).filter(({ title }) => title !== "Who to split with");
    same(turning.map(({ title }) => title).sort(), ["How much is each share?", "Who paid"], "both are on the way");
    same(turning.some(({ pale }) => pale), false, "neither of them pale");
    await becomes(stand, besides, "forward again");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await page.waitForTimeout(90);
    same((await steps()).some(({ pale }) => pale), false, "and back, neither is pale");
    await becomes(stand, over, "the back button leads to the shares");
    same(page.errors, [], "errors");
  },

  "the step before a sheet of a split is out of sight over the cats, also when the sheet was passed over on the way there": async () => {
    const { page, app, pull, lift } = await touched();
    /** Each step on the page, from below: its name, and its left edge in hundredths of the width. */
    const steps = () => page.evaluate(() => [...document.querySelectorAll(".flow > .layer")].map((layer) => {
      const { left, width } = layer.getBoundingClientRect();
      return [layer.querySelector(".step-title")?.textContent ?? "", Math.round((left / width) * 100)];
    }));
    const [SHARES, WHO, SEVERAL, EACH] = ["How much is each share?", "Who paid", "Who paid upfront", "How much did each pay?"];
    const besides = [[SHARES, -100], [WHO, 0]];
    /** What any frame from now on shows of the shares while the sheet over them is in its place. */
    const watch = () => page.evaluate(([shares, who]) => {
      window.seen = [];
      const look = () => {
        const at = new Map([...document.querySelectorAll(".flow > .layer")].map((layer) => [layer.querySelector(".step-title")?.textContent, layer.getBoundingClientRect()]));
        if (Math.abs(at.get(who)?.left ?? 1) < 1 && at.get(shares)?.right > 1) window.seen.push(Math.round(at.get(shares).right));
        window.looking = requestAnimationFrame(look);
      };
      look();
    }, [SHARES, WHO]);
    const seen = () => page.evaluate(() => { cancelAnimationFrame(window.looking); return window.seen; });
    await split(app);
    await page.keyboard.type("90");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await next(app);
    await page.keyboard.type("30");
    await share(app, "Mila");
    await step(app).locator(".share-status.left").click();
    await becomes(text(step(app).locator(".share-status")), "Adds up", "the shares add up");
    await page.keyboard.press("Enter");
    await becomes(steps, besides, "who paid comes over the cats, and the shares are beside it");
    await app.getByRole("button", { name: "Someone else, or several people" }).click();
    await becomes(steps, [[WHO, -26], [SEVERAL, 0]], "one sheet lies under another");
    await person(app, "Mila");
    await next(app);
    await becomes(steps, [[SEVERAL, -26], [EACH, 0]], "and under the whole screen");
    for (const back of [[[WHO, -26], [SEVERAL, 0]], besides]) {
      await page.keyboard.press("Escape");
      await becomes(steps, back, "a step back");
    }
    await page.keyboard.press("Escape");
    await becomes(steps, [["Who to split with", -26], [SHARES, 0]], "all the way back to the shares");

    // Two have paid: from the shares it goes to how much each of them did, and who they are is passed over. A step back that sheet is in front.
    await page.keyboard.press("Enter");
    await becomes(steps, [[WHO, -26], [EACH, 0]], "how much each of the two paid");
    await watch();
    await page.keyboard.press("Escape");
    await becomes(steps, besides, "who paid, and over the cats nothing is left of the shares");
    same(await seen(), [], "in no frame either");
    // Under a finger they come from beside it, and go back there.
    await pull(220, 520, 90, 4, { hold: true });
    const [[, shares], [, who]] = await steps();
    same([who > 10, who - shares], [true, 100], "one edge from top to bottom");
    // A finger that rests before it lets go hasn't pulled the sheet far enough.
    await page.waitForTimeout(150);
    await lift();
    await becomes(steps, besides, "let go of it, the sheet is back, and the shares are out of sight");
    await pull(220, 520, 200, 4);
    await becomes(steps, [["Who to split with", -26], [SHARES, 0]], "pulled all the way it leads to the shares");
    same(page.errors, [], "errors");
  },

  "as the steps of a split turn to a sheet and back, no frame shows an earlier one across the cats": async () => {
    const { page, app, pull } = await touched();
    /**
     * From now on every frame is looked at. The whole step in front of the others is what covers them, wherever it has come to: what
     * sticks out at its right, over the sheet, was left there. The sheets themselves lie under the cats.
     */
    const watch = () => page.evaluate(() => {
      window.seen = new Set();
      window.frames = 0;
      const look = () => {
        window.frames += 1;
        const steps = [...document.querySelectorAll(".flow > .layer")];
        const whole = steps.filter((layer) => !layer.classList.contains("low")).map((layer) => [layer.querySelector(".step-title")?.textContent, layer.getBoundingClientRect().right]);
        const edge = Math.max(1, whole.at(-1)?.[1] ?? 0);
        if (steps.at(-1)?.classList.contains("low")) for (const [name, right] of whole) if (right > edge + 1) window.seen.add(`${name}, ${Math.round(right - edge)} px of it`);
        window.looking = requestAnimationFrame(look);
      };
      look();
    });
    const seen = async () => {
      const [frames, found] = await page.evaluate(() => { cancelAnimationFrame(window.looking); return [window.frames, [...window.seen]]; });
      same(frames > 5, true, "it was looked at while they turned");
      return found;
    };
    const front = () => step(app).locator(".step-title").innerText();
    const [REVIEW, WHO] = ["Review the split", "Who paid"];
    await (await far(app, "Trattoria Gatto")).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await app.locator(".compose .way-line").click();
    await becomes(front, REVIEW, "the last of the whole steps");
    await arrived(app, ".flow > .layer:not([inert])");
    await page.waitForTimeout(500);

    await watch();
    await next(app);
    await becomes(front, WHO, "the sheet over the cats");
    await page.waitForTimeout(700);
    same(await seen(), [], "on the way there");
    await watch();
    await page.keyboard.press("Escape");
    await becomes(front, REVIEW, "a step back");
    await page.waitForTimeout(700);
    same(await seen(), [], "on the way back");
    // There, back and there again, each before the last has ended.
    await watch();
    await next(app);
    await page.waitForTimeout(90);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(90);
    await next(app);
    await becomes(front, WHO, "the sheet again");
    await page.waitForTimeout(700);
    same(await seen(), [], "with no rest between");
    // Under a finger: half of the way and let go, and then all of it.
    await watch();
    await pull(120, 560, 90, 0);
    await page.waitForTimeout(700);
    if (await front() === WHO) await pull(120, 560, 230, 0);
    await becomes(front, REVIEW, "pulled back");
    await page.waitForTimeout(700);
    same(await seen(), [], "under a finger");
    same(page.errors, [], "errors");
  },

  "the steps of a split are not taken for held by a finger that has let go of them and gone on and back at once": async () => {
    const { page, app, pull, lift } = await touched();
    const front = () => step(app).locator(".step-title").innerText();
    const held = () => app.locator(".flow").evaluate((run) => run.hasAttribute("data-pulled"));
    await split(app);
    await page.keyboard.type("90");
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await becomes(front, "Who to split with", "the first step");
    await pull(220, 520, 90, 4, { hold: true });
    same(await held(), true, "under the finger it lies over the expense");
    // A finger that rests before it lets go hasn't pulled it far enough. It is still on its way back when the next step is asked for, and then this one again.
    await page.waitForTimeout(150);
    await lift();
    const next = await step(app).locator(".step-foot .button").evaluate(async (button) => {
      button.click();
      await new Promise((drawn) => { requestAnimationFrame(() => setTimeout(drawn)); });
      const title = document.querySelector(".flow > .layer:not([inert]) .step-title").textContent;
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      return title;
    });
    same(next, "How much is each share?", "the next step");
    await becomes(front, "Who to split with", "and the first one again");
    await becomes(held, false, "nobody holds it any more");
    same(page.errors, [], "errors");
  },

  "a movement the browser doesn't get to is given up, and screens and sheets stand where they belong": async () => {
    const { page, app } = await touched();
    /** Where the screens stand, in hundredths of the width. */
    const screens = () => page.evaluate(() => [...document.querySelectorAll(".app > .layer")].map((screen) => {
      const { left, width } = screen.getBoundingClientRect();
      return Math.round((left / width) * 100);
    }));
    const sheets = () => page.evaluate(() => [...document.querySelectorAll(".sheet")].map((sheet) => Math.round(new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42)));
    // As on a phone that is busy with something else: whatever is asked to move stays where it comes from.
    const wire = await page.context().newCDPSession(page);
    await wire.send("Animation.enable");
    await wire.send("Animation.setPlaybackRate", { playbackRate: 0 });
    await app.locator(".home-page .row", { hasText: "Vera" }).first().click();
    await becomes(screens, [-22, 0], "a friend's page is there, and the first page under it");
    await app.getByRole("button", { name: "Settle up" }).click();
    await becomes(sheets, [0], "a sheet over it");
    await page.keyboard.press("Escape");
    await becomes(sheets, [], "it is gone again");
    await page.keyboard.press("Escape");
    await becomes(screens, [0], "and the first page is all there is");
    same(page.errors, [], "errors");
  },

  "a finger turns the ways of an expense, and on the first of them going right is the way back": async () => {
    const { page, app, pull, lift, tap } = await touched();
    await add(app);
    await becomes(middle(app), "Your own expense", "a new expense is the user's own");
    // The screen has come in: only then is its plank where a finger will find it.
    const screen = async () => (await pile(page)).at(-1).screen;
    await becomes(screen, 0, "the screen is in place");
    const strip = await app.locator(".compose .scenes").boundingBox();
    const [x, y] = [strip.x + strip.width / 2, strip.y + strip.height / 2];
    // To the left: the next way. The screen itself stays.
    await pull(x, y, -160);
    await becomes(middle(app), "Split evenly", "turned to the next way");
    same(await screen(), 0, "the screen did not move");
    same(await app.locator(".flow").count(), 0, "and nothing is asked");
    // To the right there: back to the user's own, not out of the expense.
    await pull(x, y, 160);
    await becomes(middle(app), "Your own expense", "turned back");
    // Once more: money that comes in is the first of them.
    await pull(x, y, 160);
    await becomes(middle(app), "Income", "the first of them");
    same([await app.locator(".compose").count(), (await text(app.locator(".compose-sum"))()).replace(/\s+/g, "")], [1, "+€0"], "the expense is still there, as money that comes in");
    // To the right on the first: there is nothing before it, so the screen follows the finger and leaves.
    await pull(x, y, 200, 0, { hold: true });
    same((await screen()) > 150, true, "the screen follows the finger");
    same(await middle(app)(), "Income", "the scenes stayed");
    await lift();
    await becomes(() => app.locator(".compose").count(), 0, "the expense is left");

    // A finger that only taps the free place asks who else is in it. Over that sheet the plank answers no finger.
    await add(app);
    await becomes(screen, 0, "in place again");
    await tap(who(app));
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it");
    same(await middle(app)(), "Your own expense", "the scene that was tapped stays behind the question");
    const run = () => page.evaluate(() => Math.round(document.querySelector(".flow").getBoundingClientRect().left - document.querySelector(".app").getBoundingClientRect().left));
    await becomes(() => page.evaluate(() => Math.round(document.querySelector(".flow").getBoundingClientRect().top - document.querySelector(".app").getBoundingClientRect().top)), 0, "the sheet is in place");
    await pull(x, y, -160);
    await page.waitForTimeout(400);
    same(await middle(app)(), "Your own expense", "the way stays while the steps are open");
    await pull(x, y, 200, 0, { hold: true });
    same([await run(), await screen()], [0, 0], "and neither the steps nor the screen are pulled by the sky");
    await lift();
    // The sheet itself is pulled back like any step. Left without anyone in it, the expense is the user's own again.
    const sheet = await step(app).locator(".roster").boundingBox();
    await pull(sheet.x + sheet.width / 2, sheet.y + 30, 220, 0);
    await app.locator(".flow").waitFor({ state: "detached" });
    await becomes(middle(app), "Your own expense", "the user's own, as it was");
    same(page.errors, [], "errors");
  },

  "anywhere on a new expense a finger turns the ways, on its keys too: a key that is only slipped off is pressed, one that is swiped over is not": async () => {
    const { page, app, pull, lift } = await touched();
    await add(app);
    await arrived(app, ".compose");
    await rest(page, ".compose .keypad");
    const at = async (selector) => {
      const box = await app.locator(selector).first().boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const sum = async () => (await text(app.locator(".compose-sum"))()).replace(/\s+/g, "");
    const pressed = () => app.locator(".compose .key-face").evaluateAll((all) => all.filter((face) => new DOMMatrix(getComputedStyle(face).transform).m42 > 0.5).length);
    const [name, amount, five, kind] = [await at(".compose .way-name"), await at(".compose-sum"), await at(".keypad button:nth-child(5)"), await at(".compose-kind")];
    await pull(...name, -140, 4);
    await becomes(middle(app), "Split evenly", "over the name of the way");
    await pull(...amount, -140, 4);
    await becomes(middle(app), "Split by items in receipt", "over the amount");
    // The finger came down on a key, which is let go as soon as the finger turns out to be after something else.
    await pull(...five, -140, 6, { hold: true });
    await becomes(async () => [await pressed(), await sum()], [0, "€0"], "over the keys: none stays down under the finger");
    await lift();
    await becomes(middle(app), "Split unevenly", "and the way is turned");
    await pull(...kind, 140, 6);
    await becomes(middle(app), "Split by items in receipt", "over the bubble of the kind, back again");
    same([await sum(), await app.locator(".bubbles, .flow, .sheet").count()], ["€0", 0], "nothing was typed and nothing opened by any of it");
    // A finger that types fast slips. That is a key pressed, as long as it doesn't go far. (A touch in the first moment after a swipe is none to this
    // browser: it takes it for one that stops what the swipe has set going.)
    await page.waitForTimeout(700);
    for (const [dx, dy] of [[9, 3], [-12, 4], [3, 13]]) await pull(...five, dx, dy, { steps: 2 });
    await becomes(sum, "€555", "three presses that slipped are three digits");
    same(await middle(app)(), "Split by items in receipt", "and turned nothing");
    // With the kinds in the place of the keys, a finger there moves the bubbles.
    await app.locator(".compose-kind").tap();
    await app.locator(".bubbles .category").first().waitFor();
    await page.waitForTimeout(500);
    await pull(...five, -140, 0);
    await page.waitForTimeout(400);
    same([await middle(app)(), await app.locator(".bubbles").count()], ["Split by items in receipt", 1], "the bubbles are moved, not the ways");
    await app.locator(".keys-back").tap();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    // The strip at the left edge is all that pulls the screen itself. It is as wide as a phone's own, but for where the keys begin: a finger
    // on the very edge of a key types.
    await app.locator(".keypad button:nth-child(1)").tap({ position: { x: 3, y: 25 } });
    await becomes(sum, "€5,551", "a key is typed by its edge as well");
    const screen = await app.boundingBox();
    await pull(screen.x + 20, screen.y + 340, 220, 0);
    await app.locator(".sheet", { hasText: "Leave without saving?" }).waitFor();
    same(page.errors, [], "errors");
  },

  "a finger going down a new expense opens what it is called to be typed, as a tap on it does": async () => {
    const { page, app, pull, lift } = await touched();
    await add(app);
    await arrived(app, ".compose");
    await rest(page, ".compose .keypad");
    const at = async (selector) => {
      const box = await app.locator(selector).first().boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    const lower = () => app.locator(".compose-what").evaluate((heading) => new DOMMatrix(getComputedStyle(heading).transform).m42);
    const amount = await at(".compose-sum");
    // The heading gives a little under the finger, and is back in its place if that was all.
    await pull(...amount, 3, 36, { hold: true });
    await becomes(async () => { const by = await lower(); return [by > 3, by < 10]; }, [true, true], "the heading goes along, a little");
    await page.waitForTimeout(150);
    await lift();
    await becomes(lower, 0, "let go too soon, it goes back");
    same([await typedInto(), await app.locator(".compose-paper").count()], ["", 0], "and nothing is opened");
    // Far enough, from the amount as from the keys. No key is pressed by it.
    for (const [from, where] of [[amount, "over the amount"], [await at(".keypad button:nth-child(5)"), "over the keys"]]) {
      await pull(...from, 4, 110);
      await becomes(typedInto, "expense-title", `${where}: the name is typed into`);
      await becomes(async () => [await app.locator(".compose-paper").count(), await lower()], [1, 0], "with the paper of the note under it, and the heading where it was");
      await page.waitForTimeout(400);
      same(await typedInto(), "expense-title", "still so once everything the finger sends has arrived");
      // Meanwhile a finger on what is in the shade turns nothing.
      const way = await middle(app)();
      await pull(195, 560, -140, 0);
      await page.waitForTimeout(300);
      same(await middle(app)(), way, "the ways stand still while it is typed");
      if ((await app.locator(".compose-paper").count()) > 0) await app.getByRole("button", { name: "Done" }).tap();
      await app.locator(".compose-paper").waitFor({ state: "detached" });
    }
    same((await text(app.locator(".compose-sum"))()).replace(/\s+/g, ""), "€0", "nothing was typed on the way");
    // Up is nothing.
    await pull(...amount, 2, -120);
    await page.waitForTimeout(300);
    same([await typedInto(), await middle(app)()], ["", "Your own expense"], "a finger going up opens nothing");
    same(page.errors, [], "errors");
  },

  "a pull by the edge asks before it takes away what was typed": async () => {
    const { page, app, pull } = await touched();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await becomes(async () => (await pile(page))[1]?.frame, 0, "the expense is in");
    await app.locator(".keypad button", { hasText: "7" }).click();
    const name = await app.locator(".compose .way-name").boundingBox();
    await pull(12, name.y + name.height / 2, 220, 0);
    await app.locator(".sheet", { hasText: "Leave without saving?" }).waitFor();
    await becomes(async () => (await pile(page))[1]?.screen, 0, "the expense falls back while it asks");
    await becomes(async () => (await pile(page))[0].frame, -86, "and the home page stays aside");
    same(page.errors, [], "errors");
  },

  "a mouse pulls a screen by its left edge only, and a click on that strip reaches what is under it": async () => {
    const { page, app } = await alex();
    const mila = async () => {
      await app.locator(".home-page .row", { hasText: "Mila" }).first().click();
      await app.locator(".friend-head").waitFor();
      await becomes(async () => (await pile(page))[1]?.frame, 0, "her page is in");
    };
    const { x: left } = await app.boundingBox();
    await mila();
    // In the middle a mouse selects and drags what it finds.
    await page.mouse.move(left + 200, 400);
    await page.mouse.down();
    await glide(page, [left + 200, 400], [left + 380, 400]);
    same((await pile(page))[1].screen, 0, "nothing is pulled from the middle");
    await page.mouse.up();
    // By the edge it pulls like a finger.
    await page.mouse.move(left + 8, 400);
    await page.mouse.down();
    await glide(page, [left + 8, 400], [left + 208, 400]);
    const held = await pile(page);
    same(held[1].screen > 150, true, `pulled by the edge: ${held[1].screen}`);
    same(held[0].frame > -60, true, `the home page comes back: ${held[0].frame}`);
    await page.mouse.up();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    // The back button lies partly under the strip.
    await mila();
    const back = await app.getByRole("button", { name: "Back", exact: true }).last().boundingBox();
    same(back.x - left < 16, true, "the button starts under the strip");
    await page.mouse.click(left + Math.max(back.x - left, 0) + 3, back.y + back.height / 2);
    await app.locator(".friend-head").waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "a sheet that is typed into stands on the keyboard, and the screen under it stays as it was": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator(".settings-name").click();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "my-name", "the name is typed at once");
    await page.waitForTimeout(350);
    await rest(page, ".name-form .button");
    const look = () => page.evaluate(() => {
      const edge = (selector, side) => Math.round(document.querySelector(selector).getBoundingClientRect()[side]);
      return { app: document.querySelector(".app").offsetHeight, row: edge(".settings .row", "top"), save: edge(".name-form .button", "bottom") };
    });
    const lift = () => page.evaluate(() => document.querySelector(".sheet")?.style.getPropertyValue("--lift") ?? null);
    const down = await look();
    // The keyboard: the window is 300 lower. The app isn't: the sheet alone rises, by what the keys cover.
    await page.setViewportSize({ width: 390, height: 480 });
    await becomes(lift, "298px", "the sheet stands on the keys");
    await page.waitForTimeout(400);
    await rest(page, ".name-form .button");
    const up = await look();
    same([up.app, up.row], [down.app, down.row], "the app is as tall as it was, and the screen under the sheet hasn't moved");
    same([up.save, up.save < 480], [down.save - 298, true], "the button of the sheet is right over the keys");
    // The keys go and come again while the field is held.
    await page.setViewportSize({ width: 390, height: 780 });
    await becomes(lift, "0px", "down with the keys");
    await page.setViewportSize({ width: 390, height: 480 });
    await becomes(lift, "298px", "and up again");
    await page.waitForTimeout(400);
    // Saved from over the keys, the sheet goes from where it stands: it isn't seen dropping to the bottom first.
    await page.evaluate(() => {
      window.seen = [];
      const watch = () => {
        const sheet = document.querySelector(".sheet");
        if (sheet) window.seen.push(Math.round(sheet.getBoundingClientRect().bottom));
        if (sheet) requestAnimationFrame(watch);
      };
      watch();
    });
    await app.locator("#my-name").fill("Al");
    await app.locator(".name-form").getByRole("button", { name: "Save" }).click();
    await app.locator(".sheet").waitFor({ state: "detached" });
    const seen = await page.evaluate(() => window.seen);
    same([seen.length > 3, Math.max(...seen) < 480 + 30], [true, true], "it leaves from over the keys");
    await page.setViewportSize({ width: 390, height: 780 });
    await becomes(text(app.locator(".settings-name")), "Al", "the name is saved");
    same(page.errors, [], "errors");
  },

  "a keyboard that is expected has the sheet in its place before it comes, and one that doesn't come lets it down": async () => {
    const { page, app } = await alex({ keys: 300 });
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator(".settings").waitFor();
    const lift = () => page.evaluate(() => document.querySelector(".sheet")?.style.getPropertyValue("--lift") ?? null);
    const bottom = () => page.evaluate(() => Math.round(document.querySelector(".sheet").getBoundingClientRect().bottom));
    // Every frame the sheet is drawn in is watched: it must never be seen at the bottom of the screen.
    await page.evaluate(() => {
      window.seen = [];
      const watch = () => {
        const sheet = document.querySelector(".sheet");
        if (sheet) window.seen.push(Math.round(sheet.getBoundingClientRect().bottom));
        if (window.seen.length < 40) requestAnimationFrame(watch);
      };
      watch();
    });
    await app.locator(".settings-name").click();
    same(await lift(), "298px", "as the field is taken, the sheet is told where the keys will be");
    await becomes(() => page.evaluate(() => window.seen.length > 2), true, "it is drawn");
    // The window gets lower a moment later, as Telegram makes it: nothing moves. The keys are only waited for so long (LATE_MS), and so this doesn't wait until the sheet has come to rest: on a slow machine that is longer.
    await page.setViewportSize({ width: 390, height: 480 });
    await page.waitForTimeout(300);
    await rest(page, ".sheet");
    same([await bottom(), await lift()], [780 - 298, "298px"], "the keys are where they were expected");
    same(Math.max(...(await page.evaluate(() => window.seen))) <= 780 - 298 + 24, true, "and the sheet was drawn there from its first frame");
    // The field is let go while the sheet stays: the sheet comes down with the keys.
    await page.evaluate(() => document.activeElement.blur());
    await page.setViewportSize({ width: 390, height: 780 });
    await becomes(lift, "", "down with the keys");
    // A keyboard that doesn't come: the phone has keys of its own. The sheet doesn't wait over an empty place.
    await app.locator("#my-name").click();
    same(await lift(), "298px", "expected again");
    await becomes(lift, "0px", "no keys came", 4000);
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(200);
    await app.locator("#my-name").click();
    await page.waitForTimeout(150);
    same(await lift(), "0px", "and none are expected the next time");
    same(page.errors, [], "errors");
  },

  "a sheet too tall to stand on the keyboard stays where it is, with its field clear of the keys": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await app.locator(".compose-receipt").click();
    await app.locator(".paper-add").click();
    await app.locator(".sheet .keypad").waitFor();
    await page.waitForTimeout(600);
    await rest(page, ".sheet");
    const top = () => page.evaluate(() => Math.round(document.querySelector(".sheet").getBoundingClientRect().top));
    const hung = await top();
    await app.locator("#line-name").click();
    await page.setViewportSize({ width: 390, height: 480 });
    await page.waitForTimeout(450);
    await rest(page, ".sheet");
    same([await top(), await page.evaluate(() => document.querySelector(".sheet").style.getPropertyValue("--lift"))], [hung, "0px"], "the sheet with keys of its own doesn't move");
    same(await page.evaluate(() => document.querySelector("#line-name").getBoundingClientRect().bottom < innerHeight - 8), true, "the name is above the keys");
    await page.setViewportSize({ width: 390, height: 780 });
    same(page.errors, [], "errors");
  },

  "a new friend's name and the button to add them stand above the keyboard from the start": async () => {
    const { page, app } = await alex();
    await app.locator(".add-friend").first().click();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "new-person", "the name is typed at once");
    await page.waitForTimeout(500);
    await rest(page, "#new-person, .newfriend-form .button");
    const places = () => page.evaluate(() => ["#new-person", ".newfriend-form .button"].map((selector) => Math.round(document.querySelector(selector).getBoundingClientRect().bottom)));
    const before = await places();
    await page.setViewportSize({ width: 390, height: 480 });
    await page.waitForTimeout(300);
    await rest(page, "#new-person, .newfriend-form .button");
    same(await places(), before, "nothing moves when the keys come");
    same(before[1] <= 480, true, "the button is above the keys");
    await page.setViewportSize({ width: 390, height: 780 });
    same(page.errors, [], "errors");
  },

  "what is looked for in the list goes to the top of the screen, and a finger on the list puts the keyboard away once it is lifted": async () => {
    const { page, app, pull, lift } = await touched();
    const find = app.getByRole("button", { name: "Search" });
    await find.scrollIntoViewIfNeeded();
    await find.click();
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    await becomes(typedInto, "expense-search", "the search is typed at once");
    await becomes(async () => (await app.locator("#expense-search").boundingBox()).y < 54 + 40, true, "the field is at the top, the findings have the room under it");
    await app.locator("#expense-search").fill("coffee");
    await becomes(async () => { const found = await app.locator(".feed .row-title").allInnerTexts(); return found.length > 0 && found.every((title) => title.includes("Coffee")); }, true, "what is found");
    // The key that ends the typing has only the keyboard to put away.
    await page.keyboard.press("Enter");
    same([await typedInto(), await app.locator("#expense-search").inputValue()], ["", "coffee"], "the keyboard goes, what was looked for stays");
    // So does a finger that moves the list.
    await app.locator("#expense-search").fill("");
    await app.locator("#expense-search").click();
    await becomes(typedInto, "expense-search", "typed into again");
    await page.waitForTimeout(500);
    const moved = () => page.evaluate(() => document.querySelector(".scroll.home").scrollTop);
    const from = await moved();
    // Not under the finger, though: a keyboard that leaves takes the page with it, and the list would jerk in the hand.
    await pull(195, 420, 0, -160, { hold: true });
    await page.waitForTimeout(150);
    same([await typedInto(), await moved() > from + 60], ["expense-search", true], "the list is on its way, and the keyboard is still there");
    await lift();
    await becomes(typedInto, "", "the list moved by a finger put the keyboard away");
    same(page.errors, [], "errors");
  },

  "the friends of a new group are looked through under the keys of its name: nothing moves for them, and they go when one is picked": async () => {
    const { page, app, pull, lift, tap } = await touched();
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await app.locator(".group-add").click();
    const screen = app.locator(".layer.group");
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    await becomes(typedInto, "group-name", "its name is typed at once");
    await page.waitForTimeout(500);
    const parts = [".group-form h1", "#group-name", ".group .roster .row", ".group .footer .button"];
    await rest(page, parts.join());
    const places = () => page.evaluate((parts) => parts.map((css) => Math.round(document.querySelector(css).getBoundingClientRect().top)), parts);
    const stood = await places();
    // The keys come: the window is 300 lower. They lie over the foot of the screen, its button too: it is of no use before there is a name.
    await page.setViewportSize({ width: 390, height: 480 });
    await becomes(() => screen.evaluate((node) => node.style.getPropertyValue("--keyboard")), "300px", "the screen knows how much the keys cover");
    await page.waitForTimeout(400);
    same(await places(), stood, "nothing has moved for them");
    // A finger looks through the friends over the keys. They stay, under it and once it is gone.
    const list = screen.locator(".group-people");
    await pull(195, 460, 0, -110, { hold: true });
    await page.waitForTimeout(150);
    same([await typedInto(), await list.evaluate((node) => node.scrollTop > 60)], ["group-name", true], "the list follows the finger, and the name is still typed into");
    await lift();
    await page.waitForTimeout(400);
    same(await typedInto(), "group-name", "and after it");
    // The last of them comes out from under the keys.
    await list.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const last = screen.locator(".roster .row").last();
    await becomes(() => last.evaluate((row) => row.getBoundingClientRect().bottom <= innerHeight - 12), true, "the last friend stands over the keys");
    // Who picks a friend is done with the name.
    await tap(last);
    await becomes(typedInto, "", "the keys go");
    await page.setViewportSize({ width: 390, height: 780 });
    await becomes(() => last.getAttribute("aria-checked"), "true", "and the friend is in");
    await becomes(places, stood, "everything is where it was");
    same(page.errors, [], "errors");
  },

  "both fields of a new address ask for the same keyboard, and going from one to the other moves neither the sheet nor the page": async () => {
    const { page, app, tap } = await touched();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Crypto wallets").click();
    await app.getByRole("button", { name: "Add an address" }).click();
    const [address, name] = [app.locator("#wallet-address"), app.locator("#wallet-name")];
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    await becomes(typedInto, "wallet-address", "the address is typed at once");
    // An iPhone leaves the bar with suggestions out for a field whose spelling isn't checked, and its keyboard is lower then.
    const asks = (field) => field.evaluate((one) => [one.getAttribute("autocorrect"), one.getAttribute("spellcheck"), one.inputMode, one.type]);
    same([await asks(address), await asks(name)], [["off", "false", "", "text"], ["off", "false", "", "text"]], "what each of them asks the phone for");
    await page.setViewportSize({ width: 390, height: 480 });
    const lift = () => page.evaluate(() => document.querySelector(".sheet").style.getPropertyValue("--lift"));
    await becomes(lift, "298px", "the sheet stands on the keys");
    await page.waitForTimeout(400);
    await rest(page, ".sheet");
    const places = () => page.evaluate(() => [".sheet", "#wallet-address", "#wallet-name"].map((css) => Math.round(document.querySelector(css).getBoundingClientRect().top)));
    const stood = await places();
    // A field that is tapped is taken with the word that nothing is to be moved for it: an iPhone brings it into the middle of the page otherwise.
    await page.evaluate(() => {
      window.took = [];
      const focus = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function (how) { window.took.push(`${this.id}${how?.preventScroll ? ", nothing moves" : ""}`); focus.call(this, how); };
      // Something for the page to be moved by, as a phone does it by itself.
      document.body.append(Object.assign(document.createElement("div"), { style: "height: 3000px" }));
    });
    for (const [field, id] of [[name, "wallet-name"], [address, "wallet-address"], [name, "wallet-name"]]) {
      await tap(field);
      await becomes(typedInto, id, "the other field is typed into");
      same([await lift(), await places()], ["298px", stood], `and all of it stands where it stood with ${id}`);
    }
    same(await page.evaluate(() => window.took), ["wallet-name, nothing moves", "wallet-address, nothing moves", "wallet-name, nothing moves"], "each was taken once, and in place");
    // Moved by the phone all the same, after a tap the page is put back at once: there is no finger to fight with.
    same(await page.evaluate(async () => {
      scrollTo(0, 60);
      for (let i = 0; i < 4; i += 1) await new Promise((next) => { requestAnimationFrame(next); });
      return Math.round(scrollY);
    }), 0, "put back in a few frames");
    same(page.errors, [], "errors");
  },

  "a tap right after a sheet or a screen is closed reaches what is under it, and a tap made twice doesn't close what it opened": async () => {
    const { page, app } = await alex();
    const middle = async (locator) => {
      const box = await locator.boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    // A screen on its way out is no longer in the way.
    const mila = await middle(app.locator(".home-page .row", { hasText: "Mila" }).first());
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator(".settings").waitFor();
    await page.waitForTimeout(500);
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await page.mouse.click(...mila);
    await app.locator(".friend-head").waitFor();
    // The screen that left may still be on its way: the way back of the one in front.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".friend-head").waitFor({ state: "detached" });

    // Nor is a sheet on its way out.
    await app.getByRole("button", { name: "Settings" }).click();
    await app.locator(".settings").waitFor();
    await page.waitForTimeout(500);
    // Where the two rows are is measured once the lower one is all on the screen, and no higher than it has to be, so that the other is there too:
    // a click on a row that is half under its edge moves the list first.
    await setting(app, "Export").evaluate((row) => row.scrollIntoView({ block: "end" }));
    await page.waitForTimeout(200);
    const [categories, sending] = [await middle(setting(app, "Categories")), await middle(setting(app, "Export"))];
    await setting(app, "Export").click();
    await app.locator(".sheet").waitFor();
    await page.waitForTimeout(600);
    await page.mouse.click(195, 54 + 30);
    await page.mouse.click(...categories);
    await app.locator(".categories-page").waitFor();
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".categories-page").waitFor({ state: "detached" });
    await app.locator(".sheet").waitFor({ state: "detached" });

    // The tap that opens a sheet, made twice: the second lands on what is around the sheet, and doesn't close it.
    await page.mouse.click(...sending);
    await page.mouse.click(...sending);
    await page.waitForTimeout(700);
    same(await app.locator(".sheet").count(), 1, "the sheet is open");
    // A tap of its own there does.
    await page.mouse.click(195, 54 + 30);
    await app.locator(".sheet").waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "the list of every currency has only the rows that are seen on the page, and scrolls through all of them": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".typed-currency").click();
    await app.locator(".currencies .row").first().waitFor();
    const list = () => page.evaluate(() => {
      const box = document.querySelector(".currencies");
      const rows = [...box.querySelectorAll(".row")];
      const last = rows[rows.length - 1].getBoundingClientRect();
      return {
        all: Math.round(box.scrollHeight / 64), rows: rows.length, first: rows[0].querySelector(".row-title").textContent,
        ends: Math.round(last.bottom) <= Math.round(box.getBoundingClientRect().bottom), top: box.scrollTop,
      };
    });
    const start = await list();
    same([start.all > 120, start.rows < 40, start.first], [true, true, "Euro"], "as long as every currency, with a screenful of rows in it");
    // To the end of it: the last currencies are there, and still only a screenful.
    await page.evaluate(() => { const box = document.querySelector(".currencies"); box.scrollTop = box.scrollHeight; });
    await becomes(async () => { const end = await list(); return [end.rows < 40, end.ends, end.first !== "Euro"]; }, [true, true, true], "the end of the list");
    // What is looked up is listed from its top.
    await app.locator("#currency-search").fill("franc");
    await becomes(async () => (await list()).top, 0, "from the top");
    await app.locator(".currencies .row", { hasText: "Swiss Franc" }).click();
    await becomes(text(app.locator(".typed-currency")), "CHF", "chosen");
    same(page.errors, [], "errors");
  },

  "a coin is money like any other: it has a list of its own, the mark it is known by, and as many places as it is kept with": async () => {
    const { page, app } = await alex();
    const spent = text(app.locator(".month h2 .sr"));
    const before = await spent();
    await add(app);
    await app.locator(".compose .typed-currency").click();
    await app.locator(".currencies .row").first().waitFor();
    /** The two lists by what their tabs say, and which one is open. */
    const kinds = () => app.locator(".currencies-kind [role=radio]").evaluateAll((all) => all.map((one) => `${one.textContent}${one.getAttribute("aria-checked") === "true" ? " ✓" : ""}`));
    const rows = (n = 4) => app.locator(".currencies .row").evaluateAll((all, n) => all.slice(0, n).map((row) => row.innerText.replace(/\s+/g, " ").trim()), n);
    const crypto = () => app.locator(".currencies-kind").getByRole("radio", { name: /^Crypto/ }).click();
    same(await kinds(), ["Currencies ✓", "Crypto"], "the money of countries first: the expense is in euros");
    await crypto();
    // The coins most people hold come first, each by its name, with what it is worth in the main currency.
    await becomes(async () => (await rows()).map((row) => row.replace(/≈ [\d,.]+/, "≈ N")),
      ["Bitcoin BTC · 1 BTC ≈ N EUR", "Ethereum ETH · 1 ETH ≈ N EUR", "Tether USDT · 1 EUR ≈ N USDT", "USD Coin USDC · 1 EUR ≈ N USDC"], "the coins by name, each with its rate");
    // Each is drawn as a coin with its own mark on it: no flag stands for one, and no two are alike.
    const drawn = await app.locator(".currencies .row .tile").evaluateAll((all) => all.map((tile) => {
      const coin = tile.querySelector(":scope > svg");
      return coin === null ? null : [coin.getAttribute("viewBox"), coin.querySelectorAll("path").length > 3, coin.innerHTML];
    }));
    same([drawn.length > 6, drawn.every((coin) => coin !== null && coin[0] === "0 0 16 16" && coin[1]), new Set(drawn.map((coin) => coin?.[2])).size === drawn.length],
      [true, true, true], "a coin of squares each, with something on its face, and none like another");
    // What is looked for in the list that hasn't got it brings up the one that has, and both say how much of it they have.
    await app.locator("#currency-search").fill("dinar");
    await becomes(kinds, ["Currencies · 8 ✓", "Crypto · 0"], "dinars are money: their list comes up by itself");
    same(await rows(2), ["🇷🇸 Serbian Dinar RSD · 1 EUR ≈ 117.81 RSD", "🇧🇭 Bahraini Dinar BHD · 1 BHD ≈ 2.4798 EUR"], "the one the user deals with first, and each under its flag");
    await app.locator("#currency-search").fill("teth");
    await becomes(kinds, ["Currencies · 0", "Crypto · 2 ✓"], "and tether is a coin");
    same(await rows(), ["Tether USDT · 1 EUR ≈ 1.0698 USDT", "Tether Gold XAUT · 1 XAUT ≈ 3,385.82 EUR"], "both of them, each said from the side that is worth more");
    // A list that was asked for by hand stays, empty as it is.
    await app.locator(".currencies-kind").getByRole("radio", { name: /^Currencies/ }).click();
    await becomes(text(app.locator(".currencies")), "Nothing found", "no money is called that");
    same(await kinds(), ["Currencies · 0 ✓", "Crypto · 2"], "and the other list still says what it has");
    await crypto();
    // The rates are CC's: the line under the list says so, and leads there.
    await page.evaluate(() => { window.opened = []; window.open = (url) => { window.opened.push(url); return null; }; });
    await app.locator(".rates-by button").click();
    same([await text(app.locator(".rates-by"))(), await page.evaluate(() => window.opened)],
      ["Rates are approximate ccvia.app", ["https://ccvia.app"]], "that they are no bank's rates, and whose they are");
    await app.locator(".currencies .row", { hasText: "USDT" }).click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    // The letters of a coin stand before its number, where those of a currency without a sign do, and it is typed to the cent, as dollars are.
    const amount = typedIn(page, ".compose");
    await becomes(amount, "USDT 0", "an expense in tether");
    await page.keyboard.type("12.555");
    await becomes(amount, "USDT 12.55", "two places, and no third");
    await page.keyboard.press("Backspace");
    await becomes(amount, "USDT 12.50", "with the zero to come");
    await title(app, "VPN for a year");
    await save(app);
    await becomes(async () => (await text(app.locator(".feed .swipe .row", { hasText: "VPN for a year" }))()).endsWith("VPN for a year USDT 12.50"), true, "saved in tether");
    // The month counts it at the market rate, in the main currency.
    const euros = (sum) => Math.round(Number(sum.replace(/[^\d.]/g, "")) * 100);
    await becomes(async () => euros(await spent()) - euros(before), 1168, "USDT 12.50 is €11.68 of the month");

    // A coin that was used is the first of its list from then on.
    await add(app);
    await app.locator(".compose .typed-currency").click();
    await app.locator(".currencies .row").first().waitFor();
    same(await kinds(), ["Currencies ✓", "Crypto"], "a new expense is in the main currency again");
    await crypto();
    await becomes(async () => (await rows(2)).map((row) => row.split(" · ")[0]), ["Tether USDT", "Bitcoin BTC"], "tether first: there is an expense in it");
    await app.locator(".currencies .row", { hasText: "BTC" }).first().click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    // Bitcoin is kept to its eighth place, and typed that far.
    await page.keyboard.type("0.123456789");
    await becomes(amount, "BTC 0.12345678", "eight places, and no ninth");
    for (let i = 0; i < 8; i += 1) await page.keyboard.press("Backspace");
    await page.keyboard.type("0042");
    await becomes(amount, "BTC 0.0042", "as long as it is typed, with no zeros asked for");
    // For an expense in a coin, the list opens on coins, with that one ticked.
    await app.locator(".compose .typed-currency").click();
    await becomes(kinds, ["Currencies", "Crypto ✓"], "the list the chosen one is in");
    same(await app.locator(".currencies .row", { hasText: "BTC" }).first().locator(".icon, svg").last().evaluate((mark) => mark.closest(".tile") === null), true, "and it is the one ticked");
    await page.keyboard.press("Escape");
    await app.locator(".currencies").waitFor({ state: "detached" });
    // It is shared like any other money: half of it each, to the last place.
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await person(app, "You");
    await save(app);
    await becomes(debtsOf(app), ["Mila You BTC 0.0021"], "half of it is Mila's");
    const card = app.locator(".layer.split").last();
    same([await text(card.locator(".card-amount"))(), await text(card.locator(".split-mode"))()], ["BTC 0.0042", "Split 50/50"], "the card of a split in a coin");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".layer.split").waitFor({ state: "detached" });
    // The debt stands in the coin, next to the one in euros, and is paid in it or in any other money at the market rate.
    await becomes(debt(app, "Mila"), "Mila owes you BTC 0.0021 €75.77", "a debt in bitcoin of its own, before the one in euros: it is worth more");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".friend-head")), "Mila owes you BTC 0.0021 and €75.77", "both debts, in words");
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    await app.locator(".chip", { hasText: "BTC" }).click();
    await becomes(typedIn(page, ".settle"), "BTC 0.0021", "the debt in bitcoin, as the amount");
    await app.locator(".settle .typed-currency").click();
    await becomes(kinds, ["Currencies", "Crypto ✓"], "the list of coins: the debt is in one");
    await app.locator("#currency-search").fill("teth");
    await app.locator(".currencies .row", { hasText: "USDT" }).click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    await becomes(typedIn(page, ".settle"), "USDT 104.70", "what it comes to in tether");
    same(await text(app.locator(".settle-worth"))(), "Counts as BTC 0.0021 Market rate: 1 BTC ≈ 49,856.91 USDT", "what the debt takes it for, and the rate behind it");
    same(page.errors, [], "errors");
  },

  "a finger that pulls at a screen moves nothing of the page, and the page is put back only once no finger is on it": async () => {
    const { page, app, pull, lift } = await touched();
    const styles = await page.evaluate(() => ({
      root: getComputedStyle(document.documentElement).overscrollBehaviorY, app: getComputedStyle(document.querySelector(".app")).touchAction,
      list: getComputedStyle(document.querySelector(".app .scroll")).touchAction,
    }));
    same(styles, { root: "none", app: "none", list: "pan-y" }, "the page can't be pulled; only what scrolls takes a finger going up or down");
    // A list still scrolls under a finger.
    const scrolled = () => page.evaluate(() => Math.round(document.querySelector(".app .scroll").scrollTop));
    await pull(195, 500, 0, -220);
    await becomes(async () => (await scrolled()) > 100, true, "the list follows the finger");
    // A screen with nothing to scroll: the page stays where it is under a finger.
    await page.evaluate(() => { document.querySelector(".app .scroll").scrollTop = 0; });
    await app.locator(".add-friend").first().click();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "new-person", "the name is typed at once");
    await page.waitForTimeout(500);
    await rest(page, ".newfriend-form");
    const places = () => page.evaluate(() => [Math.round(scrollY), Math.round(document.querySelector(".newfriend-form").getBoundingClientRect().top)]);
    const before = await places();
    await pull(195, 380, 0, -90);
    await pull(195, 300, 0, 120);
    same(await places(), before, "nothing has moved");
    // What a phone does to a page by itself can't be done here, so the page is given something to be moved by.
    // Moved while a finger is on it, it is left alone: putting it back there is a fight with the finger. It goes back once the finger is gone.
    await page.evaluate(() => document.body.append(Object.assign(document.createElement("div"), { style: "height: 3000px" })));
    await pull(195, 300, 0, 10, { hold: true });
    await page.evaluate(() => scrollTo(0, 60));
    await page.waitForTimeout(400);
    same(await page.evaluate(() => Math.round(scrollY)), 60, "left alone under the finger");
    await lift();
    await page.waitForTimeout(400);
    same(await page.evaluate(() => Math.round(scrollY)), 60, "and while the page may still be coming to rest by itself");
    await becomes(() => page.evaluate(() => Math.round(scrollY)), 0, "put back once it is at rest");
    same(page.errors, [], "errors");
  },

  "a sheet goes with the finger from any place of it, and once it is let go it only ever goes on the way it went": async () => {
    const { page, app, pull, lift, tap } = await touched();
    await tap(app.locator(".home-page .row", { hasText: "Boris" }).first());
    await arrived(app, ".layer.over");
    const settle = async () => {
      await tap(app.getByRole("button", { name: "Settle up" }));
      await app.locator(".sheet .coin").waitFor();
      await rest(page, ".sheet, .sheet .coin");
    };
    /** Where the upper edge of the sheet is in every frame from now on, for as long as there is one. */
    const watch = () => page.evaluate(() => {
      cancelAnimationFrame(window.looking);
      window.tops = [];
      const look = () => {
        const sheet = document.querySelector(".sheet");
        if (!sheet) return;
        window.tops.push(sheet.getBoundingClientRect().top);
        window.looking = requestAnimationFrame(look);
      };
      look();
    });
    const tops = () => page.evaluate(() => window.tops);
    const top = () => page.evaluate(() => document.querySelector(".sheet").getBoundingClientRect().top);
    /** How far down the sheet has gone at the most, and how far it ever went up again between two frames. */
    const way = async () => {
      const all = await tops();
      return { most: Math.max(...all) - all[0], up: Math.max(0, ...all.map((at, i) => (i === 0 ? 0 : all[i - 1] - at))) };
    };
    await settle();
    const stands = await top();
    const heading = await app.locator(".sheet h2").boundingBox();
    const [x, y] = [heading.x + heading.width / 2, heading.y + heading.height / 2];

    // By its heading, a little, and slowly: it comes along, and goes back to its place.
    await pull(x, y, 0, 60, { hold: true });
    await page.waitForTimeout(200);
    const by = await top() - stands;
    same(by > 40 && by < 56, true, `it follows the finger, ${by} px of 60`);
    await watch();
    await lift();
    await becomes(async () => Math.round(await top() - stands), 0, "back in its place");
    same([(await way()).most < 1, await app.locator(".sheet").count()], [true, 1], "it only went up, and is still there");

    // Far: it goes, and never once turns back towards where it was.
    await page.waitForTimeout(700);
    await pull(x, y, 0, 260, { hold: true });
    await page.waitForTimeout(200);
    await watch();
    await lift();
    await app.locator(".sheet").waitFor({ state: "detached" });
    const gone = await way();
    same([gone.up < 1, gone.most > 100], [true, true], `it went down all the way: ${JSON.stringify(gone)}`);

    // A flick is enough, however short: it would have gone on far by itself.
    await page.waitForTimeout(400);
    await settle();
    await pull(x, y, 0, 110, { steps: 4 });
    await app.locator(".sheet").waitFor({ state: "detached" });

    // A press that slips a little is that press still, and nothing is pulled by it.
    await page.waitForTimeout(400);
    await settle();
    const dinars = app.locator(".sheet .chip", { hasText: "RSD" });
    same(await dinars.getAttribute("aria-pressed"), "false", "one of the debts is still to be chosen");
    const chip = await dinars.boundingBox();
    await watch();
    await pull(chip.x + chip.width / 2, chip.y + chip.height / 2, 0, 7, { steps: 3 });
    await becomes(() => dinars.getAttribute("aria-pressed"), "true", "what was pressed is taken");
    same((await way()).most < 1, true, "and the sheet stood");
    same(page.errors, [], "errors");
  },

  "a list on a sheet is scrolled by the finger, and pulls the sheet along only from its top; a mouse pulls it by its handle alone": async () => {
    const { page, app, pull, tap } = await touched();
    await add(app);
    await tap(app.locator(".compose .typed-currency"));
    await app.locator(".currencies .row").first().waitFor();
    await rest(page, ".sheet");
    const place = () => page.evaluate(() => Math.round(document.querySelector(".sheet").getBoundingClientRect().top));
    const scrolled = () => page.evaluate(() => Math.round(document.querySelector(".currencies").scrollTop));
    const stands = await place();
    await page.evaluate(() => {
      document.querySelector(".currencies").scrollTop = 700;
      window.lowest = 0;
      const look = () => { const sheet = document.querySelector(".sheet"); if (sheet) { window.lowest = Math.max(window.lowest, sheet.getBoundingClientRect().top); requestAnimationFrame(look); } };
      look();
    });
    await page.waitForTimeout(200);
    await pull(195, 420, 0, 200);
    await becomes(async () => (await scrolled()) < 600, true, "a finger going down brings back what was over the list");
    await page.waitForTimeout(700);
    same([await place(), Math.round(await page.evaluate(() => window.lowest))], [stands, stands], "and the sheet stands");
    await pull(195, 600, 0, -240);
    await becomes(async () => (await scrolled()) > 600, true, "up it goes on through the list");
    same(await place(), stands, "and the sheet stands");
    // At its top the list has nothing left to bring back: the finger takes the sheet. (Once the list has come to rest: a flick takes it on.)
    await becomes(async () => { const at = await scrolled(); await page.waitForTimeout(250); return (await scrolled()) === at; }, true, "the list is at rest");
    await page.evaluate(() => { document.querySelector(".currencies").scrollTop = 0; });
    await page.waitForTimeout(300);
    await pull(195, 420, 0, 260);
    await app.locator(".sheet").waitFor({ state: "detached" });
    same(page.errors, [], "errors");

    const desk = await alex();
    await add(desk.app);
    await desk.app.locator(".compose .typed-currency").click();
    await desk.app.locator(".currencies .row").first().waitFor();
    await rest(desk.page, ".sheet");
    const grab = async (locator) => {
      const box = await locator.boundingBox();
      const from = [box.x + box.width / 2, box.y + box.height / 2];
      await desk.page.mouse.move(...from);
      await desk.page.mouse.down();
      await glide(desk.page, from, [from[0], from[1] + 280]);
      await desk.page.mouse.up();
    };
    await grab(desk.app.locator(".currencies .row").first());
    await desk.page.waitForTimeout(500);
    same(await desk.app.locator(".sheet").count(), 1, "a mouse on a row pulls nothing");
    await grab(desk.app.locator(".sheet-grip"));
    await desk.app.locator(".sheet").waitFor({ state: "detached" });
    same(desk.page.errors, [], "errors");
  },

  "what moves by itself is moved by the browser, not by the page: sheets, screens, slides and the steps of a split": async () => {
    const page = await open(url, { before: (page) => page.addInitScript(() => {
      window.moved = [];
      const play = Element.prototype.animate;
      Element.prototype.animate = function (frames, how) {
        const moves = JSON.stringify(frames).includes("translate");
        if (moves) window.moved.push(this.className || this.tagName);
        return play.call(this, frames, how);
      };
    }) });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    /** Whether something with this word among its classes was handed over since the last time this was asked. */
    const played = async (word, what) => {
      await becomes(() => page.evaluate((word) => window.moved.some((one) => String(one).split(" ").includes(word)), word), true, what);
      await page.waitForTimeout(700);
      await page.evaluate(() => { window.moved = []; });
    };
    await page.evaluate(() => { window.moved = []; });
    await app.locator(".home-page .row", { hasText: "Boris" }).first().click();
    await played("layer", "a screen comes");
    await app.getByRole("button", { name: "Settle up" }).click();
    await played("sheet", "a sheet comes");
    await page.keyboard.press("Escape");
    await played("sheet", "and goes");
    await page.keyboard.press("Escape");
    await played("layer", "the screen goes");
    await add(app);
    await played("layer", "a new expense comes");
    await turn(app, "Split evenly");
    await played("scenes-track", "a slide is turned to");
    await who(app).click();
    await played("flow", "the steps come up");
    same(page.errors, [], "errors");
  },

  "what is read stays where it is when something comes in over it, on a phone that doesn't see to that itself too; and nothing comes in under a finger": async () => {
    // Safari doesn't hold on to what is read, and says so. Here the browser is told not to either.
    const { page, app, pull, lift, tap } = await touched({ before: (page) => page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (...words) => !String(words[0]).includes("overflow-anchor") && supports(...words);
      document.addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "* { overflow-anchor: none !important }" })));
    }) });
    /** Where the first of the days on the screen stands, and how far the list is scrolled. (A card may give a little: the cat comes down on it.) */
    const reading = () => page.evaluate(() => {
      window.read ??= [...document.querySelectorAll(".home-page .day")].find((day) => day.getBoundingClientRect().top > 200);
      return [Math.round(window.read.getBoundingClientRect().top), Math.round(document.querySelector(".scroll.home").scrollTop)];
    });
    const put = (tall) => page.evaluate(async (tall) => {
      document.querySelector(".news")?.remove();
      if (tall > 0) document.querySelector(".home-page").prepend(Object.assign(document.createElement("div"), { className: "news", style: `height: ${tall}px` }));
      await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
    }, tall);
    await scrollHome(page, 900);
    await page.waitForTimeout(400);
    const [at, from] = await reading();
    await put(100);
    same(await reading(), [at, from + 100], "something came in over it, and what is read hasn't moved");
    // Room that is made little by little, as most of it is.
    const strayed = await page.evaluate(async () => {
      const [news, was] = [document.querySelector(".news"), window.read.getBoundingClientRect().top];
      let most = 0;
      for (let tall = 100; tall <= 190; tall += 9) {
        news.style.height = `${tall}px`;
        await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
        most = Math.max(most, Math.abs(window.read.getBoundingClientRect().top - was));
      }
      return most;
    });
    same([strayed < 1.5, await reading()], [true, [at, from + 190]], `nor does it while the room grows: ${strayed} px off`);
    await put(0);
    same(await reading(), [at, from], "and it stands when that is gone again");
    // Where the list is taken to it stays.
    await scrollHome(page, 500);
    await page.waitForTimeout(400);
    same((await reading())[1], 500, "it goes where it is scrolled to");
    // At the top what is new is seen.
    await scrollHome(page, 0);
    await page.waitForTimeout(400);
    await put(80);
    same((await reading())[1], 0, "at the very top it is shown");
    await put(0);

    // Boris takes back what he was paid, while a finger holds the list: it is shown once the finger is gone.
    await tap(app.locator(".home-page .row", { hasText: "Boris" }).first());
    await arrived(app, ".layer.over");
    await tap(app.getByRole("button", { name: "Settle up" }));
    await app.locator(".sheet .coin").waitFor();
    await rest(page, ".sheet, .sheet .coin");
    await app.locator(".coin").focus();
    await page.keyboard.press("Enter");
    const note = page.locator(".note-card", { hasText: "paid you back €16.15" });
    await note.waitFor();
    await app.locator(".sheet").waitFor({ state: "detached" });
    // The message lies over the button that leads back.
    await page.keyboard.press("Escape");
    await app.locator(".layer.over").waitFor({ state: "detached" });
    await becomes(debt(app, "Boris"), "Boris you owe RSD 1,200", "one of the two debts is paid");
    await page.waitForTimeout(700);
    await pull(195, 600, 0, -60, { hold: true });
    await note.getByRole("button", { name: "That’s wrong" }).evaluate((button) => button.click());
    await page.waitForTimeout(1500);
    same(await debt(app, "Boris")(), "Boris you owe RSD 1,200", "nothing changes under the finger");
    await lift();
    await becomes(debt(app, "Boris"), "Boris you owe €16.15 RSD 1,200", "and there it is, once the finger is gone");
    same(page.errors, [], "errors");
  },

  "what an expense came to stands alone in the middle: what it is called is written in the sky at the leaf of its day, and of what kind it is stands in a row over the keys": async () => {
    // A narrow phone, where both have the least room.
    const page = await open(url, { where: { locale: "en-US", timezoneId: "UTC", viewport: { width: 320, height: 820 } } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.waitForTimeout(600);
    await rest(page, ".compose-middle, .compose .typed, .compose-about, .compose .keypad, .compose .scenes, .compose-title");
    const drawn = () => page.evaluate(() => {
      const box = (selector) => {
        const at = document.querySelector(selector).getBoundingClientRect();
        return { left: Math.round(at.left), right: Math.round(at.right), top: Math.round(at.top), bottom: Math.round(at.bottom) };
      };
      const [middle, block, amount, plate, row, kind, bubble, tag, erase, keys, way, sky, date, leaf, title, cat] = [".compose-middle", ".compose-amount", ".compose .typed", ".compose .way-line", ".compose-about", ".compose-kind", ".kind-bubble", ".compose-kind .kind-name",
        ".compose-about > .erase", ".compose .keypad", ".compose .way-name", ".compose .scenes", ".compose-date", ".compose-date .leaf-box", ".compose-title", ".compose .scenes-slide.on .cat"].map(box);
      const [line, label, note] = [document.querySelector(".compose-title > span"), document.querySelector(".compose-day"), document.querySelector(".compose-note > span")];
      const level = (a, b) => Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) <= 3;
      const [lines, named] = [line.getBoundingClientRect(), label.getBoundingClientRect()];
      const scan = document.querySelector('.compose-tools [aria-label="Scan a receipt"]')?.getBoundingClientRect();
      const written = getComputedStyle(document.querySelector(".compose-title"));
      return {
        middle: [...document.querySelector(".compose-middle").children].map((child) => child.className),
        row: [...document.querySelector(".compose-about").children].map((child) => child.className.split(" ")[0]),
        down: way.bottom <= amount.top && amount.bottom <= plate.top && plate.bottom <= row.top && row.bottom <= keys.top,
        across: row.left <= bubble.left && bubble.right <= tag.left && tag.right <= erase.left && erase.right <= row.right && row.right <= innerWidth,
        centred: Math.abs((block.top + block.bottom) / 2 - (middle.top + middle.bottom) / 2) <= 1,
        // The bubble, the tag tied to it and the key are on one line, as tall as the bubble.
        level: level(bubble, erase) && level(bubble, tag) && tag.left - bubble.right <= 12 && row.bottom - row.top === 48,
        // What the expense is called is one line in the sky: it begins after the leaf, over what the day is called and from the same edge, and ends before what lies in the other corner.
        lines: Math.round(lines.height / parseFloat(getComputedStyle(line).lineHeight)),
        cut: line.scrollWidth > line.clientWidth,
        heading: lines.left >= leaf.right + 6 && Math.abs(lines.left - named.left) <= 1 && lines.bottom <= named.top + 1 && lines.top >= leaf.top - 1 && title.left >= sky.left && title.top >= sky.top - 6 && title.right <= innerWidth - 8 && (!scan || title.right <= scan.left),
        // The key of the day is the leaf and no wider: the heading lies over no part of it, and what the day is called is not under the heading either.
        apart: date.right <= title.left && date.right === leaf.right && named.top >= title.bottom - 1,
        // It is written on the sky in the sky's own ink, not set on a plate, and over everyone's head.
        written: [written.backgroundColor, written.clipPath],
        ink: written.color === getComputedStyle(document.querySelector(".compose-tools")).color,
        over: title.bottom <= cat.top,
        // The name of the kind is a thing of the bubble's colour, and the note is on a slip of its own.
        coloured: [getComputedStyle(document.querySelector(".compose-kind .kind-name")).backgroundColor !== "rgba(0, 0, 0, 0)", note ? getComputedStyle(note).backgroundColor !== "rgba(0, 0, 0, 0)" : null],
        // The slip is in the sky: under the heading, after what the day is called, no lower than the leaf, over everyone's head and within the screen.
        note: note ? (({ left, right, top, bottom }) => left >= named.right + 4 && right <= innerWidth - 8 && top >= title.bottom - 1 && bottom <= leaf.bottom + 1 && (bottom <= cat.top + 1 || right <= cat.left || left >= cat.right)
          && (!scan || right <= scan.left))(note.getBoundingClientRect()) : null,
        // The day is in the sky, at its left, over nobody's head, and what it is called stands at the foot of its leaf.
        sky: date.top >= sky.top && date.bottom <= sky.bottom && date.left >= 0 && date.right <= innerWidth && (date.bottom <= cat.top || date.right <= cat.left) && (date.left + date.right) / 2 < innerWidth / 2,
        whole: label.scrollWidth <= label.clientWidth && named.left >= leaf.right && named.bottom <= leaf.bottom && named.top >= (leaf.top + leaf.bottom) / 2 - 2,
        bubble: [bubble.right - bubble.left, bubble.bottom - bubble.top],
        kind: kind.bottom - kind.top,
        keys: keys.top,
      };
    });
    const empty = await drawn();
    same(empty.middle, ["compose-amount"], "only the amount is in the middle, and under it how it is shared");
    same(empty.row, ["compose-kind", "erase"], "the kind and the key that takes a digit back stand in one row, and nothing else");
    same([empty.down, empty.across, empty.centred, empty.level], [true, true, true, true], "under the amount and over the keys, side by side, within the screen");
    same([empty.bubble, empty.kind], [[48, 48], 48], "the bubble of the kind is as large on a narrow phone as on any other");
    same([empty.coloured, empty.note, await app.locator(".compose-note").count()], [[true, null], null, 0], "the name of the kind is a tag of the bubble's colour, and where there is no note nothing stands for one");
    same([empty.lines, empty.cut, empty.heading, empty.apart, empty.over], [1, false, true, true, true], "what it is called is a line in the sky, at the leaf of its day and over what that day is called");
    same([empty.written, empty.ink], [["rgba(0, 0, 0, 0)", "none"], false], "written on the sky, not set on a plate, and pale while it only asks");
    same([empty.sky, empty.whole], [true, true], "the day is a leaf of a calendar in the corner of the sky, with its name at its foot");
    same([await app.locator(".compose-tools .compose-date").count(), await app.locator(".compose-tools .compose-title").count(), await app.locator(".compose-about .compose-title").count()], [1, 1, 0], "both are among what lies over the sky");
    const today = await page.evaluate(() => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date()).toLowerCase());
    same([await text(app.locator(".compose-kind"))(), await text(app.locator(".compose-title"))(), (await text(app.locator(".compose-date .leaf"))()).toLowerCase(), await text(app.locator(".compose-day"))(), await dayOf(app)()],
      ["🙂 Other", "My expense", today, "Today", "Today"], "what each of them says before anything is known");
    same(await app.locator(".compose-title svg").count(), 1, "a pencil after the name it has until it is given one");
    // A long name is one line, cut at its end before what lies in the other corner; nothing under it moves.
    await page.keyboard.type("84.15");
    await title(app, "Dinner at the new place by the river with everyone");
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    const long = await drawn();
    same([long.lines, long.cut, long.heading, long.apart, long.over, long.keys, long.across, long.down], [1, true, true, true, true, empty.keys, true, true], "one line of it, and the keys where they were");
    same([await text(app.locator(".compose-title"))(), await app.locator(".compose-title svg").count(), long.written, long.ink], ["Dinner at the new place by the river with everyone", 0, ["rgba(0, 0, 0, 0)", "none"], true], "it says what it is called in the sky's own ink, and no longer asks");
    // Typed, the name is a field where the heading stood, in the same writing: the same line of the sky. The paper of the note hangs
    // under it, the way to end the typing is in the corner, and nothing on the screen has moved for any of it.
    const written = () => page.evaluate(() => {
      const heading = document.querySelector(".compose-title");
      const style = getComputedStyle(heading);
      const at = (heading.querySelector("span") ?? heading).getBoundingClientRect();
      // Of a field, where its one line of text lies.
      const [left, middle] = heading.matches("textarea") ? [at.left + parseFloat(style.paddingLeft), at.top + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2] : [at.left, (at.top + at.bottom) / 2];
      return { left: Math.round(left), middle: Math.round(middle), writing: [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing, style.color] };
    });
    const wrote = await written();
    await app.locator(".compose-title").click();
    await app.locator(".compose-paper").waitFor();
    // By day the sky is dimmed behind the paper, and its own ink would be dark on dark there: what is typed is written in white while the paper is out.
    same([await page.evaluate(() => document.querySelector(".compose-title").tagName), await written()], ["TEXTAREA", { ...wrote, writing: [...wrote.writing.slice(0, 5), "rgb(255, 255, 255)"] }],
      "the field stands where the heading stood, in the same writing, light on the sky dimmed behind it");
    // Once the paper has come down and the plank has cleared.
    const typing = () => page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const [paper, leaf, field, done, hush, keys, sky] = [".compose-paper", ".compose-date .leaf-box", "#expense-title", ".compose-tools .button", ".compose-hush", ".compose .keypad", ".compose .scenes"].map(box);
      return {
        // Under the leaf and the heading, within the screen, and over what the screen held before.
        paper: paper.top >= leaf.bottom && paper.top - leaf.bottom <= 12 && paper.left >= 8 && paper.right <= innerWidth - 8 && document.elementFromPoint((paper.left + paper.right) / 2, paper.bottom - 8)?.closest(".compose-paper") !== null,
        done: done.left >= field.right && done.right <= innerWidth - 8 && done.top >= sky.top && done.bottom <= leaf.bottom,
        // Everything else is under a shade, and gives way to a finger there.
        hush: hush.top <= sky.top && Math.round(hush.bottom) >= Math.round(keys.bottom) && document.elementFromPoint(innerWidth / 2, keys.top + 20)?.className === "compose-hush",
        keys: Math.round(keys.top),
        cats: getComputedStyle(document.querySelector(".compose .scenes-track")).opacity,
      };
    });
    await becomes(typing, { paper: true, done: true, hush: true, keys: empty.keys, cats: "0" }, "the paper under the heading, the end of it in the corner, the rest under a shade, and the keys where they were");
    same([await app.locator('.compose-tools [aria-label="Scan a receipt"]').count(), await app.locator(".compose-note").count()], [0, 0], "nothing else stands in the corner meanwhile, and the note is on its paper, not folded");
    // With a note, its first line is a slip under the name, after what the day is called: the name is written, the note is on its slip.
    await app.locator("#expense-note").fill("after the release\nwith the team");
    // A tap anywhere on the shade is the end of the typing.
    const keysAt = await app.locator(".compose .keypad").boundingBox();
    await page.mouse.click(keysAt.x + keysAt.width / 2, keysAt.y + 20);
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await becomes(() => page.evaluate(() => getComputedStyle(document.querySelector(".compose .scenes-track")).opacity), "1", "and whoever stood on the plank is back");
    const noted = await drawn();
    same([await text(app.locator(".compose-note"))(), await text(app.locator(".compose-title"))()], ["after the release", "Dinner at the new place by the river with everyone"], "the first line of the note, and the name says nothing of it");
    same([noted.lines, noted.note, noted.coloured, noted.keys, noted.down, noted.across, noted.heading, noted.apart, noted.whole], [1, true, [true, true], empty.keys, true, true, true, true, true], "under the name, in the sky, and nothing has moved for it");
    same(noted.row, ["compose-kind", "erase"], "the row over the keys holds what it held");
    // How it repeats is a word at the foot of the leaf and a mark on it, and is read out in full. Nothing moves for it.
    await app.locator(".compose-date").click();
    await app.locator(".repeat .chip", { hasText: "Monthly" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    await app.locator(".sheet").waitFor({ state: "detached" });
    const repeating = await drawn();
    same([(await dayOf(app)()).startsWith("Monthly on the "), await text(app.locator(".compose-day"))(), await app.locator(".compose-date .leaf-mark").count()], [true, "Monthly", 1], "the day says how often");
    same([repeating.whole, repeating.sky, repeating.heading, repeating.apart, repeating.across, repeating.down, repeating.keys, repeating.level], [true, true, true, true, true, true, empty.keys, true], "all of it is read, and nothing has moved");
    // A finger that begins on the leaf or on the name and goes sideways turns the ways, as anywhere on the sky; it opens nothing.
    await drag(page, app.locator(".compose-date"), -200);
    await becomes(middle(app), "Split evenly", "turned from the leaf");
    await page.waitForTimeout(400);
    same(await app.locator(".sheet").count(), 0, "and the day was not asked for");
    await drag(page, app.locator(".compose-title"), 200);
    await becomes(middle(app), "Your own expense", "turned back from the name");
    await page.waitForTimeout(400);
    same(await app.locator(".sheet").count(), 0, "and the name was not asked for");
    // Each of them is tapped for itself: the tag is the bubble's, the name is typed at the name, and the slip of the note unfolds at the note.
    await app.locator(".compose-kind .kind-name").click();
    await app.locator(".bubbles .category").first().waitFor();
    await app.locator('.bubbles .category[aria-label="Fun"]').click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await becomes(text(app.locator(".compose-kind")), "🍿 Fun", "the tag opens the field of kinds, and shows what was picked there");
    await app.locator(".compose-kind .kind-bubble").click();
    await app.locator(".bubbles .category").first().waitFor();
    same(await app.locator(".compose-tools .compose-title").count(), 1, "the name stays in the sky over the field of kinds");
    await app.locator(".keys-back").click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await app.locator(".compose-title").click();
    await becomes(() => page.evaluate(() => [document.activeElement?.id, document.activeElement?.selectionStart]), ["expense-title", "Dinner at the new place by the river with everyone".length], "the name is typed where it stands, from its end");
    await app.getByRole("button", { name: "Done" }).click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await app.locator(".compose-note").click();
    await becomes(() => page.evaluate(() => [document.activeElement?.id, document.activeElement?.selectionStart]), ["expense-note", "after the release\nwith the team".length], "the slip unfolds into the paper of the note, at the end of the note");
    same(await app.locator(".before-name").count(), 0, "and no names are offered while it is the note that is typed");
    // The leaf of the day is not what is typed: a tap on it only ends the typing.
    await app.locator(".compose-date").click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    same(await app.locator(".sheet").count(), 0, "the day was not asked for");
    same(await app.locator(".compose-middle").evaluate((middle) => [...middle.children].map((child) => child.className)), ["compose-amount"], "the amount is still alone");
    same(page.errors, [], "errors");
  },

  "an amount is worked out on its own keys: a sum, a percent of it, and what it comes to before it is saved": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.waitForTimeout(400);
    const amount = typedIn(page, ".compose");
    const key = (name) => app.locator(".compose .keypad").getByRole("button", { name, exact: true }).click();
    // What the last key is for. (Once that has changed it also says that it turned over for it.)
    const done = async () => (await app.locator(".compose .keypad-done").getAttribute("class")).replace(" turned", "");
    const percent = app.locator(".compose .percent-offer button");

    // The two keys a percent comes with say so by a small sign in their corner, before anything is typed; the other two don't, and the keys are read out as before.
    same(await app.locator(".compose .keypad .keypad-op").evaluateAll((keys) => keys.map((key) => [key.getAttribute("aria-label"), key.querySelector(".key-also")?.textContent ?? "", key.querySelector(".key-also")?.getAttribute("aria-hidden") ?? ""])),
      [["Divided by", "", ""], ["Times", "", ""], ["Minus", "%", "true"], ["Plus", "%", "true"]], "a percent sign on the keys that add and take off");

    // The digits stand where they do on every screen; what works a sum out is a column of its own under the key that takes a digit back.
    const columns = await page.evaluate(() => {
      const box = (one) => one.getBoundingClientRect();
      const keys = [...document.querySelectorAll(".compose .keypad > button")];
      const ops = keys.filter((one) => one.classList.contains("keypad-op")).map(box);
      const erase = box(document.querySelector(".compose-about > .erase"));
      const nine = box(keys.find((one) => one.textContent === "9"));
      return {
        column: ops.every((one) => Math.abs(one.left - ops[0].left) < 1 && one.left >= nine.right),
        under: Math.abs((ops[0].left + ops[0].right) / 2 - (erase.left + erase.right) / 2) <= 2 && ops[0].top >= erase.bottom,
        rows: ops.map((one) => Math.round(one.top)).join() === ["1", "4", "7", "0"].map((digit) => Math.round(box(keys.find((one) => one.textContent === digit)).top)).join(),
        doneUnderNine: Math.abs(box(document.querySelector(".compose .keypad-done")).left - nine.left) < 1,
      };
    });
    same(columns, { column: true, under: true, rows: true, doneUnderNine: true }, "the column of the sum keys");

    // Nothing typed: nothing to work with.
    await key("Plus");
    same(await amount(), "€0", "a sign alone begins nothing");

    await page.keyboard.type("80");
    await key("Minus");
    await becomes(amount, "€80 − ", "the amount, and what is done with it");
    same(await done(), "keypad-done ready equals", "the last key says what it comes to");
    same(await percent.count(), 0, "no percent of nothing");
    await page.keyboard.type("15");
    await becomes(amount, "€80 − 15", "the second number");
    // Something is taken off: the second number may be meant as a percent of the first. That is asked under the sum, as the whole sum, and moves nothing.
    await becomes(text(percent), "80 − 15%?", "the sum with a percent, as a question under it");
    const placed = await page.evaluate(() => {
      const box = (css) => document.querySelector(css).getBoundingClientRect();
      const [line, bubble, row, screen] = [box(".compose .typed-line"), box(".compose .percent-offer button"), box(".compose-about"), box(".app")];
      return {
        under: bubble.top >= line.bottom - 12 && bubble.bottom <= row.top,
        centred: Math.abs((bubble.left + bubble.right) / 2 - (screen.left + screen.right) / 2) <= 1,
        line: Math.round(line.top),
      };
    });
    same([placed.under, placed.centred], [true, true], "under the sum, in the middle, over the row of the kind");
    await page.keyboard.type("0");
    await becomes(async () => [await amount(), await percent.count()], ["€80 − 150", 0], "more than all of it is not offered");
    await app.locator(".compose-about > .erase").click();
    await becomes(text(percent), "80 − 15%?", "and is again once it is something");
    same(await page.evaluate(() => Math.round(document.querySelector(".compose .typed-line").getBoundingClientRect().top)), placed.line, "the sum stands where it stood without it");
    // A tap is the answer: the amount is what that comes to, at once, and the sum is over.
    await percent.click();
    await becomes(amount, "€68", "fifteen percent off eighty");
    await becomes(async () => [await done(), await percent.count()], ["keypad-done ready", 0], "the last key saves again, and nothing is asked any more");
    same(await app.locator(".compose").count(), 1, "nothing was saved by saying what it comes to");

    // One operation at a time, like a pocket calculator: the next one goes on from what the last came to.
    await key("Plus");
    await page.keyboard.type("12.5");
    await becomes(amount, "€68 + 12.50", "the places still to come are there");
    same(await text(percent)(), "68 + 12.5%?", "and the percent as it was typed");
    await key("Times");
    await becomes(amount, "€80.50 × ", "what stood there is worked out");
    await page.keyboard.type("2");
    await becomes(async () => [await amount(), await percent.count()], ["€80.50 × 2", 0], "no percent of a product");
    await key("Divided by");
    await becomes(amount, "€161 ÷ ", "and so on");
    // A sign can be changed while nothing follows it.
    await key("Minus");
    await becomes(amount, "€161 − ", "another sign");

    // Taken back the way it came: the digits, then the sign, and the amount is what it was.
    await page.keyboard.type("61");
    const erase = app.locator(".compose-about > .erase");
    await erase.click();
    await becomes(amount, "€161 − 6", "a digit back");
    await erase.click();
    await erase.click();
    await becomes(amount, "€161", "the sign back");
    same(await done(), "keypad-done ready", "no sum any more");

    // What is no amount is not said: less than nothing, or divided by nothing.
    await key("Minus");
    await page.keyboard.type("200");
    same(await done(), "keypad-done equals", "less than nothing");
    await app.locator(".compose .keypad-done").click();
    await page.waitForTimeout(300);
    same(await amount(), "€161 − 200", "it stays to be mended");
    await erase.click();
    await erase.click();
    await erase.click();
    await key("Divided by");
    await page.keyboard.type("0");
    same(await done(), "keypad-done equals", "divided by nothing");
    await erase.click();
    await page.keyboard.type("4");
    // The keys of a keyboard work it out too: Enter says what it comes to, and then saves.
    await page.keyboard.press("=");
    await becomes(amount, "€40.25", "a quarter of it, with its cents");
    await page.keyboard.type("*2");
    await page.keyboard.press("Enter");
    await becomes(amount, "€80.50", "by a keyboard");

    // Another currency: what was typed is the amount, the sum is over.
    await page.keyboard.type("+1");
    await app.locator(".compose .typed-currency").click();
    await app.locator("#currency-search").fill("yen");
    await app.locator(".currencies .row", { hasText: "JPY" }).first().click();
    await app.locator(".currencies").waitFor({ state: "detached" });
    await becomes(amount, "¥82", "in yen, without its sum");
    same(await done(), "keypad-done ready", "the last key saves");

    await save(app);
    await becomes(() => app.locator(".home-page .row", { hasText: "¥82" }).count(), 1, "it is saved as what it came to");
    same(page.errors, [], "errors");
  },

  "the key that takes a digit back stands over the keys at their right end wherever there are keys, and the last key ends the typing": async () => {
    const { page, app } = await alex();
    /** The keys in front and the key over them: where it stands, whether it can be pressed, and what the keys are. */
    const keys = (within) => page.evaluate((within) => {
      const live = (selector) => [...document.querySelectorAll(`${within} ${selector}`)].filter((one) => !one.closest("[inert]")).at(-1);
      const [pad, erase] = [live(".keypad"), live(".erase")];
      const [a, b] = [erase.getBoundingClientRect(), pad.getBoundingClientRect()];
      return {
        over: a.bottom <= b.top + 1 && b.top - a.bottom <= 32,
        right: Math.abs(a.right - b.right) <= 1,
        named: erase.getAttribute("aria-label"),
        last: pad.lastElementChild.classList.contains("keypad-done"),
        digits: [...pad.children].map((key) => key.textContent).join(""),
        off: erase.disabled,
      };
    }, within);
    const there = { over: true, right: true, named: "Erase", last: true, digits: "123456789.0" };
    const home = async () => {
      await page.reload();
      await app.locator(".home-page .row").first().waitFor();
      await page.waitForTimeout(900);
    };

    // A new expense.
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.waitForTimeout(500);
    // The amount of an expense can be worked out: what does that stands in a column after the digits, and the key that ends the typing is still the last.
    // The two of them that can count a percent say so, small, in their corner.
    const sums = { ...there, digits: "123456789.0÷×−%+%" };
    same(await keys(".compose"), { ...sums, off: true }, "on an expense: there, and pale while there is nothing to take back");
    await page.keyboard.type("125");
    same(await keys(".compose"), { ...sums, off: false }, "with something typed it can be pressed");
    await app.locator(".compose-about > .erase").click();
    await becomes(typedIn(page, ".compose"), "€12", "it takes the last digit back");

    // The shares of a split, typed one by one.
    await way(app, "Split unevenly");
    await person(app, "Mila");
    await next(app);
    await step(app).locator(".keypad").waitFor();
    await page.waitForTimeout(500);
    await rest(page, ".flow .keypad, .flow .erase");
    same(await keys(".flow"), { ...there, off: true }, "over the keys of the shares");
    await page.keyboard.type("47");
    await becomes(text(step(app).locator(".share.on .share-sum")), "€47", "a share is typed");
    await step(app).locator(".erase").click();
    await becomes(text(step(app).locator(".share.on .share-sum")), "€4", "and a digit of it taken back");

    // A line of a receipt, on its sheet: the key stands next to what the line is.
    await home();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await app.locator(".compose-receipt").click();
    await app.locator(".paper-add").click();
    await app.locator(".line-sheet .keypad").waitFor();
    await page.waitForTimeout(600);
    await rest(page, ".line-sheet .keypad, .line-sheet .erase");
    same(await keys(".line-sheet"), { ...there, off: true }, "over the keys of a line of a receipt");
    // A thing that was bought has a price and nothing to choose about it: the key is alone in its row. What the line is stands over the price.
    same(await app.locator(".line-sheet .keys-tools").evaluate((row) => [...row.children].map((child) => child.className.split(" ")[0])), ["erase"], "alone in its row for an item");
    same(await app.locator(".line-sheet > *").evaluateAll((all) => all.map((one) => one.className.split(" ")[0])), ["line-name", "line-kinds", "typed", "keys-tools", "keypad"], "what the line is, then its price and the keys");
    same(await app.locator(".line-sheet .line-kinds .segmented").evaluate((box) => [...box.querySelectorAll("button > span:last-child")].every((word) => word.scrollWidth <= word.parentElement.clientWidth)), true, "and every word of that is whole");
    await page.keyboard.type("25");
    await app.locator(".line-sheet .erase").click();
    await becomes(typedIn(page, ".line-sheet"), "€2", "a digit of the line taken back");
    // The last key saves the line: there is no other button for it.
    same(await app.locator(".line-sheet").getByRole("button", { name: "Save" }).evaluateAll((all) => all.map((one) => one.className)), ["keypad-done ready"], "the last key is the one that saves");
    await app.locator("#line-name").fill("Espresso");
    await app.locator(".line-sheet .keypad-done").click();
    await becomes(text(app.locator(".paper-total")), "Total €86.15", "the line is on the receipt");

    // A payment between friends.
    await home();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    same(await app.locator(".settle-note").count(), 1, "what a payment does is said under it");
    await app.locator(".settle-edit").click();
    await app.locator(".settle .keypad").waitFor();
    await page.waitForTimeout(600);
    await rest(page, ".settle .keypad, .settle .erase");
    same(await keys(".settle"), { ...there, off: false }, "over the keys of a payment");
    // In the row of those keys, in a few words: what the sum typed leads to. Boris is owed in dinars as well, so only the euros are even.
    same([await app.locator(".settle-note").count(), await text(app.locator(".settle-after"))()], [0, "After this all square in EUR"], "the whole debt in euros");
    await app.locator(".settle .erase").click();
    // The place of the cent that is gone is shown pale, as a zero: 16.15 is 16.1 now.
    await becomes(typedIn(page, ".settle"), "€16.10", "a digit of the payment taken back");
    await becomes(text(app.locator(".settle-after")), "You’ll still owe Boris €0.05", "less than the debt: what is left of it");
    await page.keyboard.type("9");
    await becomes(text(app.locator(".settle-after")), "Boris will owe you €0.04", "more than the debt: it turns round");
    await page.keyboard.press("Backspace");
    // The last key puts the keys away: the amount is set, and the coin is there to be slid.
    await app.locator(".settle .keypad-done").click();
    await becomes(async () => [await app.locator(".settle .keypad").count(), await app.locator(".settle-note").count()], [0, 1], "the keys are gone, and what stood in their place is back");
    // What is over the amount: the debts to choose from, or with a single one the heading itself. That close it read as a part of the heading: it keeps twice the distance.
    const air = () => app.locator(".sheet").evaluate((sheet) => {
      const over = (sheet.querySelector(".settle .chips") ?? sheet.querySelector("h2")).getBoundingClientRect().bottom;
      return Math.round(sheet.querySelector(".settle-amount").getBoundingClientRect().top - over);
    });
    same(await air(), 14, "from the two debts");
    // Under the coin are the ways to pay it: another matter, and further from it than they are from each other.
    await rest(page, ".settle-wallet");
    const [coin, first, second] = await app.locator(".settle").evaluate((sheet) => [".coin-row", ".settle-where", ".settle-wallet:not(.settle-where)"].map((css) => {
      const { top, bottom } = sheet.querySelector(css).getBoundingClientRect();
      return { top, bottom };
    }));
    same([Math.round(first.top - coin.bottom), Math.round(second.top - first.bottom)], [26, 12], "from the coin to the first of them, and from that to the next");
    await home();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Mila" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    await rest(page, ".settle-amount");
    same(await air(), 28, "from the heading alone");
    same(page.errors, [], "errors");
  },

  "what a payment leads to is said over its keys in two lines that keep their place, whatever is typed and however long the name is": async () => {
    // The narrowest phone, and a friend whose name would fill the row alone.
    const page = await open(url, { where: { locale: "en-US", timezoneId: "UTC", viewport: { width: 320, height: 700 } } });
    const app = page.locator(".app");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Vera" }).click();
    await app.getByRole("button", { name: "Rename" }).click();
    await app.locator("#friend-name").fill("Maximiliana von Konstantinopel");
    await app.locator(".line-sheet").getByRole("button", { name: "Save" }).click();
    await app.locator(".sheet").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.locator(".coin").waitFor();
    await app.locator(".settle-edit").click();
    await app.locator(".settle .keypad").waitFor();
    await rest(page, ".settle .keypad, .settle .erase, .settle-amount");
    const places = () => app.locator(".settle-after").evaluate((said) => {
      const at = (one) => { const { top, height } = one.getBoundingClientRect(); return [Math.round(top), Math.round(height)]; };
      const erase = said.parentElement.querySelector(".erase").getBoundingClientRect();
      return {
        lines: [...said.children].map(at), keys: at(said.closest(".settle").querySelector(".keypad")), sum: at(said.closest(".settle").querySelector(".settle-amount")),
        whole: [...said.children].every((line) => line.scrollWidth <= line.clientWidth && line.getBoundingClientRect().right <= erase.left),
      };
    });
    const says = text(app.locator(".settle-after"));
    await becomes(says, "After this all square", "the whole debt");
    const stood = await places();
    same([stood.lines.length, stood.whole], [2, true], "two lines, and both are whole");
    // Of a long name the first word is there: it is who owes whom that must not be cut off.
    for (const [keys, words] of [
      [["Backspace"], "You’ll still owe Maximiliana €14"], [["6"], "Maximiliana will owe you €1"], [["5", "4", "3", "2"], "Maximiliana will owe you €165,417"], [[".", "2", "5"], "Maximiliana will owe you €165,417.25"],
    ]) {
      for (const key of keys) await page.keyboard.press(key);
      await becomes(says, words, `after ${keys.join("")}`);
      same(await places(), stood, `nothing has moved for "${words}"`);
    }
    same(page.errors, [], "errors");
  },

  "the kinds of an expense open where its keys are, the rest moving up for them, and the keys come back": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("84");
    await page.waitForTimeout(500);
    await rest(page, ".compose .typed, .compose-about");
    const look = () => page.evaluate(() => {
      const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
      const [amount, row, field, screen] = [".compose .typed", ".compose-about", ".compose-kinds", ".app"].map(box);
      const keys = document.querySelector(".compose-keys");
      return {
        open: document.querySelector(".compose").classList.contains("kinds"),
        amount: Math.round(amount.top), row: Math.round(row.top),
        keys: [keys.inert, Number(getComputedStyle(keys).opacity)],
        // Under the row, and down to the end of the screen but for the room the phone keeps there.
        field: field ? [field.top >= row.bottom, screen.bottom - field.bottom <= 40, Math.round(field.width) >= Math.round(screen.width) - 32] : null,
        sheets: document.querySelectorAll(".sheet").length,
      };
    });
    const shut = async (what) => becomes(async () => { const now = await look(); return [now.open, now.keys, now.field, now.amount, now.row]; }, [false, [false, 1], null, closed.amount, closed.row], what);
    const closed = await look();
    same([closed.open, closed.keys, closed.field], [false, [false, 1], null], "the keys of a new expense");
    // The bubble of the kind: its field comes in place of the keys, on the same screen.
    await app.locator(".compose-kind").click();
    await app.locator(".bubbles .category").first().waitFor();
    await becomes(async () => { const now = await look(); return [now.open, now.keys, now.field, now.sheets]; }, [true, [true, 0], [true, true, true], 0], "the field stands where the keys were, down to the end of the screen, and no sheet has opened");
    await page.waitForTimeout(700);
    const opened = await look();
    same([opened.amount < closed.amount, opened.row < closed.row, opened.amount < opened.row], [true, true, true], "the amount and the row have moved up for it");
    same([await middle(app)(), await app.locator(".compose .scenes-slide.on .bench-seat").first().isVisible()], ["Your own expense", true], "what kind of expense it is stays in sight, with its cat");
    same([await app.locator(".compose-kind").getAttribute("aria-expanded"), await app.locator(".kind-bubble.on").count(), await app.locator(".bubbles .category.on").getAttribute("aria-label")], ["true", 1, "Other"], "the bubble says that its field is open, and the field which one it is");
    // The keys are out of reach, the ones of a keyboard too: nothing is typed by mistake.
    await page.keyboard.type("5");
    await page.waitForTimeout(200);
    same(await typedIn(page, ".compose")(), "€84", "nothing is typed while the keys are away");
    // In the place of the key that takes a digit back is the way back to the numbers.
    // It is a picture of the keys, with its name for those who can't see it.
    same([await app.locator(".compose-about > .erase").count(), await app.locator(".keys-back").getAttribute("aria-label"), await text(app.locator(".keys-back"))(), await app.locator(".keys-back svg rect").count()],
      [1, "Back to the numbers", "", 10], "the way back to the numbers, where that key was");
    await app.locator(".keys-back").click();
    await shut("the keys are back, and everything is where it was");
    // The bubble puts its field away as it opened it, and so do the way back of the phone and a tap on the amount.
    for (const [what, close] of [["the bubble", () => app.locator(".compose-kind").click()], ["going back", () => page.keyboard.press("Escape")], ["a tap by the amount", () => app.locator(".compose-amount").click({ position: { x: 30, y: 3 } })]]) {
      await app.locator(".compose-kind").click();
      await app.locator(".bubbles .category").first().waitFor();
      await page.waitForTimeout(400);
      await close();
      await shut(`${what} puts the field away`);
      same([await app.locator(".compose").count(), await app.locator(".sheet").count()], [1, 0], "and the expense is still there, with nothing asked");
    }
    // A tap on a bubble is the choice: the field goes, the keys are back, and the expense is of that kind.
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Transport"]').click();
    await becomes(text(app.locator(".compose-kind")), "🚗 Transport", "chosen");
    await shut("the keys are back where they were");
    await page.keyboard.type("5");
    await becomes(typedIn(page, ".compose"), "€845", "and take digits again");

    // An expense whose amount comes from a receipt has no keys: its kinds stand in the place of what it has instead.
    await page.reload();
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await app.locator(".compose-receipt").waitFor();
    same(await app.locator(".compose-about > .erase").count(), 0, "no digits to take back there");
    await app.locator(".compose-kind").click();
    await app.locator(".bubbles .category").first().waitFor();
    same([await app.locator(".keys-back").getAttribute("aria-label"), await text(app.locator(".keys-back"))()], ["Back to the numbers", ""], "the way back, without numbers to name");
    await app.locator(".keys-back").click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await becomes(() => app.locator(".compose-keys").evaluate((keys) => [keys.inert, Number(getComputedStyle(keys).opacity)]), [false, 1], "the receipt and the button are back");
    same(page.errors, [], "errors");
  },

  "an expense is called after its kind until it is given a name of its own": async () => {
    const page = await open(url);
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    const heading = text(app.locator(".compose-title"));
    // Filed under nothing in particular, it is simply the user's expense; what comes in is a salary until said otherwise.
    same([await heading(), await app.locator(".compose-title.unnamed svg").count()], ["My expense", 1], "what it is called before anything is known, with the pencil of what can be written over");
    await turn(app, "Income");
    await becomes(heading, "My Salary", "money that came in is called after what it most often is");
    await app.locator(".compose-kind").click();
    // "Other" is at the far end of the field from where a salary is, out of sight: it is taken the way a key takes a bubble, with no finger on the glass.
    await app.locator('.bubbles .category[aria-label="Other"]').dispatchEvent("click");
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await becomes(heading, "My income", "and after nothing in particular where it is none of the kinds");
    await turn(app, "Your own expense");
    // The name follows the kind while nothing is typed.
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Transport"]').click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    await becomes(heading, "My Transport", "called after the kind it was filed under");
    // In the field the name is typed into, it is what stands there until something is typed: nothing has to be taken away first.
    await app.locator(".compose-title").click();
    const field = app.locator("#expense-title");
    await field.waitFor();
    same([await field.inputValue(), await field.getAttribute("placeholder"), await field.getAttribute("aria-label")], ["", "My Transport", "What was it?"], "the field is empty, and says what the expense is called without a name");
    await field.fill("Night bus");
    await app.locator(".compose-tools").getByRole("button", { name: "Done", exact: true }).click();
    await becomes(heading, "Night bus", "a name of its own");
    // A name that was typed stays when the kind changes: only the one that was never given follows it.
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Fun"]').click();
    await app.locator(".bubbles").waitFor({ state: "detached" });
    same([await heading(), await app.locator(".compose-title.unnamed").count()], ["Night bus", 0], "what was typed is not written over");
    // Taken away again, the name is the kind's once more.
    await app.locator(".compose-title").click();
    await field.waitFor();
    await field.fill("");
    await app.locator(".compose-tools").getByRole("button", { name: "Done", exact: true }).click();
    await becomes(heading, "My Fun", "without a name it is called after its kind again");
    // Saved without a name, that is what it is called in the list and on its card.
    await page.keyboard.type("7.5");
    await app.locator(".compose .keypad-done").click();
    await app.locator(".compose").waitFor({ state: "detached" });
    const row = app.locator(".feed .row", { hasText: "My Fun" });
    await becomes(async () => (await text(row.first())()).includes("My Fun €7.50"), true, "in the list, under the name it was shown with");
    await row.first().click();
    await becomes(text(app.locator(".expense .split-head h1")), "My Fun", "and on its card");
    same(page.errors, [], "errors");
  },

  "a kind worked out from what the expense is called shows that it was": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("42");
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    const thinking = () => app.locator(".kind-bubble.thinking").count();
    same([await kind(), await app.locator(".kind-guessed").count()], ["Category: Other", 0], "nothing is known yet");
    // Watched from here on: whatever passes through the bubble, it is never drawn smaller than it is.
    await page.evaluate(() => {
      window.seen = [];
      const watch = () => {
        const bubble = document.querySelector(".kind-pop");
        if (bubble) window.seen.push(Math.round(bubble.getBoundingClientRect().width));
        requestAnimationFrame(watch);
      };
      watch();
    });
    await app.locator(".compose-title").click();
    await app.locator("#expense-title").fill("Taxi home");
    await app.getByRole("button", { name: "Done" }).click();
    // The title has said what it is: the bubble makes up its mind in sight.
    await becomes(async () => [await thinking(), await app.locator(".compose-kind").getAttribute("aria-busy"), await kind()], [1, "true", "Category: Choosing a kind…"], "it is being chosen");
    same([await app.locator(".kind-passing").count(), await app.locator(".kind-sparks > i").count(), await app.locator(".kind-name.thinking").count()], [1, 3, 1], "the pictures there are pass by in it, with sparks around, and dots for its name");
    // It lands on the answer, marked as chosen for the user.
    await becomes(async () => [await thinking(), await app.locator(".kind-guessed").count(), await kind()], [0, 1, "Category: Transport, chosen by its name"], "chosen, and marked as chosen for them");
    same([await text(app.locator(".compose-kind"))(), await app.locator(".compose-kind").getAttribute("aria-busy")], ["🚗 Transport", null], "the kind it is");
    await page.waitForTimeout(600);
    same(await page.evaluate(() => Math.min(...window.seen)), 48, "the bubble was never drawn smaller than it is");
    // The title opened and closed as it was: there is nothing to make up.
    await app.locator(".compose-title").click();
    await app.getByRole("button", { name: "Done" }).click();
    await page.waitForTimeout(300);
    same(await thinking(), 0, "nothing new to work out");
    // Its field opened while it is making up its mind ends that: the choice is the user's now.
    await title(app, "Pizza night");
    await becomes(thinking, 1, "another title, another kind");
    await app.locator(".compose-kind").click();
    await app.locator(".bubbles .category").first().waitFor();
    same([await thinking(), await app.locator(".bubbles .category.on").getAttribute("aria-label")], [0, "Food"], "the field is open on what the title made of it");
    await app.locator('.bubbles .category[aria-label="Fun"]').click();
    await becomes(async () => [await kind(), await app.locator(".kind-guessed").count()], ["Category: Fun", 0], "picked by hand, it has no mark");
    // And no title changes it any more.
    await title(app, "Groceries for the week");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    same([await kind(), await thinking()], ["Category: Fun", 0], "it stays what was picked");
    same(page.errors, [], "errors");
  },

  "a name the app's own words don't know is read by a model, and what the user called so before goes where they filed it": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("42");
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    const thinking = () => app.locator(".kind-bubble.thinking").count();
    const marked = () => app.locator(".kind-guessed").count();
    // In another language than the app's own: its words are silent, and a model on the server reads the name. Here it takes a second.
    // How long the bubble thinks is measured by the page itself, as it changes: looked at from here, a busy machine would let the
    // answer come between two looks.
    await page.evaluate(() => {
      window.thought = [];
      let from = null;
      new MutationObserver(() => {
        const on = document.querySelector(".kind-bubble.thinking") !== null;
        if (on && from === null) from = performance.now();
        else if (!on && from !== null) { window.thought.push(Math.round(performance.now() - from)); from = null; }
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    });
    await title(app, "Ужин с Милой");
    await becomes(async () => [await thinking(), await app.locator(".compose-kind").getAttribute("aria-busy"), await kind()], [1, "true", "Category: Choosing a kind…"], "the name is being read");
    await becomes(async () => [await thinking(), await marked(), await kind()], [0, 1, "Category: Food, chosen by its name"], "a dinner, in Russian");
    // A known word is shown for 0.9 s; the model of this draft takes 1.1 s.
    const thought = (await page.evaluate(() => window.thought))[0];
    same(thought > 1000, true, `for as long as the answer takes, not only for the moment a known word is shown for: ${thought} ms`);
    same(await text(app.locator(".compose-kind"))(), "🍽️ Food", "the kind it is");
    // A name that says nothing to anyone is nothing in particular, and what the last name made of it is gone.
    await title(app, "Qwerty zxc");
    await becomes(thinking, 1, "read as well");
    same(await text(app.locator(".compose-kind"))(), "🙂 Other", "it is not a dinner any more while that is being found out");
    await becomes(async () => [await thinking(), await marked(), await kind()], [0, 0, "Category: Other"], "nobody knows: no kind, and no mark");
    // Numbers are not read by anyone.
    await title(app, "2026/12");
    await page.waitForTimeout(300);
    same([await thinking(), await kind()], [0, "Category: Other"], "nothing to ask about");
    // An answer that comes after the user has chosen is an answer to nothing.
    await title(app, "Такси домой");
    await becomes(thinking, 1, "asked");
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Gifts"]').click();
    await page.waitForTimeout(1500);
    same([await kind(), await marked(), await thinking()], ["Category: Gifts", 0, 0], "the choice stands, whatever the model said later");
    await title(app, "Maxi 12.05");
    await save(app);
    await becomes(text(app.locator(".feed .row", { hasText: "Maxi 12.05" })), "🎁 Maxi 12.05 €42", "saved where the user put it");
    // The next thing of that name goes there by itself, whatever day or number comes with it: nobody is asked.
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("7");
    await title(app, "MAXI, 14/05");
    await becomes(async () => [await marked(), await kind()], [1, "Category: Gifts, chosen by its name"], "where the last one went");
    await page.waitForTimeout(1000);
    same([await thinking(), await kind()], [0, "Category: Gifts, chosen by its name"], "known at once: shown for a moment, and it stays");
    // The user's own past comes before the words everyone uses: "taxi" is a ride for anyone else.
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Pets"]').click();
    await title(app, "Taxi for the cat");
    await save(app);
    await becomes(text(app.locator(".feed .row", { hasText: "Taxi for the cat" })), "🐶 Taxi for the cat €7", "a ride that was filed under the pet");
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("9");
    await title(app, "taxi for the cat");
    await becomes(async () => [await marked(), await kind()], [1, "Category: Pets, chosen by its name"], "the same name, the same place");
    await title(app, "Taxi for the dog");
    await becomes(async () => [await marked(), await kind()], [1, "Category: Transport, chosen by its name"], "another name is what its words say");
    // Shared with someone, it has the same kind, and the picture of what it is.
    await title(app, "Обед");
    await becomes(async () => [await thinking(), await kind()], [0, "Category: Food, chosen by its name"], "a lunch");
    same(page.errors, [], "errors");
  },

  "a name much like one the user gave before goes where that one was filed, and nobody is asked": async () => {
    const { page, app } = await alex();
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    const began = async (amount) => {
      await add(app);
      await app.locator(".compose .keypad").waitFor();
      await page.keyboard.type(amount);
    };
    const choose = async (name) => {
      await app.locator(".compose-kind").click();
      await app.locator(`.bubbles .category[aria-label="${name}"]`).click();
      await becomes(kind, `Category: ${name}`, "chosen");
    };
    const saved = async (row) => {
      await save(app);
      await app.locator(".compose").waitFor({ state: "detached" });
      await app.locator(".feed .row", { hasText: row }).first().waitFor();
    };
    // A model on the server would say that a pharmacy is about health. This user files it under the family.
    await began("12");
    await title(app, "Аптека");
    await becomes(kind, "Category: Health, chosen by its name", "what the model says");
    await choose("Family");
    await saved("Аптека");
    await began("15");
    await title(app, "Аптека у вокзала");
    await becomes(kind, "Category: Family, chosen by its name", "another one goes where the last one went");
    // Asked, the model would have answered by now, and said something else.
    await page.waitForTimeout(1600);
    same(await kind(), "Category: Family, chosen by its name", "and it stays there");
    // What is nothing like it is not drawn along: it is read as before.
    await title(app, "Ужин дома");
    await becomes(kind, "Category: Food, chosen by its name", "a dinner is a dinner");
    // One name of a kind is enough, in words that nobody knows but the user.
    await title(app, "Сауна с Милой");
    await becomes(kind, "Category: Other", "nobody can tell");
    await choose("Health");
    await saved("Сауна с Милой");
    await began("20");
    await title(app, "Сауна с Катей");
    await becomes(kind, "Category: Health, chosen by its name", "the same thing with someone else");
    // The other thing that was done with her says nothing: company is not what is paid for.
    await title(app, "Прогулка с Милой");
    await becomes(kind, "Category: Other", "a walk is no sauna");
    same(page.errors, [], "errors");
  },

  "while a name is typed, the names given before are offered under it, and a tap takes one with the kind it was filed under": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("12");
    const offered = () => app.locator(".before-name").allInnerTexts();
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    await app.locator(".compose-title").click();
    await app.locator(".compose-paper").waitFor();
    // Before a letter is typed: what the user calls things most often and of late, each name once, and no more than the paper has room for.
    const first = await offered();
    same([first.slice(0, 3), first.length <= 6, new Set(first.map((name) => name.toLowerCase())).size === first.length], [["Lidl", "Lunch", "Coffee"], true, true], "a few of them, the usual ones first");
    same(await app.getByRole("group", { name: "Called so before" }).locator(".before-name").count(), first.length, "said for what they are");
    const shown = await page.evaluate(() => {
      const paper = document.querySelector(".compose-paper").getBoundingClientRect();
      const row = document.querySelector(".before-names").getBoundingClientRect();
      // A name is either on the paper whole or not shown: no row of them is cut through.
      return [...document.querySelectorAll(".before-name")].map((name) => name.getBoundingClientRect()).every((name) => name.bottom <= row.bottom + 1 || name.top >= row.bottom - 1) && row.bottom <= paper.bottom;
    });
    same(shown, true, "no name is cut through");
    // They narrow down to what is typed: the beginning of any of their words, however it is typed.
    await app.locator("#expense-title").fill("co");
    await becomes(offered, ["Coffee", "Coffee and a croissant", "Concert tickets"], "those with a word that begins so");
    await app.locator("#expense-title").fill("CROI");
    await becomes(offered, ["Coffee and a croissant"], "a word inside a name counts as well");
    await app.locator("#expense-title").fill("Lidl");
    await becomes(offered, [], "a name typed in full is not offered again");
    await app.locator("#expense-title").fill("zzz");
    await becomes(offered, [], "nor is anything for a name that is new");
    await app.locator("#expense-title").fill("");
    await becomes(offered, first, "all of them again");
    // The note is nobody's name: while it is typed nothing is offered, and they are back with the name.
    await app.locator("#expense-note").click();
    await becomes(offered, [], "no names for a note");
    await app.locator("#expense-note").fill("for the week");
    await app.locator("#expense-title").click();
    await becomes(offered, first, "back with the name");
    // A tap takes one: the name is written, the typing is over, and the kind is where such a thing went the last time.
    await app.locator(".before-name", { hasText: "Lidl" }).click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await becomes(async () => [await text(app.locator(".compose-title"))(), await kind()], ["Lidl", "Category: Groceries, chosen by its name"], "named and filed by one tap");
    same([await text(app.locator(".compose-note"))(), await page.evaluate(() => document.activeElement?.matches("input, textarea") ?? false)], ["for the week", false], "the note stays, and nothing is typed into any more");
    // What comes in is not called what goes out: an income has names of its own.
    await turn(app, "Income");
    await app.locator(".compose-title").click();
    await app.locator("#expense-title").fill("");
    await becomes(offered, ["Salary"], "the names of what came in");
    await app.locator(".before-name", { hasText: "Salary" }).click();
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    await becomes(text(app.locator(".compose-title")), "Salary", "taken");
    // The way back, while something is typed, only ends the typing: the expense stays open, with what was typed.
    await app.locator(".compose-title").click();
    await app.locator("#expense-title").fill("Salary, December");
    await page.keyboard.press("Escape");
    await app.locator(".compose-paper").waitFor({ state: "detached" });
    same([await app.locator(".compose .keypad").count(), await text(app.locator(".compose-title"))()], [1, "Salary, December"], "still the expense, called what was typed");
    same(page.errors, [], "errors");
  },

  "a receipt says what the expense is along with its name, unless the user has said so": async () => {
    const { page, app } = await alex();
    const kind = () => app.locator(".compose-kind").getAttribute("aria-label");
    const scan = async () => {
      await app.locator('.compose-tools [aria-label="Scan a receipt"]').click();
      await app.getByRole("button", { name: "Try a sample receipt" }).click();
      await app.locator(".paper-line").first().waitFor();
      await next(app);
      await becomes(text(app.locator(".compose-title")), "Trattoria Gatto", "the receipt names it");
    };
    await add(app);
    same(await kind(), "Category: Other", "nothing in particular yet");
    await scan();
    same([await kind(), await app.locator(".kind-guessed").count()], ["Category: Food, chosen by its name", 1], "a restaurant's receipt is a dinner, and is marked as filed for the user");
    await save(app);
    await becomes(text(app.locator(".feed .swipe .row", { hasText: "Trattoria Gatto" })), "🍽️ Trattoria Gatto 8 items €84.15", "saved as that");
    // A kind chosen by hand before the photo was taken is the user's word, and stays.
    await add(app);
    await app.locator(".compose-kind").click();
    await app.locator('.bubbles .category[aria-label="Gifts"]').click();
    await becomes(kind, "Category: Gifts", "chosen");
    await scan();
    same([await kind(), await app.locator(".kind-guessed").count()], ["Category: Gifts", 0], "the receipt named it and left its kind alone");
    same(page.errors, [], "errors");
  },

  "under Telegram's header the usual phone is laid out as a whole one, and only a lower one as a short one": async () => {
    // Opened the usual way, an app has Telegram's header over it: of a phone 852 points tall it is left 720.
    const under = async (tall) => {
      const page = await open(`${url}?framed=sheet`, { where: { locale: "en-US", timezoneId: "UTC", viewport: { width: 393, height: 54 + 68 + tall } } });
      const app = page.locator(".app");
      await app.locator(".home-page .row").first().waitFor();
      await page.waitForTimeout(900);
      await add(app);
      await app.locator(".compose .keypad").waitFor();
      await page.waitForTimeout(500);
      const seen = await page.evaluate(() => {
        const screen = document.querySelector(".app").getBoundingClientRect();
        const tall = (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().height);
        return {
          app: Math.round(screen.height),
          short: document.documentElement.hasAttribute("data-short"),
          bubble: tall(".kind-bubble"), picture: tall(".kind-bubble .pic"), key: tall(".compose .keypad > button"),
          fits: document.querySelector(".compose .keypad").getBoundingClientRect().bottom <= screen.bottom && document.querySelector(".compose .way-name").getBoundingClientRect().bottom <= document.querySelector(".compose .typed").getBoundingClientRect().top,
        };
      });
      same(page.errors, [], "errors");
      return seen;
    };
    const usual = await under(720);
    same([usual.app, usual.short, usual.bubble, usual.picture, usual.fits], [720, false, 48, 32, true], "720 points is a whole phone: nothing is made smaller for it");
    same(usual.key > 48, true, `with keys of a full size: ${usual.key}`);
    // The phones before it leave a little under 700, and are laid out closer; the bubble of the kind stays as large.
    const lower = await under(690);
    same([lower.app, lower.short, lower.bubble, lower.picture, lower.key, lower.fits], [690, true, 48, 32, 41, true], "690 points is a short one, with the same bubble");
  },

  "the bubble of the category is there as it is when the expense opens, and the month doesn't move for a line that comes and goes": async () => {
    const page = await open(url, { where: { locale: "en-US", timezoneId: "UTC", viewport: { width: 390, height: 920 } } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    // Watched from its first frame: the bubble is never drawn smaller than it is.
    await page.evaluate(() => {
      window.seen = [];
      const watch = () => {
        const bubble = document.querySelector(".kind-bubble");
        if (bubble) window.seen.push(Math.round(bubble.getBoundingClientRect().width));
        if (window.seen.length < 30) requestAnimationFrame(watch);
      };
      watch();
    });
    await add(app);
    // Thirty frames with it: a busy machine takes its time to draw them.
    await becomes(() => page.evaluate(() => window.seen.length), 30, "the bubble is on the screen", 30_000);
    same(await page.evaluate(() => [Math.min(...window.seen), Math.max(...window.seen)]), [48, 48], "at its size from the first frame");
    // The date: the line about the reminder has its place before it has anything to say.
    await page.keyboard.type("12");
    await app.locator(".compose-date").click();
    await app.locator(".calendar").waitFor();
    await page.waitForTimeout(600);
    await rest(page, ".calendar header, .repeat .button");
    const tops = () => page.evaluate(() => [".calendar header", ".repeat .button"].map((selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top)));
    const still = await tops();
    await app.locator(".calendar .chip", { hasText: "Tomorrow" }).click();
    await becomes(text(app.locator(".repeat-remind")), "The bot will remind you that day", "what the bot will do");
    same(await tops(), still, "the month and the button are where they were");
    // Nor does it move from month to month: every month has the room of six weeks.
    for (let month = 0; month < 7; month += 1) {
      await app.locator(".calendar header").getByRole("button", { name: "Next" }).click();
      same(await tops(), still, `month ${month + 1} ahead`);
    }
    same(page.errors, [], "errors");
  },

  "a new category is named on a screen laid out for the keys from the start: nothing on it moves for them, for a word or for a pick, and every emoji is there": async () => {
    const { page, app } = await alex({ keys: 300 });
    const screen = app.locator(".category-screen");
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    const picture = text(app.locator(".category-preview .sr"));
    /** Where what is typed into and tapped stands, and how much of the screen the keys are said to cover. */
    const look = () => page.evaluate(() => {
      const screen = document.querySelector(".category-screen");
      const top = (css) => Math.round(screen.querySelector(css).getBoundingClientRect().top);
      return { name: top("#category-title"), find: top("#category-emoji"), save: top(".header .button"), list: top(".pictures-all"), keys: screen.style.getPropertyValue("--keyboard") };
    });
    /** The keyboard of the phone, as the window tells of it: there, and gone. */
    const keys = async (up) => { await page.setViewportSize({ width: 390, height: up ? 480 : 780 }); await page.waitForTimeout(350); };
    await add(app);
    await app.locator(".compose-kind").click();
    await app.locator(".category.new").waitFor();
    // Every frame of the screen is watched, from the first one on: wherever the name, the search and the list are drawn, it is one place.
    // So is the room it makes for the keys, next to how tall the window is. The page tells it, not the check: keys that don't come are waited
    // for only so long, and a slow machine may still be drawing the screen by then.
    await page.evaluate(() => {
      window.seen = new Set();
      window.room = [];
      const watch = () => {
        const screen = document.querySelector(".category-screen");
        if (window.room.length > 0 && (!screen || screen.closest("[inert]"))) return;
        if (screen) {
          window.seen.add(["#category-title", "#category-emoji", ".pictures-all"].map((css) => Math.round(screen.querySelector(css).getBoundingClientRect().top)).join(" "));
          window.room.push([screen.style.getPropertyValue("--keyboard"), innerHeight]);
        }
        requestAnimationFrame(watch);
      };
      watch();
    });
    await app.locator(".category.new").click();
    await becomes(typedInto, "category-title", "the name is typed at once");
    // The field is typed into before the first frame of the screen is drawn: the keys come after that one.
    await becomes(() => page.evaluate(() => window.room.length > 0), true, "the screen is drawn");
    await keys(true);
    same(await page.evaluate(() => window.room[0]), ["300px", 780], "from its first frame the screen has room for the keys, before they are there");
    await rest(page, "#category-title, #category-emoji, .category-screen .header .button");
    const stood = await look();
    same([stood.keys, await app.locator(".sheet").count()], ["300px", 0], "it stands on the keys, and is no sheet");
    same(await page.evaluate(() => {
      const bottom = (css) => document.querySelector(`.category-screen ${css}`).getBoundingClientRect().bottom;
      return [bottom("#category-title"), bottom("#category-emoji"), bottom(".header .button"), bottom(".pictures-row")].map((at) => at <= innerHeight);
    }), [true, true, true, true], "the name, the search, the button that saves and the first pictures are above the keys");
    // The name says what the picture is, and the bubble in the sky says the name as it will in the field.
    await app.locator("#category-title").pressSequentially("Coffee");
    await becomes(picture, "☕", "the name says what the picture is");
    same(await text(app.locator(".category-preview .bubble-name"))(), "Coffee", "the bubble has the name");
    // What stands in the way of saving is said in the sky: nothing under it moves for the words.
    await app.locator("#category-title").fill("food");
    await screen.locator(".category-warn").waitFor();
    same(await screen.getByRole("button", { name: "Save" }).isDisabled(), true, "a taken name is not saved");
    await app.locator("#category-title").fill("Fishing trips");
    await becomes(async () => [await screen.locator(".category-warn").count(), await picture()], [0, "🎣"], "the words go with the reason, and the picture follows the name");
    // A word is typed where the search stands: what it finds is listed under it, over the keys, and a tap takes one without the keys going.
    await app.locator("#category-emoji").click();
    await becomes(typedInto, "category-emoji", "the search is typed into where it stands");
    await app.locator("#category-emoji").pressSequentially("piz");
    const found = () => screen.locator(".pictures-row button .sr").allInnerTexts();
    await becomes(async () => (await found())[0], "🍕", "found as it is typed");
    same(await page.evaluate(() => document.querySelector(".pictures-row").getBoundingClientRect().bottom <= innerHeight), true, "what is found is over the keys");
    await screen.locator(".pictures-row button").first().click();
    same([await picture(), await typedInto(), await app.locator("#category-emoji").inputValue()], ["🍕", "category-emoji", "piz"], "a tap takes it, and the word and its keys stay for another look");
    // An emoji of the phone's own keyboard is the picture as it is.
    await app.locator("#category-emoji").fill("🧑‍🍳");
    await becomes(async () => [await picture(), await app.locator("#category-emoji").inputValue()], ["🧑‍🍳", ""], "an emoji typed by hand is the picture, and the field is empty again");
    // Under the pictures offered first there is every emoji the phone can draw, group by group, down to the flags.
    // They are found out while nothing else is going on, a few at a time: with other pages busy beside this one that takes a while.
    await becomes(async () => page.evaluate(() => document.querySelector(".pictures-all").scrollHeight > 150 * 46), true, "well over a thousand of them, in rows", 60000);
    same(await text(screen.locator(".pictures-caption").first())(), "Food & drink", "the first group is what one eats");
    // They come group by group, and the last of them are the flags.
    await becomes(async () => page.evaluate(() => {
      const list = document.querySelector(".pictures-all");
      list.scrollTop = list.scrollHeight;
      return /^(?:\p{Regional_Indicator}{2}|🏴)/u.test([...document.querySelectorAll(".pictures-row .sr")].at(-1)?.textContent ?? "");
    }), true, "and the last one is a flag", 60000);
    await page.waitForTimeout(200);
    same(await page.evaluate(() => {
      const [list, last] = [document.querySelector(".pictures-all"), [...document.querySelectorAll(".pictures-row")].at(-1)];
      return Math.round(last.getBoundingClientRect().bottom) <= innerHeight && list.scrollTop > 0;
    }), true, "the last row comes out from under the keys");
    await page.evaluate(() => { document.querySelector(".pictures-all").scrollTop = 0; });
    await keys(false);
    same([await look(), await page.evaluate(() => [...window.seen])], [{ ...stood, keys: "0px" }, [`${stood.name} ${stood.find} ${stood.list}`]],
      "the keys are gone, and from the first frame on the name, the search and the list were drawn in one place");
    // Saved from over the keys: the category is chosen.
    await screen.getByRole("button", { name: "Save" }).click();
    await becomes(async () => [await screen.count(), await app.locator(".bubbles").count()], [0, 0], "the screen closes, and the field of categories with it");
    await becomes(text(app.locator(".compose-kind")), "🧑‍🍳 Fishing trips", "the new category is chosen at once");
    same(page.errors, [], "errors");
  },

  "the tap of a finger that opens a sheet or a screen leaves the field of it typed into": async () => {
    const { page, app, tap, pull } = await touched();
    const typedInto = () => page.evaluate(() => document.activeElement?.id ?? "");
    /** Typed into at once, and still so when everything the tap sends has arrived. */
    const kept = async (id, what) => {
      await becomes(typedInto, id, `${what} is typed at once`);
      await page.waitForTimeout(400);
      same(await typedInto(), id, `${what} is still typed into once the tap is over`);
    };
    await tap(app.locator(".fab"));
    await arrived(app, ".compose");
    // The name of the expense, from a button that is tapped.
    await tap(app.locator(".compose-title"));
    await kept("expense-title", "the name of the expense");
    await tap(app.getByRole("button", { name: "Done" }));
    await becomes(() => app.locator(".compose-paper").count(), 0, "the paper under the name is put away");
    // A new category, from a field of bubbles that takes the finger by itself: the finger going up is not what opens
    // its screen there. Whatever follows that tap, the name stays typed into.
    await tap(app.locator(".compose-kind"));
    await app.locator(".category.new").waitFor();
    await page.waitForTimeout(700);
    /** Where the bubbles are drawn. */
    const bubbles = () => app.locator(".compose .category").evaluateAll((all) => all.map((one) => { const at = one.getBoundingClientRect(); return `${one.getAttribute("aria-label")} ${Math.round(at.x)} ${Math.round(at.y)}`; }));
    const stood = await bubbles();
    await tap(app.locator(".category.new"));
    await kept("category-title", "the name of the category");
    same([await app.locator(".category-screen").count(), await app.locator(".sheet").count()], [1, 0], "and its screen is there, and no sheet");
    // The pictures go on under the keys: a finger that moves them puts the keys away, of the name as of a word.
    const list = await app.locator(".pictures-all").boundingBox();
    await pull(195, list.y + 180, 0, -150);
    await becomes(typedInto, "", "the pictures moved by a finger put the keyboard away");
    same(await page.evaluate(() => document.querySelector(".pictures-all").scrollTop > 0), true, "and they have moved");
    await page.keyboard.press("Escape");
    await app.locator(".category-screen").waitFor({ state: "detached" });
    await page.waitForTimeout(700);
    same(await bubbles(), stood, "going back finds the bubbles as they were");
    // The line a category is looked up on is typed into at once as well.
    await tap(app.locator(".category.find"));
    await kept("find-kind", "the line a category is looked up on");
    await page.keyboard.press("Escape");
    await app.locator(".look").waitFor({ state: "detached" });
    for (let i = 0; i < 3 && (await app.locator(".compose").count()) > 0; i += 1) { await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
    same(await app.locator(".compose").count(), 0, "and from there, back to the list");
    // The same for any sheet that is typed into, however it was opened: while it is new, a press on its shade takes
    // nothing from it. Later it does, as a press beside a field does anywhere.
    const press = () => {
      const pressed = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      [...document.querySelectorAll(".sheet-frame:not(.leaving) > .sheet-shade")].at(-1).dispatchEvent(pressed);
      return pressed.defaultPrevented;
    };
    await tap(app.getByRole("button", { name: "Settings" }));
    await app.locator(".settings-name").waitFor();
    // A tap where the name was while its screen was still on its way would be a tap beside it.
    await arrived(app, ".settings");
    await page.waitForTimeout(600);
    await tap(app.locator(".settings-name"));
    await kept("my-name", "one's own name");
    same(await page.evaluate(press), false, "a sheet that has been there for a while gives its field up to a press beside it");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".sheet").count(), 0, "the sheet is closed");
    await page.waitForTimeout(300);
    const fresh = await page.evaluate(async (press) => {
      // Opened by a key this time: no finger, and nothing of a tap on its way.
      document.querySelector(".settings-name").dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
      await new Promise((done) => setTimeout(done, 0));
      const kept = new Function(`return (${press})()`)();
      return { sheets: document.querySelectorAll(".sheet-frame:not(.leaving) > .sheet").length, kept, typing: document.activeElement?.id };
    }, press.toString());
    same(fresh, { sheets: 1, kept: true, typing: "my-name" }, "a new sheet keeps its field through a press on its shade");
    same(page.errors, [], "errors");
  },

  "a split hints at saying where friends can pay: it is written on a sheet, and friends read it on the page of the one they owe": async () => {
    const { page, app } = await alex();
    const tip = app.locator(".layer.split").last().locator(".pay-tip");
    const open = async (title) => {
      await (await far(app.locator(".home-page"), title)).click();
      await app.locator(".layer.split .footer .button").last().waitFor();
    };
    const back = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".layer.split").waitFor({ state: "detached" });
    };
    // A card that waits for a friend who can't see it yet says that over its button, and nothing else.
    await open("Trattoria Gatto");
    await app.locator(".send-note").waitFor();
    await page.waitForTimeout(700);
    same(await tip.count(), 0, "no hint where the card has something more pressing to say");
    await back();
    // On any other one, received or the user's own: one row over the button.
    await open("Concert tickets");
    await becomes(text(tip), "Where can friends pay you? Add", "the hint on the user's own split");
    await back();
    await open("Taxi to the airport");
    await becomes(text(tip), "Where can friends pay you? Add", "the hint on a split a friend made");
    same(await tip.evaluate((row) => {
      const [box, button] = [row.getBoundingClientRect(), row.closest(".footer").querySelector(".button").getBoundingClientRect()];
      return { kind: row.dataset.kind, low: box.height < 70, over: box.bottom <= button.top, wide: Math.round(box.width) === Math.round(button.width) };
    }), { kind: "tip", low: true, over: true, wide: true }, "a row of its own, right over the button of the card and as wide");
    await tip.getByRole("button", { name: "Add", exact: true }).click();
    await app.locator("#pay-details").waitFor();
    same(await page.evaluate(() => document.activeElement?.id), "pay-details", "the sheet is typed into at once");
    same(await app.locator("#pay-details").getAttribute("placeholder"), "A phone number, a card, an account, the currency: whatever works for you", "what to write is said in the field");
    await page.keyboard.type("  +381 60 000 00 00");
    for (let i = 0; i < 4; i += 1) await page.keyboard.press("Enter");
    await page.keyboard.type("Revolut @alex.demo  ");
    await app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    await toasted(app, "Saved. Friends see it now.");
    await becomes(() => tip.count(), 0, "the hint has done its work");
    await back();
    await open("Concert tickets");
    await page.waitForTimeout(700);
    same(await tip.count(), 0, "and is on no other split either");
    await back();
    // In Settings it is a row of its own, with its first line.
    await app.getByRole("button", { name: "Settings" }).click();
    await becomes(text(setting(app, "Where to pay you")), "Where to pay you +381 60 000 00 00", "its first line in Settings");

    // Boris, who splits with Alex, reads it on Alex's page, tidied.
    await as(page, app, "Boris");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Alex" }).click();
    await becomes(text(app.locator(".about-card").first()), "Where to pay Alex Copy +381 60 000 00 00 Revolut @alex.demo Today · confirmed by Alex", "what Boris reads");
    same(await app.locator(".about-card .about-text").first().innerText(), "+381 60 000 00 00\n\nRevolut @alex.demo", "line by line, as it was written");

    // Alex takes it away again, in Settings: an empty text removes it, and the split hints anew.
    await as(page, app, "Alex");
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Where to pay you").click();
    await app.locator(".sheet").getByRole("button", { name: "Remove", exact: true }).click();
    await toasted(app, "Removed");
    await becomes(text(setting(app, "Where to pay you")), "Where to pay you Not added", "nothing in Settings");
    same(page.errors, [], "errors");
  },

  "a split a friend makes later asks whether where to pay is still right, and one tap answers for all before it; the hint is put away for good by its cross": async () => {
    const { page, app } = await alex();
    const tip = app.locator(".layer.split").last().locator(".pay-tip");
    const open = async (title) => {
      await (await far(app.locator(".home-page"), title)).click();
      await app.locator(".layer.split .footer .button").last().waitFor();
    };
    const back = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".layer.split").waitFor({ state: "detached" });
    };
    // Alex puts the hint away: it is gone from every split, and Settings still has the row.
    await open("Taxi to the airport");
    await tip.getByRole("button", { name: "Not now" }).click();
    await becomes(() => tip.count(), 0, "put away");
    await back();
    await open("Concert tickets");
    await page.waitForTimeout(700);
    same(await tip.count(), 0, "for every split");
    await back();

    // Boris said where to pay him before Alex made these splits: the first he opens asks.
    await as(page, app, "Boris");
    await open("Weekend house");
    await page.waitForTimeout(700);
    same(await tip.count(), 0, "his own split shows nobody anything new");
    await back();
    await open("Concert tickets");
    await becomes(text(tip), "Revolut @boris.demo Alex sees this. Still right? Yes", "the question, with the first line of what he wrote");
    same(await tip.getAttribute("data-kind"), "ask", "it is the question");
    await tip.getByRole("button", { name: "Yes" }).click();
    await becomes(() => tip.count(), 0, "one tap answers");
    await back();
    // The card that waits for Dan would keep a hint quiet, but a question it would ask: it doesn't, the answer was for every split so far.
    await open("Trattoria Gatto");
    await app.locator(".send-note").waitFor();
    await page.waitForTimeout(700);
    same(await tip.count(), 0, "answered for all the splits before");
    await back();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Alex" }).waitFor();

    // A split made after that asks again, and the pencil is the way to put it right.
    await page.waitForTimeout(1200);
    await as(page, app, "Alex");
    await add(app);
    await page.keyboard.type("12");
    await title(app, "Parking");
    await way(app, "Pay for someone");
    await person(app, "You");
    await person(app, "Boris");
    await save(app);
    await app.locator(".layer.split").last().waitFor();
    await as(page, app, "Boris");
    await open("Parking");
    await becomes(text(tip), "Revolut @boris.demo Alex sees this. Still right? Yes", "asked again by a later split");
    await tip.getByRole("button", { name: "Change" }).click();
    await app.locator("#pay-details").waitFor();
    same(await app.locator("#pay-details").inputValue(), "Revolut @boris.demo\nIBAN DE00 0000 0000 0000 0000 00", "what he wrote, to be changed");
    await app.locator("#pay-details").fill("Wise @boris.demo");
    await app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    await becomes(() => tip.count(), 0, "what was just written is not asked about");
    same(page.errors, [], "errors");
  },

  "a group of friends is made on a screen of its own and opens then; from its pencil it is renamed, others come into it, and it is deleted": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    const list = app.locator(".friends-page");
    await list.waitFor();
    const tiles = () => list.locator(".group-tile").evaluateAll((all) => all.map((tile) => tile.innerText.replace(/\s+/g, " ").trim()));
    const friends = ["Mila", "Dan", "Boris", "Vera"];
    await becomes(tiles, ["Weekend crew You owe €6"], "the group there is");
    same(await list.locator(".list .row .row-title").allInnerTexts(), friends, "and everyone under them");
    // The way to another one is by the title of the page, where it is seen however many groups there are: a key in the colour of a button.
    const add = app.locator(".header .group-add");
    await arrived(app, ".friends-page");
    const [key, edge, heading] = [await add.boundingBox(), await app.evaluate((node) => node.getBoundingClientRect().right), await app.locator(".header h1", { hasText: "Friends" }).boundingBox()];
    same([await text(add)(), key.x + key.width <= edge, Math.abs(key.y + key.height / 2 - heading.y - heading.height / 2) <= 2, await add.evaluate((node) => getComputedStyle(node).backgroundColor)],
      ["New group", true, true, await page.evaluate(() => {
        const probe = document.body.appendChild(Object.assign(document.createElement("i"), { style: "color: var(--accent)" }));
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      })], "the way to another: by the title and in line with it, whole on the page, in the colour of a button");

    // Another one: its name is typed at once, and whoever is ticked comes to sit at the top. Nobody has to be: a name is enough.
    await add.click();
    const screen = app.locator(".layer.group");
    await screen.waitFor();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "group-name", "its name is typed at once");
    const button = screen.locator(".footer .button");
    same([await text(button)(), await button.isDisabled(), await text(screen.locator(".group-place"))(), await text(screen.locator(".group-form h1"))()],
      ["Give it a name", true, "Tick who is in it", "New group"], "nothing to save yet, and the button says what is missing");
    await page.keyboard.type("  Party   people ");
    await becomes(async () => [await text(button)(), await button.isDisabled()], ["Save", false], "a name is all it takes");
    await screen.locator(".roster .row", { hasText: "Dan" }).click();
    await screen.locator(".roster .row", { hasText: "Vera" }).click();
    await becomes(text(button), "Save · 2 friends", "two friends in it");
    await becomes(() => screen.locator(".group-place .group-cat").count(), 2, "and their cats stand in the grass");
    same(await screen.locator(".roster .row .row-title").allInnerTexts(), ["Mila", "Boris", "Dan", "Vera"], "friends only: the user is in every group of theirs");
    await button.click();
    await screen.waitFor({ state: "detached" });

    // The page of the new one is there in place of the form.
    const place = app.locator(".layer:has(.group-scene)").last();
    const title = text(place.locator(".header h1, .header .title").first());
    await becomes(said(place), { head: "All square", people: ["Dan settled up", "Vera settled up"], awake: [], shared: [] }, "its page: two friends, and nothing shared yet");
    same([await place.locator(".header").innerText(), await text(place.locator(".empty h2, .empty b, .empty .empty-title").first())()], ["Party people", "Nothing shared here yet"], "by its name, tidied");
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    await becomes(tiles, ["Weekend crew You owe €6", "Party people All square"], "the one that is used stands first and the new one after it; going back leads to the friends");
    same(await add.isVisible(), true, "and the way to one more is where it was");

    await list.locator(".group-tile", { hasText: "Party people" }).click();
    await place.getByRole("button", { name: "Change Party people", exact: true }).click();
    await screen.waitFor();
    same([await screen.locator("#group-name").inputValue(), await screen.locator(".roster .row.on .row-title").allInnerTexts(), await text(screen.locator(".group-form h1"))(), await page.evaluate(() => document.activeElement?.id ?? "")],
      ["Party people", ["Dan", "Vera"], "Group", ""], "as it is, to be changed; no keys come up over it");
    await screen.locator("#group-name").fill("Party");
    await screen.locator(".roster .row", { hasText: "Vera" }).click();
    await screen.locator(".roster .row", { hasText: "Mila" }).click();
    await becomes(text(button), "Save · 2 friends", "one out, one in");
    await button.click();
    await screen.waitFor({ state: "detached" });
    await becomes(async () => [await place.locator(".header").innerText(), (await said(place)()).people], ["Party", ["Mila settled up", "Dan settled up"]], "renamed, with who is in it now");

    // Deleting it takes the group away, and nobody of it.
    await place.getByRole("button", { name: "Change Party", exact: true }).click();
    await screen.waitFor();
    await screen.getByRole("button", { name: "Delete", exact: true }).click();
    await becomes(text(app.locator(".sheet", { hasText: "Delete Party?" }).locator("p").first()), "Only the group goes. The friends in it and everything you shared stay.", "what deleting it means");
    await yes(app, "Delete Party?");
    await screen.waitFor({ state: "detached" });
    await place.waitFor({ state: "detached" });
    await becomes(tiles, ["Weekend crew You owe €6"], "the group is gone, and so is its page");
    same(await list.locator(".list .row .row-title").allInnerTexts(), friends, "everyone is still there");
    await toasted(app, "Party deleted");
    same(page.errors, [], "errors");
  },

  "the page of a group stands in line in any language: its name over what is under it, both keys within the page, and the sign of a button by its words": async () => {
    const all = [["en-US", 393], ["ru-RU", 393], ["ru-RU", 360], ["ru-RU", 320], ["de-DE", 375], ["es-ES", 393], ["fr-FR", 393], ["fr-FR", 320]];
    for (const two of [all.slice(0, 4), all.slice(4)]) {
      await Promise.all(two.map(async ([locale, width]) => {
        // As in Telegram, whose own button leads back: there is none next to the name.
        const page = await open(`${url}?framed`, { where: { locale, timezoneId: "UTC", viewport: { width, height: 800 } } });
        const app = page.locator(".app");
        const place = await group(app, "Weekend crew");
        const lines = () => place.evaluate((place) => {
          const box = place.getBoundingClientRect();
          /** Where the words of an element are, not its box. */
          const words = (node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const { left, right } = range.getBoundingClientRect();
            return { left: Math.round(left - box.left), right: Math.round(right - box.left) };
          };
          const cards = place.querySelector(".split-page .list").getBoundingClientRect();
          const keys = [...place.querySelectorAll(".friend-actions .pixel-key-face")];
          return {
            starts: [...new Set([".header h1", ".friend-head p", ".friend-head b", ".section h2", ".group-spent p", ".group-spent span"].flatMap((one) => [...place.querySelectorAll(one)].slice(0, one === ".group-spent span" ? 1 : 9).map((node) => words(node).left)))],
            keys: keys.map((key) => Math.round(key.getBoundingClientRect().height)).filter((tall) => tall !== 51),
            edges: [Math.round(keys[0].getBoundingClientRect().left - cards.left), Math.round(cards.right - keys.at(-1).getBoundingClientRect().right)],
            tight: keys.filter((key) => words(key).left - (key.getBoundingClientRect().left - box.left) < 5 || key.getBoundingClientRect().right - box.left - words(key).right < 5).length,
          };
        });
        const straight = { starts: [20], keys: [], edges: [0, 0], tight: 0 };
        same(await lines(), straight, `${locale}, ${width} wide`);

        // A new one of two friends the user has shared something with before: the way to add it is a button, with a plus in front of its words, on one line where there is room for one.
        await page.keyboard.press("Escape");
        await place.waitFor({ state: "detached" });
        await app.locator(".home-page .section", { has: page.locator(".group-tile") }).locator("header .link").click();
        await app.locator(".group-add").click();
        await app.locator("#group-name").fill("Double Spending");
        for (const who of ["Boris", "Mila"]) await app.locator(".layer.group .roster .row", { hasText: who }).click();
        await app.locator(".layer.group .footer .button").click();
        const bring = app.locator(".layer:has(.group-scene)").last().locator(".empty .button");
        await bring.waitFor();
        const sign = await bring.evaluate((button) => {
          const range = document.createRange();
          range.selectNodeContents(button.querySelector("span").lastChild);
          const [first, ...more] = range.getClientRects();
          const mark = button.querySelector(".button-sign").getBoundingClientRect();
          return { gap: Math.round(first.left - mark.right), level: Math.round(Math.abs(first.top + first.height / 2 - mark.top - mark.height / 2)) <= 1, lines: 1 + new Set(more.map(({ top }) => top)).size };
        });
        same(sign, { gap: 8, level: true, lines: width < 360 ? 2 : 1 }, `${locale}, ${width} wide: the plus stands by the first word`);
        same(page.errors, [], "errors");
      }));
    }
  },

  "what a group has shared can be seen for a stretch of time: one of its latest months, a year, or the days between two taps in a calendar; the sums and the list are of that stretch, and the row stays where it was chosen": async () => {
    // A day that is said: the months and years on offer are told from today.
    const page = await open(`${url}?data=crowd`, { where: { locale: "en-US", timezoneId: "UTC" }, before: (page) => page.clock.install({ time: new Date("2027-02-15T12:00:00Z") }) });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    const place = await group(app, "Office");
    const when = place.locator(".group-when");
    const chips = () => when.getByRole("radio").evaluateAll((all) => all.map((one) => (one.getAttribute("aria-checked") === "true" ? `[${one.innerText}]` : one.innerText)));
    const spent = text(place.locator(".group-spent"));
    /** The days at the head of the list, and whether what came before the group can be brought in from here. */
    const listed = async () => [(await place.locator(".long h3.day").allInnerTexts()).slice(0, 3).join(" / "), await place.locator(".group-bring").count()];
    const top = () => when.evaluate((row) => Math.round(row.getBoundingClientRect().top));
    await becomes(chips, ["[All time]", "February", "January", "2027", "2026"], "all of it at first; the two latest months that have something, and each of its years");
    // It is brought up to the top of the screen first: there, a shorter list would let it sink. And the list is on the page only near what is seen.
    await when.evaluate((row) => { row.closest(".scroll").scrollTop += row.getBoundingClientRect().top - 120; });
    await still(when);
    const was = await top();
    await becomes(async () => [await spent(), await listed()], ["Before anything was paid back Spent together €26,581.35 You spent €12,384.42", ["Thu, Feb 4 / Thu, Jan 21 / Sun, Jan 17", 1]], "of all time, with the way to what came before the group at its end");
    await when.getByRole("radio", { name: "February" }).click();
    await becomes(chips, ["All time", "[February]", "January", "2027", "2026"], "a month is chosen");
    await becomes(spent, "Before anything was paid back Spent together €10.63 You spent €2.13", "the sums are of that month");
    same([await listed(), await top()], [["Thu, Feb 4", 0], was], "and so is the list, which is one day long now; the row is where the finger chose it");
    await when.getByRole("radio", { name: "2026" }).click();
    await becomes(spent, "Before anything was paid back Spent together €25,722.01 You spent €12,234.95", "a year");
    same([(await listed())[0], await top()], ["Wed, Dec 23, 2026 / Tue, Dec 22, 2026 / Thu, Dec 17, 2026", was], "its days say which year they are of");

    // Days of one's own: the first and the last are tapped in a calendar, in either order.
    await when.getByRole("button", { name: "Choose dates" }).click();
    const sheet = app.getByRole("dialog", { name: "Choose dates" });
    const days = sheet.locator(".calendar-days button:not(.out)");
    const marked = () => sheet.locator(".calendar-days button:not(.out)").evaluateAll((all) => all.flatMap((one) => (one.classList.contains("on") ? [`[${one.innerText}]`] : one.classList.contains("in") ? [one.innerText] : [])).join(" "));
    const line = text(sheet.locator(".group-dates > p"));
    const show = sheet.getByRole("button", { name: "Show" });
    same([await text(sheet.locator(".calendar h2"))(), await line(), await show.isDisabled(), await marked()], ["February 2027", "From which day?", true, ""], "nothing is picked yet, and there is nothing to show");
    await sheet.getByRole("button", { name: "Back" }).click();
    await becomes(text(sheet.locator(".calendar h2")), "January 2027", "a month back");
    await days.getByText("21", { exact: true }).click();
    await becomes(async () => [await line(), await show.isDisabled(), await marked()], ["To which day?", false, "[21]"], "one day is that day, until another is tapped");
    await days.getByText("7", { exact: true }).click();
    await becomes(async () => [await line(), await marked()], ["Jan 7 – 21", "[7] 8 9 10 11 12 13 14 15 16 17 18 19 20 [21]"], "the earlier of the two is the first, whichever was tapped first; the days between them are in it");
    await show.click();
    await becomes(chips, ["[Jan 7 – 21]", "All time", "February", "January", "2027", "2026"], "the days of one's own stand first in the row");
    await becomes(spent, "Before anything was paid back Spent together €848.71 You spent €147.34", "the sums of those days");
    same(await listed(), ["Thu, Jan 21 / Sun, Jan 17 / Thu, Jan 7", 0], "with both of the two days in it");
    // The days are opened again from where they stand, with what was picked.
    await when.getByRole("radio", { name: "Jan 7 – 21" }).click();
    await becomes(async () => [await text(sheet.locator(".calendar h2"))(), await line(), await marked()], ["January 2027", "Jan 7 – 21", "[7] 8 9 10 11 12 13 14 15 16 17 18 19 20 [21]"], "they are as they were left");
    // A third tap begins anew: days on which nothing was shared.
    await days.getByText("9", { exact: true }).click();
    await days.getByText("10", { exact: true }).click();
    await becomes(marked, "[9] [10]", "two other days");
    await show.click();
    await becomes(text(place.locator(".section").last().locator(".home-none")), "Nothing was shared on these days", "nothing was shared on them, and that is said");
    same([await chips(), await place.locator(".group-spent").count(), await place.locator(".long .row").count()], [["[Jan 9 – 10]", "All time", "February", "January", "2027", "2026"], 0, 0], "no sums and no list");
    await when.getByRole("radio", { name: "All time" }).click();
    await becomes(chips, ["[All time]", "February", "January", "2027", "2026"], "all of it again, and the days of one's own are gone from the row");
    await becomes(async () => [await spent(), (await listed())[1]], ["Before anything was paid back Spent together €26,581.35 You spent €12,384.42", 1], "as it was");
    same(page.errors, [], "errors");

    // Where all of it was in one month there is nothing to tell apart, and no row: the sums are said to be of all time.
    const { page: small, app: other } = await alex();
    const crew = await group(other, "Weekend crew");
    await becomes(text(crew.locator(".group-spent")), "All time, before anything was paid back Spent together €456 You spent €152", "the group of the first story");
    same([await crew.locator(".group-when").count(), small.errors], [0, []], "has no row of stretches");
  },

  "a group has a page of its own: what is owed in it, what was shared there, and what was shared before and can be added; in all everyone owes what they owed": async () => {
    const { page, app } = await alex();
    const owed = await everyone(app)();
    const tile = text(app.locator(".home-page .group-tile"));
    same(await tile(), "Weekend crew You owe €6", "the group stands over the friends, with what the user owes in it");
    const place = await group(app, "Weekend crew");
    const [mila, crew] = ["Mila owes you €32", ["You paid Boris back", "Concert tickets", "Weekend house"]];
    await becomes(said(place), { head: "You owe €6", people: ["Boris you owe €38", mila], awake: ["Mila", "You", "Boris"], shared: crew }, "one sum for all of it, and under it who owes whom");
    same(await place.locator(".section").first().locator(".row").evaluateAll((rows) => rows.map((row) => [row.querySelector(".row-title").innerText, row.tagName === "BUTTON" || row.getAttribute("role") === "button"].join())), ["You,false", "Boris,true", "Mila,true"],
      "the user is one of the members, and stands first among them; there is nothing to open by that row");
    same([await text(place.locator(".group-spent"))(), await loose(page)], ["All time, before anything was paid back Spent together €456 You spent €152", []],
      "what it all came to, said to be another thing than what is owed; every amount can be copied");

    // What only these three shared, and is in no group, can be counted here too: all of it, unless something is left out.
    await place.locator(".group-bring").click();
    const sheet = app.getByRole("dialog", { name: "Add to Weekend crew" });
    const offered = sheet.locator(".group-offered .row");
    await becomes(() => offered.evaluateAll((rows) => rows.map((row) => [row.querySelector(".row-title").innerText, row.querySelector("[data-copy]").innerText, row.getAttribute("aria-checked")].join(" ").replace(/\s+/g, " "))),
      ["Taxi to the airport RSD 2,400 true", "Coffee €9.60 true"], "two splits of before");
    await offered.filter({ hasText: "Coffee" }).click();
    await sheet.getByRole("button", { name: "Add 1 split" }).click();
    await becomes(said(place), { head: "You owe RSD 1,200 and €6", people: ["Boris you owe €38 RSD 1,200", mila], awake: ["Mila", "You", "Boris"], shared: ["Taxi to the airport", ...crew] }, "it is counted with the others, the larger sum first");
    await toasted(app, "1 split added to the group");
    await becomes(text(place.locator(".group-bring")), "Add an earlier split", "the one that was left out still can be");
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    same(await everyone(app)(), owed, "in all nobody owes more or less for it");
    same(/^Weekend crew You owe €1\d\.\d\d$/.test(await tile()), true, `with two kinds of money in it the tile says one sum: ${await tile()}`);
    same(page.errors, [], "errors");
  },

  "a debt is settled within its group: the payment is one of that group, and what the two owe each other elsewhere stays": async () => {
    const { page, app } = await alex();
    const place = await group(app, "Weekend crew");
    await place.locator(".settle-key").click();
    const asking = app.locator(".sheet:has(.group-owing)");
    await becomes(() => asking.locator(".row").evaluateAll((rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim())), ["Boris you owe €38", "Mila owes you €32"], "several owe or are owed: with whom?");
    await asking.locator(".row", { hasText: "Boris" }).click();
    const sheet = app.getByRole("dialog", { name: "Settle up · Weekend crew" });
    await sheet.waitFor();
    await asking.waitFor({ state: "detached" });
    await rest(page, ".sheet, .sheet .coin");
    same((await typedIn(page, ".sheet")()), "€38", "what is owed in this group, not in all");
    await drag(page, sheet.locator(".coin"), 260);
    await sheet.waitFor({ state: "detached" });
    await becomes(said(place), { head: "You get back €32", people: ["Mila owes you €32", "Boris settled up"], awake: ["Mila", "You"], shared: ["You paid Boris back", "You paid Boris back", "Concert tickets", "Weekend house"] },
      "paid, and he has fallen asleep by the fire");
    // Only one is left to settle with: nothing is asked. A row that is pulled leads there as well.
    await clearNotes(page);
    await place.locator(".settle-key").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    same([await asking.count(), await typedIn(page, ".sheet")()], [0, "€32"], "straight to the one there is");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await drag(page, place.locator(".row", { hasText: "Mila" }), -190);
    await sheet.waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    // In all the user owed him 16.15: with 38 paid, he owes the rest.
    await becomes(debt(app, "Boris"), "Boris owes you, you owe €21.85 RSD 1,200", "in all, it is less by what was paid");
    same(page.errors, [], "errors");
  },

  "an expense begun on the page of a group is one of that group, and is taken out of it where its people are picked": async () => {
    const { page, app } = await alex();
    const place = await group(app, "Weekend crew");
    await place.getByRole("button", { name: "New split" }).click();
    await app.locator(".compose").waitFor();
    // The group is said where the people of a split are picked, and nowhere else: no key about it stands under the header.
    await becomes(async () => [await middle(app)(), await app.locator(".compose .way-group").count()], ["Split evenly", 0], "all of them are in it already, and nothing about a group stands next to the way");
    // One's own expense is nobody else's. Back among the people, it is of the group still.
    await turn(app, "Your own expense");
    await turn(app, "Split evenly");
    await page.keyboard.type("30");
    await save(app);
    const card = app.locator(".layer.split").last();
    await card.waitFor();
    same([await text(card.locator(".split-group"))(), await card.locator(".split-among").count()], ["Weekend crew", 0], "the card says which group it is of; one group has it, and there is nothing to choose between");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    const crew = ["You paid Boris back", "Concert tickets", "Weekend house"];
    await becomes(said(place), { head: "You get back €14", people: ["Mila owes you €42", "Boris you owe €28"], awake: ["Mila", "You", "Boris"], shared: ["Other", ...crew] }, "and it is counted there");

    // Where its people are picked, the group is marked. A tap takes the expense out of it, and leaves everyone in.
    await place.locator(".row", { hasText: "Other" }).click();
    await card.waitFor();
    await edit(app);
    same(await app.locator(".compose .way-group").count(), 0, "nothing about the group under the header of the one that is changed, either");
    await who(app).click();
    await becomes(litGroups(app), ["Weekend crew"], "the group it is of");
    await step(app).locator(".recent-group.on").click();
    await becomes(() => step(app).locator(".recent-group.on").count(), 0, "it isn't any more");
    same(await step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila", "Boris"], "with the same people in it");
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Who paid", "on to who paid");
    await step(app).locator(".row", { hasText: "You" }).first().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await save(app);
    await becomes(() => app.locator(".compose").count(), 0, "saved");
    same(await card.locator(".split-group").count(), 0, "its card names no group");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    await becomes(async () => { const { head, shared } = await said(place)(); return [head, shared]; }, ["You owe €6", crew], "and what stands in the group is what it was");
    same(page.errors, [], "errors");
  },

  "a group takes what its people share by the setting it has, one for everyone in it: splits come into it and leave it with the setting, for a friend in the group too, and the bot tells them who has set it": async () => {
    const { page, app } = await alex();
    const place = await group(app, "Weekend crew");
    const link = place.locator(".group-rule");
    const crew = ["You paid Boris back", "Concert tickets", "Weekend house"];
    await becomes(async () => [await text(link)(), (await said(place)()).shared], ["Auto-add: off", crew], "so far it has what a hand has put into it, and the key under its name says so");
    // It is a thing of the group, like its name: it stands under that, over what is owed in it, and not by the list of what was shared, where it looked like a way to sift it.
    const [key, name, head] = [await link.boundingBox(), await place.locator(".header h1").boundingBox(), await place.locator(".friend-head").boundingBox()];
    same([await place.locator(".section .group-rule").count(), key.y >= name.y + name.height, key.y + key.height <= head.y, Math.abs(key.x - head.x) <= 4],
      [0, true, true, true], "under the name of the group, in line with what stands under it");
    await link.click();
    const sheet = app.locator(".sheet", { hasText: "Add splits automatically" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    const rules = sheet.locator('[role="radio"]');
    const ticked = () => rules.evaluateAll((all) => all.filter((rule) => rule.getAttribute("aria-checked") === "true").map((rule) => rule.dataset.rule));
    const button = sheet.locator(".group-rules ~ .button");
    same([await rules.locator(".row-title").allInnerTexts(), await ticked(), await text(button)()],
      [["Off", "Splits of the whole group", "Splits of any members"], ["marked"], "Done"], "three settings, the one it has ticked, and nothing to save");
    same(await sheet.locator(".row-note").allInnerTexts(), [
      "You set the group yourself when you make a split.",
      "A split is added to the group when all its members are in the split, and nobody else.",
      "A split is added to the group when only its members are in the split, even if not all of them.",
    ], "each says in a line what it does");
    same(await text(sheet.locator(".leave-note"))(), "This setting is shared by the whole group. Any member can change it, and the bot tells the others.",
      "and under them: whose setting it is, who can change it, and that the others hear of it");
    // All three of them had a coffee once. The taxi was shared by two of them: only the looser setting takes that.
    await rules.nth(1).click();
    await becomes(async () => [await ticked(), await text(button)()], [["exact"], "Save and add 1 split"], "what all of them shared would come in, and the button says so in words");
    await rules.nth(2).click();
    await becomes(async () => [await ticked(), await text(button)()], [["inside"], "Save and add 2 splits"], "and with the looser setting what two of them shared as well");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await toasted(app, "2 splits added to the group");
    const now = ["Taxi to the airport", ...crew, "Coffee"];
    await becomes(async () => [await text(link)(), (await said(place)()).shared], ["Auto-add: any members", now], "the key says the setting, and both are among what was shared");
    await becomes(async () => (await said(place)()).people, ["Boris you owe €38 RSD 1,200", "Mila owes you €32"], "the taxi is owed in the group now");

    // The setting is the group's: whoever comes into the group by its link finds it, and Boris has what it takes of his. Nobody but Alex saw the group when it was set, so nobody was told.
    same(await page.locator(".note-card", { hasText: "auto-add" }).count(), 0, "no message about a setting that nobody else has");
    await place.locator(".send-card").getByRole("button", { name: "Invite" }).click();
    await page.locator(".stage-chat").getByRole("button", { name: "Boris" }).click();
    await toasted(app, "You’re in the group");
    const theirs = ["Taxi to the airport", "Alex paid you back", "Concert tickets", "Weekend house", "Coffee"];
    await becomes(async () => [await text(link)(), (await said(place)()).shared], ["Auto-add: any members", theirs], "Boris finds the setting of the group, and the splits it takes are in the group for him as well");

    // Switched off again, the group lets go of what only the setting had brought, and keeps what a hand had put in. The button says how many leave.
    await as(page, app, "Alex");
    await clearNotes(page);
    const again = await group(app, "Weekend crew");
    await again.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    same(await ticked(), ["inside"], "the setting it has is the one ticked");
    await rules.nth(1).click();
    await becomes(text(button), "Save and remove 1 split", "with only its whole company, the taxi of two would leave");
    await rules.nth(0).click();
    await becomes(text(button), "Save and remove 2 splits", "switched off, both that came by themselves would");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await toasted(app, "2 splits removed from the group");
    await becomes(async () => [await text(again.locator(".group-rule"))(), (await said(again)()).shared], ["Auto-add: off", crew], "it is off, and the group has what a hand had put into it, as before");
    // It is off for everyone in the group. The bot tells Boris who has done it, and what the group takes now; its button leads him to the group, which has let the two go for him as well.
    const told = page.locator(".note-card", { hasText: "auto-add" });
    await becomes(text(told), "Бот пишет: Boris ⚙️ Alex turned off auto-add in “Weekend crew”: a split is in the group only when someone sets it. Open", "what Boris is told");
    await told.getByRole("button", { name: "Open" }).click();
    const his = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => [await text(his.locator(".group-rule"))(), (await said(his)()).shared], ["Auto-add: off", ["Alex paid you back", "Concert tickets", "Weekend house"]],
      "for Boris it is off too, and his group has what a hand had put into it");
    // And the other way: what Boris sets is the setting Alex has.
    await clearNotes(page);
    await his.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await rules.nth(1).click();
    await becomes(text(button), "Save and add 1 split", "what all three shared would come in");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await becomes(text(page.locator(".note-card", { hasText: "auto-add" })),
      "Бот пишет: Alex ⚙️ Boris changed auto-add in “Weekend crew”: a split is now added to the group when all its members are in the split, and nobody else. Open", "what Alex is told of it");
    await clearNotes(page);
    await as(page, app, "Alex");
    const back = await group(app, "Weekend crew");
    await becomes(async () => [await text(back.locator(".group-rule"))(), (await said(back)()).shared], ["Auto-add: whole group", [...crew, "Coffee"]], "Alex has the setting that Boris chose, and the coffee of all three in the group again");
    same(page.errors, [], "errors");
  },

  "a split of people whom the setting of a group takes is in that group by itself: its key among the people stays lit and says where that is changed, and the split leaves the group with the setting": async () => {
    const { page, app } = await alex();
    const place = await group(app, "Weekend crew");
    await place.locator(".group-rule").click();
    const sheet = app.locator(".sheet", { hasText: "Add splits automatically" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    const button = sheet.locator(".group-rules ~ .button");
    await sheet.locator('[data-rule="inside"]').click();
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await toasted(app, "2 splits added to the group");
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });

    // From the first page, with nothing said of a group: two of its people are enough, and nobody from outside may be in it.
    const lit = litGroups(app);
    await split(app);
    await way(app, "Split evenly");
    same(await lit(), [], "nobody is picked yet, and no group is marked");
    await person(app, "Boris");
    await becomes(lit, ["Weekend crew"], "the group that takes the two of them is marked where they are picked");
    await person(app, "Dan");
    await becomes(lit, [], "with somebody from outside it takes nothing");
    await person(app, "Dan");
    await becomes(lit, ["Weekend crew"], "and without them it does again");
    // The setting holds at every moment: a tap on the key takes nothing out, and says where that is changed.
    await step(app).locator(".recent-group.on").click();
    await toasted(app, "This group adds such splits automatically. You can change that on the group’s page.");
    same([await lit(), await step(app).locator(".roster .row.on .row-title").allInnerTexts()], [["Weekend crew"], ["You", "Boris"]], "it is lit still, with the same people ticked");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await app.locator(".compose .way-group").count(), 0, "nothing about a group stands under the header");
    await page.keyboard.type("30");
    await title(app, "By the setting");
    await save(app);
    const card = app.locator(".layer.split").last();
    await card.waitFor();
    await becomes(text(card.locator(".split-group")), "Weekend crew", "its card says the group, though no hand has put it there");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });

    // With the setting off the split is of no group, and with it on again it is back: nothing is remembered of it either way.
    const crew = ["You paid Boris back", "Concert tickets", "Weekend house"];
    const taken = ["By the setting", "Taxi to the airport", ...crew, "Coffee"];
    const back = await group(app, "Weekend crew");
    await becomes(async () => (await said(back)()).shared, taken, "it is among what the group shared");
    await back.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await sheet.locator('[data-rule="marked"]').click();
    await becomes(text(button), "Save and remove 3 splits", "switched off, all that the setting had brought would leave");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await toasted(app, "3 splits removed from the group");
    await becomes(async () => [await text(back.locator(".group-rule"))(), (await said(back)()).shared], ["Auto-add: off", crew], "only what a hand had put in is left");
    await page.keyboard.press("Escape");
    await back.waitFor({ state: "detached" });
    await app.locator(".home-page .row", { hasText: "By the setting" }).first().click();
    await card.waitFor();
    same(await card.locator(".split-group").count(), 0, "the card of the split names no group now");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    const last = await group(app, "Weekend crew");
    await last.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await sheet.locator('[data-rule="inside"]').click();
    await becomes(text(button), "Save and add 3 splits", "and switched on, the same three would come back");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await becomes(async () => (await said(last)()).shared, taken, "and so they do");
    same(page.errors, [], "errors");
  },

  "a split that the settings of two groups take is in the nearer one, and its card lets a hand say which: what is said there holds whatever the settings are, and is taken back by picking the first again": async () => {
    const { page, app } = await alex();
    // The crew takes what any of its three share. A second group of just the user and Boris takes every split of the two.
    const place = await group(app, "Weekend crew");
    await place.locator(".group-rule").click();
    const sheet = app.locator(".sheet", { hasText: "Add splits automatically" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    const button = sheet.locator(".group-rules ~ .button");
    await sheet.locator('[data-rule="inside"]').click();
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await toasted(app, "2 splits added to the group");
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await app.locator(".header .group-add").click();
    const making = app.locator(".layer.group");
    await making.waitFor();
    await page.keyboard.type("Two");
    await making.locator(".roster .row", { hasText: "Boris" }).click();
    await making.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await sheet.locator('[role="radio"]').nth(1).click();
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await making.locator(".footer .button").click();
    await making.waitFor({ state: "detached" });
    // The taxi of the two was in the crew: the group of just the two is nearer to it, and has it now.
    await toasted(app, "1 split added to the group");
    const two = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => (await said(two)()).shared, ["Taxi to the airport"], "the new group has the taxi");
    await page.keyboard.press("Escape");
    await two.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".friends-page").waitFor({ state: "detached" });

    // Its card names the group it is in, and next to it a key says that there is a choice.
    await app.locator(".home-page .row", { hasText: "Taxi to the airport" }).first().click();
    const card = app.locator(".layer.split").last();
    await card.waitFor();
    const among = card.locator(".split-among");
    await becomes(async () => [await text(card.locator(".split-group"))(), await text(among)()], ["Two", "2 groups"], "the nearer group, and the key that says two would have it");
    await among.click();
    const choice = app.locator(".sheet", { hasText: "This split fits several groups" });
    await choice.waitFor();
    await rest(page, ".sheet");
    const rows = choice.locator('[role="radio"]');
    const read = () => rows.evaluateAll((all) => all.map((row) => [row.querySelector(".row-title").innerText, row.querySelector(".row-note").innerText, row.getAttribute("aria-checked") === "true"]));
    same([await text(choice.locator(".among-note"))(), await read()],
      ["Choose where to count it, or change auto-add in the settings of the groups.", [["Two", "The whole group", true], ["Weekend crew", "2 of 3 members", false]]],
      "what to do about it, and the two groups: the one it is in ticked, each with how much of it is in the split");
    await rows.nth(1).click();
    await choice.waitFor({ state: "detached" });
    await toasted(app, "Now counts in Weekend crew");
    await becomes(async () => [await text(card.locator(".split-group"))(), await text(among)()], ["Weekend crew", "2 groups"], "the card says the group that was picked, and the choice is still there");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    const crew = ["Taxi to the airport", "You paid Boris back", "Concert tickets", "Weekend house", "Coffee"];
    const back = await group(app, "Weekend crew");
    await becomes(async () => (await said(back)()).shared, crew, "the taxi is among what the crew shared again");

    // Said by hand, it holds whatever the settings come to be: with the crew's off, the taxi is still in it. The coffee, which only the setting had brought, is not.
    await back.locator(".group-rule").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await sheet.locator('[data-rule="marked"]').click();
    await becomes(text(button), "Save and remove 1 split", "only the coffee would leave");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await becomes(async () => (await said(back)()).shared, crew.filter((name) => name !== "Coffee"), "the taxi stays where a hand has put it");
    await back.locator(".row", { hasText: "Taxi to the airport" }).click();
    await card.waitFor();
    await becomes(async () => [await text(card.locator(".split-group"))(), await text(among)()], ["Weekend crew", "2 groups"], "its card still has both to choose from: the one a hand picked, and the one whose setting takes it");
    await among.click();
    await choice.waitFor();
    await rest(page, ".sheet");
    same(await read(), [["Two", "The whole group", false], ["Weekend crew", "Chosen by you", true]], "the crew has it by the user's word alone now, and the sheet says so");
    // Picking the group the settings give it takes the word back: it is there by the setting again.
    await rows.nth(0).click();
    await choice.waitFor({ state: "detached" });
    await toasted(app, "Now counts in Two");
    await becomes(async () => [await text(card.locator(".split-group"))(), await among.count()], ["Two", 0], "it is in the group of the two, and there is nothing to choose between any more");
    same(page.errors, [], "errors");
  },

  "between the user and one friend a group has one setting that takes anything: every split of the two": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .section", { has: page.locator(".group-tile") }).locator("header .link").click();
    await app.locator(".group-add").click();
    await app.locator("#group-name").fill("Flatmates");
    await app.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
    await app.locator(".layer.group .footer .button").click();
    const place = app.locator(".layer:has(.group-scene)").last();
    const link = place.locator(".group-rule");
    await becomes(text(link), "Auto-add: off", "a new group takes what is put into it by hand, until it is told otherwise");
    same(await place.locator(".group-simple").count(), 0, "between two there is nothing to simplify, so the group has no switch for it");
    await link.click();
    const sheet = app.locator(".sheet", { hasText: "Add splits automatically" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    same(await sheet.locator('[role="radio"] .row-title').allInnerTexts(), ["Off", "Splits with Dan"], "two of them: whole group and any members are the same two people");
    await sheet.locator('[role="radio"]').nth(1).click();
    const button = sheet.locator(".group-rules ~ .button");
    await becomes(text(button), "Save", "the two have shared nothing alone so far");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await becomes(text(link), "Auto-add: splits with Dan", "the key says it with his name");
    for (let pages = 0; pages < 3; pages += 1) await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });

    await split(app);
    await way(app, "Split evenly");
    await person(app, "Dan");
    await becomes(litGroups(app), ["Flatmates"], "what the two of them share is of the group: its key is lit as soon as he is ticked");
    same(page.errors, [], "errors");
  },

  "a new group is told which splits it takes while it is made: what its people shared before comes into it at once": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await app.locator(".header .group-add").click();
    const screen = app.locator(".layer.group");
    await screen.waitFor();
    const key = screen.locator(".group-rule");
    await becomes(text(key), "Auto-add: off", "a new group takes nothing by itself until it is told to");
    const [field, box, first] = [await screen.locator("#group-name").boundingBox(), await key.boundingBox(), await screen.locator(".roster .row").first().boundingBox()];
    same([box.y >= field.y + field.height, box.y + box.height <= first.y], [true, true], "the key stands under the name, over the friends");
    await page.keyboard.type("Flat");
    await screen.locator(".roster .row", { hasText: "Boris" }).click();
    await key.click();
    const sheet = app.locator(".sheet", { hasText: "Add splits automatically" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    const rules = sheet.locator('[role="radio"]');
    const button = sheet.locator(".group-rules ~ .button");
    same([await rules.locator(".row-title").allInnerTexts(), await text(button)(), await page.evaluate(() => document.activeElement?.id ?? "")],
      [["Off", "Splits with Boris"], "Done", ""], "with one friend ticked: off, or every split of the two. The keys have gone for it");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    same(await text(key)(), "Auto-add: off", "nothing was picked");
    await screen.locator(".roster .row", { hasText: "Mila" }).click();
    await key.click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    same(await rules.locator(".row-title").allInnerTexts(), ["Off", "Splits of the whole group", "Splits of any members"], "with several of them, the three rules");
    await rules.nth(2).click();
    await becomes(text(button), "Done", "nothing is counted for a group that is not there yet");
    await button.click();
    await sheet.waitFor({ state: "detached" });
    await becomes(async () => [await text(key)(), await screen.count(), await screen.locator("#group-name").inputValue()], ["Auto-add: any members", 1, "Flat"], "the key says what was picked, and the group is still being made");
    await screen.locator(".footer .button").click();
    await screen.waitFor({ state: "detached" });
    // All three of them had a coffee once, and two of them shared a taxi: neither was of a group.
    await toasted(app, "2 splits added to the group");
    const place = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => [await text(place.locator(".group-rule"))(), (await said(place)()).shared], ["Auto-add: any members", ["Taxi to the airport", "Coffee"]], "its page says the rule, and has what they shared before");
    same(page.errors, [], "errors");
  },

  "the groups stand by how much they are used, and a group lets go of a split once nobody of it is in it": async () => {
    const { page, app } = await alex();
    // A second group, newer than the one that is in use.
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await app.locator(".header .group-add").click();
    await page.keyboard.type("Flat");
    await app.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
    await app.locator(".layer.group .footer .button").click();
    const made = app.locator(".layer:has(.group-scene)").last();
    await made.waitFor();
    await page.keyboard.press("Escape");
    await made.waitFor({ state: "detached" });
    await becomes(() => app.locator(".friends-page .group-tile b").allInnerTexts(), ["Weekend crew", "Flat"], "among the friends the one in use stands first");
    await page.keyboard.press("Escape");
    await app.locator(".friends-page").waitFor({ state: "detached" });
    same(await app.locator(".home-page .group-tile b").allInnerTexts(), ["Weekend crew", "Flat"], "and so it does on the first page");

    await split(app);
    await way(app, "Split evenly");
    const chips = () => step(app).locator(".recent-group.named").allInnerTexts();
    const lit = () => step(app).locator(".recent-group.on").allInnerTexts();
    const ticked = async () => (await step(app).locator(".roster .row.on .row-title").allInnerTexts()).sort();
    await becomes(chips, ["Weekend crew", "Flat"], "where the people are picked, too: the group that is used first, the new one after it");
    await step(app).locator(".recent-group", { hasText: "Weekend crew" }).click();
    await becomes(async () => [await lit(), await ticked()], [["Weekend crew"], ["Boris", "Mila", "You"]], "a tap is the group and its people");
    await person(app, "Mila");
    await becomes(lit, ["Weekend crew"], "with one of them less it is still of the group");
    await person(app, "Boris");
    await becomes(lit, [], "with none of them it is of no group");
    await person(app, "Boris");
    await becomes(lit, ["Weekend crew"], "and of the group again with one of them back");
    await person(app, "Boris");
    await person(app, "Dan");
    await becomes(async () => [await lit(), await ticked()], [[], ["Dan", "You"]], "somebody else instead: no group");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    same(await app.locator(".compose .way-group").count(), 0, "nothing about a group stands under the header");
    await page.keyboard.type("20");
    await title(app, "With Dan alone");
    await save(app);
    const card = app.locator(".layer.split").last();
    await card.waitFor();
    same(await card.locator(".split-group").count(), 0, "its card names no group");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });

    // One that a tap put into the group and a second tap took out of it is saved as it stands: of no group.
    await split(app);
    await way(app, "Split evenly");
    await step(app).locator(".recent-group", { hasText: "Weekend crew" }).click();
    await becomes(lit, ["Weekend crew"], "of the group that was tapped");
    await step(app).locator(".recent-group.on").click();
    await becomes(async () => [await lit(), await ticked()], [[], ["Boris", "Mila", "You"]], "taken out by a second tap, with the same people in it");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("9");
    await title(app, "Kept out");
    await save(app);
    await card.waitFor();
    same(await card.locator(".split-group").count(), 0, "saved as it stood: of no group");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    const crew = await group(app, "Weekend crew");
    await becomes(async () => (await said(crew)()).shared, ["You paid Boris back", "Concert tickets", "Weekend house"], "and neither of the two is among what the group shared");
    same(page.errors, [], "errors");
  },

  "a group goes to a chat from its page: whoever is known in it comes to the fire at once, somebody else says who they are, and both have its people for friends": async () => {
    const { page, app } = await alex();
    const place = await group(app, "Weekend crew");
    const cats = (page) => page.locator(".group-fireside .group-mate").evaluateAll((all) => all.map((mate) => mate.getAttribute("aria-label")));
    // Nobody else sees it yet: a card says so, with the button that changes it.
    const card = place.locator(".send-card");
    same([await text(card.locator("p"))(), await place.locator(".group-invite").count()], ["So far only you see this group. Send it to your chat: whoever taps the button is in.", 0], "who sees it");
    await card.getByRole("button", { name: "Invite" }).click();
    const message = page.locator(".stage-chat");
    const comes = () => becomes(() => message.locator("img").evaluate(async (img) => { await img.decode(); return [img.naturalWidth, img.naturalHeight]; }), [1200, 630], "with a picture of the group");
    await comes();
    same([await text(message.locator("figcaption"))(), await text(message.locator("figure > span"))()], ["“Weekend crew” in Non Bank: what we share, and who owes whom.", "Join the group"], "a line about it, and the button");

    // Boris is in it by his Telegram. He isn't asked for anything, and is on the page of the group, with his side of what is owed there.
    // On this stage Mila comes with him, and with three who see it the debts of the group are simplified: she pays him what she owed Alex too.
    await message.getByRole("button", { name: "Boris" }).click();
    await toasted(app, "You’re in the group");
    await becomes(async () => { const { head, people, shared, plan } = await said(place)(); return [head, people, shared, plan]; },
      ["You get back €158", ["Mila owes you €152", "Alex owes you €6"], ["Alex paid you back", "Concert tickets", "Weekend house"], undefined], "what is his in it");
    same((await cats(place)).sort(), ["Alex", "Mila", "You"], "everyone is at the fire");
    await becomes(() => place.locator(".group-mate.me").evaluate((node) => [getComputedStyle(node).visibility, node.getAnimations({ subtree: true }).filter(({ effect }) => effect.getTiming().iterations !== Infinity).length]), ["visible", 0], "he has come to it, and sits still");

    // Alex hears of it, and gets there from the message. The card is gone; another way to invite is next to the members.
    const note = page.locator(".note-card", { hasText: "joined" });
    const came = note.filter({ hasText: "Boris" });
    same([await note.locator("p").allInnerTexts(), await came.getByRole("button").allInnerTexts()], [["👋 Boris joined “Weekend crew”.", "👋 Mila joined “Weekend crew”."], ["Open"]], "what the bot says");
    await came.getByRole("button", { name: "Open" }).click();
    await becomes(async () => { const { head, people, plan } = await said(place)(); return [head, people, plan]; }, ["You owe €6", ["Boris you owe €6", "Mila settled up"], ["Mila pays Boris €152"]],
      "his own page of it: he owes as much as before, all of it to Boris, and what Mila pays Boris is under the members");
    same(await place.locator(".send-card").count(), 0, "he isn't the only one who sees it");
    await place.locator(".group-invite").click();
    await comes();

    // Dan isn't in it. He may be the Dan of Alex's, and says so himself.
    await message.getByRole("button", { name: "Dan" }).click();
    await becomes(async () => [await text(app.locator(".join-head"))(), await text(app.locator(".invite-page h2"))(), await app.locator(".invite-page .link").innerText()], ["Weekend crew Alex invites you", "Are you Dan?", "That’s not me"], "whose name it is that he has");
    await app.getByRole("button", { name: "I’m Dan" }).click();
    await toasted(app, "You’re in · 3 new friends");
    await becomes(async () => { const { head, people, shared, plan } = await said(place)(); return [head, people, shared, plan]; },
      ["All square", ["Alex settled up", "Mila settled up", "Boris settled up"], [], ["Mila pays Boris €152", "Alex pays Boris €6"]], "nothing in it is his yet, and he sees what the others pay each other");
    same((await note.last().getByRole("button").allInnerTexts()), ["Open", "That’s not them"], "Alex can still say that it is somebody else");
    await clearNotes(page);
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    await becomes(async () => (await everyone(app)()).sort(), ["Alex you owe €33.31", "Boris settled up", "Mila settled up"], "all of them are friends of his now, and what Alex wrote down for him is his");
    same(await text(app.locator(".home-page .group-tile"))(), "Weekend crew All square", "and the group stands over them");
    same(page.errors, [], "errors");
  },

  "the debts of a group are simplified once three see it, by a switch that is on from the start and that anyone in it turns for everyone: a quiet line under its members leads to it, and the name of the group keeps its one key; what the others pay each other stands under the members too, and the page of a friend says which group has changed their sum": async () => {
    const { page, app } = await alex();
    const owed = await everyone(app)();
    const place = await group(app, "Weekend crew");
    const stands = (place) => async () => { const { head, people, plan } = await said(place)(); return [head, people, plan]; };
    const raw = ["You owe €6", ["Boris you owe €38", "Mila owes you €32"], undefined];
    same([await text(place.locator(".group-rule"))(), await text(place.locator(".group-simple"))(), await stands(place)()], ["Auto-add: off", "Simplify debts: on", raw],
      "it is on unless somebody says otherwise; while only one sees the group, everyone owes whoever they shared with");
    // Two keys under the name of the group were a wall. The name keeps the one it had, and this stands by the sums it changes.
    same([await place.locator(".hero .group-rule").count(), await place.locator(".hero .group-simple").count(), await place.locator(".section", { hasText: "Members" }).locator(".list + .group-simple").count()], [1, 0, 1],
      "under the name stands what the group takes by itself, and nothing else; whether its debts are simplified is said right under its members");
    same(await place.locator(".group-simple").evaluate((line) => { const [box, list] = [line.getBoundingClientRect(), line.previousElementSibling.getBoundingClientRect()]; return [box.top >= list.bottom, box.top - list.bottom < 12, box.width < list.width, getComputedStyle(line).backgroundColor]; }),
      [true, true, true, "rgba(0, 0, 0, 0)"], "a line of words close under the list, as wide as what it says, and no plate of its own");
    // The switch is in a sheet, under the same debt paid both ways. It says what it is waiting for, and that stays where it is whichever way the switch is turned.
    await place.locator(".group-simple").click();
    const sheet = app.locator(".sheet", { hasText: "Simplify debts" });
    await sheet.waitFor();
    await rest(page, ".sheet");
    const turn = sheet.locator('[role="switch"]');
    const shown = async () => [await turn.getAttribute("aria-checked"), await text(sheet.locator(".simple-switch .row-title"))(), await text(sheet.locator(".simple-way.lit small"))(), await sheet.locator(".simple-how").allInnerTexts()];
    const HOW = "If you owe one member and they owe another, you pay the second one directly. Everyone pays and gets the same in total, in fewer transfers.";
    const WAITS = "Nothing to simplify yet. Not in the group yet: Mila and Boris.";
    same(await shown(), ["true", "On", "1 transfer", [HOW, WAITS]], "on, the shorter way lit, what it does, and whom it waits for");
    same(await sheet.locator(".simple-way").evaluateAll((ways) => ways.map((way) => way.querySelectorAll(".avatar").length)), [3, 2], "the same debt through a third cat, and straight to whoever is owed");
    const tall = async () => Math.round((await sheet.boundingBox()).height);
    const height = await tall();
    await sheet.locator(".simple-switch .row-title").click();
    await becomes(shown, ["false", "Off", "2 transfers", [HOW, WAITS]], "a tap on its row turns it off, and the longer way is the one that holds");
    await rest(page, ".sheet");
    same([await tall(), await text(place.locator(".group-simple"))()], [height, "Simplify debts: off"], "nothing in the sheet has moved under the finger, and the line under the members says it");
    await turn.click();
    await becomes(shown, ["true", "On", "1 transfer", [HOW, WAITS]], "and on again");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    same(await page.locator(".note-card").count(), 0, "nobody else sees the group, so nobody is told");

    // Boris comes by the invitation, and on this stage Mila with him. Three see the group now, and it has one plan for all of them: Mila pays Boris what she owed Alex as well.
    await place.locator(".send-card").getByRole("button", { name: "Invite" }).click();
    await page.locator(".stage-chat").getByRole("button", { name: "Boris" }).click();
    await toasted(app, "You’re in the group");
    await becomes(stands(place), ["You get back €158", ["Mila owes you €152", "Alex owes you €6"], undefined], "Boris gets back what he did, most of it from Mila");
    await as(page, app, "Alex");
    await clearNotes(page);
    await becomes(text(app.locator(".home-page .group-tile")), "Weekend crew You owe €6", "what Alex owes in the group is what it was");
    const mine = await group(app, "Weekend crew");
    await becomes(stands(mine), ["You owe €6", ["Boris you owe €6", "Mila settled up"], ["Mila pays Boris €152"]], "all of it to Boris now, and what Mila pays Boris stands under the members");
    same([await text(mine.locator(".section", { has: page.locator(".group-plan") }).locator("h2"))(), await mine.locator(".group-plan-note").count(), await mine.locator(".group-plan button.row").count()],
      ["Who else pays whom", 0, 0], "under a heading of its own; both are on Telegram and say themselves when it is paid, so nothing there is tapped");
    // In all, Alex owes Boris 32 less, which Mila pays for him, and Mila owes Alex that much less. Outside the group Boris owed Alex something, so between
    // the two it is Boris who owes now. Her page says which group it is, and leads there.
    await page.keyboard.press("Escape");
    await mine.waitFor({ state: "detached" });
    const all = (rows) => rows.filter((row) => /^(Boris|Mila) /.test(row)).sort();
    same([all(owed), all(await everyone(app)())], [["Boris you owe €16.15 RSD 1,200", "Mila owes you €75.77"], ["Boris owes you, you owe €15.85 RSD 1,200", "Mila owes you €43.77"]],
      "what stands between them in all, before and now");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Mila" }).click();
    const note = app.locator(".simple-note");
    await note.waitFor();
    same(await text(note)(), "Includes simplified debts in “Weekend crew”", "why it isn't what the two of them shared");
    same(await note.evaluate((node) => node.parentElement.classList.contains("about") && node.previousElementSibling === null), true, "on her page, first in what is said of her");
    await note.click();
    const crew = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => (await stands(crew)())[2], ["Mila pays Boris €152"], "the note leads to the group");

    // Anyone in the group turns it off, for everyone. They owe whoever they shared with again, at once, and the bot tells the others.
    await crew.locator(".group-simple").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    same((await shown())[3], [HOW], "with three in it there is nobody to wait for");
    await turn.click();
    await becomes(stands(crew), raw, "switched off, it is as it was before anyone came");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    const told = page.locator(".note-card", { hasText: "simplified debts" });
    const notes = async () => (await told.evaluateAll((all) => all.map((card) => card.innerText.replace(/\s+/g, " ").trim()))).sort();
    const OFF = "⚙️ Alex turned off simplified debts in “Weekend crew”: everyone owes whoever they shared expenses with again. Open";
    // Mila is told the same; the stage shows what the bot writes to those who can be looked through here.
    await becomes(notes, [`Бот пишет: Boris ${OFF}`], "what the others are told");
    await told.filter({ hasText: "Бот пишет: Boris" }).getByRole("button", { name: "Open" }).click();
    const his = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => [await text(his.locator(".group-simple"))(), ...await stands(his)()], ["Simplify debts: off", "You get back €158", ["Mila owes you €120", "Alex owes you €38"], undefined], "for Boris it is off too");
    // And what Boris turns on is on for Alex.
    await clearNotes(page);
    await his.locator(".group-simple").click();
    await sheet.waitFor();
    await rest(page, ".sheet");
    await turn.click();
    await becomes(stands(his), ["You get back €158", ["Mila owes you €152", "Alex owes you €6"], undefined], "turned on by Boris, his group is simplified again");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    const ON = "⚙️ Boris turned on simplified debts in “Weekend crew”: fewer transfers, the same totals for everyone. You may now owe someone else in the group, or be owed by someone else. Open";
    await becomes(notes, [`Бот пишет: Alex ${ON}`], "and the others hear of that");
    await told.filter({ hasText: "Бот пишет: Alex" }).getByRole("button", { name: "Open" }).click();
    const back = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => [await text(back.locator(".group-simple"))(), ...await stands(back)()], ["Simplify debts: on", "You owe €6", ["Boris you owe €6", "Mila settled up"], ["Mila pays Boris €152"]], "Alex has what Boris chose");
    same(page.errors, [], "errors");
  },

  "what two friends without Telegram pay each other by the plan of a group is the user's to mark: a line over the list says so, a tap asks, and the transfer is gone at once and stays gone": async () => {
    const page = await open(`${url}?data=crowd`);
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.waitForTimeout(900);
    const place = await group(app, "Лыжи");
    same(await text(place.locator(".group-simple"))(), "Simplify debts: on", "a group with friends who have no Telegram is simplified from the start: nobody has to come");
    const plan = place.locator(".group-plan");
    await plan.evaluate((node) => node.closest(".section").scrollIntoView({ block: "start", behavior: "instant" }));
    const rows = () => plan.locator(".row:not(.all-friends)").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    same(await text(place.locator(".group-plan-note"))(), "For friends without Telegram it is you who marks a payment: tap a transfer once it is made.", "whose it is to say that one of these is paid");
    const first = await rows();
    same([first.length, first[0], await text(plan.locator(".all-friends"))()], [4, "Йо pays Александра Константинопольская CHF 236.62", "7 more"], "the largest four, each with who pays whom on lines of their own, and the rest behind a row");
    same(await plan.locator(".row:not(.all-friends)").evaluateAll((all) => all.every((row) => {
      const [title, note] = [row.querySelector(".row-title"), row.querySelector(".row-note")];
      return title.scrollWidth <= title.clientWidth && note.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1;
    })), true, "a short name is never cut by a long one next to it");
    await plan.locator(".all-friends").click();
    await becomes(async () => (await rows()).length, 11, "all of them after a tap");
    same(await plan.locator("button.row:not(.all-friends)").count(), 11, "neither side of any has Telegram here, so each can be marked");

    // A tap asks before anything is written down.
    await plan.locator(".row:not(.all-friends)").first().click();
    const ask = app.locator(".sheet", { hasText: "Mark as paid?" });
    await ask.waitFor();
    same(await text(ask)(), "Mark as paid? Йо pays Александра Константинопольская CHF 236.62. Neither of them has Telegram, so it is you who marks it. It’s paid Cancel", "what it asks, with who pays whom how much");
    await ask.getByRole("button", { name: "Cancel" }).click();
    await ask.waitFor({ state: "detached" });
    same((await rows()).length, 11, "left alone, nothing has changed");
    await plan.locator(".row:not(.all-friends)").first().click();
    await ask.getByRole("button", { name: "It’s paid" }).click();
    await toasted(app, "Marked as paid");
    await becomes(async () => { const now = await rows(); return [now.length, now.includes(first[0])]; }, [10, false], "it is gone from the plan at once");
    await becomes(async () => (await said(place)()).shared[0], "Йо paid Александра Константинопольская back", "and is the latest thing the group has shared");
    // The server hears of it and makes the plan anew: the transfer doesn't come back, and nothing is counted twice.
    await page.waitForTimeout(1500);
    same([(await rows()).length, (await rows()).some((row) => row.startsWith("Йо pays Александра"))], [10, false], "it stays gone");
    same(page.errors, [], "errors");
  },

  "in any chat the bot offers the groups of whoever calls it, by what is typed, and the app itself; the settings send the same invitation": async () => {
    const { page, app } = await alex();
    const field = page.locator(".stage-field");
    const call = async () => {
      await page.locator(".stage-bar button", { hasText: "?" }).click();
      await page.locator(".stage-help").getByRole("button", { name: "Бот в чате" }).click();
      await field.waitFor();
    };
    const offers = () => field.locator("li button").evaluateAll((all) => all.map((offer) => [offer.querySelector("b").innerText, offer.querySelector("span small").innerText, offer.querySelector("img").naturalWidth]));
    const message = page.locator(".stage-chat");

    // A second group, so that there is something to choose from.
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await app.locator(".header .group-add").click();
    await page.keyboard.type("Flat");
    await app.locator(".layer.group .footer .button").click();
    await app.locator(".layer:has(.group-scene)").last().waitFor();
    await call();
    await becomes(offers, [["Flat", "Only you so far", 192], ["Weekend crew", "3 people", 192], ["Invite to Non Bank", "To the app itself, not to a group", 192]], "the groups, the last one used first, and then the app");
    await field.locator("input").fill("week");
    await becomes(offers, [["Weekend crew", "3 people", 192]], "what is typed picks among them");
    await field.locator("li button").click();
    await becomes(async () => [await text(message.locator("figcaption"))(), await text(message.locator("figure > span"))(), await message.locator("img").evaluate((img) => img.naturalWidth)],
      ["“Weekend crew” in Non Bank: what we share, and who owes whom.", "Join the group", 1200], "the same message as from the page of the group");
    await message.getByRole("button", { name: "Закрыть" }).click();
    await message.waitFor({ state: "detached" });

    // The app itself is invited to from its settings as well, with the same message.
    const invitation = async () => [await text(message.locator("figcaption"))(), await text(message.locator("figure > span"))(), await message.locator("img").evaluate((img) => [img.naturalWidth, img.naturalHeight])];
    const APP = ["Let’s split bills in Non Bank: it remembers who owes whom, in any currency.", "Join Non Bank", [1280, 720]];
    for (let i = 0; i < 3 && await app.locator(".home-page").evaluate((page) => page.closest(".layer").inert); i += 1) await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Share Non Bank").click();
    await becomes(invitation, APP, "with a picture and a button of its own");
    await message.getByRole("button", { name: "Закрыть" }).click();
    await message.waitFor({ state: "detached" });

    // Nobody to share with and nothing shared yet: there is only the app.
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("radio", { name: "С чистого листа" }).last().click();
    await app.locator(".starts").waitFor();
    await call();
    await becomes(async () => (await offers()).map(([title]) => title), ["Invite to Non Bank"], "the app");
    await field.locator("li button").click();
    await becomes(invitation, APP, "the same invitation");
    await message.getByRole("button", { name: "Boris" }).click();
    await becomes(text(app.locator(".hero-head h1").first()), "Who owes whom?", "it opens the app");
    same(page.errors, [], "errors");
  },

  "a finger moves the row of groups along, moves the page up and down from it, and pulls the screen back only where the row begins": async () => {
    const { page, app, pull, lift } = await touched({ query: "?data=crowd" });
    await app.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    const list = app.locator(".friends-page");
    const strip = list.locator(".group-tiles");
    await rest(page, ".friends-page .group-tiles");
    const at = () => strip.evaluate((node) => Math.round(node.scrollLeft));
    const y = await strip.evaluate((node) => Math.round(node.getBoundingClientRect().top + 50));
    await pull(330, y, -240);
    await becomes(async () => await at() > 100, true, "the row goes along with the finger");
    await page.waitForTimeout(900);
    const along = await at();
    await pull(60, y, 150, 0, { hold: true });
    const back = await at();
    same([back < along, (await pile(page)).at(-1).screen], [true, 0], `the other way it comes back (${along} to ${back}), and the screen isn't pulled with it`);
    await lift();
    await page.waitForTimeout(900);
    // Up and down it is the page that moves, wherever the finger is.
    await pull(195, y, 0, -160);
    await becomes(() => list.evaluate((node) => node.scrollTop > 60), true, "up and down the page goes on under it");
    await page.waitForTimeout(900);
    await list.evaluate((node) => { node.scrollTop = 0; });
    await strip.evaluate((node) => { node.scrollLeft = 0; });
    await page.waitForTimeout(700);
    await pull(60, y, 240);
    await list.waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "a friend is put into a group from their own page, and a group is one tap where a split asks who is in it": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Dan" }).click();
    const chips = () => app.locator(".friend-chips").last().locator(".chip").allInnerTexts();
    await becomes(chips, ["Group", "Note"], "in no group yet");
    await app.locator(".friend-chips").last().locator(".chip", { hasText: "Group" }).click();
    const sheet = app.locator(".sheet", { hasText: "Groups with Dan" });
    const row = sheet.locator(".group-pick .row", { hasText: "Weekend crew" });
    await becomes(() => row.getAttribute("aria-checked"), "false", "the groups there are, none of them his");
    await row.click();
    await becomes(() => row.getAttribute("aria-checked"), "true", "a tap puts him in");
    await becomes(chips, ["Weekend crew", "Group", "Note"], "and his page says so under the sheet already");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".sheet").count(), 0, "the sheet is closed");
    // The chip of a group leads to the page of that group.
    await app.locator(".friend-chips").last().locator(".chip.in-group").click();
    const place = app.locator(".layer:has(.group-scene)").last();
    await becomes(async () => [await place.locator(".header").innerText(), (await said(place)()).people], ["Weekend crew", ["Boris you owe €38", "Mila owes you €32", "Dan settled up"]], "the group, with him in it");
    await page.keyboard.press("Escape");
    await place.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await app.locator(".hero.friend").waitFor({ state: "detached" });

    // Where a split asks who is in it, the group is all of its people at once.
    await split(app);
    await way(app, "Split evenly");
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "who is in it");
    await step(app).locator(".recent-group.named", { hasText: "Weekend crew" }).click();
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts(), ["You", "Mila", "Boris", "Dan"], "the user and everyone of the group are ticked");
    same(await step(app).locator(".recent-group.on").allInnerTexts(), ["Weekend crew"], "and the group is the one marked");
    same(page.errors, [], "errors");
  },

  "a note that is saved goes with its sheet, the one it was written on, and the page under it makes room little by little": async () => {
    const { page, app } = await alex({ keys: 300 });
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Vera" }).click();
    await arrived(app, "[data-pull]:has(.hero.friend)");
    /** What stands on the page at every frame from `act` on until the sheet is gone and nothing moves. The sheet that is there now is marked: another one in its place is seen. */
    const watched = async (act) => {
      await still(app.locator(".sheet"));
      await page.evaluate(() => {
        document.querySelector(".sheet").marked = true;
        window.seen = [];
        const look = () => {
          const sheets = [...document.querySelectorAll(".sheet")];
          window.seen.push({
            sheets: sheets.length, same: sheets.every((sheet) => sheet.marked), under: document.querySelector(".hero.friend").closest(".layer").querySelector(".about").getBoundingClientRect().bottom,
            ...(sheets[0] && { top: sheets[0].getBoundingClientRect().top, tall: sheets[0].offsetHeight, seen: Number(getComputedStyle(sheets[0]).opacity) }),
          });
          window.looking = requestAnimationFrame(look);
        };
        look();
      });
      await act();
      await app.locator(".sheet").waitFor({ state: "detached" });
      await rest(page, ".about");
      const frames = await page.evaluate(() => { cancelAnimationFrame(window.looking); return window.seen; });
      const sheet = frames.filter(({ sheets }) => sheets > 0);
      const [from, to] = [frames[0].under, frames.at(-1).under];
      return {
        // Nothing of the sheet is made anew on its way out: it is as tall as it was, sinks and fades, and never comes back.
        one: sheet.every(({ sheets, same }) => sheets === 1 && same),
        tall: Math.max(...sheet.map(({ tall }) => tall)) - Math.min(...sheet.map(({ tall }) => tall)),
        sinks: sheet.every(({ top, seen }, i) => i === 0 || (top >= sheet[i - 1].top - 0.5 && seen <= sheet[i - 1].seen + 0.01)),
        faded: sheet.at(-1).seen < 0.5,
        by: Math.round(to - from),
        // What stands under the note was seen on its way, neither where it began nor where it stopped.
        glided: Math.abs(to - from) < 1 || frames.some(({ under }) => Math.abs(under - from) > 2 && Math.abs(under - to) > 2),
      };
    };
    const save = () => app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    const leaves = { one: true, tall: 0, sinks: true, faded: true, glided: true };
    const note = app.locator("#friend-note");
    await app.locator(".about-add").click();
    await note.fill("Cash only.");
    const { by: came, ...first } = await watched(save);
    same([first, came > 90], [leaves, true], "written: its sheet goes, and its paper comes");
    // What is there is changed: the paper is as much taller as there are lines.
    await app.locator(".about").getByRole("button", { name: "Edit" }).click();
    await note.fill("Cash only.\nOr by card.\nNever on Mondays.");
    const { by: grew, ...again } = await watched(save);
    same([again, grew], [leaves, 46], "changed: two lines more");
    // Taken away, it goes the way it came.
    await app.locator(".about").getByRole("button", { name: "Edit" }).click();
    const { by: went, ...last } = await watched(() => app.locator(".sheet").getByRole("button", { name: "Remove", exact: true }).click());
    same([last, went], [leaves, -(came + grew)], "taken away: the page is as it was");
    // Another name for a friend is written on a sheet like it.
    await app.getByRole("button", { name: "Rename" }).click();
    await app.locator("#friend-name").fill("Veronica");
    const { by: moved, ...named } = await watched(save);
    same([named, moved, await text(app.locator(".hero.friend h1"))()], [leaves, 0, "Veronica"], "and so is a new name");
    same(page.errors, [], "errors");
  },

  "in the browser of a phone a sheet stands clear of the keyboard, on a page inside another one too, which is told nothing of it": async () => {
    const phone = {
      locale: "en-US", timezoneId: "UTC", hasTouch: true, viewport: { width: 393, height: 760 }, screen: { width: 393, height: 852 },
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    };
    for (const where of ["inside another page", "on its own"]) {
      const told = where === "on its own";
      const page = await open(told ? url : `${url}inside`, { where: phone });
      const app = (told ? page : page.frameLocator("iframe")).locator(".app");
      await app.locator(".home-page .row").first().waitFor();
      await page.waitForTimeout(900);
      await app.locator(".home-page .list").first().locator(".row", { hasText: "Vera" }).click();
      await arrived(app, "[data-pull]:has(.hero.friend)");
      await app.locator(".about-add").click();
      /** How far the sheet stands over the bottom of the page, and the field in it. */
      const stands = () => app.locator(".sheet").evaluate((sheet) => Math.round(innerHeight - sheet.getBoundingClientRect().bottom));
      await becomes(async () => (await stands()) > 280, true, `${where}: the sheet makes room for the keyboard before it is there`);
      // Two seconds is how long a keyboard is waited for. The browser of these checks never brings one: a page of its own sees that, one inside another can't.
      await page.waitForTimeout(2300);
      if (told) await becomes(stands, 0, `${where}: no keyboard came, and it is down again`);
      else same((await stands()) > 280, true, `${where}: it stays there while the note is written`);
      await app.locator("#friend-note").fill("Cash only.");
      await app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
      await app.locator(".sheet").waitFor({ state: "detached" });
      await becomes(async () => /Cash only\./.test(await text(app.locator(".about"))()), true, `${where}: and is kept`);
      same(page.errors, [], `${where}: errors`);
    }
  },

  "a part of what a friend wrote about where to pay can be selected with a finger: the page isn't pulled away from under it": async () => {
    const { page, app, pull, lift } = await touched();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    await arrived(app, "[data-pull]:has(.hero.friend)");
    await app.locator(".about-add").click();
    await app.locator("#friend-note").fill("Card 0000 0000, in the name of Boris");
    await app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    await becomes(() => app.locator(".sheet").count(), 0, "the note is written");
    const chosen = () => page.evaluate(() => String(getSelection()));
    const aside = () => app.locator("[data-pull]:has(.hero.friend)").evaluate((screen) => Math.round(screen.getBoundingClientRect().left - screen.closest(".app").getBoundingClientRect().left));
    for (const [what, where, word] of [["where to pay", ".about-card:not(.mine) .about-text", "IBAN"], ["the note", ".about-card.mine .about-text", "Card"]]) {
      const words = app.locator(where);
      same(await words.evaluate((element) => [element.tagName, getComputedStyle(element).userSelect]), ["P", "text"], `${what} is plain text that can be selected`);
      const at = await words.evaluate((element, word) => {
        const range = document.createRange();
        range.setStart(element.firstChild, element.firstChild.data.indexOf(word));
        range.setEnd(element.firstChild, element.firstChild.data.indexOf(word) + word.length);
        const box = range.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }, word);
      // A phone selects the word under a finger that is held on it. The browser of these checks doesn't, so it is done here in its place, with the finger down.
      await pull(at.x, at.y, 140, 0, { hold: true, resting: () => words.evaluate((element, word) => {
        const text = element.firstChild;
        getSelection().setBaseAndExtent(text, text.data.indexOf(word), text, text.data.indexOf(word) + word.length);
      }, word) });
      same([await aside(), await chosen()], [0, word], `${what}: the finger went on to the right, and the page stayed where it was`);
      await lift();
      same([await app.locator(".hero.friend").count(), await chosen()], [1, word], `${what}: the word is still selected`);
      await page.evaluate(() => getSelection().removeAllRanges());
    }
    // With nothing selected the same finger pulls the page: it is a way back from anywhere on it.
    const words = await app.locator(".about-card:not(.mine) .about-text").boundingBox();
    await pull(words.x + 60, words.y + 12, 240);
    await app.locator(".hero.friend").waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "every friend is on the page from the first frame it is seen in": async () => {
    const page = await open(url, { before: (page) => page.addInitScript(() => {
      // Frame by frame from the first row on: how much of the least visible one is seen.
      window.rows = [];
      const look = () => {
        const rows = [...document.querySelectorAll(".home-page .list .row")];
        if (rows.length > 0) window.rows.push(Math.min(...rows.map((row) => {
          let seen = 1;
          for (let element = row; element; element = element.parentElement) seen *= Number(getComputedStyle(element).opacity);
          return seen;
        })));
        if (window.rows.length < 10) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }) });
    // The first frame tells it: a row that comes in by and by isn't seen in it at all. A slow machine draws few of them.
    await becomes(() => page.evaluate(() => window.rows.length > 1), true, "a frame or two");
    await page.waitForTimeout(500);
    same([...new Set(await page.evaluate(() => window.rows))], [1], "no row was seen fading in, or as an empty place");
    same(page.errors, [], "errors");
  },

  "the last key of a new expense leads to a receipt while nothing is typed, and saves or counts from then on": async () => {
    const { page, app } = await alex();
    await add(app);
    const key = app.locator(".compose .keypad-done");
    const says = () => key.getAttribute("aria-label");
    const press = (name) => app.locator(".compose .keypad").getByRole("button", { name, exact: true }).click();
    await becomes(says, "Scan a receipt", "nothing is typed: there is nothing to save yet");
    // It doesn't look like the key that saves: it is drawn in outline, and the line of its scanner goes up and down. As it becomes another key, it turns over.
    const look = () => key.evaluate((key) => ({
      outline: getComputedStyle(key.querySelector(".key-face"), "::before").content !== "none",
      moving: key.querySelector(".key-face").getAnimations({ subtree: true }).some((one) => one.animationName === "scan-beam"),
      turned: key.classList.contains("turned"),
    }));
    same(await look(), { outline: true, moving: true, turned: false }, "in outline, with its line on the move");
    same(await key.isDisabled(), false, "and the key can be pressed");
    // The return key of a keyboard is not that key: it saves, and there is nothing to save.
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    same(await app.locator(".scan-sheet").count(), 0, "the return key doesn't open the scanner");
    await press("1");
    await becomes(says, "Save", "a digit makes it the key that saves");
    same(await look(), { outline: false, moving: false, turned: true }, "which is filled, and has turned over");
    await press("Plus");
    await press("2");
    await becomes(says, "Equals", "in a sum it is the one that counts");
    await key.click();
    await becomes(says, "Save", "counted, it saves again");
    await app.locator(".compose .erase").click();
    await becomes(says, "Scan a receipt", "and with everything erased it leads to a receipt again");
    // Money that comes in has no receipt.
    await turn(app, "Income");
    await becomes(says, "Save", "for income there is nothing to scan");
    await turn(app, "Split evenly");
    await key.click();
    await becomes(text(app.locator(".sheet:has(.scan-sheet) h2")), "Scan a receipt", "a tap on it opens the scanner");
    same(page.errors, [], "errors");
  },

  "a finger held on the dots under the scenes turns them one after another as it goes along": async () => {
    const { page, app, pull, lift } = await touched();
    await add(app);
    await arrived(app, ".compose");
    await rest(page, ".compose .scenes-dots");
    const lit = async () => {
      const box = await app.locator(".scenes-dots .on").boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    // The ways that take the middle, in the order they do.
    const went = async (act) => {
      await page.evaluate(() => {
        const name = document.querySelector(".compose .way-name");
        window.ways = [name.textContent];
        window.watching?.disconnect();
        window.watching = new MutationObserver(() => { if (window.ways.at(-1) !== name.textContent) window.ways.push(name.textContent); });
        window.watching.observe(name, { characterData: true, childList: true, subtree: true });
      });
      await act();
      return page.evaluate(() => window.ways);
    };
    same(await went(async () => pull(...await lit(), 24 * 3, 0, { steps: 18, hold: true })), ["Your own expense", "Split evenly", "Split by items in receipt", "Split unevenly"], "to the right, one way after another");
    same(await app.locator(".scenes-dots").getAttribute("data-held"), "", "the dots have grown under the finger");
    await lift();
    await becomes(() => app.locator(".scenes-dots").getAttribute("data-held"), null, "and are small again without it");
    same([await middle(app)(), await app.locator(".compose").count()], ["Split unevenly", 1], "letting go changes nothing");
    // Far past the end of the row the last one stays, and the way back begins where the finger turns around.
    same(await went(async () => pull(...await lit(), 150, 0, { hold: true })), ["Split unevenly", "Pay for someone"], "the last one");
    await lift();
    same(await went(async () => pull(...await lit(), -24 * 5, 0, { steps: 30 })), ["Pay for someone", "Split unevenly", "Split by items in receipt", "Split evenly", "Your own expense", "Income"], "and all the way back");
    // Neither the screen nor the row of scenes went anywhere else.
    await rest(page, ".compose .scenes-track");
    same([await app.locator(".compose").evaluate((screen) => Math.round(screen.getBoundingClientRect().left)), await app.locator(".compose .scenes-track").evaluate((track) => new DOMMatrix(getComputedStyle(track).transform).m41)], [0, 0].map((zero) => zero + 0), "the screen stands still, and the scene of the first way is in the middle");
    // A tap on a dot is a tap, as before.
    await app.locator(".scenes-dots").getByRole("tab", { name: "Split evenly" }).tap();
    await becomes(middle(app), "Split evenly", "a tap on a dot brings its way");
    same(page.errors, [], "errors");
  },

  "a note about a friend is the user's own: it is written on the friend's page, and what is known about where to pay is one tap from the clipboard where a debt is settled": async () => {
    const { page, app } = await alex();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const friend = (name) => app.locator(".home-page .list").first().locator(".row", { hasText: name }).click();
    const back = async () => {
      await page.keyboard.press("Escape");
      await app.locator(".layer.friend, .hero.friend").first().waitFor({ state: "detached" });
    };
    // Vera isn't in the app: she has written nothing, and Alex keeps a note of his own.
    await friend("Vera");
    const about = app.locator(".about").last();
    await becomes(text(about), "Group Note", "two chips while there is neither a group nor a note");
    await about.locator(".about-add").click();
    await app.locator("#friend-note").waitFor();
    same([await app.locator(".sheet h2").innerText(), await page.evaluate(() => document.activeElement?.id)], ["Note about Vera", "friend-note"], "a sheet that is typed into at once");
    await page.keyboard.type("Cash only.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Card 0000 0000 0000 0000");
    await app.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    await becomes(text(about), "Group Your note Cash only. Card 0000 0000 0000 0000 Only you see it", "the note on her page, in place of its chip");
    await about.getByRole("button", { name: "Copy" }).click();
    await becomes(clipboard, "Cash only.\nCard 0000 0000 0000 0000", "a key next to it copies all of it");
    await page.evaluate(() => navigator.clipboard.writeText("nothing yet"));
    // Where the debt to her is settled it is a row, and a tap copies all of it. The money goes out of sight of the app: what is left to do here is said from then on.
    const left = async () => [await text(app.locator(".settle-note"))(), await text(app.locator(".coin-hint"))()];
    const [NOTHING, SENT] = ["It counts at once. The other side gets a message and can cancel it.", ["Sent it? Slide the coin to count it: the transfer can’t be seen from here.", "Slide once it’s sent"]];
    await app.locator(".settle-key").click();
    const where = app.locator(".sheet .settle-where");
    await becomes(text(where), "Your note Cash only. · Card 0000 0000 0000 0000", "the note where the debt is paid");
    same(await left(), [NOTHING, "Slide to pay Vera"], "the sheet as it opens");
    await where.click();
    await becomes(clipboard, "Cash only.\nCard 0000 0000 0000 0000", "on the clipboard, line by line");
    await toasted(app, "Copied the note");
    await becomes(left, SENT, "and what is left to do once the money is sent");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".sheet").count(), 0, "the sheet is closed");
    // Taken away by the button for that.
    await about.getByRole("button", { name: "Edit" }).click();
    same(await app.locator("#friend-note").inputValue(), "Cash only.\nCard 0000 0000 0000 0000", "what was written, to be changed");
    await app.locator(".sheet").getByRole("button", { name: "Remove", exact: true }).click();
    await becomes(text(about), "Group Note", "no note again");
    await page.keyboard.press("Escape");
    await app.locator(".hero.friend").waitFor({ state: "detached" });

    // Boris has said where to pay him: his own words come first, on his page and where the debt is settled.
    await friend("Boris");
    const card = app.locator(".about").last().locator(".about-card").first();
    await becomes(async () => (await text(card)()).replace(/ 0000 00 .+ · confirmed by /, " 0000 00 (a day) · confirmed by "),
      "Where to pay Boris Copy Revolut @boris.demo IBAN DE00 0000 0000 0000 0000 00 (a day) · confirmed by Boris", "what Boris wrote, and when he last said it is right");
    await card.getByRole("button", { name: "Copy" }).click();
    await becomes(clipboard, "Revolut @boris.demo\nIBAN DE00 0000 0000 0000 0000 00", "copied from his page");
    await app.locator(".settle-key").click();
    await becomes(text(where), "Where to pay Boris Revolut @boris.demo · IBAN DE00 0000 0000 0000 0000 00", "and where the debt is paid");
    await page.evaluate(() => navigator.clipboard.writeText("nothing yet"));
    await where.click();
    await becomes(clipboard, "Revolut @boris.demo\nIBAN DE00 0000 0000 0000 0000 00", "copied from there as well");
    await becomes(left, SENT, "what is left to do, as after paying with Telegram's wallet");
    // It is this debt that is being paid. The one in dinars is another.
    await app.locator(".sheet .chip", { hasText: "RSD" }).click();
    await becomes(left, [NOTHING, "Slide to pay Boris"], "nothing was sent for the dinars");
    await app.locator(".sheet .chip", { hasText: "€" }).click();
    await becomes(left, SENT, "and the euros are still to be counted");
    same(await app.locator(".sheet .settle-wallet").count(), 2, "next to the way to pay with Telegram's wallet");
    same(page.errors, [], "errors");
  },

  "a friend who is the only one left in a split opens the link and is in it, with nothing asked": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    // Who can't see it yet is said over the button that sends it; a split everyone can see has the plain one.
    await becomes(text(app.locator(".send-note > span")), "Dan can’t see this yet", "who it waits for");
    same(await app.locator(".send-note .link").textContent(), "No Telegram?", "and the way for a friend without Telegram");
    await app.getByRole("button", { name: "Send in Telegram" }).click();
    // It comes to the chat with its picture, drawn by the server, and a button that opens it.
    const message = page.locator(".stage-chat");
    await becomes(() => message.locator("img").evaluate(async (img) => { await img.decode(); return [img.naturalWidth, img.naturalHeight]; }), [1200, 630], "the picture of the split");
    same([await text(message.locator("figcaption"))(), await text(message.locator("figure > span"))()], ["“Trattoria Gatto” is split in Non Bank. Open it to see your share.", "Open"], "a line about it, and the button");
    await message.getByRole("button", { name: "Закрыть" }).click();
    await message.waitFor({ state: "detached" });
    // Dan has a page of his own, and what is sent from there is for him alone: all that stands between the two.
    await page.keyboard.press("Escape");
    await app.locator(".layer.split").waitFor({ state: "detached" });
    await app.locator(".home-page .row", { hasText: "Dan" }).first().click();
    await app.locator(".send-card").getByRole("button").first().click();
    await becomes(text(message.locator("figcaption")), "Everything we’ve split in Non Bank, and how we stand.", "the message with all of it");
    const one = await message.locator("img").getAttribute("src");
    await message.getByRole("button", { name: "Закрыть" }).click();
    await page.keyboard.press("Escape");
    await app.locator(".layer .send-card").waitFor({ state: "detached" });
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Send in Telegram" }).click();
    same(await message.locator("img").getAttribute("src") === one, false, "each with a picture of its own");
    await page.locator(".note-card").getByRole("button", { name: "Dan" }).click();
    // Mila and Boris are known by their Telegram, so whoever opens it can only be Dan: he is told so, and not asked.
    await becomes(async () => [await text(app.locator(".invite-page h2"))(), await app.locator(".invite-cat").count()], ["Here you’re Dan", 0], "who he is here, without a question");
    same(await text(app.locator(".invite-page > p"))(), "Your share is €12.51", "and what it comes to for him");
    await becomes(text(app.locator(".podium-place").last()), "€12.51 You", "the split opens by itself, with his share");
    const told = app.locator(".toast");
    await becomes(async () => (await text(told)()).replace(/\s+/g, " "), "Here you’re Dan That’s not me", "with a way out for a moment, should it have reached somebody else");

    // Somebody else had it: the split leaves the app, the name is free again, and the link asks from now on.
    await told.getByRole("button", { name: "That’s not me" }).click();
    await becomes(text(told), "Then this split isn’t yours", "it is taken back");
    await becomes(() => app.locator(".feed .row").count(), 0, "and nothing of it is left");
    same(page.errors, [], "errors");
  },

  "where two names are still free the link asks which of them it is": async () => {
    const { page, app } = await alex();
    // Two friends without Telegram in one split.
    await add(app);
    await page.keyboard.type("30");
    await turn(app, "Split evenly");
    await who(app).click();
    for (const name of ["Dan", "Vera"]) await person(app, name);
    await next(app);
    await person(app, "You");
    await title(app, "Museum");
    await save(app);
    await app.locator(".layer.split").getByRole("button", { name: "Send in Telegram" }).click();
    await page.locator(".note-card").getByRole("button", { name: "Dan" }).click();
    await becomes(async () => [await text(app.locator(".invite-page h2"))(), await app.locator(".invite-cat b").allInnerTexts()], ["Which one are you?", ["Dan", "Vera"]], "two could have opened it, so it is asked");
    await app.locator(".invite-cat", { hasText: "Dan" }).click();
    await app.getByRole("button", { name: "I’m Dan" }).click();
    await app.locator(".podium-place", { hasText: "You" }).waitFor();
    same(await app.locator(".toast").count(), 0, "whoever has said it themselves is not asked whether it is so");
    same(page.errors, [], "errors");
  },

  "what is paid for with the phone is in the list by itself, filed and marked, and one tap leads to who it is shared with": async () => {
    const { page, app } = await alex();
    await unnoticed(page);
    const [shop] = SHOPS;
    const rows = app.locator(".feed .row", { hasText: shop });
    await paid(page, app, shop);
    same(await text(app.locator(".toast"))(), `${shop}, RSD 385 Split it`, "what came, and what can be done with it");
    // The shop is one that neither the user's past nor the app's own words know: a model on the server does.
    await becomes(async () => [await rows.count(), await text(rows)(), await rows.locator(".tile-mark").getAttribute("aria-label")], [1, `🍽️ ${shop} RSD 385`, "Paid with Apple Pay"], "in the list once, as food, with the mark of the phone");
    await rows.click();
    await becomes(text(app.locator(".layer.expense .expense-repeats")), "Paid with Apple Pay", "its card says how it came");
    await page.keyboard.press("Escape");
    await app.locator(".layer.expense").waitFor({ state: "detached" });
    // One more, and this time the way that is offered is taken.
    await page.locator(".stage-bar > button").click();
    await page.locator(".stage-help").getByRole("button", { name: "Оплатить телефоном" }).click();
    await app.locator(".toast", { hasText: SHOPS[1] }).getByRole("button", { name: "Split it" }).click();
    await becomes(async () => [(await text(app.locator(".compose-sum"))()).replace(/\s+/g, ""), await middle(app)(), await text(app.locator(".way-line"))()], ["€18.90", "Split evenly", "Choose who is in it"], "its sum is there, and who is in it is the next tap");
    await who(app).click();
    await person(app, "Mila");
    await next(app);
    await person(app, "You");
    await save(app);
    await becomes(debtsOf(app), ["Mila You €9.45"], "half of it is hers");
    await page.keyboard.press("Escape");
    await app.locator(".layer.split").waitFor({ state: "detached" });
    const flowers = app.locator(".feed .row", { hasText: SHOPS[1] });
    await becomes(async () => [await flowers.count(), await flowers.locator(".tile-mark").count()], [1, 0], "one row, and it is the split: the expense it was made of has gone");
    same(page.errors, [], "errors");
  },

  "the bot writes of a payment with the phone: one button of its message leads to the expense, the other to who it is shared with": async () => {
    const { page, app } = await alex();
    await paid(page, app, SHOPS[0]);
    const note = page.locator(".note-card", { hasText: SHOPS[0] });
    same(await text(note)(), `Бот пишет вам 💳 ${SHOPS[0]}, RSD 385.00 It’s with your expenses now. View Split with friends`, "what it says");
    await note.getByRole("button", { name: "View" }).click();
    const card = app.locator(".layer.expense");
    await becomes(async () => [await text(card.locator(".split-head h1"))(), await text(card.locator(".expense-repeats"))()], [SHOPS[0], "Paid with Apple Pay"], "the app opens on its card");
    await arrived(app, ".layer.expense");
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    // The next one is still on its way to the app when its message is answered.
    await page.locator(".stage-bar > button").click();
    await page.locator(".stage-help").getByRole("button", { name: "Оплатить телефоном" }).click();
    await page.locator(".note-card", { hasText: SHOPS[1] }).getByRole("button", { name: "Split with friends" }).click();
    await becomes(async () => [await app.locator(".compose").count(), await middle(app)()], [1, "Split evenly"], "and on the other one to be split");
    await arrived(app, ".compose");
    await page.keyboard.press("Escape");
    await app.locator(".compose").waitFor({ state: "detached" });
    same(await app.locator(".feed .row", { hasText: SHOPS[1] }).count(), 1, "it is in the list as well");
    same(page.errors, [], "errors");
  },

  "a payment the phone gives no sum for asks in the list how much it was": async () => {
    const { page, app } = await alex();
    await unnoticed(page);
    const [shop, rows] = [SHOPS[3], app.locator(".feed .row", { hasText: SHOPS[3] })];
    await paid(page, app, shop);
    same(await text(app.locator(".toast").last())(), `${shop} How much?`, "what came, without a sum");
    await becomes(async () => [await rows.count(), await text(rows)()], [1, `🚗 ${shop} How much?`], "in the list, asking");
    await rows.click();
    await app.locator(".compose .keypad").waitFor();
    await page.keyboard.type("3.4");
    await save(app);
    await becomes(async () => [await rows.count(), await text(rows)(), await rows.locator(".tile-mark").count()], [1, `🚗 ${shop} €3.40`, 1], "the sum is in it, and it is still the one the phone told of");
    same(page.errors, [], "errors");
  },

  "a purchase that came from the phone and was added by hand too is asked about, once, and taking it for one can be undone": async () => {
    const { page, app } = await alex();
    await unnoticed(page);
    const own = app.locator(".feed .swipe .row", { hasText: SHOPS[2] });
    const marks = async () => (await own.evaluateAll((rows) => rows.map((row) => row.querySelector(".tile-mark")?.getAttribute("aria-label") ?? "by hand"))).sort();
    await paid(page, app, SHOPS[2]);
    await add(app);
    await scan(app);
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    // Nothing is asked over what is being written.
    await page.waitForTimeout(2000);
    same(await app.locator(".sheet").count(), 0, "not while it is on the screen");
    await app.locator(".compose-bottom .button").click();
    const sheet = app.locator(".sheet", { hasText: "The same purchase?" });
    await sheet.waitFor();
    const halves = (await sheet.locator(".row").allInnerTexts()).map((row) => row.replace(/\s+/g, " ").replace(/\d+:\d+ [AP]M/, "now"));
    same(halves, [`🍽️ ${SHOPS[2]} Today, now €84.15`, `🍽️ ${SHOPS[2]} Today, now €84.15`], "the two of them, with when it was");
    same(await marks(), ["Paid with Apple Pay", "by hand"], "both are in the list meanwhile");
    await sheet.getByRole("button", { name: "Yes, it’s one" }).click();
    await becomes(marks, ["by hand"], "what was added by hand says more, and stays");
    await toasted(app, "Expense deleted");
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await becomes(marks, ["Paid with Apple Pay", "by hand"], "both again");
    await page.waitForTimeout(2500);
    same(await app.locator(".sheet").count(), 0, "and that is not asked twice");
    same(page.errors, [], "errors");
  },

  "purchases that add themselves are set up from the settings: with the shortcut that is given along, or by hand for each iOS, and a word as soon as the phone gets through": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    const steps = () => app.locator(".pay-steps > li > b").allInnerTexts();
    const heard = () => app.locator(".pay-heard b").innerText();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Apple Pay").click();
    const head = text(app.locator(".pay-page > h2"));
    await becomes(head, "Purchases add themselves", "what it is about");
    const only = text(app.locator(".pay-only"));
    const says = "Works only when you hold the iPhone to a terminal What you pay for with Apple Pay online or inside an app doesn’t come: the iPhone doesn’t tell about it.";
    same(await only(), says, "what comes and what doesn’t, before there is anything to do");
    // This browser can do what an iPhone's can since iOS 27, and there the shortcut is given along with its automation: hardly anything is left to do, and nothing to take along.
    same(await steps(), ["Add the ready shortcut", "Switch its automation on", "Let it run while locked", "Press ▶ in it once"], "on iOS 27");
    same(await heard(), "Waiting for your iPhone", "nothing has come yet");
    /** The ready shortcut is added, and run by hand over there: that opens the app by itself. */
    const run = async () => {
      await app.getByRole("button", { name: "Add to Shortcuts" }).click();
      await page.getByRole("dialog", { name: "Приложение «Команды»" }).getByRole("button", { name: "Нажать ▶" }).click();
    };
    await run();
    await becomes(heard, "Your iPhone got through!", "the app knows whose iPhone it is", 9000);
    same([await copied(), await app.locator(".sheet").count()], [undefined, 0], "nothing was taken along, and nothing is asked: they had just gone for it");
    const done = () => app.locator(".pay-steps > li[data-done] > b").allInnerTexts();
    same(await done(), ["Add the ready shortcut", "Press ▶ in it once"], "what is done for certain");
    // Whoever would rather do it by hand is shown how, from the beginning of it.
    await app.getByRole("button", { name: "Set it up manually" }).click();
    await becomes(steps, ["Copy your address", "Start a shortcut", "Add Get Contents of URL", "Open it with the arrow", "Add two text fields", "Put a variable into each", "Let it run while locked", "Press ▶ once"], "the same by hand");
    same(await app.locator(".pay-steps, .pay-given").evaluateAll((both) => both.map((one) => [one.className.split(" ").at(-1), one.getBoundingClientRect().top > 60])),
      [["pay-given", true], ["pay-steps", true]], "seen from its first step, under the way back");
    same(await done(), [], "nobody knows how far they are with that");
    await app.getByRole("button", { name: "Copy the address" }).click();
    await toasted(app, "Copied the address");
    const address = await copied();
    same(/^https:\/\/non-bank\.app\/pay\/[0-9A-Za-z]{22}$/.test(address), true, `an address of the user's own: ${address}`);
    same(await text(app.locator(".pay-action"))(), `Get contents of ${address.replace("https://", "")} Method POST Request Body JSON shop Merchant sum Amount`, "the action as it has to look");
    // The hardest of them is told tap by tap: where the payment is to be found, and what of it goes where.
    const taps = () => app.locator(".pay-taps > li").allInnerTexts();
    same(await text(app.locator(".pay-steps > li").nth(4).locator("p").first())(), "At the bottom, under the request body, tap Add new field, pick Text, and call the field shop. Add the second one the same way: sum.", "first the fields");
    same(await taps(), [
      "Tap the empty place to the right of shop.",
      "At the start of the row over the keys, tap Select Variable.",
      "The whole shortcut opens. Right under its top block, tap Transaction.",
      "Transaction is in the field now. Tap it there.",
      "Pick Merchant, and pull the list down.",
      "The same with sum, only pick Amount.",
    ], "and then what goes into them, on iOS 27");
    // The way back is there with the other iOS as well: nothing under it moves when that is looked at.
    const top = () => app.locator(".pay-steps").evaluate((list) => Math.round(list.getBoundingClientRect().top));
    const stood = await top();
    await app.getByRole("radio", { name: "iOS 17–26" }).click();
    await becomes(taps, [
      "Tap the empty place to the right of shop.",
      "In the row over the keys, tap Shortcut Input.",
      "Those words are in the field now. Tap them there.",
      "Pick Merchant, and close the list.",
      "The same with sum, only pick Amount.",
    ], "before iOS 27 it stands over the keys itself");
    same(await top(), stood, "the list begins where the other one did");
    await app.getByRole("button", { name: "Take the ready shortcut for iOS 27" }).click();
    await becomes(async () => [(await steps()).length, await app.getByRole("radio", { name: "iOS 27" }).getAttribute("aria-checked")], [4, "true"], "and back, to the iOS that it is for");
    // Up to iOS 26 an automation can't be given along.
    await app.getByRole("radio", { name: "iOS 17–26" }).click();
    await becomes(steps, ["Copy your address", "Start an automation", "Tick your cards", "Add Get Contents of URL", "Open it with the arrow", "Add two text fields", "Put a variable into each", "Press ▶ once"], "on iOS 17 to 26");
    same(await app.locator(".pay-by-hand, .pay-given").count(), 0, "there is only this way");
    // The first payment gets through while the steps are on the screen.
    await paid(page, app, SHOPS[0]);
    await becomes(head, "It’s on", "it works");
    same([await app.locator(".pay-heard").count(), await app.locator(".pay-steps").count()], [0, 0], "nothing left to do or to wait for");
    same(await only(), says, "and it still says what won’t come");
    await becomes(text(app.locator(".pay-page .row").first()), `🍽️ ${SHOPS[0]} RSD 385`, "what came is shown right here");
    // The bot can be told to keep it to itself.
    const tells = app.locator(".pay-page").getByRole("switch", { name: "Message from the bot" });
    same(await tells.getAttribute("aria-checked"), "true", "it writes of each");
    await tells.click();
    await becomes(() => tells.getAttribute("aria-checked"), "false", "not any more");
    const notes = await page.locator(".note-card").count();
    await page.locator(".stage-bar > button").click();
    await page.locator(".stage-help").getByRole("button", { name: "Оплатить телефоном" }).click();
    await toasted(app, SHOPS[1]);
    same(await page.locator(".note-card", { hasText: SHOPS[1] }).count(), 0, `the app says it, the bot doesn’t (${notes} before)`);
    // The steps once more, for another phone: the address is the same one.
    await app.getByRole("button", { name: "How to set it up" }).click();
    await becomes(heard, "Waiting for your iPhone", "it listens again");
    await app.getByRole("button", { name: "Copy the address" }).click();
    same(await copied(), address, "the same address");
    // The ready shortcut is run by hand once more. With an iPhone that brings purchases already there is nothing to wait for on the page, and it is said in passing.
    await app.getByRole("radio", { name: "iOS 27" }).click();
    await run();
    await toasted(app, "Your iPhone got through!");
    same([await head(), await app.locator(".pay-heard").count()], ["It’s on", 0], "it works, as before");
    await app.getByRole("button", { name: "Turn it off" }).click();
    await app.locator(".sheet", { hasText: "Turn off Apple Pay?" }).getByRole("button", { name: "Turn off", exact: true }).click();
    await becomes(async () => [await app.locator(".pay-page").getByRole("button", { name: "Set it up" }).count(), await app.locator(".pay-page .row").count()], [1, 0], "off: it can be set up again");
    same(await head(), "Purchases add themselves", "as it was in the beginning");
    // With a new address: the old one is dead for good, and what the phone went by as well.
    await app.getByRole("button", { name: "Set it up", exact: true }).click();
    await becomes(heard, "Waiting for your iPhone", "from the beginning");
    await run();
    await becomes(heard, "Your iPhone got through!", "connected anew", 9000);
    await app.getByRole("button", { name: "Set it up manually" }).click();
    await app.getByRole("button", { name: "Copy the address" }).click();
    same(await copied() === address, false, "another address");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await becomes(async () => (await app.locator(".feed .row .tile-mark").evaluateAll((marks) => marks.filter((mark) => mark.getAttribute("aria-label") === "Paid with Apple Pay"))).length, 2, "what came before stays");
    same(page.errors, [], "errors");
  },

  "each step for Apple Pay shows what to tap as well: a paw goes through it on a piece of an iPhone, again and again, in the one picture that has come into sight": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Apple Pay").click();
    const shows = app.locator(".show");
    await becomes(() => app.locator(".show-screen").count(), 4, "each of the steps has a picture");
    const plays = () => shows.evaluateAll((all) => all.map((one) => "plays" in one.dataset));
    const bring = (n) => shows.nth(n).evaluate((own) => own.scrollIntoView({ block: "center" }));
    same(await plays(), [false, false, false, false], "they are further down, and stand still");
    // The longest of them: a finger held on the shortcut, "Edit" in what that brings, two taps to switch the automation on, and one more at the question that comes after that.
    const second = shows.nth(1);
    const tapped = () => second.getAttribute("data-at");
    const says = async () => [await tapped(), await second.locator(".show-toggle").first().getAttribute("data-on"), await second.locator(".show-ask").evaluate((ask) => getComputedStyle(ask).visibility)];
    await bring(1);
    await becomes(plays, [false, true, false, false], "the one in sight plays by itself");
    await becomes(async () => [await tapped(), await second.locator(".show-held").evaluate((menu) => getComputedStyle(menu).visibility), await text(second.locator(".show-held"))()], ["1", "visible", "Edit"],
      "held on, the shortcut brings its menu, and the row to tap in it is the one that can be read", 9000);
    await becomes(says, ["4", "true", "visible"], "the automation is on, and the iPhone asks whether it may", 16_000);
    same(await text(second.locator(".show-ask"))(), "Allow", "of its two answers there is one to read");
    await becomes(says, ["5", "true", "hidden"], "it may");
    await becomes(says, ["0", "false", "hidden"], "and once more from the beginning");
    await becomes(tapped, "1", "on its way again", 9000);
    await second.click();
    await becomes(async () => [await tapped(), (await plays())[1]], ["0", true], "tapped itself, it begins anew");
    await becomes(tapped, "2", "and goes on", 9000);
    await bring(0);
    await becomes(plays, [true, false, false, false], "another one has come into sight, and only that one plays");
    const where = () => second.locator(".show-hand").evaluate((hand) => new DOMMatrix(getComputedStyle(hand).transform).toString());
    await still(second.locator(".show-hand"));
    const left = [await tapped(), await where()];
    same(left[0] === "0", false, `the one from before stays as it is, for as long as one can see it: ${left}`);
    await page.waitForTimeout(1500);
    same([await tapped(), await where()], left, "neither what is on it moves nor the paw");
    // Further up, it is out of sight.
    await app.locator(".pay-page").evaluate((page) => { page.closest(".scroll").scrollTop = 0; });
    await becomes(tapped, "0", "and then it shows where to begin");
    same(page.errors, [], "errors");
  },

  "whatever the paw taps in the pictures for Apple Pay is in plain sight at that moment, on every way there is, and nothing glides for whoever asked for less movement": async () => {
    // The clock of this page is run by hand, or it would take minutes to see all of them.
    const page = await open(url, { where: { locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce" }, before: (page) => page.clock.install() });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Apple Pay").click();
    /** Where the paw is down: whether what it is on is what is meant to be tapped, and not at the end of the iPhone that goes softly into the page. */
    const look = (own) => {
      const [hand, { at }] = [own.querySelector(".show-hand"), own.dataset];
      if (hand.dataset.is !== "down") return { at };
      // A finger that is held on is still down when what it is on has answered: the tap it is down for is the one before.
      const { on } = hand.dataset;
      const [ring, whole, soft] = [own.querySelector(".show-ring").getBoundingClientRect(), own.getBoundingClientRect(), parseFloat(getComputedStyle(own, "::after").height) * 0.6];
      const [x, y] = [ring.left + ring.width / 2, ring.top + ring.height / 2];
      const under = document.elementsFromPoint(x, y).find((one) => !hand.contains(one));
      // What the paw is cut off by there is a little above that end: a hair of it was left at the very edge.
      const clear = own.dataset.end === "top" ? y < whole.bottom - soft && hand.parentElement.getBoundingClientRect().bottom < whole.bottom - 1.5 : y > whole.top + soft;
      // Where the taps are written down as well, the line that is lit is the one of this tap.
      const [accent, lines] = [getComputedStyle(own).getPropertyValue("--accent"), [...own.parentElement.querySelectorAll(".pay-taps > li")]];
      const lit = lines.flatMap((line, i) => (getComputedStyle(line).getPropertyValue("--plate") === accent ? [i] : [])).join();
      return { at, on, tap: [own.querySelector(`[data-tap="${on}"]`).contains(under), clear, hand.getAnimations().length, lines.length === 0 || lit === on, on === at || hand.hasAttribute("data-held")].join() };
    };
    /** Goes through all the pictures of a way, and gives how many taps each has. */
    const through = async (way, count) => {
      await becomes(() => app.locator(".show-screen").count(), count, `the pictures of ${way}`);
      const taps = [];
      for (const show of await app.locator(".show").all()) {
        await show.evaluate((own) => own.scrollIntoView({ block: "center" }));
        await becomes(() => show.getAttribute("data-plays"), "true", `picture ${taps.length + 1} of ${way} plays`);
        const seen = new Map();
        for (let turns = 0; turns < 80; turns += 1) {
          const { at, on, tap } = await show.evaluate(look);
          if (tap) seen.set(on, tap);
          else if (at === "0" && seen.size > 0) break;
          await page.clock.runFor(250);
        }
        same([...new Set(seen.values())], ["true,true,0,true,true"], `what is tapped in picture ${taps.length + 1} of ${way} is what is meant, is seen, got there at once, is what is said just then, and is answered while the paw is down only where it is held: ${JSON.stringify([...seen])}`);
        taps.push(seen.size);
      }
      return taps;
    };
    same(await through("the ready shortcut", 4), [2, 5, 3, 3], "with the shortcut that is given along");
    await app.getByRole("button", { name: "Set it up manually" }).click();
    same(await through("iOS 27 by hand", 7), [3, 3, 3, 4, 5, 3, 2], "by hand");
    await app.getByRole("radio", { name: "iOS 17–26" }).click();
    same(await through("an earlier iOS", 7), [3, 3, 3, 3, 4, 4, 2], "and as it was before");
    same(page.errors, [], "errors");
  },

  "a row of choices has one plate, which passes beneath their words on its way from one to another, wherever it is sent from": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "AI and API").click();
    const row = app.locator(".access-page .segmented");
    await row.waitFor();
    /** Chooses one, holds the plate up on its way there, and says where it is, how many there are, and which of the words it covers. */
    const onItsWay = (name, ms) => row.evaluate(async (row, [name, ms]) => {
      const choices = [...row.querySelectorAll("[role=radio]")];
      const from = choices.findIndex((one) => one.getAttribute("aria-checked") === "true");
      choices.find((one) => one.textContent === name).click();
      await new Promise(requestAnimationFrame);
      const plate = row.querySelector(".segmented-plate");
      const [way] = plate.getAnimations();
      way.pause();
      way.currentTime = ms;
      const [is, was, next] = [plate, choices[from], choices[1 - from]].map((one) => one.getBoundingClientRect().left);
      const covered = choices.map((one) => one.lastElementChild).filter((word) => {
        const it = word.getBoundingClientRect();
        const pile = document.elementsFromPoint(it.left + it.width / 2, it.top + it.height / 2);
        return pile.includes(plate) && pile.indexOf(plate) < pile.indexOf(word);
      });
      const said = [(is - was) / (next - was) > 0.05 && (is - was) / (next - was) < 0.95, row.querySelectorAll(".segmented-plate").length, covered.length];
      way.play();
      return said;
    }, [name, ms]);
    /** Where it lies in the end: just under the one that is chosen. */
    const lies = () => row.evaluate((row) => {
      const [plate, chosen] = [row.querySelector(".segmented-plate"), row.querySelector("[aria-checked=true]")].map((one) => one.getBoundingClientRect());
      return ["left", "top", "width", "height"].map((side) => Math.round(plate[side] - chosen[side])).join();
    });
    same(await lies(), "0,0,0,0", "under the first one from the beginning");
    same(await onItsWay("API", 60), [true, 1, 0], "to the right");
    await becomes(lies, "0,0,0,0", "it is there");
    same(await onItsWay("AI", 60), [true, 1, 0], "and back");
    await becomes(lies, "0,0,0,0", "it is back");
    // Sent back before it has got there, it turns where it is.
    const turned = await row.evaluate(async (row) => {
      const [first, second] = row.querySelectorAll("[role=radio]");
      const plate = row.querySelector(".segmented-plate");
      const left = () => plate.getBoundingClientRect().left;
      second.click();
      await new Promise(requestAnimationFrame);
      const [way] = plate.getAnimations();
      way.pause();
      way.currentTime = 90;
      const before = left();
      way.play();
      first.click();
      await new Promise(requestAnimationFrame);
      return Math.abs(left() - before) < second.getBoundingClientRect().width / 3;
    });
    same(turned, true, "it doesn’t jump");
    await becomes(lies, "0,0,0,0", "and lies where it began");
    same(page.errors, [], "errors");
  },

  "the steps for Apple Pay are those of the iOS that this iPhone has, and of the newest one where nobody can tell": async () => {
    /** The page as it opens, on a phone or a computer that calls itself so, with a browser that can or can't do what iPhones can since iOS 27. */
    const chosen = async (userAgent, can) => {
      const page = await open(`${url}`, {
        where: { locale: "en-US", timezoneId: "UTC", userAgent },
        before: (page) => page.addInitScript((can) => {
          const supports = CSS.supports.bind(CSS);
          CSS.supports = (...asked) => (asked.join() === "width,stretch" ? can : supports(...asked));
        }, can),
      });
      const app = page.locator(".app");
      await app.locator(".home-page .row").first().waitFor();
      await app.getByRole("button", { name: "Settings" }).click();
      await setting(app, "Apple Pay").click();
      await app.locator(".pay-steps").waitFor();
      same(page.errors, [], "errors");
      return [await text(app.locator(".pay-page").getByRole("radio", { checked: true }))(), await app.locator(".pay-steps > li").count()];
    };
    const [iphone, mac] = ["(iPhone; CPU iPhone OS 18_7 like Mac OS X)", "(Macintosh; Intel Mac OS X 10_15_7)"].map((where) => `Mozilla/5.0 ${where} AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`);
    same(await chosen(iphone, true), ["iOS 27", 4], "an iPhone with iOS 27: hardly anything to do");
    same(await chosen(iphone, false), ["iOS 17–26", 8], "one with an earlier iOS: all of it by hand");
    // Telegram on a computer says nothing about the iPhone in the pocket, and its own age doesn't matter.
    same(await chosen(mac, false), ["iOS 27", 4], "an old Mac");
  },

  "an AI can be asked about the user's expenses: it is given a prompt with links, and what it reads there is what the app shows, until the link is deleted": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    const screen = app.locator(".access-page");
    const there = page.getByRole("dialog", { name: "Чат с ИИ" });
    const elsewhere = page.getByRole("dialog", { name: "Другое приложение" });
    const half = (name) => screen.getByRole("radio", { name, exact: true }).click();
    const opened = async () => {
      await app.getByRole("button", { name: "Settings" }).click();
      await setting(app, "AI and API").click();
      await screen.waitFor();
    };
    /** The page as it stands behind the link. */
    const seen = async () => {
      await screen.locator(".row", { hasText: "See what it shows" }).click();
      const sheet = app.locator(".sheet", { hasText: "What your link shows" });
      await sheet.locator("pre").waitFor();
      return { sheet, said: await sheet.locator("pre").innerText() };
    };
    const titles = async () => (await screen.locator(".row .row-title").allInnerTexts());
    const mine = ["See what it shows", "New link", "Delete the link"];
    await opened();
    same([await text(screen.locator("h2").first())(), await titles()], ["Ask an AI about your expenses", ["Claude", "ChatGPT and others"]], "all there is to do, at once");
    // To look around opens nothing.
    await half("API");
    /** What there is for any of the other apps, and for those that something is made for, under their names. */
    const apps = () => screen.locator(".access-half .section").evaluateAll((all) => all.map((one) => [one.querySelector("h2").innerText, ...[...one.querySelectorAll(".row-title")].map((title) => title.innerText)]));
    same([await text(screen.locator("h2").first())(), await apps()], ["Your expenses in other apps", [
      ["For any app", "Today’s total", "This month’s expenses", "Who owes whom"], ["Google Sheets", "Formula for an empty sheet"], ["CSV and JSON", "All expenses", "This month’s expenses"],
      ["Period and filters", "Period", "Filter by category", "Search"],
    ]], "and for the other apps");
    /** What a tap on each of them copies, as it stands on the page. */
    const fields = () => screen.locator(".access-field code").allInnerTexts();
    const shown = ["https://non-bank.app/api/••••••/spent/today", "https://non-bank.app/api/••••••/expenses/month", "https://non-bank.app/api/••••••/debts",
      '=IMPORTDATA("https://non-bank.app/api/••••••/expenses/all.csv",",","en_US")', "https://non-bank.app/api/••••••/expenses/all.csv", "https://non-bank.app/api/••••••/expenses/month.json"];
    same(await fields(), shown, "whole, with dots for what isn't there yet");
    same(await screen.locator(".access-half .pay-limits li").first().innerText(), "The dots are your private key. It’s copied in full.", "which are explained");
    same(/^For example, in Shortcuts on iPhone, paste the link/.test(await text(screen.locator(".access-half .pay-limits li").nth(1))()), true, "one of the apps is told of as an example");
    same(await screen.locator(".access-part > code").allInnerTexts(), ["/expenses/last-month", "/expenses/month?category=food", "/expenses/month?search=coffee"], "what can be changed in a link");
    same([await screen.locator(".access-periods code").count(), /the title, the note, a friend’s name or the group’s name/.test(await text(screen.locator(".access-part").last())())], [13, true], "every period, and where a word is looked for");
    same(await text(screen.locator(".access-closed"))(), "There’s none yet: it’s made when you copy something here. Whoever has it can read your expenses, nothing more.", "nobody can read anything");
    await half("AI");

    // The prompt: every link in it is a whole one, and short enough for those that take no long ones.
    await screen.getByRole("button", { name: "Copy the prompt" }).click();
    await toasted(app, "Copied the prompt");
    const links = (await copied()).match(/https:\S+/g);
    const [, secret] = /^https:\/\/non-bank\.app\/api\/([0-9A-Za-z]{22})\?v=\w+$/.exec(links[0]);
    same(links.map((one) => one.replace(/\?v=\w+$/, "").split(secret)[1]), ["", "/expenses/month", "/expenses/last-month", "/expenses/year", "/debts", "/mcp"], "where to look for what, and where to connect");
    same(links.every((one) => one.length < 250), true, "all of them short");
    // With that it is open, and what can be done about it is there.
    await becomes(titles, ["Claude", "ChatGPT and others", ...mine], "the access is open");
    const state = text(screen.locator(".row", { hasText: "See what it shows" }).locator(".row-note"));
    await becomes(state, "Nobody has opened it yet", "the expenses are there");
    // It is read over there, and the app says so as soon as the user is back.
    await there.getByRole("button", { name: "Открыть за ИИ" }).click();
    await toasted(app, "Your expenses have just been read");
    await becomes(async () => /^Last opened: \d+:\d+/.test(await state()), true, "and when that was");

    // What it reads: the same as the app shows.
    const before = await seen();
    const parts = ["# My expenses in Non Bank", "| Maxi |", "- Mila: 75.77 EUR", "Weekend crew"];
    same(parts.filter((part) => !before.said.includes(part)), [], "the expenses, the debts and who they are with");
    await before.sheet.getByRole("button", { name: "Copy all of it" }).click();
    await toasted(app, "Copied the whole text");
    same(await copied(), before.said, "for an AI that opens no links");
    await page.keyboard.press("Escape");
    await before.sheet.waitFor({ state: "detached" });

    // Whatever is added in the app is there by itself.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".home-page").evaluate((home) => home.closest(".layer").inert), false, "back at the list");
    await add(app);
    await title(app, "Burek");
    await page.keyboard.type("3.5");
    await save(app);
    await app.locator(".compose").waitFor({ state: "detached" });
    await opened();
    const after = await seen();
    same(/\d{4}-\d\d-\d\d \d\d:\d\d \| -3\.50 EUR \| Burek \|/.test(after.said), true, "what has just been added");
    await page.keyboard.press("Escape");
    await after.sheet.waitFor({ state: "detached" });

    // Each link by itself, for some other app.
    const one = async (name, what = "the link") => {
      await screen.locator(".row", { has: page.getByText(name, { exact: true }) }).first().click();
      await toasted(app, `Copied ${what}`);
      const link = await copied();
      await elsewhere.getByRole("button", { name: "Закрыть" }).click();
      return link;
    };
    await half("API");
    same([await fields(), (await screen.innerText()).includes(secret)], [shown, false], "the page itself never shows the secret");
    same(await one("Today’s total"), `https://non-bank.app/api/${secret}/spent/today`, "a sum for a shortcut");
    same(await one("All expenses"), `https://non-bank.app/api/${secret}/expenses/all.csv`, "a table");
    same(await one("Formula for an empty sheet", "the formula"), `=IMPORTDATA("https://non-bank.app/api/${secret}/expenses/all.csv",",","en_US")`, "the same as a spreadsheet takes it");

    // The link got around: a new one, and the old one is dead.
    await screen.getByRole("button", { name: "New link" }).click();
    await app.locator(".sheet", { hasText: "Make a new link?" }).getByRole("button", { name: "Make a new one" }).click();
    await toasted(app, "Your link is a new one now");
    const anew = await one("Who owes whom");
    same([/^https:\/\/non-bank\.app\/api\/[0-9A-Za-z]{22}\/debts$/.test(anew), anew.includes(secret)], [true, false], "another link");
    await becomes(state, "Nobody has opened it yet", "with all of it behind the new one");
    // It is read by a spreadsheet, and the app says so as well.
    await screen.locator(".row", { has: page.getByText("Formula for an empty sheet", { exact: true }) }).click();
    await elsewhere.getByRole("button", { name: "Открыть за него" }).click();
    await toasted(app, "Your expenses have just been read");

    await screen.getByRole("button", { name: "Delete the link" }).click();
    await app.locator(".sheet", { hasText: "Delete the link?" }).getByRole("button", { name: "Delete", exact: true }).click();
    await screen.locator(".access-closed").waitFor();
    same((await titles()).filter((title) => mine.includes(title)), [], "as it was in the beginning");
    // And the next one that is given away is another one.
    const last = await one("Who owes whom");
    same([/^https:\/\/non-bank\.app\/api\/[0-9A-Za-z]{22}\/debts$/.test(last), last.includes(secret), last === anew], [true, false, false], "a link of its own");
    same(page.errors, [], "errors");
  },

  "Claude is connected from its own window, which has all there is to fill in, and the app shows that it got through; so it does for others": async () => {
    const { page, app } = await alex();
    const copied = await ownClipboard(page);
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "AI and API").click();
    const screen = app.locator(".access-page");
    const row = (name) => screen.locator(".row", { has: page.getByText(name, { exact: true }) });
    same(await text(row("Claude").locator(".row-note"))(), "Then in every chat, without the prompt", "nobody yet");
    await row("Claude").click();
    const sheet = app.locator(".sheet", { hasText: "Connect Claude" });
    const waits = text(sheet.locator(".pay-heard b"));
    same([await waits(), await sheet.locator("li b").allInnerTexts()], ["Waiting for Claude", ["Open Claude", "Press Continue, then Add", "Switch Non Bank on in a chat"]], "what to do over there");
    await sheet.getByRole("button", { name: "Open Claude" }).click();
    const window = page.getByRole("dialog", { name: "Окно Claude" });
    // Just looked at and closed, it has connected nothing.
    await window.getByRole("button", { name: "Закрыть" }).click();
    same(await waits(), "Waiting for Claude", "still waited for");
    await sheet.getByRole("button", { name: "Open Claude" }).click();
    await window.getByRole("button", { name: "Подключить" }).click();
    await becomes(waits, "Claude got through!", "it is there");
    // The link by itself is for whoever fills the window in by hand.
    await sheet.getByRole("button", { name: "Copy the URL to add the connector by hand" }).click();
    await toasted(app, "Copied the URL");
    const link = await copied();
    same(/^https:\/\/non-bank\.app\/api\/[0-9A-Za-z]{22}\/mcp$/.test(link), true, "the one to connect by");
    const there = page.getByRole("dialog", { name: "Чат с ИИ" });
    await there.getByRole("button", { name: "Закрыть" }).click();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    same(/^Connected: \d/.test(await text(row("Claude").locator(".row-note"))()), true, "and since when");

    // Others take the same link, in settings of theirs that we know no way into.
    await row("ChatGPT and others").click();
    await toasted(app, "Copied the URL");
    same(await copied(), link, "the same link");
    await there.getByRole("button", { name: "Подключить" }).click();
    await becomes(async () => /^Connected: \d/.test(await text(row("ChatGPT and others").locator(".row-note"))()), true, "it is there as well");
    // It is as they left it when they come again.
    await page.keyboard.press("Escape");
    await setting(app, "AI and API").click();
    // On a busy machine the page that was left is still on its way out when the new one stands: there are two of them for a moment.
    await becomes(() => screen.count(), 1, "the page of it, and no other");
    same(/^Connected: \d/.test(await text(row("Claude").locator(".row-note"))()), true, "at once");
    same(page.errors, [], "errors");
  },

  "on a phone that hands a text over to another app by itself, both buttons say what it is they give: the prompt": async () => {
    const page = await open(url, { before: (page) => page.addInitScript(() => {
      window.handed = [];
      navigator.share = async ({ text }) => { window.handed.push(text); };
    }) });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "AI and API").click();
    const handed = () => page.evaluate(() => window.handed);
    const both = async (keys, starts, times) => {
      await keys.first().waitFor();
      same(await keys.allInnerTexts(), ["Share the prompt", "Copy the prompt"], "both by its name");
      await keys.first().click();
      await becomes(async () => (await handed()).length, times, "it is handed over");
      same((await handed()).at(-1).startsWith(starts), true, "all of it, from its first word");
    };
    await both(app.locator(".access-half > .ask-keys .button"), "Help me make sense of my expenses.", 1);
    // And where an AI makes a table of whatever there is.
    await page.keyboard.press("Escape");
    await setting(app, "Import").click();
    await app.locator(".import-ai").click();
    await both(app.getByRole("dialog", { name: "With your AI" }).locator("li").first().locator(".button"), "I’m moving", 2);
    same(page.errors, [], "errors");
  },
});

server.close();
await finish();
