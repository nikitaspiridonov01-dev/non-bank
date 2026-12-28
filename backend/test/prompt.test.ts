import { describe, expect, it } from "vitest";
import {
  CUT_PLACEHOLDER,
  PART_NOTE,
  RECEIPT_JSON_SCHEMA,
  RECEIPT_SYSTEM_PROMPT,
  RECEIPT_SYSTEM_PROMPT_TWO_LINE_ROWS,
  SLICE_NOTE,
  buildUserPrompt,
  cutEdges,
  dateNote,
  dropCutPlaceholders,
  receiptSchema,
  receiptSystemPrompt,
} from "../src/prompt.ts";
import { contradictsItself } from "../src/lines.ts";
import { coerceReceipt } from "../src/providers/base.ts";

describe("two-line-row prompt revision", () => {
  const v2 = RECEIPT_SYSTEM_PROMPT_TWO_LINE_ROWS;

  it("adds the two-line-row section before the multi-line names section", () => {
    const rule = v2.indexOf("# Two-line rows — a NUMBERS-ONLY line belongs to the name ABOVE it");
    const multiline = v2.indexOf("# Multi-line item names & indented add-ons");
    expect(rule).toBeGreaterThan(0);
    expect(multiline).toBeGreaterThan(rule);
    expect(v2).toContain("Назив Цена Кол. Укупно");
  });

  it("narrows the restaurant same-row rule instead of contradicting the new one", () => {
    expect(RECEIPT_SYSTEM_PROMPT).toContain("- A `name` and its `total` MUST come from the SAME printed row.");
    expect(v2).not.toContain("- A `name` and its `total` MUST come from the SAME printed row.");
    expect(v2).toContain("where an amount is printed on the same row as its name");
  });

  it("adds a fourth pre-emit check", () => {
    expect(v2).toContain("re-scan your items list for four specific failure modes:");
    expect(v2).toContain("4. **Two-line rows.**");
    // The check list still ends where it did.
    expect(v2.indexOf("4. **Two-line rows.**")).toBeLessThan(v2.indexOf("Only after all passes, emit the JSON."));
  });

  it("leaves the rest of the prompt untouched", () => {
    const head = RECEIPT_SYSTEM_PROMPT.indexOf("# Multi-line item names");
    expect(v2.startsWith(RECEIPT_SYSTEM_PROMPT.slice(0, head - 1).replace(/\n+$/, ""))).toBe(true);
    const tail = RECEIPT_SYSTEM_PROMPT.slice(RECEIPT_SYSTEM_PROMPT.indexOf("Only after all passes"));
    expect(v2.endsWith(tail)).toBe(true);
    // Everything except the three edits and the new section is identical.
    expect(v2.length - RECEIPT_SYSTEM_PROMPT.length).toBeGreaterThan(1500);
    expect(v2.length - RECEIPT_SYSTEM_PROMPT.length).toBeLessThan(3500);
  });

  it("is chosen per request", () => {
    expect(receiptSystemPrompt({})).toBe(RECEIPT_SYSTEM_PROMPT);
    expect(receiptSystemPrompt({ twoLineRows: false })).toBe(RECEIPT_SYSTEM_PROMPT);
    expect(receiptSystemPrompt({ twoLineRows: true })).toBe(v2);
  });
});

describe("slice note in the user prompt", () => {
  const cats = [{ name: "Groceries", emoji: "🛒" }];

  it("is absent for whole receipts", () => {
    const p = buildUserPrompt(cats, "sr_RS");
    expect(p).not.toContain("ONE SLICE");
    expect(p).toContain("- 🛒 Groceries");
    expect(p).toContain("User locale hint: sr_RS");
  });

  it("is added for slices, before the category list", () => {
    const p = buildUserPrompt(cats, "sr_RS", true);
    expect(p).toContain(SLICE_NOTE);
    expect(p.indexOf(SLICE_NOTE)).toBeLessThan(p.indexOf("User's existing categories"));
    expect(p).toContain("- 🛒 Groceries");
  });
});

describe("orphan top line of a slice", () => {
  it("is parked under the placeholder name instead of the next product's", () => {
    expect(SLICE_NOTE).toContain(`named exactly "${CUT_PLACEHOLDER}"`);
    expect(SLICE_NOTE).toContain("Never give the orphan line to the name below it.");
  });

  it("is dropped from the slice's items, whatever the model's casing or spacing", () => {
    const items = [
      { name: "(cut)", total: 169.99 },
      { name: " (CUT) ", total: 506.99 },
      { name: "MUSLI PROTEIN 250GR", total: 374.99 },
      { name: "Cut flowers (cut)", total: 299 },
    ];
    expect(dropCutPlaceholders(items).map((i) => i.total)).toEqual([374.99, 299]);
  });
});

describe("one photo of several that the user took of a receipt", () => {
  it("has a note of its own, in place of the slice note", () => {
    const p = buildUserPrompt([], undefined, "part");
    expect(p).toContain(PART_NOTE);
    expect(p).not.toContain("ONE SLICE");
    expect(p.indexOf(PART_NOTE)).toBeLessThan(p.indexOf("User's existing categories"));
  });

  it("asks for both halves of a row that an edge cut in two, and takes a photo without products", () => {
    expect(PART_NOTE).toContain(`named exactly "${CUT_PLACEHOLDER}"`);
    expect(PART_NOTE).toContain("Never give the orphan line to the name below it.");
    expect(PART_NOTE).toContain("quantity 0, price 0, total 0");
    expect(PART_NOTE).toContain("return an empty items list");
    expect(PART_NOTE).toContain("Set totalAmount only when the grand-total line is inside this photo");
  });

  it("keeps a name that came last without numbers aside, as no item", () => {
    const read = coerceReceipt({ items: [
      { name: "(cut)", quantity: 6, price: 64.99, total: 389.94 },
      { name: "Kafa Grand Gold 200g", quantity: 1, price: 399.99, total: 399.99 },
      { name: "Jabuka Ajdared", quantity: 0, price: 0, total: 0 },
    ] }, "gemini");
    expect(read.items.map((item) => item.name)).toEqual(["(cut)", "Kafa Grand Gold 200g"]);
    expect(read.cutBelow).toBe("Jabuka Ajdared");
    expect(cutEdges(read)).toEqual({ above: { quantity: 6, price: 64.99, total: 389.94 }, below: "Jabuka Ajdared" });
  });

  it("has no halves where the photo starts and ends between rows", () => {
    const read = coerceReceipt({ items: [
      { name: "Kafa Grand Gold 200g", quantity: 1, price: 399.99, total: 399.99 },
      // Not at the top: whatever it is, it isn't the row the top edge cut.
      { name: "(cut)", quantity: 1, price: 9.99, total: 9.99 },
      { name: "Jabuka Ajdared", quantity: 1.134, price: 119.99, total: 136.07 },
    ] }, "gemini");
    expect(read.cutBelow).toBeUndefined();
    expect(cutEdges(read)).toEqual({ above: null, below: null });
    // A model that parks the name under the placeholder too has said nothing about it.
    expect(cutEdges({ items: [], cutBelow: "(cut)" })).toEqual({ above: null, below: null });
  });
});

describe("the day it is", () => {
  it("is said when the app does, and brings the time of the purchase with it", () => {
    const p = buildUserPrompt([{ name: "Groceries" }], "sr_RS", false, "2026-12-28");
    expect(p).toContain("today is 2026-12-28");
    expect(p).toContain('"YYYY-MM-DD HH:MM"');
    expect(p.endsWith(dateNote("2026-12-28"))).toBe(true);
    expect(receiptSchema({ today: "2026-12-28" }).properties.date.description).toContain("HH:MM");
    // Nothing else of the answer is asked for in another way.
    const { date: _, ...rest } = receiptSchema({ today: "2026-12-28" }).properties;
    const { date: __, ...before } = RECEIPT_JSON_SCHEMA.properties;
    expect(rest).toEqual(before);
  });

  it("changes nothing for an app that doesn't", () => {
    expect(buildUserPrompt([], undefined, "part", undefined)).toBe(buildUserPrompt([], undefined, "part"));
    expect(buildUserPrompt([], "sr_RS")).not.toMatch(/today|HH:MM/);
    expect(receiptSchema({})).toBe(RECEIPT_JSON_SCHEMA);
  });
});

describe("the three numbers of a line", () => {
  it("are asked for on every item, in the rules, the examples and the schema", () => {
    for (const prompt of [RECEIPT_SYSTEM_PROMPT, RECEIPT_SYSTEM_PROMPT_TWO_LINE_ROWS]) {
      expect(prompt).toContain("# quantity, price and total — ALL THREE, on EVERY item");
      // An example that leaves the price out teaches the model to do the same.
      const examples = prompt.match(/quantity: [\d.]+, .*/g) ?? [];
      expect(examples.length).toBeGreaterThanOrEqual(10);
      for (const example of examples) expect(example).toMatch(/^quantity: [\d.]+, price: [\d.]+, total: [\d.]+/);
    }
    expect(RECEIPT_JSON_SCHEMA.properties.items.items.required).toEqual(["name", "quantity", "price", "total"]);
  });

  it("agree in every example", () => {
    for (const [, quantity, price, total] of RECEIPT_SYSTEM_PROMPT_TWO_LINE_ROWS.matchAll(/quantity: ([\d.]+), price: ([\d.]+), total: ([\d.]+)/g)) {
      expect(contradictsItself({ name: "", quantity: Number(quantity), price: Number(price), total: Number(total) })).toBe(false);
    }
  });
});
