import { describe, expect, it } from "vitest";
import { SHORT, standing } from "../src/lib/short.ts";

const tall = { width: 390, height: 780 };

describe("how tall the phone counts as", () => {
  it("stays what it was when the keyboard takes room while something is typed", () => {
    expect(standing(tall, { width: 390, height: 440 }, true)).toBe(tall);
    expect(standing(tall, { width: 390, height: 440 }, true).height > SHORT).toBe(true);
  });

  it("follows the window when nothing is typed", () => {
    expect(standing(tall, { width: 390, height: 600 }, false)).toEqual({ width: 390, height: 600 });
  });

  it("grows back at once, also with the field still in use", () => {
    const low = { width: 390, height: 440 };
    expect(standing(low, tall, true)).toEqual(tall);
  });

  it("is measured anew when the phone is turned, typing or not", () => {
    expect(standing(tall, { width: 780, height: 390 }, true)).toEqual({ width: 780, height: 390 });
  });
});
