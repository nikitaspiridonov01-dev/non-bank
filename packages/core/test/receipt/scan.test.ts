import { describe, expect, it } from "vitest";
import {
  type ReadOptions, type ReceiptRead, type ScanOperations, type ScanOptions, ReceiptReadError, decodeResponse,
  scanReceipt, totalsMatch,
} from "../../src/receipt/index.ts";
import { DM_LINES, DM_SECOND_READ, DM_TOTAL } from "./dmReceipt.ts";
import { type Row, ids, names, sum } from "./helpers.ts";

/** The server's answer to one read. */
const answer = (provider: string, rows: readonly Row[], totalAmount: number | null, poolRemaining = 500): ReceiptRead =>
  decodeResponse(200, JSON.stringify({
    receipt: {
      storeName: "Maxi", date: "2026-12-15", currency: "RSD", totalAmount, suggestedCategory: null, language: "sr",
      items: rows.map(([name, total]) => ({ name, quantity: null, price: null, total })),
    },
    provider, pool_remaining: poolRemaining, pool_low: poolRemaining < 20, attempted_providers_count: 1,
  }));

/** Images are names here: "photo", "photo small", "photo 1/2" for a band, "photo 1/2 ×1.6" for an enlarged one. */
interface Photo {
  /** Into how many bands an image is cut; missing: it isn't tall. */
  bands?: Record<string, number>;
  /** Whether the receipt can be cut out of the photo, as "strip". */
  strip?: boolean;
}

/** Scans "photo" with a server that gives `answers` in turn and fails on null and once they run out. */
async function scan(
  answers: (ReceiptRead | null)[],
  { bands = {}, strip = false }: Photo = {},
  options?: ScanOptions,
) {
  const requests: ({ image: string } & ReadOptions)[] = [];
  const operations: ScanOperations<string> = {
    read: async (image, how) => {
      requests.push({ image, ...how });
      const next = answers[requests.length - 1];
      if (!next) throw new ReceiptReadError("providersUnavailable");
      return next;
    },
    tallBands: (image, scale) => {
      const count = bands[image];
      if (!count) return null;
      return Array.from({ length: count }, (_, i) => `${image} ${i + 1}/${count}${scale > 1 ? ` ×${scale}` : ""}`);
    },
    framed: () => (strip ? "strip" : null),
    downscaled: (image) => `${image} small`,
  };
  const outcome = await scanReceipt("photo", operations, options).catch((error: unknown) => error);
  const result = outcome instanceof Error ? null : outcome as Awaited<ReturnType<typeof scanReceipt>>;
  return { result: result!, items: names(result?.receipt.items ?? []), error: outcome, requests };
}

const milk: Row = ["Mleko 1L", 149.99];
const bread: Row = ["Hleb beli", 89.99];
const yoghurt: Row = ["Jogurt 1kg", 179.99];
const total = 419.97;
const all = ["Mleko 1L", "Hleb beli", "Jogurt 1kg"];

describe("a photo that isn't tall", () => {
  it("is read by another provider too when a line was missed", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk, yoghurt], total),
      answer("mistral", [milk, bread, yoghurt], total),
    ]);
    expect(items).toEqual(all);
    expect(totalsMatch(result.receipt)).toBe(true);
    expect(result).toMatchObject({ provider: "mistral", passes: 2, confidence: "high", layout: "whole" });
    expect(requests).toEqual([{ image: "photo small" }, { image: "photo small", exclude: "gemini" }]);
  });

  it("is read once when it adds up", async () => {
    const { result, items, requests } = await scan([answer("gemini", [milk, bread, yoghurt], total)]);
    expect(items).toEqual(all);
    expect(result.passes).toBe(1);
    expect(requests).toHaveLength(1);
  });

  it("gets its total from the second read when only that was misread", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk, bread, yoghurt], 410.97),
      answer("mistral", [["MLEKO 1L", 149.99], ["HLEB", 89.99], ["JOGURT", 179.99]], total),
    ]);
    expect(items).toEqual(all);
    expect(result.receipt.totalAmount).toBeCloseTo(total, 3);
    expect(totalsMatch(result.receipt)).toBe(true);
    expect(result).toMatchObject({ provider: "gemini", passes: 2, confidence: "high" });
    expect(requests).toHaveLength(2);
    expect(requests[1]!.exclude).toBe("gemini");
  });

  it("keeps the first read when the second is off as well", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk, yoghurt], total),
      answer("mistral", [milk, ["Hleb beli", 99.99], yoghurt], total),
    ]);
    expect(items).toEqual(["Mleko 1L", "Jogurt 1kg"]);
    expect(totalsMatch(result.receipt)).toBe(false);
    expect(result).toMatchObject({ provider: "gemini", passes: 2, confidence: "medium" });
    expect(requests).toHaveLength(2);
  });

  it("keeps the first read when the second fails", async () => {
    const { result, items, requests } = await scan([answer("gemini", [milk, yoghurt], total)]);
    expect(items).toEqual(["Mleko 1L", "Jogurt 1kg"]);
    expect(result.provider).toBe("gemini");
    expect(requests).toHaveLength(2);
  });

  it("is read once when it is one of several: the total isn't its own", async () => {
    const { items, requests } = await scan(
      [answer("gemini", [milk, yoghurt], total)], { strip: true }, { wholeReceipt: false });
    expect(items).toEqual(["Mleko 1L", "Jogurt 1kg"]);
    expect(requests).toHaveLength(1);
  });

  it("keeps all 35 lines of a real receipt", async () => {
    const { result, items, requests } = await scan([answer("gemini", DM_LINES, DM_TOTAL)]);
    expect(items).toEqual(DM_LINES.map(([name]) => name));
    expect(result.receipt.totalAmount).toBeCloseTo(DM_TOTAL, 3);
    expect(requests).toHaveLength(1);
  });

  it("gets the second of two identical bags back from the second read", async () => {
    // The first model gives 34 lines, the second 36: neither adds up, together they do.
    let next = 0;
    const { result, items, requests } = await scan([
      answer("gemini", DM_LINES.filter((_, i) => i !== 7), DM_TOTAL),
      answer("mistral", DM_SECOND_READ, DM_TOTAL),
    ], {}, { newId: () => `new ${++next}` });
    // The first model's lines in its own spelling, without the second one's extra chewing gum.
    expect(items).toEqual(DM_LINES.map(([name]) => name));
    expect(sum(result.receipt.items)).toBeCloseTo(DM_TOTAL, 3);
    expect(result.receipt.totalAmount).toBeCloseTo(DM_TOTAL, 3);
    expect(result).toMatchObject({ provider: "gemini", passes: 2, confidence: "high" });
    expect(requests).toHaveLength(2);
    // The bag put back is a line of its own.
    expect(result.receipt.items[7]!.id).toBe("new 1");
    expect(new Set(ids(result.receipt.items)).size).toBe(35);
  });
});

describe("a tall photo", () => {
  const tall: Photo = { bands: { photo: 2 } };

  it("is read band by band", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk, bread], null, 30),
      answer("mistral", [bread, yoghurt], total, 12),
    ], tall);
    expect(items).toEqual(all);
    expect(result.receipt).toMatchObject({ storeName: "Maxi", totalAmount: total, language: "sr" });
    expect(result).toMatchObject({
      provider: "gemini", passes: 1, confidence: "high", layout: "tiled", poolRemaining: 12, poolLow: true,
    });
    expect(requests).toEqual([{ image: "photo 1/2", band: true }, { image: "photo 2/2", band: true }]);
  });

  it("gets a second try for a band that failed", async () => {
    const { items, requests } = await scan([
      null, answer("gemini", [milk, bread], null), answer("gemini", [bread, yoghurt], total),
    ], tall);
    expect(items).toEqual(all);
    expect(requests.map(({ image }) => image)).toEqual(["photo 1/2", "photo 1/2", "photo 2/2"]);
  });

  it("is read whole, once, when a band fails twice", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk], null), null, null, answer("gemini", [milk, yoghurt], total),
    ], { ...tall, strip: true });
    // It doesn't add up, but the bands were the better chance and are gone.
    expect(items).toEqual(["Mleko 1L", "Jogurt 1kg"]);
    expect(result).toMatchObject({ layout: "whole", passes: 1, confidence: "medium" });
    expect(requests.map(({ image }) => image)).toEqual(["photo 1/2", "photo 2/2", "photo 2/2", "photo small"]);
  });

  it("is read whole when no band has an item", async () => {
    const { items, requests } = await scan([
      answer("gemini", [], null), answer("gemini", [], total), answer("gemini", [milk, bread, yoghurt], total),
    ], tall);
    expect(items).toEqual(all);
    expect(requests).toHaveLength(3);
  });

  it("may have a band without items", async () => {
    const { items, result } = await scan([
      answer("gemini", [milk, bread, yoghurt], null), answer("gemini", [], total),
    ], tall);
    expect(items).toEqual(all);
    expect(result.layout).toBe("tiled");
  });

  it("is enlarged when it doesn't add up", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk], null), answer("gemini", [yoghurt], total),
      answer("gemini", [milk, bread], null), null, answer("gemini", [bread, yoghurt], total),
    ], tall);
    expect(items).toEqual(all);
    expect(result).toMatchObject({ passes: 2, confidence: "high", layout: "tiled" });
    expect(requests.slice(2)).toEqual([
      { image: "photo 1/2 ×1.6", band: true, maxSide: 3600 },
      { image: "photo 2/2 ×1.6", band: true, maxSide: 3600 },
      { image: "photo 2/2 ×1.6", band: true },
    ]);
  });

  it("is read by another provider when enlarging didn't help", async () => {
    const short = () => [answer("gemini", [milk], null), answer("gemini", [yoghurt], total)];
    const { result, items, requests } = await scan([
      ...short(), ...short(), null, answer("gemini", [milk, bread], null), answer("mistral", [bread, yoghurt], total),
    ], tall);
    expect(items).toEqual(all);
    expect(result).toMatchObject({ passes: 3, confidence: "high" });
    expect(requests.slice(4)).toEqual([
      { image: "photo 1/2", band: true, exclude: "gemini" },
      { image: "photo 1/2", band: true },
      { image: "photo 2/2", band: true, exclude: "gemini" },
    ]);
  });

  it("keeps its first read when nothing adds up", async () => {
    const { result, items, requests } = await scan([
      answer("gemini", [milk], null), answer("gemini", [yoghurt], total),
      answer("gemini", [bread], null), answer("gemini", [yoghurt], total),
      answer("mistral", [milk], null), answer("mistral", [bread], total),
    ], tall);
    expect(items).toEqual(["Mleko 1L", "Jogurt 1kg"]);
    expect(result).toMatchObject({ provider: "gemini", passes: 3, confidence: "medium", layout: "tiled" });
    expect(requests).toHaveLength(6);
  });

  it("has the largest total of any band when the last one has none", async () => {
    const { result } = await scan([answer("gemini", [milk, bread, yoghurt], total), answer("gemini", [], 0)], tall);
    expect(result.receipt.totalAmount).toBe(total);
  });
});

describe("a long receipt in the middle of a photo", () => {
  const long: Photo = { bands: { strip: 2 }, strip: true };
  const whole = () => answer("gemini", [milk, ["Hleb beli", 98.99], yoghurt], total);

  it("is cut out and read in bands when the whole photo doesn't add up", async () => {
    const { result, items, requests } = await scan([
      whole(), answer("gemini", [milk, bread], null), answer("gemini", [bread, yoghurt], null),
    ], long);
    expect(items).toEqual(all);
    // No band had the total; the whole photo did.
    expect(result.receipt.totalAmount).toBe(total);
    expect(result).toMatchObject({ layout: "framed", passes: 2, confidence: "high" });
    expect(requests.map(({ image }) => image)).toEqual(["photo small", "strip 1/2", "strip 2/2"]);
  });

  it("stays as it was read whole when the bands can't be read", async () => {
    const { result, items, requests } = await scan([whole()], long);
    expect(items).toEqual(all);
    expect(result).toMatchObject({ layout: "whole", passes: 1, confidence: "medium" });
    expect(requests).toHaveLength(3);
  });

  it("gets a line from the bands that the whole photo missed", async () => {
    // The bands have the bread, but read the milk wrong.
    const bands = () => [
      answer("gemini", [["Mleko 1L", 199.99], bread], null), answer("gemini", [bread, yoghurt], total),
    ];
    const { result, items, requests } = await scan(
      [answer("gemini", [milk, yoghurt], total), ...bands(), ...bands(), ...bands()], long);
    expect(items).toEqual(all);
    expect(result).toMatchObject({ layout: "whole", passes: 4, confidence: "high" });
    expect(requests).toHaveLength(7);
  });

  it("is read whole by another provider when neither read helps", async () => {
    const bands = () => [answer("gemini", [milk], null), answer("gemini", [["Jogurt 1kg", 160]], total)];
    const reads = [whole(), ...bands(), ...bands(), ...bands()];
    const settled = await scan([...reads, answer("mistral", [milk, bread, yoghurt], total)], long);
    expect(settled.items).toEqual(all);
    expect(settled.result).toMatchObject({ provider: "mistral", passes: 5, confidence: "high", layout: "whole" });
    expect(settled.requests.at(-1)).toEqual({ image: "photo small", exclude: "gemini" });

    // If that doesn't add up either, the read closest to the total stays.
    const open = await scan([...reads, answer("mistral", [milk, ["Hleb beli", 80]], total)], long);
    expect(open.items).toEqual(all);
    expect(sum(open.result.receipt.items)).toBeCloseTo(428.97, 3);
    expect(open.result).toMatchObject({ provider: "gemini", passes: 4, confidence: "medium", layout: "whole" });
  });
});

describe("a photo the server can't read", () => {
  it("ends in an error that says why", async () => {
    const { error } = await scan([]);
    expect(error).toBeInstanceOf(ReceiptReadError);
    expect((error as ReceiptReadError).reason).toBe("providersUnavailable");
  });

  it("ends in the same kind of error for anything else that is thrown", async () => {
    const cause = new TypeError("bug");
    const failing: ScanOperations<string> = {
      read: () => { throw cause; }, tallBands: () => ["band"], framed: () => null, downscaled: (image) => image,
    };
    await expect(scanReceipt("photo", failing)).rejects.toMatchObject({
      name: "ReceiptReadError", reason: "unexpected", cause,
    });
  });
});
