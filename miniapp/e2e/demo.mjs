// The screens on demo data: npm run demo && npm run e2e:demo

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { becomes, finish, open, ownClipboard, run, same } from "./browser.mjs";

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
/** The plus between the tabs. Among the splits it asks at once how to share the expense. */
const add = (app) => app.getByRole("button", { name: "Add", exact: true }).click();
/** The step in front: while one slides away, both are on the page, and so are two runs of the steps. */
const step = (app) => app.locator(".flow").last().locator(":scope > .layer").last();
const way = (app, name) => step(app).locator(".ways-all .row", { hasText: name }).click();
const person = (app, name) => step(app).locator(".roster .row", { hasText: name }).click();
const next = (app) => step(app).locator(".step-foot .button").click();
const title = async (app, text) => {
  await app.locator(".compose-title").click();
  await app.locator("#expense-title").fill(text);
  await app.getByRole("button", { name: "Done" }).click();
};
/** The key that saves, once nothing lies over the keys. */
const save = async (app) => {
  await app.locator(".flow").waitFor({ state: "detached" });
  await app.locator(".sheet").waitFor({ state: "detached" });
  await app.locator(".compose .keypad-done, .compose-bottom .button").click();
};
const share = (app, name) => step(app).locator(".share", { hasText: name }).locator(".share-row").click();
/** A line of the settings by its title. */
const setting = (app, title) => app.locator(".settings .row", { has: app.page().getByText(title, { exact: true }) });
/** What is in the file the bot has just sent. */
const sentFile = async (page, ending) => {
  const file = page.locator(".note-card .note-file", { hasText: ending });
  await file.waitFor();
  return decodeURIComponent((await file.getAttribute("href")).split(",")[1]);
};
const drag = async (page, from, dx, dy = 0) => {
  const box = await from.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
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
    await add(app);
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "Mila paid, split evenly between 2 people", "how it is shared");
    await page.keyboard.type("50");
    await app.locator(".typed-currency").click();
    await app.locator("#currency-search").fill("belize");
    await app.locator(".currencies .row").click();
    await title(app, "Reef trip");
    await save(app);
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
    await add(app);
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".who").click();
    same(await app.locator(".flow").count(), 0, "the amount comes first");
    await page.keyboard.type("90");
    await title(app, "Sushi night");
    same(await text(app.locator(".compose-pills .chip"))(), "🍽️ Food", "the category is guessed");
    await app.locator(".who").click();
    await becomes(text(step(app).locator(".step-title")), "How to track this €90 expense?", "the first question");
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
    same(await text(app.locator(".compose-pills .chip"))(), "🍣 Food", "a split has a picture of its own");
    await save(app);
    await becomes(text(app.locator(".debt")), "Mila You €20", "who owes whom");
    // The card says what it means for the one who looks, who put in how much, and how the bill was divided.
    same(await text(app.locator(".split-stand"))(), "You lent €20", "where the user stands");
    same(await app.locator(".payer").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim())), ["You €60", "Mila €30"], "who paid how much");
    same(await text(app.locator(".split-mode"))(), "Split by amounts between 2", "how it was divided");
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await becomes(text(app.locator(".split-part")), "Mila 56% of the bill Share €50 Paid upfront €30", "Mila's part of it");
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    await app.locator(".split-part").waitFor({ state: "detached" });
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
    await add(app);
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
    // Who paid is known already: putting the shares right is all that was asked.
    await becomes(text(app.locator(".way-line")), "You paid, split by amount between 2 people", "ready");
    await page.keyboard.type("0");
    await becomes(text(app.locator(".way-line")), "Shares don’t add up to €300", "the total changed under the shares");
    await page.keyboard.press("Backspace");
    await save(app);
    await becomes(text(app.locator(".debt")), "Boris You €20", "saved");
    same(page.errors, [], "errors");
  },

  "shares as percent follow the total, and parts are a tap each": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("120");
    await title(app, "Cabin");
    await app.locator(".who").click();
    same(await text(step(app).locator(".ways-all .row", { hasText: "Split unevenly" }))(), "Split unevenly By amounts, percent or parts", "where percent and parts are");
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
    const debts = () => app.locator(".debt").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim()));
    await becomes(debts, ["Mila You €300", "Boris You €300"], "who owes what");
    // The amounts are what everyone agreed to; next to them the split keeps how they were typed.
    await becomes(text(app.locator(".split-mode")), "Split by parts between 3", "how it was divided");
    await app.locator(".podium-place", { hasText: "You" }).click();
    await becomes(text(app.locator(".split-part-head")), "You 2 parts of 4", "a share in the words it was given in");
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
    await app.locator(".podium-place", { hasText: "You" }).click();
    await becomes(text(app.locator(".split-part-head")), "You 1 part of 4", "his own share");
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

  "leaving a half-typed expense asks first": async () => {
    const { page, app } = await alex();
    await add(app);
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => app.locator(".flow").count(), 0, "the question is gone, the expense is still there");
    same(await app.locator(".compose").count(), 1, "the expense");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "nothing typed: gone at once");
    await add(app);
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("5");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.getByRole("button", { name: "Keep editing" }).click();
    await becomes(() => app.locator(".sheet").count(), 0, "still here");
    await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Leave", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "left");
    same(page.errors, [], "errors");
  },

  "a scanned receipt is handed out person by person": async () => {
    const { page, app } = await alex();
    await add(app);
    same(await text(app.locator(".ways-all .row", { hasText: "Split by items" }))(), "Split by items in receipt Scan a receipt to assign items", "no receipt yet");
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
    await step(app).locator(".pick-main", { hasText: "Margherita" }).click();
    await becomes(text(app.locator(".items-orphans")), "6 items still have no owner", "nobody has the rest");
    same(await step(app).locator(".step-foot .button").isDisabled(), true, "no way on with items left over");
    same(await step(app).locator(".pick.orphan").count(), 6, "they are marked");
    await step(app).locator(".step-tools .link").click();
    await next(app);
    // Two pizzas shared with Boris, who had a part of everything; the service follows the items.
    await becomes(text(app.locator(".review .row").first()), "You 2 items · 13% €11.28", "the user's share");
    await becomes(text(app.locator(".review .row").last()), "Boris 8 items · 87% €72.87", "Boris's share");
    await app.locator(".review .row").first().click();
    await becomes(text(app.locator(".breakdown")), "Margherita 1 of 2 €4.50 Diavola 1 of 2 €5.75 Service 10% €1.03 Total €11.28", "what it is made of");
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
    await becomes(text(app.locator(".way-line")), "You paid, split by items between 4 people", "nothing is missing");
    await save(app);
    await becomes(text(app.locator(".split-head").last().locator("p .money").first()), "€86.65", "saved with the new total");
    same(page.errors, [], "errors");
  },

  "paying for someone is a split of two, and one's own expense can become it": async () => {
    const { page, app } = await alex();
    await app.getByText("My expenses").click();
    await add(app);
    same(await app.locator(".flow").count(), 0, "among one's own expenses nothing is asked");
    await page.keyboard.type("30");
    await title(app, "Ticket for Mila");
    await app.locator(".who").click();
    await way(app, "Pay for someone");
    await person(app, "You");
    await becomes(text(step(app).locator(".step-title")), "Who is it for", "the second question");
    same(await step(app).locator(".roster .row", { hasText: "You" }).count(), 0, "not for oneself");
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "You paid for Mila", "who owes it");
    await save(app);
    await becomes(text(app.locator(".debt")), "Mila You €30", "Mila owes all of it");
    same(page.errors, [], "errors");
  },

  "a setup used before skips the questions, and the way back leads through them": async () => {
    const { page, app } = await alex();
    await add(app);
    await step(app).locator(".ways-recent .row", { hasText: "Between you, Mila, and Boris" }).click();
    await becomes(text(step(app).locator(".step-title")), "Who paid", "straight to the last question");
    await page.keyboard.press("Escape");
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "one step back");
    same(await step(app).locator(".roster .row.on").allInnerTexts(), ["You", "Mila", "Boris"], "the people of that setup are ticked");
    await person(app, "Boris");
    await next(app);
    await person(app, "Mila");
    await becomes(text(app.locator(".way-line")), "Mila paid, split evenly between 2 people", "as chosen on the way");
    await page.keyboard.type("30");
    await app.locator(".way-line").click();
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "a tap on the sentence opens what it is about");
    await page.keyboard.press("Escape");
    await becomes(text(step(app).locator(".step-title")), "How to track this €30 expense?", "and back from there is the first question");
    same(await text(step(app).locator(".ways-all .row[class]", { has: page.locator(".check.on") }))(), "Split evenly Split equally between everyone", "the way in use is marked");
    await page.keyboard.press("Escape");
    await becomes(() => app.locator(".flow").count(), 0, "leaving the questions changes nothing");
    same(await text(app.locator(".way-line"))(), "Mila paid, split evenly between 2 people", "as it was");
    await save(app);
    await becomes(text(app.locator(".debt")), "You Mila €15", "saved");
    same(page.errors, [], "errors");
  },

  "a split becomes one's own expense only after asking": async () => {
    const { page, app } = await alex();
    const before = await debt(app, "Mila")();
    await app.locator(".home-page .row", { hasText: "Concert tickets" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 3 people", "the split as it is");
    await app.locator(".who").click();
    await page.keyboard.press("Escape");
    await way(app, "Pay for yourself");
    await becomes(() => app.locator(".way-line").count(), 0, "nobody else is in it now");
    await save(app);
    await app.getByRole("button", { name: "Keep editing" }).click();
    same(await app.locator(".compose").count(), 1, "nothing happened yet");
    await save(app);
    await app.getByRole("button", { name: "Make it mine" }).click();
    await becomes(text(app.locator(".expenses .row", { hasText: "Concert tickets" })), "🍿 Concert tickets €96", "among the user's own expenses");
    await app.getByText("Splits", { exact: true }).click();
    await becomes(() => app.locator(".home-page .row", { hasText: "Concert tickets" }).count(), 0, "no longer a split");
    same(await debt(app, "Mila")() === before, false, "and the debts are without it");
    same(page.errors, [], "errors");
  },

  "income, and a receipt scanned for oneself": async () => {
    const { page, app } = await alex();
    await app.getByText("My expenses").click();
    await add(app);
    await app.getByRole("radio", { name: "Income" }).click();
    same(await app.locator(".who").count(), 0, "income isn't shared");
    await page.keyboard.type("500");
    await title(app, "Refund");
    await save(app);
    await becomes(text(app.locator(".expenses .row", { hasText: "Refund" })), "💰 Refund +€500", "it came in");
    await add(app);
    await app.getByRole("button", { name: "Scan a receipt" }).click();
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await app.locator(".paper-line", { hasText: "Lemonade" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €79.65", "without the lemonade");
    await next(app);
    await becomes(text(app.locator(".compose-bottom .button")), "Add €79.65", "the receipt's total, still the user's own");
    same(await text(app.locator(".compose-receipt"))(), "The amount comes from the receipt 7 items, tap to edit", "where the amount is from");
    same(await app.locator(".compose .keypad").count(), 0, "nothing to type");
    await app.locator(".compose-receipt").click();
    await step(app).getByRole("button", { name: "Remove the receipt" }).click();
    await becomes(() => step(app).locator(".paper-line").count(), 0, "no lines left");
    await next(app);
    await becomes(() => app.locator(".compose .keypad").count(), 1, "without the receipt the amount is typed again");
    await save(app);
    // What the receipt came to stayed as the amount. The dinner of the story is in the list too, as the user's share of a split; this one can be swiped away.
    await becomes(text(app.locator(".expenses .swipe .row", { hasText: "Trattoria Gatto" })), "🍽️ Trattoria Gatto €79.65", "saved as an expense");
    same(page.errors, [], "errors");
  },

  "a receipt stays with what it was read for, one's own or shared without its lines": async () => {
    const { page, app } = await alex();
    await app.getByText("My expenses").click();
    await add(app);
    await app.getByRole("button", { name: "Scan a receipt" }).click();
    await app.getByRole("button", { name: "Try a sample receipt" }).click();
    await app.locator(".paper-line").first().waitFor();
    await next(app);
    await app.locator(".flow").waitFor({ state: "detached" });
    await title(app, "Picnic");
    await becomes(text(app.locator(".compose-bottom .button")), "Add €84.15", "the receipt's total");
    /** Saved, and the screen it was typed on is gone: the next tap on the row opens the only one there is. */
    const saved = async () => {
      await save(app);
      await app.locator(".compose").waitFor({ state: "detached" });
    };
    await saved();
    // The story has one already: its row says so.
    same(await text(app.locator(".expenses .swipe .row", { hasText: "Maxi" }))(), "🛒 Maxi 6 items €18.70", "an expense that came with its receipt");
    // The list says that there is a receipt behind it, and what was bought can be searched for.
    const row = app.locator(".expenses .swipe .row", { hasText: "Picnic" });
    await becomes(text(row), "🍽️ Picnic 8 items €84.15", "saved with what was bought");
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("tirami");
    await becomes(() => app.locator(".expenses .swipe").count(), 1, "found by a line of its receipt");
    await app.getByRole("button", { name: "Close" }).click();
    // Opened again it is still from a receipt: the lines are there to read and to correct.
    await row.click();
    await becomes(text(app.locator(".compose-receipt")), "The amount comes from the receipt 8 items, tap to edit", "the receipt is still with it");
    same(await app.locator(".compose .keypad").count(), 0, "nothing to type");
    await app.locator(".compose-receipt").click();
    await becomes(() => step(app).locator(".paper-line").count(), 9, "every line");
    await step(app).locator(".paper-line", { hasText: "Lemonade" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Delete" }).click();
    await becomes(text(app.locator(".paper-total")), "Total €79.65", "without the lemonade");
    await next(app);
    await saved();
    await becomes(text(row), "🍽️ Picnic 7 items €79.65", "the corrected receipt is kept");

    // Shared evenly with Boris: the receipt goes along, and no line is anybody's.
    await row.click();
    await app.locator(".who").click();
    await way(app, "Split evenly");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 2 people", "how it is shared");
    await save(app);
    await becomes(() => app.locator(".podium-place").count(), 2, "it is a split now");
    same(await text(app.locator(".split-mode"))(), "Split 50/50", "how it was divided");
    await becomes(() => app.locator(".split-page .paper .paper-line").count(), 3, "the first lines of the receipt, on the card");
    const whole = async () => {
      await app.locator(".split-page .link", { hasText: "Show all" }).first().click();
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
    await becomes(text(app.locator(".split-part")), "Boris 50% of the bill Share €39.82", "Boris's part");
    // As Boris: the same receipt.
    await page.locator(".stage-people button:visible", { hasText: "Boris" }).click();
    await app.locator(".home-page .row", { hasText: "Picnic" }).click();
    await becomes(text(app.locator(".split-stand")), "You owe €39.82", "what it means for Boris");
    await whole();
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
    await app.getByText("My expenses").click();
    await add(app);
    await page.keyboard.type("7.25");
    await title(app, "Taxi home");
    await save(app);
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
    await row.click();
    await becomes(text(app.locator(".compose-title")), "Taxi home", "it opens to be changed");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("9");
    await save(app);
    await becomes(text(row), "🚗 Taxi home €7.29", "changed");
    await app.locator(".plan", { hasText: "Rent" }).click();
    await becomes(text(app.locator(".compose-date")), "Monthly on the 1st", "the rule on its own day");
    await app.getByRole("button", { name: "Delete" }).click();
    await becomes(() => app.locator(".plan").count(), 1, "the repeat is gone");
    same(page.errors, [], "errors");
  },

  "small things the iPhone app had: a note is searched, a share names its total, a rate and a price for one": async () => {
    const { page, app } = await alex();
    // An expense is found by what its note says.
    await app.getByText("My expenses").click();
    await add(app);
    await page.keyboard.type("4.80");
    await app.locator(".compose-title").click();
    await app.locator("#expense-title").fill("Pharmacy");
    await app.locator("#expense-note").fill("ibuprofen for Mila");
    await app.getByRole("button", { name: "Done" }).click();
    await save(app);
    await app.getByRole("button", { name: "Search" }).click();
    await app.locator("#expense-search").fill("ibupro");
    await becomes(() => app.locator(".expenses .swipe .row").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim())),
      ["💊 Pharmacy ibuprofen for Mila €4.80"], "found by its note");
    await app.getByRole("button", { name: "Close" }).click();
    // A share of a split says what it is a share of.
    const share = app.locator(".expenses .row", { hasText: "Trattoria Gatto" }).first();
    same(/your share of €\d/.test(await text(share)()), true, "the total a share belongs to");

    // The list of currencies says what the main one is worth in each.
    await app.getByText("Splits", { exact: true }).click();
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
    await app.locator(".split .link", { hasText: "Show all" }).first().click();
    const spritz = app.locator(".sheet .paper-line", { hasText: "Aperol spritz" });
    await becomes(async () => (await text(spritz)()).startsWith("Aperol spritz 2 × €7.50"), true, "two, at so much each");
    await page.keyboard.press("Escape");
    await app.locator(".sheet").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).last().click();

    // A friend can be added from the first screen, without a split to put them in.
    const friends = app.locator(".home-page .list").first();
    const before = await friends.locator(".row").count();
    await app.locator(".home-add .add-friend").click();
    await app.locator(".home-add #new-person").fill("Zoe");
    await app.locator(".home-add .new-person button").click();
    await becomes(() => friends.locator(".row").count(), before + 1, "one friend more");
    await friends.locator(".row", { hasText: "Zoe" }).waitFor();
    same(page.errors, [], "errors");
  },

  "more small things the iPhone app had: an amount is copied by holding it, a friend is looked up by name, what came by itself is marked": async () => {
    const { page, app } = await alex();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    /** A finger that rests on something for that long. */
    const hold = async (locator, ms) => {
      const box = await locator.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(ms);
    };
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await page.evaluate(() => navigator.clipboard.writeText("nothing yet"));

    // What Mila owes, held: it lights up, and lifting the finger copies it as a number a banking app takes.
    const owed = app.locator(".home-page .row", { hasText: "Mila" }).locator(".money").first();
    await hold(owed, 650);
    same(await owed.evaluate((element) => element.classList.contains("held")), true, "it shows that it is taken");
    await page.mouse.up();
    await becomes(text(app.locator(".toast")), "Copied 75.77", "the app says what it copied");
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
    await page.mouse.move(box.x + box.width / 2, box.y + 40, { steps: 4 });
    await page.waitForTimeout(500);
    await page.mouse.up();
    same(await clipboard(), "75.77", "nothing new was copied");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app.locator(".friend-head").waitFor({ state: "detached" });
    // The total of the first screen too: all of it, as one number.
    await hold(app.locator(".hero-head h1"), 650);
    await page.mouse.up();
    await becomes(clipboard, "67.74", "the total");

    // With a handful of friends there is nothing to search; with eight there is a field.
    same(await app.locator("#find-friend").count(), 0, "no field over a short list");
    for (const name of ["Zoë", "Đorđe Petrović", "Ana", "Petra"]) {
      await app.locator(".home-add .add-friend, .home-add #new-person").first().click();
      await app.locator(".home-add #new-person").fill(name);
      await app.locator(".home-add .new-person button").click();
      await app.locator(".home-page .list").first().locator(".row", { hasText: name }).waitFor();
    }
    const friends = () => app.locator(".home-page .section").first().locator(".list .row .row-title").allInnerTexts();
    same((await friends()).length, 8, "eight friends");
    await app.locator("#find-friend").fill("petrovic");
    await becomes(friends, ["Đorđe Petrović"], "found without the accents");
    await app.locator("#find-friend").fill("ZOE");
    await becomes(friends, ["Zoë"], "and without minding capitals");
    await app.locator("#find-friend").fill("nobody like that");
    await becomes(text(app.locator(".home-none")), "Nothing found", "nobody");
    await app.locator(".home-find .search-clear").click();
    await becomes(async () => (await friends()).length, 8, "all of them again");

    // The same field is over the people of a new split. Whoever is ticked stays ticked while another is looked up.
    await app.locator(".tabbar-add").click();
    await way(app, "Split evenly");
    await person(app, "Mila");
    await step(app).locator("#find-friend").fill("pet");
    const listed = () => step(app).locator(".roster .row .row-title").allInnerTexts();
    await becomes(async () => (await listed()).sort(), ["Petra", "Đorđe Petrović"].sort(), "two of them");
    same(await step(app).getByText("Select all").count(), 0, "all of them can't be meant while some are out of sight");
    await person(app, "Petra");
    await step(app).locator(".search-clear").click();
    await becomes(() => step(app).locator(".roster .row.on .row-title").allInnerTexts().then((names) => names.sort()), ["Mila", "Petra", "You"].sort(), "both are still in");
    // Back through the questions, and out of the expense nothing was typed into.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => step(app).locator(".ways-all .row").count(), 5, "back at the ways");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "closed");

    // What a repeat has added is marked among the user's expenses, and nothing else is.
    await app.getByText("My expenses").click();
    const rows = app.locator(".expenses .section").last().locator(".row");
    await rows.first().waitFor();
    const marked = await rows.filter({ has: page.locator(".tile-mark") }).locator(".row-title").allInnerTexts();
    same([marked.length > 0, marked.every((title) => ["Music", "Rent", "Gym"].includes(title))], [true, true], `only what repeats is marked: ${marked.join(", ")}`);
    same(page.errors, [], "errors");
  },

  "an expense that repeats is set up in the date sheet": async () => {
    const { page, app } = await alex();
    await app.getByText("My expenses").click();
    await add(app);
    await page.keyboard.type("12");
    await title(app, "Gym");
    await app.locator(".compose-date .chip").click();
    await app.locator(".repeat .chip", { hasText: "Monthly" }).click();
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same((await text(app.locator(".compose-date"))()).startsWith("Monthly on the "), true, "the date says how often");
    await save(app);
    await becomes(() => app.locator(".plan").count(), 3, "it is coming up");
    same(page.errors, [], "errors");
  },

  "a split that repeats is set up with its date, changed by its owner and stopped by a friend": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("900");
    await title(app, "Flat");
    await app.locator(".who").click();
    await way(app, "Split evenly");
    await person(app, "Boris");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".compose-date .chip").click();
    same(await app.locator(".calendar .chip", { hasText: "Tomorrow" }).count(), 1, "a new split may be for a day ahead");
    await app.locator(".repeat .chip", { hasText: "Monthly" }).click();
    same((await text(app.locator(".repeat-remind"))()).startsWith("This one now, the next by itself "), true, "what the choice comes to");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same((await text(app.locator(".compose-date"))()).startsWith("Monthly on the "), true, "the date says how often");
    await save(app);
    await becomes(async () => (await text(app.locator(".split-repeats"))()).startsWith("Repeats: Monthly on the "), true, "the card says that it comes back");
    await becomes(text(app.locator(".debt")), "Boris You €450", "this one is saved like any other");
    await page.locator(".note-card").first().waitFor();
    await clearNotes(page);

    // In the list it is marked as one that comes by itself; a split saved by hand is not.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => app.locator(".home-page .row", { hasText: "Flat" }).first().locator(".tile-mark").count(), 1, "the mark of a split that repeats");
    same(await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).first().locator(".tile-mark").count(), 0, "none on an ordinary one");
    // Among what is coming up, with the user's own part of it.
    await app.getByText("My expenses").click();
    const card = app.locator(".plan.shared", { hasText: "Flat" });
    await becomes(async () => / Flat €450 in \d+ days$/.test(await text(card)()), true, "coming up");
    same(await card.getAttribute("aria-label").then((label) => label.startsWith("Flat, split, €900, in ")), true, "a split, and its total");
    await card.click();
    await becomes(text(app.locator(".way-line")), "You paid, split evenly between 2 people", "the plan as it was set up");
    same((await text(app.locator(".compose-date"))()).startsWith("Monthly on the "), true, "and how often");
    await app.locator(".compose-date .chip").click();
    await becomes(text(app.locator(".repeat-remind")), "Added by itself that day. The bot tells everyone in it.", "it is for a day ahead");
    same(await app.locator(".repeat .chip.on").evaluate((chip) => { const row = chip.parentElement.getBoundingClientRect(); const box = chip.getBoundingClientRect(); return box.left >= row.left && box.right <= row.right; }), true, "the choice made before is in view");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    await page.keyboard.type("0");
    await save(app);
    await app.locator(".toast", { hasText: "Saved: the next is added" }).waitFor();
    await becomes(async () => / Flat €4,500 in \d+ days$/.test(await text(card)()), true, "the next one will be dearer");
    same(await app.locator(".plan.shared").count(), 1, "still one plan");

    // Boris is in it: its card tells him whose it is, and he can stop it.
    await as(page, app, "Boris");
    await app.locator(".home-page .row", { hasText: "Flat" }).first().click();
    await app.locator(".split-repeats").click();
    const sheet = app.locator(".sheet", { hasText: "Added by itself" });
    same(await text(sheet.locator(".leave-note"))(), "Alex set this split up to come back. Each one is added on its day. Anyone in it can stop that.", "whose it is");
    same(await sheet.getByRole("button", { name: "Change what comes next" }).count(), 0, "only its owner changes it");
    await sheet.getByRole("button", { name: "Stop repeating" }).click();
    await app.locator(".toast", { hasText: "It won’t be added again" }).waitFor();
    await becomes(() => app.locator(".split-repeats").count(), 0, "the card no longer says so");
    await page.locator(".note-card", { hasText: "“Flat” won’t be added by itself any more: Boris stopped it." }).waitFor();

    await as(page, app, "Alex");
    await app.getByText("My expenses").click();
    await becomes(() => app.locator(".plan.shared").count(), 0, "nothing of it is coming up");
    same(page.errors, [], "errors");
  },

  "a split planned for a day ahead waits among what is coming up": async () => {
    const { page, app } = await alex();
    await add(app);
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.type("60");
    await title(app, "Karaoke");
    await app.locator(".who").click();
    await way(app, "Split evenly");
    await person(app, "Mila");
    await next(app);
    await person(app, "You");
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.locator(".compose-date .chip").click();
    same(await app.locator(".repeat-remind").count(), 0, "today, once: nothing to add");
    await app.locator(".calendar .chip", { hasText: "Tomorrow" }).click();
    await becomes(text(app.locator(".repeat-remind")), "Added by itself that day. The bot tells everyone in it.", "what a day ahead means");
    await app.locator(".sheet").getByRole("button", { name: "Done" }).click();
    same(await text(app.locator(".compose-date"))(), "Tomorrow", "the day");
    await save(app);
    await app.locator(".toast", { hasText: "Planned: it is added Tomorrow" }).waitFor();
    const card = app.locator(".plan.shared", { hasText: "Karaoke" });
    await becomes(async () => (await text(card)()).endsWith(" Karaoke €30 Tomorrow"), true, "it waits among what is coming up");
    same(await card.locator("svg").count(), 1, "no sign of repeating: it comes once");
    // Nothing is owed yet, and nobody has been told.
    same(await page.locator(".note-card").count(), 0, "no message");
    await app.getByText("Splits", { exact: true }).click();
    same(await app.locator(".home-page .row", { hasText: "Karaoke" }).count(), 0, "no split yet");

    // Taken back, and brought back.
    await app.getByText("My expenses").click();
    await card.click();
    await app.getByRole("button", { name: "Delete" }).click();
    await app.locator(".toast", { hasText: "It won’t be added any more" }).waitFor();
    await becomes(() => card.count(), 0, "gone");
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await becomes(async () => (await text(card)()).endsWith(" Karaoke €30 Tomorrow"), true, "back");

    // A split that is saved stays on its day: neither ahead nor again.
    await app.getByText("Splits", { exact: true }).click();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await app.getByRole("button", { name: "Edit" }).last().click();
    await app.locator(".compose-date .chip").click();
    same(await app.locator(".repeat").count(), 0, "no way to make it repeat");
    same(await app.locator(".calendar .chip", { hasText: "Tomorrow" }).count(), 0, "and no day ahead");
    same(page.errors, [], "errors");
  },

  "a photo of a receipt sent to the bot opens the app on its lines, to be split": async () => {
    const { page, app } = await alex();
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("button", { name: "Фото чека боту" }).click();
    const answer = page.locator(".note-card", { hasText: "A receipt? I’ll read what is on it, and you say who had what." });
    await answer.getByRole("button", { name: "Split it" }).click();
    // No question, nothing to choose: it reads.
    await becomes(text(step(app).locator(".step-title")), "Scan a receipt", "straight to the scanner");
    await step(app).locator(".reading").waitFor();
    same(await step(app).locator(".scan-choose").count(), 0, "nothing to choose");
    await becomes(text(step(app).locator(".step-title")), "Receipt", "its lines, to check", 12_000);
    same(await step(app).locator(".paper-line").count() > 3, true, "the lines of the receipt");
    // Turning back to the scanner is a choice again: the photo is not read a second time by itself.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(text(step(app).locator(".step-title")), "Scan a receipt", "back at the scanner");
    await step(app).locator(".scan-choose").waitFor();
    same(await step(app).locator(".reading").count(), 0, "it waits to be told");
    // Behind the scanner are the other ways.
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => step(app).locator(".ways-all .row").count(), 5, "the ways to share it");
    // It was sent to be split: with the receipt read, it goes on to who had what.
    await way(app, "Split by items in receipt");
    await step(app).getByRole("button", { name: "Try a sample receipt" }).click();
    await becomes(text(step(app).locator(".step-title")), "Receipt", "read again, when asked", 12_000);
    await next(app);
    await becomes(text(step(app).locator(".step-title")), "Who to split with", "on to the people");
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

  "the card of a split shows who paid, whose share is what, and the receipt": async () => {
    const { page, app } = await alex();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await becomes(text(app.locator(".split-stand")), "You lent €57.33", "what it means for Alex");
    same((await text(app.locator(".split-head p").first())()).startsWith("Food · €84.15 · "), true, "the category, the total, the day and the time");
    same(/\d{1,2}:\d\d/.test(await text(app.locator(".split-head p").first())()), true, "with the time of day");
    same(await text(app.locator(".split-mode"))(), "Split by items between 4", "how it was divided");
    same(await text(app.locator(".payer"))(), "You €84.15", "who paid");
    // The receipt: a few lines on the card, all of them one tap away, each with the cats of those who had it.
    await becomes(() => app.locator(".split-page .paper .paper-line").count(), 3, "the first lines of the receipt");
    await app.locator(".split-page .link", { hasText: "Show all" }).first().click();
    const sheet = app.locator(".sheet", { hasText: "The whole receipt, 9 lines" });
    await sheet.waitFor();
    same(await sheet.locator(".paper-line").count(), 9, "every line");
    same(await sheet.locator(".paper-line", { hasText: "Sparkling water" }).locator(".avatar").count(), 4, "water was shared by four");
    same(await text(sheet.locator(".paper-line.charge"))(), "Service 10% Shared by everyone in proportion €7.65", "how the service is shared");
    same(await text(sheet.locator(".paper-total"))(), "Total €84.15", "and what it comes to");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    // One person's part: what they had, their cut of the service, and the share it adds up to.
    await app.locator(".podium-place", { hasText: "Mila" }).click();
    const part = await text(app.locator(".split-part"))();
    same([part.startsWith("Mila 27% of the bill Quattro formaggi €12.50"), part.endsWith("Share €22.97")], [true, true], `Mila's part: ${part}`);
    // As Boris: the same split from the other side.
    await page.locator(".stage-people button:visible", { hasText: "Boris" }).click();
    await app.locator(".home-page .row", { hasText: "Trattoria Gatto" }).click();
    await becomes(text(app.locator(".split-stand")), "You owe €21.85", "what it means for Boris");
    same(await text(app.locator(".payer"))(), "Alex €84.15", "who paid, by name");
    same(page.errors, [], "errors");
  },

  "a category of one's own: made on the way, renamed, removed and brought back": async () => {
    const { page, app } = await alex();
    const form = app.locator(".category-form");
    const first = text(app.locator(".expenses .swipe .row", { hasText: "€42" }));
    await app.getByText("My expenses").click();
    await add(app);
    await page.keyboard.type("42");
    await app.locator(".compose-pills .chip").click();
    await app.locator(".category.new").click();
    // A name that is taken can't be saved. Going back closes the sheet on top, and only that one.
    await app.locator("#category-title").fill("food");
    await form.getByText("There is a category with this name already").waitFor();
    same(await form.getByRole("button", { name: "Save" }).isDisabled(), true, "a taken name can't be saved");
    await page.keyboard.press("Escape");
    await form.waitFor({ state: "detached" });
    same(await app.locator(".sheet").count(), 1, "the list of categories is still open");

    await app.locator(".category.new").click();
    await app.locator("#category-title").fill("Fishing trips");
    await app.locator(".category-picture").click();
    same(await app.locator(".pictures button", { hasText: "🛒" }).isDisabled(), true, "a picture another category has can't be taken");
    // Any emoji of the keyboard can be the picture, not only the ones offered. Letters are not one.
    const before = await text(app.locator(".category-picture span"))();
    await app.locator("#category-emoji").fill("fish");
    same(await text(app.locator(".category-picture span"))(), before, "letters change nothing");
    await app.locator("#category-emoji").fill("🧑‍🍳");
    await becomes(text(app.locator(".category-picture span")), "🧑‍🍳", "an emoji typed by hand");
    same(await app.locator(".pictures").count(), 0, "the choice closes once made");
    await app.locator(".category-picture").click();
    same(await text(app.locator(".pictures button").first())(), "🧑‍🍳", "it is first among the pictures now");
    await app.locator(".pictures button", { hasText: "🎣" }).click();
    await form.getByRole("button", { name: "Save" }).click();
    await becomes(() => app.locator(".sheet").count(), 0, "both sheets close");
    await becomes(text(app.locator(".compose-pills .chip")), "🎣 Fishing trips", "the new category is chosen at once");
    await save(app);
    await becomes(first, "🎣 Fishing trips €42", "the expense has it");

    // Renamed in the settings: the expense follows.
    await app.getByText("Splits").click();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Categories").click();
    const line = (name) => app.locator(".categories-page .row", { hasText: name });
    const rows = app.locator(".categories-page .row");
    same([await text(rows.nth(-2))(), await text(rows.last())()], ["🎣 Fishing trips", "🙂 Other"], "one's own come after the built-in ones, and Other closes the list");
    await line("Fishing trips").click();
    await app.locator("#category-title").fill("Fishing");
    await form.getByRole("button", { name: "Save" }).click();
    await line("Fishing").waitFor();
    same(await line("Fishing trips").count(), 0, "under the new name only");

    // Removed: the expense stays and counts as "Other". Undo brings the category back.
    await line("Fishing").click();
    await form.getByRole("button", { name: "Delete" }).click();
    await app.locator(".toast", { hasText: "“Fishing” is removed" }).waitFor();
    same(await line("Fishing").count(), 0, "gone from the list");
    // The screen on top is the one that goes back; the one under it has a button of its own.
    const back = async () => { await app.getByRole("button", { name: "Back", exact: true }).last().click(); await page.waitForTimeout(450); };
    await app.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await line("Fishing").waitFor();
    await line("Fishing").click();
    await form.getByRole("button", { name: "Delete" }).click();
    await app.locator(".toast", { hasText: "“Fishing” is removed" }).waitFor();
    await back();
    await back();
    await app.getByText("My expenses").click();
    await becomes(first, "🙂 Other €42", "the expense of a removed category");

    // A built-in one can be renamed and removed as well; "Other" can only be renamed.
    await app.getByText("Splits").click();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Categories").click();
    await line("Pets").click();
    same(await form.getByRole("button", { name: "Delete" }).count(), 1, "Pets can be removed");
    await page.keyboard.press("Escape");
    await form.waitFor({ state: "detached" });
    await line("Other").click();
    same(await form.getByRole("button", { name: "Delete" }).count(), 0, "Other can't");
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
    same(await app.locator(".tabbar").count(), 0, "nothing else is on the screen");

    // Boris keeps what was between them, under the name his friend had.
    await look("Boris");
    await becomes(async () => (await debt(app, "Sasha")()).includes("€16.15"), true, "the debt is still there");
    // Alex comes back to a clean page, under the name from Telegram.
    await look("Alex");
    await becomes(text(app.locator(".hero-head h1").first()), "Who owes whom?", "a first visit, with its example");
    await app.getByText("My expenses").click();
    same(await app.locator(".expenses .swipe").count(), 0, "no expenses of his own");
    same(page.errors, [], "errors");
  },

  "the bot sends everything as a file, and a table for a spreadsheet": async () => {
    const { page, app } = await alex();
    await app.getByRole("button", { name: "Settings" }).click();
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "Everything" }).click();
    await app.locator(".toast", { hasText: "The file is in your chat with the bot" }).waitFor();
    const copy = JSON.parse(await sentFile(page, ".json"));
    same([copy.app, copy.me.name, copy.expenses.length, copy.repeats.length > 0, copy.splits.length > 3], ["non-bank-telegram", "Alex", 25, true, true], "what the copy holds");
    same(copy.splits.every(({ members }) => members.every(({ name }) => name !== "")), true, "everyone in the splits has a name");
    await app.locator(".sheet").waitFor({ state: "detached" });

    // The same person, the same minute: one file at a time.
    await setting(app, "Export").click();
    await app.locator(".sheet .row", { hasText: "Table" }).click();
    await app.locator(".toast", { hasText: "One file at a time" }).waitFor();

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
  },

  "someone new is shown how it works with a coin of their own to roll, and where to begin": async () => {
    // A phone in Belgrade, in Russian: the place says what money, not the language.
    const page = await open(url, { where: { locale: "ru-RU", timezoneId: "Europe/Belgrade" } });
    const app = page.locator(".app");
    await app.locator(".home-page .row").first().waitFor();
    await page.locator(".stage-bar button", { hasText: "?" }).click();
    await page.getByRole("button", { name: "С чистого листа" }).click();
    const card = app.locator(".tryout");
    await card.waitFor();
    const heading = text(app.locator(".hero-head h1"));
    await becomes(heading, "Who owes whom?", "the question the seesaw answers");
    same(await text(app.locator(".hero-head p").first())(), "Hi, Alex!", "by the first name");
    same((await text(card)()).includes("Sam owes you RSD 2,000 for pizza"), true, "an example in the money of the place");
    await becomes(() => app.locator(".seesaw-seat").count(), 1, "the friend of the example is on the seesaw");
    same((await app.locator(".seesaw-seat").getAttribute("aria-label")).replace(/\s+/g, " "), "Sam: +RSD 2,000", "with what they owe");
    // Their cat is nobody's friend: there is no page behind it.
    await app.locator(".seesaw-seat").click();
    await page.waitForTimeout(400);
    same(await app.getByRole("button", { name: "Back", exact: true }).count(), 0, "a tap on it opens nothing");

    // The coin is the real one: let go half-way it rolls back.
    await page.waitForTimeout(1200);
    await drag(page, card.locator(".coin"), 60);
    await page.waitForTimeout(500);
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
    await becomes(text(step(app).locator(".step-title")), "Scan a receipt", "the scanner");
    await step(app).locator(".scan-choose").waitFor();
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await becomes(() => step(app).locator(".ways-all .row").count(), 5, "the other ways are behind it");
    await app.getByRole("button", { name: "Back", exact: true }).last().click();
    await app.locator(".flow").waitFor({ state: "detached" });
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "back at the start");
    // A bill asks how to share it.
    await begin("Split a bill");
    await becomes(() => step(app).locator(".ways-all .row").count(), 5, "how to share it");
    await page.keyboard.press("Escape");
    await app.locator(".flow").waitFor({ state: "detached" });
    // New here, the first amount is in dinars without a visit to the settings.
    same((await text(app.locator(".compose-amount"))()).includes("RSD"), true, "the amount is in the money of the place");
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await becomes(() => app.locator(".compose").count(), 0, "closed");
    // One's own spending lives on the other tab: that is where the expense is added, and seen.
    await begin("Track my own spending");
    await app.locator(".compose").waitFor();
    same(await app.locator(".flow").count(), 0, "nothing to ask about one's own");
    await page.keyboard.type("450");
    await save(app);
    await becomes(() => app.locator(".expenses .swipe").count(), 1, "it is among the user's expenses, on their tab");
    // With expenses of one's own that way in has done its work.
    await app.getByText("Splits", { exact: true }).click();
    await becomes(() => app.locator(".starts .row").count(), 2, "two ways are left to begin a split");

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

  "a friend without Telegram gets one link to everything they share": async () => {
    const { page, app } = await alex();
    const last = await ownClipboard(page);
    await app.locator(".home-page .row", { hasText: "Dan" }).first().click();
    await becomes(text(app.locator(".friend-invite p")), "Dan isn’t in Non Bank yet. Send a link so they see what you share.", "Dan is only a name");
    const copied = async () => {
      await app.locator(".friend-invite .link", { hasText: "No Telegram? All of it in a browser" }).click();
      await app.locator(".toast", { hasText: "Link copied. It opens in any browser." }).waitFor();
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
    same(await app.locator(".friend-invite").count(), 0, "nothing to send to Mila");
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
