import { beforeEach, describe, expect, it } from "vitest";
import { type AccessRow, ABOUT, accessId, lockOf } from "../../core/src/access/index.ts";
import { NAMED, periodOf } from "../src/access/period.ts";
import { type Asked, readAccess, setAsPage, talk } from "../src/index.ts";
import { ROWS, SECRET, about, bring, given, partsOf } from "./access.fixture.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
beforeEach(async () => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
  await anna.call("sync");
  await boris.call("sync");
});

const OTHER = "zyxwvutsrqponmlkjihgf2";
const read = (path = "", more: Partial<Asked> = {}) => readAccess(world.platform, { secret: SECRET, path, query: {}, ...more });
const json = async (path: string, query: Asked["query"] = {}) => JSON.parse((await read(path, { query })).body);

describe("the link of a copy", () => {
  it("is there once it is turned on, and nothing is left of it once it is turned off", async () => {
    expect(await anna.call("access_link")).toBeNull();
    expect((await read()).status).toBe(404);
    const id = await accessId(SECRET);
    const link = { id, base: "https://site.test/api/", syncedAt: 0, readAt: 0, linked: {} };
    expect(await anna.call("access_link", { set: "on", id })).toEqual(link);
    // Asked for once more it is the same one, with all there is at it.
    await bring(anna, SECRET, partsOf(ROWS));
    expect(await anna.call("access_link", { set: "on", id })).toEqual({ ...link, syncedAt: world.now });
    expect(world.rows("SELECT part FROM access_parts ORDER BY part")).toHaveLength(4);
    expect((await read()).status).toBe(200);
    expect(await boris.call("access_link")).toBeNull();
    expect(await anna.call("access_link", { set: "off" })).toBeNull();
    expect([world.rows("SELECT * FROM accesses"), world.rows("SELECT * FROM access_parts")]).toEqual([[], []]);
    expect((await read()).status).toBe(404);
    for (const wrong of [{ set: "on" }, { set: "on", id: "x" }, { set: "on", id: SECRET }, { set: "yes", id }]) expect(await code(anna.call("access_link", wrong))).toMatch(/^bad_request/);
  });

  it("is another one when a new secret is made: the old one opens nothing, and what a device still sends for it goes nowhere", async () => {
    await given(anna);
    await given(anna, { secret: OTHER, rows: ROWS.slice(0, 2) });
    expect((await read()).status).toBe(404);
    expect((await read("", { secret: OTHER })).status).toBe(200);
    const before = world.rows("SELECT * FROM access_parts ORDER BY part");
    expect(await code(bring(anna, SECRET, partsOf(ROWS)))).toBe("not_found: id");
    // Nor when it comes with everything at once.
    const lock = await lockOf(SECRET);
    const mark = await lock.mark("2026-12", "[]");
    expect(await code(anna.call("access_copy", { id: lock.id, marks: [["2026-12", mark]], parts: [["2026-12", mark, await lock.seal("2026-12", "[]")]] }))).toBe("not_found: id");
    expect(world.rows("SELECT * FROM access_parts ORDER BY part")).toEqual(before);
    // One user's address is of no use to another.
    expect(await code(bring(boris, OTHER, partsOf(ROWS)))).toBe("not_found: id");
  });

  it("goes with the account", async () => {
    await given(anna);
    await given(boris, { secret: OTHER });
    await anna.call("me_delete", { confirm: true });
    expect(world.rows("SELECT DISTINCT user_id FROM access_parts")).toEqual([{ user_id: 2 }]);
    expect(world.rows("SELECT user_id FROM accesses")).toEqual([{ user_id: 2 }]);
    expect((await read()).status).toBe(404);
  });
});

describe("keeping a copy as the app has it", () => {
  it("asks for what is new and for nothing else", async () => {
    await given(anna);
    const parts = partsOf(ROWS);
    expect((await bring(anna, SECRET, parts)).sent).toEqual([]);
    world.wait(60);
    const more: AccessRow = { id: "e7", at: "2026-12-22T12:30", type: "expense", title: "Kafana", category: "food", amount: 900, currency: "EUR" };
    expect(await bring(anna, SECRET, partsOf([more, ...ROWS]))).toEqual({ sent: ["2026-12"], at: world.now });
    expect((await read("/spent/today")).body).toBe("Spent today: €21.50\n");
    // A month that has nothing in it any more is gone.
    await bring(anna, SECRET, partsOf(ROWS.slice(0, 6)));
    expect(world.rows("SELECT part FROM access_parts ORDER BY part").map(({ part }) => part)).toEqual(["2026-12", ABOUT]);
    expect((await anna.call("access_link"))?.syncedAt).toBe(world.now);
  });

  it("is as of the time when all of it was there, not of when it was begun", async () => {
    const lock = await lockOf(SECRET);
    await anna.call("access_link", { set: "on", id: lock.id });
    const parts = [...partsOf(ROWS)];
    const marks = await Promise.all(parts.map(async ([part, text]) => [part, await lock.mark(part, text)]));
    const sealed = await Promise.all(parts.map(async ([part, text], at) => [part, marks[at]![1], await lock.seal(part, text)]));
    expect((await anna.call("access_copy", { id: lock.id, marks })).wanted.sort()).toEqual(["2025-12", "2026-11", "2026-12", ABOUT]);
    expect((await anna.call("access_copy", { id: lock.id, marks, parts: sealed.slice(0, 2) })).wanted).toEqual(marks.slice(2).map(([part]) => part));
    expect(await anna.call("access_link")).toMatchObject({ syncedAt: 0 });
    // Half a copy isn't told: it would be wrong.
    expect(await read()).toMatchObject({ status: 404, body: expect.stringContaining("nothing to read here yet") });
    world.wait(5);
    expect(await anna.call("access_copy", { id: lock.id, marks, parts: sealed.slice(2) })).toEqual({ wanted: [], at: world.now });
    expect((await read()).status).toBe(200);
  });

  it("takes nothing that isn't locked, or isn't what it is said to be", async () => {
    const lock = await lockOf(SECRET);
    await anna.call("access_link", { set: "on", id: lock.id });
    const mark = await lock.mark("2026-12", "[]");
    const sealed = await lock.seal("2026-12", "[]");
    for (const wrong of [
      { marks: [["2026-13", mark]] }, { marks: [["2026-12", "x"]] }, { marks: [["2026-12"]] }, { marks: "2026-12" }, {},
      { marks: [["2026-12", mark]], parts: [["2026-12", mark, "[1,2]"]] }, { marks: [["2026-12", mark]], parts: [["2026-11", mark, sealed]] },
      { marks: [["2026-12", mark]], parts: [["2026-12", mark.replace(/^./, (digit) => (digit === "a" ? "b" : "a")), sealed]] },
      { marks: [["2026-12", mark]], parts: [["2026-12", mark, `z${"A".repeat(700_000)}`]] },
    ]) expect(await code(anna.call("access_copy", { id: lock.id, ...wrong })), JSON.stringify(wrong).slice(0, 80)).toMatch(/^bad_request: (marks|parts)$/);
    expect(world.rows("SELECT * FROM access_parts")).toEqual([]);
  });

  it("can't be read by whoever has the database: neither the secret is in it nor anything of the expenses", async () => {
    await given(anna);
    await read();
    const all = world.rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").flatMap(({ name }) => world.rows(`SELECT * FROM "${name}"`));
    const dump = JSON.stringify(all);
    expect(dump).toContain(await accessId(SECRET));
    for (const word of [SECRET, "Maxi", "Mario", "Кот", "Boris\"", "240000"]) expect(dump.includes(word), word).toBe(word === "Boris\"");
  });
});

describe("the page an AI begins with", () => {
  it("tells this month and the last one, the months, the debts, the latest expenses, and where the rest is", async () => {
    await given(anna);
    const page = await read();
    expect([page.status, page.form]).toEqual([200, "text"]);
    const lines = page.body.split("\n");
    for (const line of [
      "# My expenses in Non Bank",
      "Read only: nothing can be changed here. As of 22 December 2026 at 13:00 (Europe/Belgrade). Totals are in EUR.",
      "## This month: December 2026", "Spent: 47.76 EUR + 5 GEL", "- Food: 25 EUR + 5 GEL", "- Groceries: 12.50 EUR", "Received: 2400 EUR",
      "## Last month: November 2026", "Spent: 3 EUR",
      "2026-12 | 47.76 EUR + 5 GEL | 2400 EUR | Food 25 EUR + 5 GEL, Groceries 12.50 EUR, Transport 10.26 EUR",
      "I am owed: 75.77 EUR", "- Mila: 75.77 EUR", "I owe: 26.41 EUR", "- Boris: 16.15 EUR + 1200 RSD",
      "2026-12-22 09:05 | -12.50 EUR | Maxi | Groceries |",
      "2026-12-21 20:30 | -25 EUR | Dinner / at Mario’s | Food | my share of 75 EUR; who paid: me, Boris; with: Mila, Boris; group: Weekend crew; note: with wine",
      "2026-12-21 08:00 | -1200 RSD | — | Transport | ≈ 10.26 EUR",
      "2026-12-05 12:00 | +2400 EUR | December | Salary |",
    ]) expect(lines).toContain(line);
    // What is dated ahead hasn't happened, and what is older than a year is in the lists only.
    expect(page.body).not.toMatch(/Not yet|Fireworks/);
    // The addresses are whole, short enough for every AI, and lead somewhere.
    const addresses = [...page.body.matchAll(/https:\S+/g)].map(([address]) => address);
    expect(addresses).toHaveLength(9);
    for (const address of addresses) {
      expect(address.length).toBeLessThan(250);
      const { pathname, searchParams } = new URL(address);
      expect(pathname.startsWith(`/api/${SECRET}`)).toBe(true);
      expect((await read(pathname.slice(`/api/${SECRET}`.length), { query: Object.fromEntries(searchParams) })).status, address).toBe(200);
    }
  });

  it("gives out other addresses once there is something new, so that nobody keeps the old pages", async () => {
    await given(anna);
    const again = async () => /This page again.*: (\S+)/.exec((await read()).body)![1]!;
    const first = await again();
    expect(await again()).toBe(first);
    world.wait(60);
    await bring(anna, SECRET, partsOf(ROWS.slice(2)));
    const second = await again();
    expect(second).not.toBe(first);
    // Another day, and "today" is another thing.
    world.wait(86_400);
    expect(await again()).not.toBe(second);
  });

  it("speaks the user's language, and writes amounts so that they can't be misread in any of them", async () => {
    await given(anna, { of: about({ language: "ru", categories: { ...about().categories, food: "Еда", groceries: "Продукты" } }) });
    const { body } = await read();
    for (const line of ["# Мои траты в Non Bank", "## Этот месяц: декабрь 2026 г.", "- Продукты: 12.50 EUR", "Мне должны: 75.77 EUR", "Мои долги: 26.41 EUR"]) expect(body.split("\n")).toContain(line);
    expect((await read("/spent/today")).body).toBe("Потрачено сегодня: 12,50\u00a0€\n");
    expect((await read("/spent/2026-12", { query: { category: "еда" } })).body).toMatch(/^Потрачено за декабрь 2026 г\., Еда: 25\u00a0€ \+ 5\u00a0\S+\n$/);
    expect((await read("/spent/2026")).body).toMatch(/^Потрачено за 2026 год: /);
    for (const language of ["de", "es", "fr", "xx"]) {
      await given(anna, { of: about({ language }) });
      for (const path of ["", "/expenses/all", "/debts", "/spent/last-week"]) expect(await read(path), `${language} ${path}`).toMatchObject({ status: 200, body: expect.not.stringMatching(/undefined|NaN|\[object|Invalid/) });
    }
  });

  it("is there for somebody with nothing in it", async () => {
    await given(anna, { rows: [], of: about({ debts: [], rates: null, zone: "", groups: {}, people: {}, categories: {} }) });
    const { body } = await read();
    for (const line of ["Spent: 0 EUR", "No open debts.", "Nothing here for this time."]) expect(body.split("\n")).toContain(line);
    expect(body).toContain("(UTC)");
    expect((await read("/spent/all")).body).toBe("Spent in all: €0\n");
    expect(await json("/expenses/all.json")).toMatchObject({ count: 0, expenses: [], next: null });
    expect((await read("/expenses/all.csv")).body.trim().split("\r\n")).toHaveLength(1);
  });
});

describe("the expenses of a period", () => {
  it("are the ones of its days where the user is", async () => {
    await given(anna);
    const titles = async (path: string, query = {}) => (await json(`/expenses/${path}.json`, query)).expenses.map(({ id }: { id: string }) => id);
    expect(await titles("today")).toEqual(["e6"]);
    expect(await titles("yesterday")).toEqual(["s1", "e5"]);
    expect(await titles("week")).toEqual(["e6", "s1", "e5"]);
    expect(await titles("month")).toEqual(["e6", "s1", "e5", "e4", "e3"]);
    expect(await titles("last-month")).toEqual(["e2"]);
    expect(await titles("2026-11-30..2026-12-01")).toEqual(["e3", "e2"]);
    expect(await titles("last-year")).toEqual(["e1"]);
    expect(await titles("all")).toEqual(["e6", "s1", "e5", "e4", "e3", "e2", "e1"]);
    // Half an hour before midnight in London it is the next day in Belgrade, and what was dated ahead is there in its time.
    world.ms = Date.UTC(2026, 11, 31, 23, 30);
    expect(await titles("today")).toEqual([]);
    expect(await titles("yesterday")).toEqual(["ahead"]);
    expect(await titles("last-year")).toHaveLength(7);
  });

  it("are looked through by category, and by words as people type them", async () => {
    await given(anna);
    const titles = async (query: Asked["query"]) => (await json("/expenses/all.json", query)).expenses.map(({ id }: { id: string }) => id);
    expect(await titles({ category: "food" })).toEqual(["s1", "e3"]);
    expect(await titles({ category: "Food" })).toEqual(["s1", "e3"]);
    expect(await titles({ category: "кот елкин" })).toEqual(["e2"]);
    expect(await titles({ search: "КОФЕ ЕЩЕ" })).toEqual(["e2"]);
    // In the note, of a friend who was there, and of the group.
    for (const search of ["wine", "mila", "weekend"]) expect(await titles({ search }), search).toEqual(["s1"]);
    expect(await titles({ q: "maxi" })).toEqual(["e6"]);
    expect(await titles({ search: "nothing like it" })).toEqual([]);
    expect((await read("/expenses/all", { query: { category: "food", search: "mario" } })).body).toContain("\nOnly category: Food, with the words: mario.\n");
    expect(await read("/expenses/all", { query: { category: "Nope" } })).toMatchObject({ status: 400, body: "There is no category “Nope”. There are these: Groceries, Food, Transport, Salary, Other, Кот Ёлкин\n" });
    expect(await read("/expenses/soon.json")).toMatchObject({ status: 400, form: "json", body: expect.stringMatching(/^\{"error":"“soon” is no period/) });
  });

  it("are data for a program, with every amount as the number it is", async () => {
    await given(anna);
    const all = await json("/expenses/month.json");
    expect(all).toMatchObject({
      asOf: "2026-12-22T13:00", timeZone: "Europe/Belgrade", currency: "EUR", from: "2026-12-01", to: "2026-12-31", count: 5, next: null,
      spent: { amount: 47.76, currency: "EUR", notConverted: [{ amount: 5, currency: "GEL" }] }, received: { amount: 2400, currency: "EUR" },
    });
    expect(all.categories[0]).toEqual({ category: "Food", spent: { amount: 25, currency: "EUR", notConverted: [{ amount: 5, currency: "GEL" }] } });
    expect(all.expenses[1]).toEqual({
      id: "s1", date: "2026-12-21", time: "20:30", type: "share", title: "Dinner | at\nMario’s", category: "Food", amount: 25, currency: "EUR", inMainCurrency: 25, note: "with wine",
      share: { of: 75, paidBy: ["me", "Boris"], with: ["Mila", "Boris"], group: "Weekend crew" },
    });
    expect(all.expenses[2]).toMatchObject({ amount: 1200, currency: "RSD", inMainCurrency: 10.26 });
    expect(all.expenses[4]).toMatchObject({ currency: "GEL", inMainCurrency: null });
    expect(await json(".json")).toMatchObject({ thisMonth: { month: "2026-12" }, lastMonth: { month: "2026-11", spent: { amount: 3 } }, debts: { iOwe: [{ person: "Boris", amounts: [{ amount: 16.15 }, { amount: 1200, currency: "RSD" }] }] } });
    expect(await json("/debts.json")).toMatchObject({ owedToMe: [{ person: "Mila", amounts: [{ amount: 75.77, currency: "EUR" }] }] });
  });

  it("are a table for a spreadsheet, in which nothing somebody typed is a formula", async () => {
    await given(anna);
    const page = await read("/expenses/all.csv");
    expect([page.status, page.form]).toEqual([200, "csv"]);
    const [head, ...rows] = page.body.trim().split("\r\n");
    expect(head).toBe("date,type,title,category,amount,currency,main_amount,main_currency,total,paid_by,with,group,note");
    expect(rows).toHaveLength(7);
    expect(rows[0]).toBe("2026-12-22 09:05,expense,Maxi,Groceries,12.5,EUR,12.5,EUR,,,,,");
    expect(rows[1]).toBe("2026-12-21 20:30,share,\"Dinner | at\nMario’s\",Food,25,EUR,25,EUR,75,\"me, Boris\",\"Mila, Boris\",Weekend crew,with wine");
    expect(rows[5]).toMatch(/,'=1\+1$/);
    // There is a table only of what is one.
    expect(await read("/debts.csv")).toMatchObject({ status: 404, form: "text" });
  });

  it("come in pages when there are many, and none is lost between them", async () => {
    const rows = Array.from({ length: 1450 }, (_, at): AccessRow => {
      const day = new Date(Date.UTC(2026, 11, 22) - at * 6 * 3_600_000).toISOString().slice(0, 16);
      return { id: `e${at}`, at: day, type: "expense", title: `Thing ${at} ${"x".repeat(at % 90)}`, category: "food", amount: 100 + at, currency: "EUR", ...(at % 9 === 0 && { note: "n".repeat(900) }) };
    });
    await given(anna, { rows });
    const seen: string[] = [];
    let next: string | undefined = "https://site.test/x?";
    let path = "/expenses/all";
    let query: Record<string, string> = { search: "thing" };
    let count = 0;
    for (; next; count++) {
      const { body, status } = await read(path, { query });
      expect(status).toBe(200);
      expect(body.length).toBeLessThan(20_000);
      // What they all come to is said once, before the first of them.
      expect(/^Spent: /m.test(body)).toBe(count === 0);
      seen.push(...[...body.matchAll(/ \| Thing (\d+) /g)].map(([, at]) => at!));
      next = /The next ones: (\S+)/.exec(body)?.[1];
      if (!next) break;
      const url = new URL(next);
      path = url.pathname.slice(`/api/${SECRET}`.length);
      query = Object.fromEntries(url.searchParams);
    }
    expect(seen).toEqual(rows.map((_, at) => String(at)));
    // A page past the last is the last, and what is no number is the first.
    expect((await read("/expenses/all", { query: { page: "999" } })).body).toContain(" of 1450");
    expect((await read("/expenses/all", { query: { page: "x" } })).body).toContain(": 1–");
    const first = await json("/expenses/all.json");
    const second = await json("/expenses/all.json", { page: "2" });
    expect([first.count, first.expenses.length, second.expenses.length, second.next]).toEqual([1450, 1000, 450, null]);
    expect(first.next).toMatch(/\/expenses\/all\.json\?page=2&v=/);
    expect((await read("/expenses/all.csv")).body.trim().split("\r\n")).toHaveLength(1451);
    expect((await read()).body.length).toBeLessThan(20_000);
  });
});

describe("what was spent, in one sentence", () => {
  it("can be shown or said as it is", async () => {
    await given(anna);
    const said = async (period: string, query: Asked["query"] = {}) => (await read(`/spent/${period}`, { query })).body.trimEnd();
    expect(await said("today")).toBe("Spent today: €12.50");
    expect(await said("2026-12-21")).toBe("Spent on 21 December 2026: €35.26");
    expect(await said("2026-11")).toBe("Spent in November 2026: €3");
    expect(await said("last-year")).toBe("Spent last year: €40");
    expect(await said("2026-12-01..2026-12-21")).toBe("Spent from 1 December 2026 to 21 December 2026: €35.26 + ₾5");
    expect(await said("month", { category: "Groceries" })).toBe("Spent this month, Groceries: €12.50");
    // This month, when nothing is said.
    expect((await read("/spent")).body).toBe((await read("/spent/month")).body);
    expect(await json("/spent/today.json")).toMatchObject({ from: "2026-12-22", to: "2026-12-22", spent: { amount: 12.5, currency: "EUR" } });
  });

  it("says from when it is, when the app hasn't been opened since", async () => {
    await given(anna);
    world.wait(86_400);
    expect((await read("/spent/today")).body).toBe("Spent today: €0. As of 22 December 2026 at 13:00 (Europe/Belgrade).\n");
    // Of a time before that all is known.
    expect((await read("/spent/2026-12-21")).body).toBe("Spent on 21 December 2026: €35.26\n");
  });
});

describe("periods", () => {
  it("are found by their names and by dates", () => {
    const of = (text: string, today = "2026-12-29") => {
      const period = periodOf(text, today);
      return period && `${period.from} ${period.to}`;
    };
    expect(NAMED.map((name) => of(name))).toEqual([
      "2026-12-29 2026-12-29", "2026-12-28 2026-12-28", "2026-12-28 2027-01-03", "2026-12-21 2026-12-27", "2026-12-01 2026-12-31", "2026-11-01 2026-11-30",
      "2026-01-01 2026-12-31", "2025-01-01 2025-12-31", "0001-01-01 2026-12-29",
    ]);
    // A Sunday ends its week, and January comes after December.
    expect([of("week", "2026-12-27"), of("last-month", "2027-01-31"), of("month", "2028-02-10")]).toEqual(["2026-12-21 2026-12-27", "2026-12-01 2026-12-31", "2028-02-01 2028-02-29"]);
    expect(["2026", "2026-11", "2026-11-28", "2026-11-03..2026-11-17", "2026-09..2026-11", "2026-11..2026-09-05", " This month ", "LAST_WEEK"].map((text) => of(text))).toEqual([
      "2026-01-01 2026-12-31", "2026-11-01 2026-11-30", "2026-11-28 2026-11-28", "2026-11-03 2026-11-17", "2026-09-01 2026-11-30", "2026-09-05 2026-11-30", "2026-12-01 2026-12-31", "2026-12-21 2026-12-27",
    ]);
    for (const text of ["", "soon", "2026-13", "2026-11-31", "2026-1", "0000", "2026-11-01..", "..", "a..b", "2026..2027..2028", "constructor", "__proto__"]) expect(of(text), text).toBeNull();
  });
});

describe("whoever asks", () => {
  it("is the user themselves, in the app: they see what others will, and that isn't taken for a reading", async () => {
    await given(anna);
    const { text } = await anna.call("access_read", { secret: SECRET });
    expect((await anna.call("access_link"))!.readAt).toBe(0);
    expect(world.rows("SELECT * FROM stats WHERE event = 'access_read'")).toEqual([]);
    expect(text).toBe((await read()).body);
    expect((await anna.call("access_link"))!.readAt).toBe(world.now);
    // Only their own: somebody else's address isn't opened with one's own name.
    expect(await code(boris.call("access_read", { secret: SECRET }))).toBe("not_found: secret");
    expect(await code(anna.call("access_read", { secret: OTHER }))).toBe("not_found: secret");
    expect(await code(anna.call("access_read", { secret: "x" }))).toMatch(/^bad_request/);
  });

  it("is told in words why there is nothing", async () => {
    expect(await read("", { lang: "ru" })).toEqual({ status: 404, form: "text", body: "По этой ссылке ничего нет, или уже нет. Нужная ссылка есть в Non Bank: Настройки → ИИ и API.\n" });
    expect(await read("/expenses/month.json")).toMatchObject({ status: 404, form: "json", body: expect.stringContaining('{"error":"There is nothing behind this link') });
    await given(anna);
    expect(await read("/something")).toMatchObject({ status: 404, body: expect.stringContaining("/expenses/month") });
    expect(await read("/expenses/month/2026")).toMatchObject({ status: 404 });
    expect(await read("/expenses/%E0%A4%A")).toMatchObject({ status: 400 });
    // The ways an address gets written by hand.
    for (const path of ["/", "/expenses", "/expenses/", "/Expenses/Month", "/expenses/month.txt", "/expenses/month/"]) expect((await read(path)).status, path).toBe(200);
  });

  it("in a browser gets a page to read, on which nothing somebody typed is anything but text", async () => {
    await given(anna, { rows: [{ ...ROWS[1]!, title: "<img src=x onerror=alert(1)>", note: "https://evil.test/\"><script>" }] });
    const { form, body } = await read("", { browser: true });
    expect(form).toBe("html");
    expect(body).toContain("<h2>This month: December 2026</h2>");
    expect(body).toMatch(/<a href="https:\/\/site\.test\/api\/[^"]+\/expenses\/month\?v=\w+">/);
    expect(body).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(body).not.toMatch(/<img|<script/);
    // Data stay data there.
    expect(await read("/debts.json", { browser: true })).toMatchObject({ form: "json" });
    expect(setAsPage("a<b", "# x\n\ny")).toContain("<title>a&lt;b</title>");
  });

  it("is counted, and is stopped when it is far too often", async () => {
    await given(anna);
    expect((await anna.call("access_link"))?.readAt).toBe(0);
    await read("", { peek: true });
    expect((await anna.call("access_link"))?.readAt).toBe(0);
    for (let i = 0; i < 119; i++) await read("/debts");
    expect((await anna.call("access_link"))?.readAt).toBe(world.now);
    // By the minute, not by the page.
    expect(world.rows("SELECT event, n FROM stats WHERE event LIKE 'access%' ORDER BY event")).toEqual([{ event: "access_on", n: 1 }, { event: "access_read", n: 1 }]);
    expect((await read("/debts")).status).toBe(200);
    expect(await read("/debts")).toMatchObject({ status: 429, body: "That was too often. Try again in a few minutes.\n" });
    world.wait(5);
    expect((await read("/debts")).status).toBe(200);
  });
});

describe("the connector", () => {
  const NOW = "2026-07-28";
  const meta = { "io.modelcontextprotocol/protocolVersion": NOW, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" } };
  /** A message of today's kind, which says all about itself, and its headers. */
  const modern = (method: string, params: Record<string, unknown> = {}, headers: { version?: string | null; method?: string | null; name?: string | null } = {}) => talk(world.platform, SECRET, {
    body: { jsonrpc: "2.0", id: 7, method, params: { ...params, _meta: meta } }, version: NOW, method, name: typeof params.name === "string" ? params.name : null, ...headers,
  });
  /** And one of the kind before. */
  const earlier = (method: string, params?: Record<string, unknown>, version: string | null = "2025-11-25", id: number | string | null = 7) => talk(world.platform, SECRET, {
    body: { jsonrpc: "2.0", ...(id !== null && { id }), method, ...(params && { params }) }, version, method: null, name: null,
  });
  const text = (reply: Awaited<ReturnType<typeof talk>>) => (reply.body as { result: { content: { text: string }[]; isError: boolean } }).result;

  it("answers a client of today without anything being agreed on before", async () => {
    await given(anna);
    expect(await modern("server/discover")).toMatchObject({ status: 200, body: { jsonrpc: "2.0", id: 7, result: { resultType: "complete", supportedVersions: [NOW], capabilities: { tools: {} }, cacheScope: "private" } } });
    const { status, body } = await modern("tools/list") as { status: number; body: { result: { tools: { name: string; inputSchema: { type: string }; annotations: object }[]; ttlMs: number; resultType: string } } };
    expect([status, body.result.resultType, body.result.ttlMs]).toEqual([200, "complete", 3_600_000]);
    expect(body.result.tools.map(({ name }) => name)).toEqual(["overview", "list_expenses", "spent", "debts"]);
    for (const { inputSchema, annotations } of body.result.tools) {
      expect(inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      expect(annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
    const overview = await modern("tools/call", { name: "overview", arguments: {} });
    expect(text(overview)).toMatchObject({ resultType: "complete", isError: false });
    expect(`${text(overview).content[0]!.text}\n`).toBe((await read()).body);
    expect(text(await modern("tools/call", { name: "spent", arguments: { period: "2026-12", category: "Groceries" } })).content[0]!.text).toBe("Spent in December 2026, Groceries: €12.50");
    expect(text(await modern("tools/call", { name: "list_expenses", arguments: { period: 2025 } })).content[0]!.text).toContain("Fireworks");
    expect(text(await modern("tools/call", { name: "debts" })).content[0]!.text).toContain("- Mila: 75.77 EUR");
  });

  it("answers a client of the kind before, whichever version it asks for", async () => {
    await given(anna);
    for (const [asked, got] of [["2025-06-18", "2025-06-18"], ["2024-11-05", "2024-11-05"], ["2099-01-01", "2025-11-25"]]) {
      const { status, body } = await earlier("initialize", { protocolVersion: asked, capabilities: {}, clientInfo: { name: "x", version: "1" } }, null);
      expect(status).toBe(200);
      expect((body as { result: object }).result).toEqual({ protocolVersion: got, capabilities: { tools: {} }, serverInfo: { name: "non-bank", title: "Non Bank", version: "1.0.0" }, instructions: expect.stringContaining("read only") });
    }
    expect(await earlier("notifications/initialized", undefined, "2025-06-18", null)).toEqual({ status: 202, body: null });
    expect(await earlier("ping")).toEqual({ status: 200, body: { jsonrpc: "2.0", id: 7, result: {} } });
    // One that says no version is one of the first.
    const list = await earlier("tools/list", undefined, null, "a");
    expect(list).toMatchObject({ status: 200, body: { id: "a", result: { tools: { length: 4 } } } });
    expect((list.body as { result: object }).result).not.toHaveProperty("resultType");
    expect(text(await earlier("tools/call", { name: "spent", arguments: {} }))).toEqual({ content: [{ type: "text", text: "Spent this month: €47.76 + ₾5" }], isError: false });
  });

  it("shows the user which service has got through, before anything is asked, and when", async () => {
    await given(anna);
    const linked = async () => (await anna.call("access_link"))!.linked;
    const called = (name: string) => ({ protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name, version: "1" } });
    expect(await linked()).toEqual({});
    await earlier("initialize", called("claude-ai"), null);
    const first = world.now;
    expect(await linked()).toEqual({ claude: first });
    // By the minute, as reading is; and what is asked in between by nobody in particular is nobody's.
    world.wait(30);
    await earlier("initialize", called("Anthropic/ClaudeAI"), null);
    await earlier("tools/list");
    await earlier("ping");
    expect(await linked()).toEqual({ claude: first });
    world.wait(30);
    await earlier("initialize", called("claude-code"), null);
    await earlier("initialize", called("openai-mcp"), null);
    await earlier("initialize", called("cursor"), null);
    await earlier("initialize", undefined, null);
    expect(await linked()).toEqual({ claude: world.now, chatgpt: world.now, other: world.now });
    expect(world.rows("SELECT event, n FROM stats WHERE event LIKE 'access%' ORDER BY event")).toEqual([{ event: "access_linked", n: 4 }, { event: "access_on", n: 1 }]);
    // Connected isn't read: that comes with the first question.
    expect((await anna.call("access_link"))!.readAt).toBe(0);
    // One of today's says who it is with every message.
    world.wait(60);
    const today = { ...meta, "io.modelcontextprotocol/clientInfo": { name: "ChatGPT", version: "1" } };
    await talk(world.platform, SECRET, { body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: today } }, version: NOW, method: "tools/list", name: null });
    await modern("server/discover");
    expect(await linked()).toEqual({ claude: world.now - 60, chatgpt: world.now, other: world.now });
    // A new link is one nobody has connected by.
    await anna.call("access_link", { set: "on", id: await accessId(OTHER) });
    expect(await linked()).toEqual({});
  });

  it("says what is wrong with a message the way the protocol has it", async () => {
    await given(anna);
    const failed = async (reply: ReturnType<typeof talk>) => {
      const { status, body } = await reply;
      return [status, (body as { error?: { code: number } }).error?.code];
    };
    expect(await failed(modern("tools/list", {}, { version: null }))).toEqual([400, -32020]);
    expect(await failed(modern("tools/list", {}, { version: "2025-11-25" }))).toEqual([400, -32020]);
    expect(await failed(modern("tools/list", {}, { method: "tools/call" }))).toEqual([400, -32020]);
    expect(await failed(modern("tools/call", { name: "debts" }, { name: null }))).toEqual([400, -32020]);
    expect(await failed(modern("nothing/such"))).toEqual([404, -32601]);
    expect(await failed(modern("initialize"))).toEqual([404, -32601]);
    expect(await failed(modern("tools/call", { name: "add_expense" }))).toEqual([200, -32602]);
    expect(await failed(earlier("tools/list", {}, NOW))).toEqual([400, -32602]);
    expect(await failed(earlier("tools/list", {}, "1999-01-01"))).toEqual([400, -32022]);
    expect(await failed(earlier("nothing/such"))).toEqual([200, -32601]);
    const tomorrow = { ...meta, "io.modelcontextprotocol/protocolVersion": "2030-01-01" };
    const later = await talk(world.platform, SECRET, { body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: tomorrow } }, version: "2030-01-01", method: "tools/list", name: null });
    expect(later).toMatchObject({ status: 400, body: { error: { code: -32022, data: { supported: expect.arrayContaining([NOW, "2025-11-25"]), requested: "2030-01-01" } } } });
    for (const body of [null, "x", [], [{ jsonrpc: "2.0", id: 1, method: "ping" }], { id: 1, method: "ping" }, { jsonrpc: "2.0", id: 1 }]) {
      expect(await talk(world.platform, SECRET, { body, version: null, method: null, name: null }), JSON.stringify(body)).toMatchObject({ status: 400, body: { error: { code: -32600 } } });
    }
    // An answer to something, though nothing was asked from here.
    expect(await talk(world.platform, SECRET, { body: { jsonrpc: "2.0", id: 1, result: {} }, version: null, method: null, name: null })).toEqual({ status: 202, body: null });
  });

  it("tells the model when it has asked for what isn't there, and nobody anything at an address that is nobody's", async () => {
    expect(await earlier("tools/list")).toMatchObject({ status: 404, body: { error: { code: -32001 } } });
    expect(await earlier("tools/call", { name: "overview" })).toMatchObject({ status: 404 });
    await anna.call("access_link", { set: "on", id: await accessId(SECRET) });
    // The address is there, the expenses aren't yet.
    expect((await earlier("tools/list")).status).toBe(200);
    expect(text(await earlier("tools/call", { name: "overview" }))).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("Open Non Bank") }] });
    await bring(anna, SECRET, partsOf(ROWS));
    expect(text(await earlier("tools/call", { name: "spent", arguments: { period: "soon" } }))).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("last-month") }] });
    expect(text(await earlier("tools/call", { name: "list_expenses", arguments: { category: "Nope" } }))).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("Groceries") }] });
  });
});
