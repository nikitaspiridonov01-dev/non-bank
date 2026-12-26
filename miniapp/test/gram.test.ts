import { describe, expect, it } from "vitest";
import { GRAM, gramLink } from "../src/lib/gram.ts";

describe("the link to Telegram's form for sending Gram", () => {
  it("names the friend by their username and the sum as a decimal", () => {
    expect(gramLink("dan_k", 2352)).toBe("https://t.me/sendgrams?to=%40dan_k&amount=23.52");
    expect(GRAM).toBe("GRAM");
  });

  it("writes a sum without the noughts it doesn't need, and a small one with the one it does", () => {
    expect(new URL(gramLink("dan_k", 450)).searchParams.get("amount")).toBe("4.5");
    expect(new URL(gramLink("dan_k", 700)).searchParams.get("amount")).toBe("7");
    expect(new URL(gramLink("dan_k", 5)).searchParams.get("amount")).toBe("0.05");
    expect(new URL(gramLink("dan_k", 1_234_567_890)).searchParams.get("amount")).toBe("12345678.9");
  });

  it("is a link to that form and nothing else, whatever the username is", () => {
    const link = new URL(gramLink("a&amount=999#x", 100));
    expect([link.origin, link.pathname, [...link.searchParams.keys()]]).toEqual(["https://t.me", "/sendgrams", ["to", "amount"]]);
    expect(link.searchParams.get("to")).toBe("@a&amount=999#x");
    expect(link.searchParams.get("amount")).toBe("1");
  });
});
