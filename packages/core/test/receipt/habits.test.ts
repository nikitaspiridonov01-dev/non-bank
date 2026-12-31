import { describe, expect, it } from "vitest";
import { type LineBy, type SplitLine } from "../../src/index.ts";
import { type PastLine, type PastReceipt, HABITS, autoSplit, corrected, habitsOf, known, replayed } from "../../src/receipt/habits.ts";
import { seeded } from "../random.ts";

const DAY = 86_400;
const NOW = 1_800_000_000;
const ME = "u1";
const MISHA = "u2";
const DAN = "p3";
const PAIR = [ME, MISHA];

const had = (name: string, assignees: string[], by?: LineBy): PastLine => ({ name, assignees, ...(by ? { by } : {}) });
const receipt = (daysAgo: number, people: string[], ...lines: PastLine[]): PastReceipt => ({ date: NOW - daysAgo * DAY, people, lines });
const item = (id: string, name: string, assignees: string[] = []): SplitLine => ({ id, name, amount: 100, kind: "item", assignees });
/** What is answered for a name, and whether that is sure enough to be used. */
const answer = (past: PastReceipt[], name: string, people = PAIR) => {
  const habit = habitsOf(past, people, NOW)(name);
  return habit && { who: habit.assignees, sure: habit.sure >= HABITS.sure };
};

describe("whose an item usually is", () => {
  it("is known from one fresh tick by the same people", () => {
    expect(answer([receipt(7, PAIR, had("Jogurt voćni", [MISHA]))], "JOGURT VOCNI")).toEqual({ who: [MISHA], sure: true });
  });

  it("is not known from one tick of half a year ago, and is from two of them", () => {
    const old = receipt(200, PAIR, had("Hleb", PAIR));
    expect(answer([old], "Hleb")).toEqual({ who: PAIR, sure: false });
    expect(answer([old, receipt(190, PAIR, had("Hleb", PAIR))], "Hleb")).toEqual({ who: PAIR, sure: true });
  });

  it("says nothing of what was never bought, or with one person alone", () => {
    const past = [receipt(3, PAIR, had("Hleb", PAIR))];
    expect(answer(past, "Avokado")).toBeNull();
    expect(answer(past, "")).toBeNull();
    expect(answer(past, "Hleb", [ME])).toBeNull();
  });

  it("is not sure where the same people had it differently", () => {
    const past = [receipt(10, PAIR, had("Pivo", [MISHA])), receipt(20, PAIR, had("Pivo", PAIR))];
    expect(answer(past, "Pivo")?.sure).toBe(false);
    // Three times against one is a habit again.
    expect(answer([...past, receipt(5, PAIR, had("Pivo", [MISHA])), receipt(2, PAIR, had("Pivo", [MISHA]))], "Pivo")).toEqual({ who: [MISHA], sure: true });
  });

  it("answers in the order the people stand in now", () => {
    expect(answer([receipt(3, [MISHA, ME], had("Hleb", [MISHA, ME]))], "Hleb", [ME, MISHA])?.who).toEqual([ME, MISHA]);
  });

  it("takes two lines of one receipt that say the same for one purchase", () => {
    const twice = habitsOf([receipt(200, PAIR, had("Hleb", PAIR), had("HLEB", PAIR))], PAIR, NOW)("Hleb")!;
    const once = habitsOf([receipt(200, PAIR, had("Hleb", PAIR))], PAIR, NOW)("Hleb")!;
    expect(twice.sure).toBe(once.sure);
  });

  it("is not sure of two lines of one name that two people had one each", () => {
    expect(answer([receipt(3, PAIR, had("Boršč", [ME]), had("Boršč", [MISHA]))], "Boršč")?.sure).toBe(false);
  });
});

describe("what a correction teaches", () => {
  it("counts more than the ticks before it", () => {
    // Twice by hand it was Misha's; then the app said so and was put right.
    const past = [receipt(40, PAIR, had("Sok", [MISHA])), receipt(30, PAIR, had("Sok", [MISHA])), receipt(10, PAIR, had("Sok", PAIR, "fixed"))];
    expect(answer(past, "Sok")).toEqual({ who: PAIR, sure: true });
  });

  it("does not at once overturn a long habit, and never repeats what was put right", () => {
    const long = [50, 44, 38, 32, 26, 20].map((days) => receipt(days, PAIR, had("Sok", [MISHA])));
    const fixed = [...long, receipt(10, PAIR, had("Sok", PAIR, "fixed"))];
    expect(answer(fixed, "Sok")).toEqual({ who: PAIR, sure: false });
    // Ticked the new way once more by hand, it is the habit.
    expect(answer([...fixed, receipt(3, PAIR, had("Sok", PAIR))], "Sok")).toEqual({ who: PAIR, sure: true });
  });

  it("gives up on an item that is put right this way and that", () => {
    const past = [
      receipt(60, PAIR, had("Sir", [ME])), receipt(50, PAIR, had("Sir", [ME])),
      receipt(40, PAIR, had("Sir", PAIR, "fixed")), receipt(30, PAIR, had("Sir", [ME], "fixed")), receipt(20, PAIR, had("Sir", PAIR, "fixed")),
    ];
    expect(answer(past, "Sir")?.sure).toBe(false);
  });

  it("keeps a habit alive that the app follows and nobody changes, but does not make one of its own guess", () => {
    const followed = [receipt(120, PAIR, had("Mleko", PAIR)), receipt(90, PAIR, had("Mleko", PAIR, "auto")), receipt(60, PAIR, had("Mleko", PAIR, "auto")), receipt(30, PAIR, had("Mleko", PAIR, "auto"))];
    expect(answer(followed, "Mleko")).toEqual({ who: PAIR, sure: true });
    expect(answer([receipt(5, PAIR, had("Mleko", PAIR, "auto"))], "Mleko")?.sure).toBe(false);
  });

  it("marks what the app handed out and a person shared otherwise, and nothing else", () => {
    const before: SplitLine[] = [
      { ...item("a", "Sok", [MISHA]), by: "auto" }, { ...item("b", "Hleb", PAIR), by: "auto" }, item("c", "Sir", [ME]),
      { ...item("d", "Vino", PAIR), by: "auto", weights: { unit: "parts", of: { [ME]: 1, [MISHA]: 2 } } },
    ];
    const after: SplitLine[] = [
      { ...before[0]!, assignees: PAIR }, before[1]!, { ...before[2]!, assignees: PAIR },
      { ...item("d", "Vino", PAIR), by: "auto" },
    ];
    expect(corrected(before, after).map((line) => line.by)).toEqual(["fixed", "auto", undefined, "fixed"]);
    // The same people named in another order are the same sharing.
    expect(corrected(before, [{ ...before[1]!, assignees: [MISHA, ME] }])[0]!.by).toBe("auto");
    // Put right once, it stays that.
    const fixed = corrected(before, after);
    expect(corrected(fixed, fixed.map((line) => ({ ...line, assignees: [ME] })))[0]!.by).toBe("fixed");
  });
});

describe("among other people than before", () => {
  const TRIO = [ME, MISHA, DAN];

  it("an item that was one person's is theirs again after two such receipts, not after one", () => {
    const once = [receipt(5, PAIR, had("Jogurt", [MISHA]))];
    expect(answer(once, "Jogurt", TRIO)).toEqual({ who: [MISHA], sure: false });
    expect(answer([...once, receipt(12, PAIR, had("Jogurt", [MISHA]))], "Jogurt", TRIO)).toEqual({ who: [MISHA], sure: true });
  });

  it("what everyone had is everyone's when nobody new is at the table", () => {
    const past = [receipt(5, TRIO, had("Voda", TRIO)), receipt(9, TRIO, had("Voda", TRIO))];
    expect(answer(past, "Voda", PAIR)).toEqual({ who: PAIR, sure: true });
  });

  it("what the two of them shared is not guessed for three: it may be theirs, or everyone's", () => {
    const past = [receipt(5, PAIR, had("Hleb", PAIR)), receipt(9, PAIR, had("Hleb", PAIR)), receipt(14, PAIR, had("Hleb", PAIR))];
    expect(answer(past, "Hleb", TRIO)?.sure).toBe(false);
  });

  it("says little where only some of those who had it are here", () => {
    const past = [receipt(5, TRIO, had("Pivo", [MISHA, DAN])), receipt(9, TRIO, had("Pivo", [MISHA, DAN]))];
    expect(answer(past, "Pivo", PAIR)).toEqual({ who: [MISHA], sure: false });
    expect(answer(past, "Pivo", [ME, "p9"])).toBeNull();
  });

  it("keeps the proportions of a line for the same people only", () => {
    const weights = { unit: "parts" as const, of: { [ME]: 1, [MISHA]: 2 } };
    const past = [receipt(5, PAIR, { ...had("Vino", PAIR), weights }), receipt(9, PAIR, { ...had("Vino", PAIR), weights })];
    expect(habitsOf(past, PAIR, NOW)("Vino")).toMatchObject({ assignees: PAIR, weights });
    expect(habitsOf(past, TRIO, NOW)("Vino")?.weights).toBeUndefined();
    // Equal weights are no proportions at all.
    const even = [receipt(5, PAIR, { ...had("Vino", PAIR), weights: { unit: "parts", of: { [ME]: 2, [MISHA]: 2 } } }), receipt(6, PAIR, had("Vino", PAIR))];
    expect(habitsOf(even, PAIR, NOW)("Vino")!.sure).toBeGreaterThan(habitsOf([even[0]!], PAIR, NOW)("Vino")!.sure);
  });
});

describe("a name that is only like the one before", () => {
  it("is the same item in another size, or cut short, after two receipts", () => {
    const past = [receipt(5, PAIR, had("Mleko Imlek 1L 2,8%", PAIR)), receipt(12, PAIR, had("Mleko Imlek 1L 2,8%", PAIR))];
    expect(answer(past, "MLEKO IMLEK 2L")).toEqual({ who: PAIR, sure: true });
    expect(answer([past[0]!], "MLEKO IMLEK 2L")).toEqual({ who: PAIR, sure: false });
    const long = [receipt(5, PAIR, had("Čokolada Milka lešnik 100g", [ME])), receipt(9, PAIR, had("Čokolada Milka lešnik 100g", [ME]))];
    expect(answer(long, "COKOLADA MILKA LES")).toEqual({ who: [ME], sure: true });
  });

  it("is not looked at where the very name was bought before", () => {
    const past = [receipt(5, PAIR, had("Voda 0.5L", [ME])), receipt(6, PAIR, had("Voda 1.5L", PAIR)), receipt(7, PAIR, had("Voda 1.5L", PAIR))];
    expect(answer(past, "Voda 0.5L")).toEqual({ who: [ME], sure: true });
  });

  it("is not another word that begins alike", () => {
    expect(answer([receipt(5, PAIR, had("Sir", [ME])), receipt(6, PAIR, had("Sir", [ME]))], "Sirće")).toBeNull();
  });
});

describe("handing a receipt out by itself", () => {
  const usual = (daysAgo: number) => receipt(daysAgo, PAIR, had("Hleb", PAIR), had("Mleko", PAIR), had("Jogurt", [MISHA]), had("Kafa", [ME]), had("Sir", PAIR));
  const today = [item("1", "Hleb"), item("2", "Mleko"), item("3", "Jogurt"), item("4", "Kafa"), item("5", "Avokado")];

  it("is offered when most of what nobody has yet is known, and hands out exactly that", () => {
    const split = autoSplit([usual(7), usual(14)], today, PAIR, NOW)!;
    expect(split).toMatchObject({ known: 4, open: 5 });
    expect(split.lines.map((line) => [line.name, line.assignees, line.by])).toEqual([
      ["Hleb", PAIR, "auto"], ["Mleko", PAIR, "auto"], ["Jogurt", [MISHA], "auto"], ["Kafa", [ME], "auto"], ["Avokado", [], undefined],
    ]);
  });

  it("is not offered for a receipt of mostly new things, for one item, or with nothing behind it", () => {
    const fresh = [...today.slice(0, 2), item("6", "Avokado"), item("7", "Losos"), item("8", "Limun")];
    expect(autoSplit([usual(7)], fresh, PAIR, NOW)).toBeNull();
    expect(autoSplit([usual(7)], [item("1", "Hleb")], PAIR, NOW)).toBeNull();
    expect(autoSplit([], today, PAIR, NOW)).toBeNull();
    expect(autoSplit([usual(7)], today, [ME], NOW)).toBeNull();
  });

  it("leaves alone what a hand has ticked, and counts only what is still open", () => {
    const begun = [item("1", "Hleb", [ME]), ...today.slice(1)];
    const split = autoSplit([usual(7)], begun, PAIR, NOW)!;
    expect(split).toMatchObject({ known: 3, open: 4 });
    expect(split.lines[0]).toEqual(begun[0]);
    expect(known([usual(7)], begun, PAIR, NOW).has("1")).toBe(false);
  });

  it("leaves fees and discounts to follow the items, as they do", () => {
    const withFee: SplitLine[] = [...today, { id: "f", name: "Hleb", amount: 50, kind: "fee", assignees: [] }];
    expect(autoSplit([usual(7)], withFee, PAIR, NOW)!.lines.at(-1)).toEqual(withFee.at(-1));
  });

  it("is tried on the receipts before, and not offered where it would have been wrong too often", () => {
    // Six things that are one person's for three weeks and the other's for the next three: each looks like a habit, and is wrong half the time.
    const moody = ["Pivo", "Vino", "Čips", "Sladoled", "Keks", "Banane"];
    const fickle = Array.from({ length: 12 }, (_, week) => receipt(7 * (12 - week) + 30, PAIR,
      ...moody.map((name) => had(name, Math.floor(week / 3) % 2 === 0 ? [ME] : [MISHA])),
    ));
    const tried = replayed(fickle);
    expect(tried.guessed).toBeGreaterThanOrEqual(HABITS.tried);
    expect(tried.right / tried.guessed).toBeLessThan(HABITS.right);
    // What is bought today was the same three weeks running: every item of it is known.
    const steady = [usual(21), usual(14), usual(7)];
    const all = today.slice(0, 4);
    expect(autoSplit(steady, all, PAIR, NOW)).toMatchObject({ known: 4, open: 4 });
    expect(known([...fickle, ...steady], all, PAIR, NOW).size).toBe(4);
    // And still it is not offered to people whose receipts the app would have got wrong so often.
    const both = replayed([...fickle, ...steady]);
    expect(both.right / both.guessed).toBeLessThan(HABITS.right);
    expect(autoSplit([...fickle, ...steady], all, PAIR, NOW)).toBeNull();
  });

  it("does well on a year of a household with habits, a few whims and new things every week", () => {
    const dice = seeded(20261231);
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(dice() * list.length)]!;
    const owners = [[ME], [MISHA], PAIR, PAIR];
    const goods = Array.from({ length: 60 }, (_, i) => ({ name: `Artikal ${i} ${pick(["mleko", "sir", "hleb", "sok", "kafa"])}`, whose: pick(owners) }));
    const year = Array.from({ length: 52 }, (_, week): PastReceipt => receipt(7 * (52 - week), PAIR,
      // One time in twelve an item is somebody else's that day.
      ...Array.from({ length: 14 }, () => pick(goods)).map(({ name, whose }) => had(name, dice() < 1 / 12 ? pick(owners) : whose)),
    ));
    const { guessed, right } = replayed(year);
    expect(guessed).toBeGreaterThan(200);
    expect(right / guessed).toBeGreaterThan(0.85);
    expect(autoSplit(year, goods.slice(0, 12).map(({ name }, i) => item(String(i), name)), PAIR, NOW)).not.toBeNull();
  });
});
