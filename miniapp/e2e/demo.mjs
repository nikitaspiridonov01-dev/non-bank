// The screens on demo data: npm run demo && npm run e2e:demo

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { becomes, finish, open, run, same } from "./browser.mjs";

const html = readFileSync(new URL("../dist-demo/index.html", import.meta.url));
const server = createServer((_, response) => response.writeHead(200, { "content-type": "text/html" }).end(html)).listen(0);
const url = `http://localhost:${server.address().port}/`;

/** The app as Alex, ready to be used. */
async function alex() {
  const page = await open(url);
  const app = page.locator(".app");
  await app.locator(".home-page .row").first().waitFor();
  await page.waitForTimeout(900); // the cats have landed
  return { page, app };
}
const text = (locator) => async () => (await locator.innerText()).replace(/\s+/g, " ").trim();
const debt = (app, name) => text(app.locator(".home-page .list").first().locator(".row", { hasText: name }));
const add = async (app, what) => {
  await app.getByRole("button", { name: "Add", exact: true }).click();
  await app.locator(".create-choices button", { hasText: what }).click();
};
const drag = async (page, from, dx, dy = 0) => {
  const box = await from.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
};

await run({
  "a pulled row opens settling up, and the coin closes the debt": async () => {
    const { page, app } = await alex();
    await drag(page, app.locator(".home-page .row", { hasText: "Mila" }), -190);
    await app.locator(".coin").waitFor();
    await page.waitForTimeout(1400);
    await drag(page, app.locator(".coin"), 60);
    await page.waitForTimeout(500);
    same(await app.locator(".sheet").count(), 1, "a coin let go halfway changes nothing");
    await drag(page, app.locator(".coin"), 260);
    await becomes(debt(app, "Mila"), "Mila settled up", "Mila's row");
    await becomes(text(app.locator(".hero h1 .sr")), "≈€8.03", "the total turned over");
    await becomes(() => app.locator(".seesaw-seat").count(), 3, "Mila's cat jumped off");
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

  "a debt shows what it is in another currency, at the market rate": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Boris" }).click();
    await app.getByRole("button", { name: "Settle up" }).click();
    await app.getByRole("button", { name: "Pay in another currency" }).click();
    await app.locator("#currency-search").fill("belize");
    await becomes(text(app.locator(".currencies")), "No market rate for BZD", "a currency CC doesn't know");
    await app.locator("#currency-search").fill("GBP");
    await app.locator(".currencies .row").click();
    await becomes(text(app.locator(".other-choose")), "🇬🇧 GBP ≈ £13.51", "the debt in pounds");
    same(await text(app.locator(".other-rate"))(), "Market rate: 1 GBP = 1.1951 EUR", "the rate behind it");
    await app.locator(".chip", { hasText: "RSD" }).click();
    await becomes(text(app.locator(".other-choose")), "🇬🇧 GBP ≈ £8.52", "the other debt in pounds");
    await app.locator(".other-choose").click();
    await app.locator("#currency-search").fill("RSD");
    await app.locator(".currencies .row").click();
    await becomes(text(app.locator(".other-choose")), "Pay in another currency", "its own currency takes the choice back");
    same(await app.locator(".settle a").count(), 0, "no links to other services");
    same(page.errors, [], "errors");
  },

  "a debt in a currency without a rate keeps its direction, and the total says it is left out": async () => {
    const { page, app } = await alex();
    await add(app, "Split");
    await page.waitForTimeout(500);
    await page.keyboard.type("50");
    await app.locator(".compose-under .chip").first().click();
    await app.locator("#currency-search").fill("belize");
    await app.locator(".currencies .row").click();
    await app.locator(".strip-one", { hasText: "Mila" }).getByRole("button").first().click();
    await app.locator(".chip.small", { hasText: "You paid" }).click();
    await app.locator(".payer", { hasText: "Mila" }).click();
    await app.locator("#split-title").fill("Reef trip");
    await app.locator("#split-title").blur();
    await app.locator(".compose-bottom .button").click();
    await becomes(text(app.locator(".debt")), "You Mila BZD 25", "the split is saved");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(app.locator(".hero h1 .sr").first()), "≈€67.74", "the total");
    same(await text(app.locator(".hero-head p").last())(), "BZD not counted: no market rate", "what is not in it");
    await app.locator(".home-page .list").first().locator(".row", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".friend-head")), "Mila owes you €75.77 You owe Mila BZD 25", "both ways");
    same(page.errors, [], "errors");
  },

  "a split by amounts, with two payers, is saved and edited": async () => {
    const { page, app } = await alex();
    await add(app, "Split");
    await page.waitForTimeout(500);
    await page.keyboard.type("90");
    await app.locator("#split-title").fill("Sushi night");
    await app.locator("#split-title").blur();
    same(await app.locator(".compose-title .tile").innerText(), "🍣", "the picture is guessed");
    await app.locator(".strip-one", { hasText: "Mila" }).getByRole("button").first().click();
    await app.locator(".strip-one", { hasText: "Mila" }).locator(".strip-amount").click();
    await page.keyboard.type("50");
    await becomes(text(app.locator(".strip-one", { hasText: "You" })), "You €40", "the rest is the user's");
    await app.locator(".chip.small", { hasText: "You paid" }).click();
    await app.getByRole("button", { name: "Several people" }).click();
    await page.waitForTimeout(500);
    for (let i = 0; i < 2; i++) await page.keyboard.press("Backspace");
    await page.keyboard.type("60");
    await becomes(text(app.locator(".compose .strip").first().locator(".strip-one", { hasText: "Mila" })), "Mila €30", "Mila paid the rest");
    await app.locator(".compose-bottom .button").click();
    await becomes(text(app.locator(".debt")), "Mila You €20", "who owes whom");
    await app.getByRole("button", { name: "Edit" }).last().click();
    await app.locator("#split-title").fill("Ramen night");
    await app.locator(".compose-bottom .button").click();
    await becomes(text(app.locator(".split-head h1").last()), "Ramen night", "the new name");
    await becomes(text(app.locator(".history li").first()), "You changed it Name: Sushi night → Ramen night Today, " + (await app.locator(".history small").first().innerText()).split(", ")[1], "history");
    same(page.errors, [], "errors");
  },

  "leaving a half-typed split asks first": async () => {
    const { page, app } = await alex();
    await add(app, "Split");
    await page.waitForTimeout(500);
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "nothing typed: gone at once");
    await add(app, "Split");
    await page.waitForTimeout(500);
    await page.keyboard.type("5");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.getByRole("button", { name: "Keep editing" }).click();
    await becomes(() => app.locator(".sheet").count(), 0, "still here");
    await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Leave", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "left");
    same(page.errors, [], "errors");
  },

  "a scanned receipt is handed out by dragging, tapping and to everyone": async () => {
    const { page, app } = await alex();
    await add(app, "Scan a receipt");
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await page.waitForTimeout(600);
    await app.locator(".dock-one.add").click();
    await app.locator(".people .row", { hasText: "Boris" }).click();
    await app.getByRole("button", { name: "Done" }).click();
    await page.waitForTimeout(500);
    const grip = await app.locator(".paper-grip").first().boundingBox();
    const cat = await app.locator(".dock-one", { hasText: "Boris" }).boundingBox();
    await page.mouse.move(grip.x + 15, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(cat.x + 30, cat.y + 30, { steps: 10 });
    await page.mouse.up();
    // €9 of €9: the service charge goes with it.
    await becomes(text(app.locator(".dock-one", { hasText: "Boris" })), "Boris €16.65", "Boris has the pizza and all of the service so far");
    await app.locator(".dock-one", { hasText: "You" }).click();
    await app.locator(".paper-name", { hasText: "Diavola" }).click();
    await becomes(text(app.locator(".assign-left")), "6 lines left", "two are done");
    await app.locator(".dock-one.all").click();
    await app.locator(".dock .button").click();
    await becomes(text(app.locator(".compose-bottom .button")), "Split €84.15", "everything has an owner");
    await app.locator(".compose-bottom .button").click();
    await becomes(() => app.locator(".podium-place").count(), 2, "saved");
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
    await add(app, "Expense");
    await page.waitForTimeout(500);
    await page.keyboard.type("7.25");
    await app.locator("#expense-title").fill("Taxi home");
    await app.locator("#expense-title").blur();
    await app.locator(".expense .button").last().click();
    const row = app.locator(".expenses .row", { hasText: "Taxi home" });
    await becomes(text(row), "🚗 Taxi home €7.25", "in the list, with a guessed category");
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("taxi");
    await becomes(() => app.locator(".expenses .swipe").count(), 1, "one own expense found");
    await app.getByRole("button", { name: "Close" }).click();
    await drag(page, row, -200);
    await becomes(() => row.count(), 0, "deleted");
    await app.getByRole("button", { name: "Undo" }).click();
    await becomes(() => row.count(), 1, "back");
    await app.locator(".plan", { hasText: "Rent" }).click();
    await page.waitForTimeout(500);
    await app.locator(".sheet .icon-button").click();
    await becomes(() => app.locator(".plan").count(), 1, "the repeat is gone");
    same(page.errors, [], "errors");
  },

  "the bars of the month tell what a day cost": async () => {
    const { page, app } = await alex();
    await app.getByText("My expenses").click();
    await page.waitForTimeout(800);
    const box = await app.locator(".days-bars").boundingBox();
    const today = new Date().getDate();
    const days = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    await page.mouse.move(box.x + (box.width * (today - 0.5)) / days, box.y + 30);
    if (!/^Today €\d/.test(await text(app.locator(".days-label"))())) throw new Error(`label: ${await text(app.locator(".days-label"))()}`);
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
    await becomes(text(app.locator(".hero h1 .sr").first()), "≈₫1,891,918", "the total in dong");
    const overflow = await app.locator(".hero-head").first().evaluate((head) => {
      const [title, button] = [head.querySelector(".rolling > span:last-child"), head.querySelector("button")];
      return title.getBoundingClientRect().right - button.getBoundingClientRect().left;
    });
    if (overflow > 0) throw new Error(`the total runs ${overflow}px into the button`);
    same(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
    same(page.errors, [], "errors");
  },

  "a friend opens the link and becomes one of the cats": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Send to friends" }).click();
    await page.locator(".note-card").getByRole("button", { name: "Dan" }).click();
    await app.locator(".invite-cat").click();
    await app.getByRole("button", { name: "I’m Dan" }).click();
    await becomes(text(app.locator(".podium-place").last()), "€12.51 You", "Dan's share");
    same(page.errors, [], "errors");
  },
});

server.close();
await finish();
