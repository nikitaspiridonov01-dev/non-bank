import { describe, expect, it } from "vitest";
import { setSounds, sound, sounding } from "../src/lib/sound.ts";
import { VOICES } from "../src/sound/voices.ts";

describe("the sounds", () => {
  it("are short, quiet and within what a phone's small speaker plays well", () => {
    for (const [name, voices] of Object.entries(VOICES)) {
      expect(voices.length, name).toBeGreaterThan(0);
      expect(Math.max(...voices.map((voice) => voice.at + voice.ring)), name).toBeLessThanOrEqual(0.5);
      for (const voice of voices) {
        // A square wave is the loudest to the ear.
        expect(voice.loud, name).toBeLessThanOrEqual(voice.wave === "square" ? 0.08 : 0.25);
        expect(voice.loud, name).toBeGreaterThan(0.02);
        for (const hz of [voice.from, voice.to ?? voice.from]) {
          expect(hz, name).toBeGreaterThanOrEqual(190);
          expect(hz, name).toBeLessThanOrEqual(4000);
        }
      }
    }
  });

  it("are told apart by ear: no two start alike", () => {
    const starts = Object.values(VOICES).map((voices) => `${voices.length} ${voices[0]!.wave} ${voices[0]!.from} ${voices[0]!.to ?? ""}`);
    expect(new Set(starts).size).toBe(starts.length);
  });

  it("rise for what was done and fall for what was deleted", () => {
    expect(VOICES.done[1]!.from).toBeGreaterThan(VOICES.done[0]!.from);
    expect(VOICES.coin.map((voice) => voice.from)).toEqual([...VOICES.coin.map((voice) => voice.from)].sort((a, b) => a - b));
    expect(VOICES.pop[0]!.to).toBeGreaterThan(VOICES.pop[0]!.from);
    expect(VOICES.drop[0]!.to).toBeLessThan(VOICES.drop[0]!.from);
  });

  it("are asked for without a word until the part that makes them is here, and not at all when turned off", () => {
    expect(sounding()).toBe(true);
    expect(() => sound("done")).not.toThrow();
    setSounds(false);
    expect(sounding()).toBe(false);
    expect(() => sound("coin")).not.toThrow();
    setSounds(true);
  });
});
