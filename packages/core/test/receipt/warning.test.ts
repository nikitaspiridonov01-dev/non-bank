import { describe, expect, it } from "vitest";
import { receiptWarning } from "../../src/receipt/index.ts";

describe("the review of a receipt", () => {
  it("warns about any gap to the printed total, however sure the read is", () => {
    // 34 of 35 lines read: 22.50 missing is within 1 % of 10 071.00, and once went without a warning.
    for (const confidence of ["high", "medium"] as const) {
      expect(receiptWarning(confidence, 10048.5, 10071)).toBe("pricesDontAddUp");
    }
    // Above the total as well, down to one digit.
    expect(receiptWarning("high", 419.98, 419.9)).toBe("pricesDontAddUp");
  });

  it("doesn't warn about a receipt that adds up", () => {
    expect(receiptWarning("high", 10071, 10071)).toBeNull();
    // A cent or two of rounding is not a misread.
    expect(receiptWarning("high", 10071.03, 10071)).toBeNull();
    // No printed total to compare with.
    expect(receiptWarning("high", 10048.5, null)).toBeNull();
    expect(receiptWarning("high", 10048.5, 0)).toBeNull();
  });

  it("asks to double-check an unsure read", () => {
    expect(receiptWarning("medium", 500, null)).toBe("doubleCheck");
    expect(receiptWarning("medium", 500, 500)).toBe("doubleCheck");
  });
});
