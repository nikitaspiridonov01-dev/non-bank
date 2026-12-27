import type { Sound } from "../lib/sound.ts";

/** One voice of a sound: a wave that starts at a pitch, may slide to another, and dies away. */
export interface Voice {
  wave: "sine" | "triangle" | "square";
  /** Hz. */
  from: number;
  /** Hz it slides to as it rings; without it the pitch stays. */
  to?: number;
  /** Seconds from the start of the sound. */
  at: number;
  /** Seconds until it is silent. */
  ring: number;
  /** Its loudest moment, of 1. */
  loud: number;
}

// Notes of the scale in Hz.
const G3 = 196, D5 = 587.33, E5 = 659.26, A5 = 880, B5 = 987.77;
const C6 = 1046.5, E6 = 1318.51, G6 = 1567.98, A6 = 1760, B6 = 1975.53, D7 = 2349.32, A7 = 3520;

/**
 * Short and quiet, in the plain waves of an old game console, like the
 * pictures. A square wave is the loudest of the three to the ear, so it is
 * given the least.
 */
export const VOICES: Readonly<Record<Sound, readonly Voice[]>> = {
  // Two notes, a fifth up.
  done: [
    { wave: "triangle", from: E5, at: 0, ring: 0.1, loud: 0.16 },
    { wave: "triangle", from: B5, at: 0.08, ring: 0.24, loud: 0.16 },
  ],
  // Three quick steps up, the last one ringing with a glint an octave above.
  coin: [
    { wave: "square", from: A5, at: 0, ring: 0.06, loud: 0.07 },
    { wave: "square", from: E6, at: 0.055, ring: 0.06, loud: 0.07 },
    { wave: "square", from: A6, at: 0.11, ring: 0.3, loud: 0.07 },
    { wave: "triangle", from: A7, at: 0.11, ring: 0.2, loud: 0.03 },
  ],
  // A drop of water: a low note that leaps up.
  pop: [{ wave: "sine", from: 330, to: 740, at: 0, ring: 0.12, loud: 0.22 }],
  // A handful of high notes, one after another.
  magic: [C6, E6, G6, B6, D7].map((from, i) => ({ wave: "sine" as const, from, at: i * 0.05, ring: 0.24, loud: 0.09 })),
  // A note that falls.
  drop: [{ wave: "triangle", from: D5, to: G3, at: 0, ring: 0.22, loud: 0.16 }],
  tick: [{ wave: "triangle", from: A6, at: 0, ring: 0.045, loud: 0.1 }],
};
