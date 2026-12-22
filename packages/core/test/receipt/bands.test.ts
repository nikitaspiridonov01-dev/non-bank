import { describe, expect, it } from "vitest";
import { alignedJoin, bandSeam, joinBands } from "../../src/receipt/bands.ts";
import { lineTotal } from "../../src/receipt/index.ts";
import { DM_LINES, DM_TOTAL } from "./dmReceipt.ts";
import { ids, item, names, sum, totalsOnly } from "./helpers.ts";

const joined = (...bands: Parameters<typeof joinBands>[0]) => names(joinBands(bands));

describe("joining bands", () => {
  it("counts the lines two bands share once", () => {
    expect(joined(
      [item("A", 1), item("B", 2), item("C", 3), item("D", 4)],
      [item("C", 3), item("D", 4), item("E", 5), item("F", 6)],
    )).toEqual(["A", "B", "C", "D", "E", "F"]);
  });

  it("keeps an item that was bought twice, away from the seam", () => {
    expect(joined([item("Banana", 1), item("Milk", 2)], [item("Bread", 3), item("Banana", 1)]))
      .toEqual(["Banana", "Milk", "Bread", "Banana"]);
  });

  it("keeps two lines with one name and different prices", () => {
    expect(joined([item("Coffee", 4.5)], [item("Coffee", 3)])).toHaveLength(2);
  });

  it("puts bands without a shared line one after the other", () => {
    expect(joined([item("A", 1), item("B", 2)], [item("C", 3), item("D", 4)])).toEqual(["A", "B", "C", "D"]);
  });

  it("goes on through three bands", () => {
    expect(joined([item("A", 1), item("B", 2)], [item("B", 2), item("C", 3)], [item("C", 3), item("D", 4)]))
      .toEqual(["A", "B", "C", "D"]);
  });

  it("finds the longest run they share", () => {
    expect(bandSeam([item("X", 1), item("C", 3), item("D", 4)], [item("C", 3), item("D", 4), item("E", 5)]))
      .toEqual({ run: 2, skippedAbove: 0, skippedBelow: 0 });
  });

  it("drops the remains of lines cut by the edges", () => {
    expect(joined(
      [item("A", 1), item("B", 2), item("C", 3), item("D", 4), item("Xcut", 9)],
      [item("Ycut", 8), item("C", 3), item("D", 4), item("E", 5), item("F", 6)],
    )).toEqual(["A", "B", "C", "D", "E", "F"]);
  });

  it("recognises a name that was cut short and spelled with other accents", () => {
    expect(joined(
      [item("Coca", 1), item("Mammi Cufte sa pire krompirom", 5)],
      [item("Mammi Ćufte sa pire kro.", 5), item("Banana", 2)],
    )).toEqual(["Coca", "Mammi Cufte sa pire krompirom", "Banana"]);
  });

  it("takes one name at two prices for no seam at all", () => {
    expect(bandSeam([item("Bread", 2)], [item("Bread", 3.5)]).run).toBe(0);
  });

  it("returns no bands or a single one as they are", () => {
    expect(joined()).toEqual([]);
    expect(joined([item("A", 1), item("B", 2)])).toEqual(["A", "B"]);
  });

  it("counts the lines of a real receipt once although the bands spell them differently", () => {
    expect(joinBands([
      [
        item("KIKIRIKI JUMBO SUVOPECENI OLJUSTENI SLANI 180G", 169.99), item("MUSLI PROTEIN 250GR FUN & FIT", 374.99),
        item("CIPS DORITOS SWEET CHILI 160GR M ARBO", 197.99),
      ],
      [
        item("MUSLI PROTEIN 250GR FUN & FIT", 374.99), item("CIPS DORITOS SWEET CHILI 160GR ARBO", 197.99),
        item("SOK VOCNI 100% JABUKA CR.GROZDE ARONIJA", 217.99),
      ],
    ]).map(lineTotal)).toEqual([169.99, 374.99, 197.99, 217.99]);
    expect(joinBands([
      [item("SIR BISER SELEKTA TRAPIST PREMIUM 45% MM 200", 607.99), item("SIR GAUDA MLEKOVITA SECENA 150GR", 219.99)],
      [
        item("SIR BISER SELEKTA TRAPIST PREMIU M 45% MM 20", 607.99),
        item("SIR GAUD\u0410 MLEKOVITA SECENA 150GR", 219.99), // a Cyrillic А
        item("LIMUNTUS 6/1 60GR CENTROPROIZVOD", 124.99),
      ],
    ]).map(lineTotal)).toEqual([607.99, 219.99, 124.99]);
  });
});

describe("joining bands against the printed total", () => {
  const all = DM_LINES.map(([name]) => name);
  /** Rows `from` up to `to` as one band read them, without the ones its model missed. */
  const band = (from: number, to: number, missed: number[] = []) =>
    totalsOnly(DM_LINES.slice(from, to).filter((_, i) => !missed.includes(from + i)));

  it("keeps a line the upper band missed", () => {
    // Row 8, the second bag, is the lower band's second line.
    const bands = [band(0, 12, [7]), band(6, 24), band(20, 35)];
    const plain = joinBands(bands);
    expect(plain).toHaveLength(34);
    expect(sum(plain)).toBeCloseTo(DM_TOTAL - 22.5, 3);
    const lines = joinBands(bands, DM_TOTAL);
    expect(names(lines)).toEqual(all);
    expect(sum(lines)).toBeCloseTo(DM_TOTAL, 3);
  });

  it("keeps a line the lower band missed", () => {
    const bands = [band(0, 12), band(6, 24, [11]), band(20, 35)];
    expect(sum(joinBands(bands))).toBeCloseTo(DM_TOTAL - 54, 3);
    expect(names(joinBands(bands, DM_TOTAL))).toEqual(all);
  });

  it("leaves nothing twice when a line is missed inside a wide overlap", () => {
    // It breaks the run on both sides, so the plain join finds no seam.
    const bands = [band(0, 18, [12]), band(8, 35)];
    expect(joinBands(bands)).toHaveLength(44);
    const lines = joinBands(bands, DM_TOTAL);
    expect(names(lines)).toEqual(all);
    expect(sum(lines)).toBeCloseTo(DM_TOTAL, 3);
  });

  it("keeps lines missed at two seams", () => {
    const bands = [band(0, 12, [7]), band(6, 24, [19]), band(18, 35)];
    expect(joinBands(bands)).toHaveLength(33);
    expect(names(joinBands(bands, DM_TOTAL))).toEqual(all);
  });

  it("still drops the remains of a cut line next to a missed one", () => {
    const upper = [...band(0, 12, [7]), ...totalsOnly([["L'OREAL MEN", 39]])];
    expect(names(joinBands([upper, band(6, 35)], DM_TOTAL))).toEqual(all);
  });

  it("leaves a join that adds up as it is", () => {
    const upper = [...band(0, 12), ...totalsOnly([["Rosa prir", 154]])];
    const lower = [...totalsOnly([["ULJE 300ml/KOM", 12]]), ...band(8, 35)];
    const plain = joinBands([upper, lower]);
    expect(names(plain)).toEqual(all);
    expect(ids(joinBands([upper, lower], DM_TOTAL))).toEqual(ids(plain));
  });

  it("falls back to the plain join without a total, or when nothing adds up to it", () => {
    const bands = [band(0, 12, [7]), band(6, 24), band(20, 35)];
    const plain = ids(joinBands(bands));
    expect(ids(joinBands(bands, null))).toEqual(plain);
    expect(ids(joinBands(bands, 0))).toEqual(plain);
    expect(ids(joinBands(bands, DM_TOTAL + 5))).toEqual(plain);
  });

  it("keeps an item bought twice when the total says so", () => {
    expect(names(joinBands([[item("Banana", 1), item("Milk", 2)], [item("Bread", 3), item("Banana", 1)]], 7)))
      .toEqual(["Banana", "Milk", "Bread", "Banana"]);
  });

  it("returns no bands or a single one as they are", () => {
    expect(joinBands([], DM_TOTAL)).toEqual([]);
    expect(joinBands([band(0, 35, [7])], DM_TOTAL)).toHaveLength(34);
  });

  describe("by lining them up", () => {
    it("needs a shared line near the seam", () => {
      expect(alignedJoin(band(0, 5), band(10, 15), false)).toBeNull();
      expect(alignedJoin([], band(0, 5), false)).toBeNull();
      // Six lines of its own before the shared one are more than a cut edge leaves.
      expect(alignedJoin(band(0, 10), [...band(12, 18), ...band(9, 10)], false)).toBeNull();
    });

    it("keeps or drops the lines at the edges", () => {
      const upper = [...band(0, 6), ...totalsOnly([["cut at the bottom", 9]])];
      const lower = [...totalsOnly([["cut at the top", 8]]), ...band(4, 9)];
      expect(names(alignedJoin(upper, lower, false)!)).toEqual([
        ...all.slice(0, 4), "cut at the top", ...all.slice(4, 6), "cut at the bottom", ...all.slice(6, 9),
      ]);
      expect(names(alignedJoin(upper, lower, true)!)).toEqual(all.slice(0, 9));
      // Without a price it is dropped either way.
      const remains = [...band(0, 6), ...totalsOnly([["Rosa prir", 0]])];
      expect(names(alignedJoin(remains, band(4, 9), false)!)).toEqual(all.slice(0, 9));
    });
  });
});
