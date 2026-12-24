import { describe, expect, it } from "vitest";
import { sumSize } from "../src/lib/podium.ts";

describe("the share written on a block of the podium", () => {
  it("is set at its full size while it fits", () => {
    expect(sumSize("€26.82", 3)).toBe(14);
    expect(sumSize("€9", 2)).toBe(14);
    expect(sumSize("$1,250.75", 3)).toBe(14);
  });

  it("gets smaller for a long sum, so the block doesn't cut it off", () => {
    const long = sumSize("ALL 6,238.50", 3);
    expect(long).toBeLessThan(14);
    // Twelve letters at a little over half their height each stay within the 84 pixels a block has for them.
    expect(12 * 0.58 * long).toBeLessThanOrEqual(84);
    expect(sumSize("RSD 1,234,567.89", 3)).toBeLessThan(long);
  });

  it("gets smaller on a block among many, which is narrower", () => {
    expect(sumSize("€1,250.75", 4)).toBeLessThan(sumSize("€1,250.75", 3));
    expect(sumSize("€1,250.75", 6)).toBeLessThan(sumSize("€1,250.75", 4));
    expect(sumSize("€26.82", 6)).toBe(14);
  });

  it("never gets too small to read", () => {
    expect(sumSize("RSD 123,456,789.00", 8)).toBe(9.5);
  });

  it("is a whole or a half pixel", () => {
    for (const text of ["ALL 6,238.50", "CHF 1,000", "€12,345.67"]) expect(Number.isInteger(sumSize(text, 4) * 2)).toBe(true);
  });
});
