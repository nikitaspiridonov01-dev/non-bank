import { beforeEach, describe, expect, it } from "vitest";
import { balances, mergeMembers } from "../../core/src/index.ts";
import { type PlannedSplit, planImport, readForeign } from "../../core/src/exchange/index.ts";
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

/** A group as Splitwise writes it out. */
const FILE = [
  "Date,Description,Category,Cost,Currency,Anna,Boris,Gleb",
  "",
  "2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00,0.00",
  "2026-07-08,Dinner,Dining out,90.00,EUR,60.00,-30.00,-30.00",
  "2026-08-30,Boris paid Anna,Payment,27.00,EUR,-27.00,27.00,0.00",
  "2026-09-01,Gleb paid Boris,Payment,5.00,EUR,0.00,-5.00,5.00",
  "",
  "2026-11-28,Total balance, , ,EUR,30.00,-5.00,-25.00",
  "",
].join("\n");

/** The splits the file comes to for whoever reads it, with its three people being `who`. */
function plan(me: User, who: readonly string[]): PlannedSplit[] {
  const { splits, left } = planImport(readForeign(FILE)!, {
    who, me: me.id, currency: "EUR", now: world.now,
    kindOf: () => ({ category: "general", emoji: "🧾" }), handed: (from, to) => `${from} paid ${to}`,
  });
  expect(left).toBe(0);
  return splits;
}

async function debts(user: User): Promise<Record<string, Record<string, number>>> {
  const { splits, people } = await user.everything();
  const ids = new Map(people.flatMap((p) => p.aliases.map((alias) => [alias, p.id] as const)));
  const names = new Map(people.map((p) => [p.id, p.name]));
  const current = splits.map((s) => ({ ...s, members: mergeMembers(s.members, (id) => ids.get(id) ?? id) }));
  return Object.fromEntries([...balances(current, user.id, world.now)].map(([id, sums]) => [names.get(id) ?? id, sums]));
}

const BORYA = "pBorya0000001";
const GLEB = "pGleb00000001";

describe("splits from the file of another app", () => {
  beforeEach(async () => {
    await anna.call("person_save", { name: "Borya", as: BORYA });
    await anna.call("person_save", { name: "Gleb", as: GLEB });
  });

  it("are added once, however often the file is read", async () => {
    const splits = plan(anna, [anna.id, BORYA, GLEB]);
    expect(await anna.call("import_file", { splits })).toEqual({ added: 4, known: 0, unseen: 0 });
    expect(await anna.call("import_file", { splits })).toEqual({ added: 0, known: 4, unseen: 0 });
    const all = await anna.everything();
    expect(all.splits.map((s) => [s.kind, s.mode, s.title, s.total]).sort()).toEqual([
      ["expense", "amounts", "Gleb paid Boris", 500], ["expense", "equal", "Soap", 600], ["expense", "equal", "Dinner", 9000], ["payback", "amounts", "", 2700],
    ].sort());
    // Anna and Borya are square: three for the soap, thirty for the dinner, twenty-seven handed over.
    expect(await debts(anna)).toEqual({ Borya: {}, Gleb: { EUR: 3000 } });
    // Nobody was told about each of them, and nobody is here to be told about all of them.
    world.wait(600);
    expect(await world.messages()).toEqual([]);
    // Counted apart from what comes from the iPhone app.
    expect(world.rows<{ event: string; n: number }>("SELECT event, n FROM stats WHERE event LIKE 'splits%'")).toEqual([{ event: "splits_from_files", n: 4 }]);
  });

  it("are kept under the name of whoever brought them: the same file read by two people is two histories", async () => {
    const hers = plan(anna, [anna.id, BORYA, GLEB]);
    await anna.call("import_file", { splits: hers });
    const [ann, gleb] = [(await boris.call("person_save", { name: "Ann" })).id, (await boris.call("person_save", { name: "Gleb" })).id];
    const his = plan(boris, [ann, boris.id, gleb]);
    // What the file says of a split is the same for both.
    expect(his.map((s) => s.id)).toEqual(hers.map((s) => s.id));
    expect(await boris.call("import_file", { splits: his })).toEqual({ added: 4, known: 0, unseen: 0 });
    expect(world.rows<{ id: string }>("SELECT id FROM splits ORDER BY id").map((row) => row.id)).toEqual(
      [...hers.map((s) => `x${s.id}-1`), ...his.map((s) => `x${s.id}-2`)].sort(),
    );
    expect((await anna.everything()).splits).toHaveLength(4);
    // Square with Ann; the five Gleb handed him are Gleb's to get back.
    expect(await debts(boris)).toEqual({ Ann: {}, Gleb: { EUR: -500 } });
    // Nobody of his history has come into hers.
    expect((await anna.everything()).people.map((p) => p.name)).toEqual(["Anna", "Borya", "Gleb"]);
  });

  it("are seen by a friend who is here, who gets one message about all of them", async () => {
    // Boris joins as Borya through a split they have.
    await anna.split("split001", [[anna.id, 1000, 500], [BORYA, 0, 500]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    await world.messages();

    const splits = plan(anna, [anna.id, boris.id, GLEB]);
    expect(await anna.call("import_file", { splits: splits.slice(0, 2) })).toEqual({ added: 2, known: 0, unseen: 0 });
    world.wait(30);
    expect(await anna.call("import_file", { splits })).toEqual({ added: 2, known: 2, unseen: 0 });
    expect(await world.messages()).toEqual([]);
    world.wait(46);
    expect(await world.messages()).toEqual([{
      to: 2, text: "📥 <b>Anna</b> brought their history from another app, with 4 splits you are in. They are in your list now.",
      buttons: [{ text: "Open", url: "https://t.me/test_bot?startapp=home" }],
    }]);
    expect((await boris.everything()).splits).toHaveLength(5);
    // Five for the first split; the rest is square, but for the five Gleb handed him.
    expect(await debts(boris)).toEqual({ Anna: { EUR: -500 }, Gleb: { EUR: -500 } });
  });

  it("count a friend added by name who has joined since as the person they are", async () => {
    await anna.split("split001", [[anna.id, 1000, 500], [BORYA, 0, 500]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    // The app of a moment ago still has the old name for him, and a file may have him twice.
    const [soap, dinner] = plan(anna, [anna.id, BORYA, boris.id]);
    expect(await anna.call("import_file", { splits: [soap, dinner] })).toEqual({ added: 2, known: 0, unseen: 0 });
    const all = await anna.everything();
    expect(all.splits.filter((s) => /^x[0-9a-z]+-1$/.test(s.id)).map((s) => s.members).sort((a, b) => a[0]!.paid - b[0]!.paid)).toEqual([
      [{ id: anna.id, paid: 0, owed: 300 }, { id: boris.id, paid: 600, owed: 300 }],
      [{ id: anna.id, paid: 9000, owed: 3000 }, { id: boris.id, paid: 0, owed: 6000 }],
    ]);
  });

  it("are one split for two friends who both bring the file", async () => {
    await anna.split("split001", [[anna.id, 1000, 500], [BORYA, 0, 500]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    // Anna is first, and Boris is in all four of hers.
    expect(await anna.call("import_file", { splits: plan(anna, [anna.id, boris.id, GLEB]) })).toEqual({ added: 4, known: 0, unseen: 0 });
    world.wait(600);
    await world.messages();
    const before = await debts(boris);
    // His file says the same of the same rows, whoever Gleb is to him: nothing is counted twice.
    await boris.call("person_save", { name: "Gleb", as: "pGleb00000002" });
    const his = plan(boris, [anna.id, boris.id, "pGleb00000002"]);
    expect(await boris.call("import_file", { splits: his })).toEqual({ added: 0, known: 4, unseen: 0 });
    expect(await debts(boris)).toEqual(before);
    expect((await anna.everything()).splits).toHaveLength(5);
    world.wait(600);
    expect(await world.messages()).toEqual([]);

    // What Anna deletes of hers is not there to stand for his: he brings it, and she sees it as his.
    const soap = (await anna.everything()).splits.find((s) => s.title === "Soap")!;
    await anna.call("split_delete", { id: soap.id, base: soap.version });
    expect(await boris.call("import_file", { splits: his })).toEqual({ added: 1, known: 3, unseen: 0 });
    expect((await anna.everything()).splits.filter((s) => s.title === "Soap").map((s) => s.id)).toEqual([`${soap.id.slice(0, -2)}-2`]);
    expect(await debts(boris)).toEqual(before);
  });

  it("are left out where a friend in them has them and knows the user by another name, and the user is told", async () => {
    // Boris is here as the Bob of Anna's list; the Borya of her file is somebody who is not, as far as she knows.
    await anna.call("person_save", { name: "Bob", as: "pBob000000001" });
    await anna.split("split001", [[anna.id, 1000, 500], ["pBob000000001", 0, 500]]);
    await boris.join((await anna.call("invite_create", { split: "split001" })).token);
    expect(await anna.call("import_file", { splits: plan(anna, [anna.id, BORYA, GLEB]) })).toEqual({ added: 4, known: 0, unseen: 0 });
    // The rows with Anna are in her list already, where he can't see them. What Gleb handed him is between him and a Gleb of his own.
    await boris.call("person_save", { name: "Gleb", as: "pGleb00000002" });
    expect(await boris.call("import_file", { splits: plan(boris, [anna.id, boris.id, "pGleb00000002"]) })).toEqual({ added: 1, known: 0, unseen: 3 });
    expect(await debts(boris)).toEqual({ Anna: { EUR: -500 }, Gleb: { EUR: -500 } });
    // Anna's own count is as it was: three with Borya settled, thirty from Gleb.
    expect(await debts(anna)).toEqual({ Bob: { EUR: 500 }, Borya: {}, Gleb: { EUR: 3000 } });

    // A row neither of the two is in is somebody else's to bring: Anna has it, and Boris is not told of what is not his.
    const carol = world.user(3, "Carol");
    await carol.call("sync");
    await carol.join((await anna.call("invite_create", { split: (await anna.everything()).splits.find((s) => s.total === 9000)!.id })).token, "Gleb");
    await carol.call("person_save", { name: "Borya", as: "pBorya0000003" });
    expect(await carol.call("import_file", { splits: plan(carol, [anna.id, "pBorya0000003", carol.id]) })).toEqual({ added: 0, known: 4, unseen: 0 });
  });

  it("are refused with people the user has nothing to do with, with a receipt, with a payback of two others", async () => {
    const [soap, , , handed] = plan(anna, [anna.id, BORYA, GLEB]);
    const call = (split: Record<string, unknown>) => code(anna.call("import_file", { splits: [split] }));
    expect(await call({ ...soap, members: soap!.members.map((m) => (m.id === BORYA ? { ...m, id: "u777" } : m)) })).toBe("bad_request: members: u777");
    expect(await call({ ...soap, members: soap!.members.map((m) => (m.id === BORYA ? { ...m, id: "pSomeoneElse1" } : m)) })).toBe("bad_request: members: pSomeoneElse1");
    expect(await call({ ...soap, mode: "items" })).toBe("bad_request: splits.0.mode");
    expect(await call({ ...soap, id: "split001" })).toBe("bad_request: id");
    expect(await call({ ...soap, total: 700 })).toBe("bad_request: members: paid_mismatch");
    expect(await call({ ...handed, kind: "payback" })).toBe("bad_request: members: bad_payback");
    expect(await code(anna.call("import_file", { splits: new Array(41).fill(soap) }))).toBe("bad_request: splits");
    expect(world.rows("SELECT id FROM splits")).toEqual([]);
  });
});
