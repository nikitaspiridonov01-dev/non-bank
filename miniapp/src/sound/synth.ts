// Makes the sounds, with what the browser has for making sound.
//
// A browser lets a page be heard only after a touch, so every touch wakes the
// sound, and it sleeps again when nobody has touched anything for a while:
// awake, it keeps the phone's speaker busy for nothing.
//
// On an iPhone the sounds are of the kind its silent switch turns off, and
// they play along with music rather than stop it.

import { type Sound, sounding } from "../lib/sound.ts";
import { VOICES, type Voice } from "./voices.ts";

/** How long the sound stays awake after the last touch. */
const IDLE_MS = 20_000;
/** A sound that could not start by then is not worth starting: it would come out of nowhere. */
const LATE_MS = 250;
/** The rise of a voice, in seconds: without one a speaker clicks. */
const RISE = 0.006;
const SILENT = 0.0001;

let context: AudioContext | null = null;
let out: AudioNode | null = null;
let sleep: ReturnType<typeof setTimeout> | undefined;

function wake(): void {
  if (!sounding() || document.hidden) return;
  try {
    if (!context) {
      const Context = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      // Sounds of an interface: beside what else is playing, and not at all on a phone set to silent.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "ambient";
      context = new Context();
      // The edges of a square wave are harsh in a small speaker.
      const soft = context.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 6000;
      soft.connect(context.destination);
      out = soft;
      // An older iPhone lets a page be heard only once a sound has begun under a finger: one of no length will do.
      const hush = context.createBufferSource();
      hush.buffer = context.createBuffer(1, 1, 22050);
      hush.connect(context.destination);
      hush.start();
    }
    if (context.state !== "running") void context.resume().catch(() => {});
  } catch {
    // No sound on this device, then.
    context = null;
    return;
  }
  clearTimeout(sleep);
  sleep = setTimeout(rest, IDLE_MS);
}

function rest(): void {
  clearTimeout(sleep);
  if (context?.state === "running") void context.suspend().catch(() => {});
}

function ring(to: AudioContext, { wave, from, to: slide, at, ring: length, loud }: Voice): void {
  const start = to.currentTime + at;
  const voice = to.createOscillator();
  const level = to.createGain();
  voice.type = wave;
  voice.frequency.setValueAtTime(from, start);
  if (slide !== undefined) voice.frequency.exponentialRampToValueAtTime(slide, start + length * 0.7);
  level.gain.setValueAtTime(SILENT, start);
  level.gain.exponentialRampToValueAtTime(loud, start + RISE);
  level.gain.exponentialRampToValueAtTime(SILENT, start + length);
  voice.connect(level);
  level.connect(out!);
  voice.start(start);
  voice.stop(start + length + 0.02);
}

export function play(name: Sound): void {
  wake();
  const to = context;
  if (!to || document.hidden) return;
  const asked = performance.now();
  const start = () => {
    if (to.state !== "running" || performance.now() - asked > LATE_MS) return;
    for (const voice of VOICES[name]) ring(to, voice);
  };
  if (to.state === "running") start();
  else void to.resume().then(start, () => {});
}

for (const touch of ["pointerup", "touchend", "keydown"]) addEventListener(touch, wake, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => { if (document.hidden) rest(); });
