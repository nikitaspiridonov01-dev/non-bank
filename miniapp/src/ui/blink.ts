// Cats blink, and flick the tip of their tail. As animations of the
// browser's own, which never end, those made a picture of its own to it of
// every cat's eyes, of its tail and of whatever lay over them: a page with a
// hundred cats was put together anew from hundreds of pieces on every frame
// that anything on it moved. So now and then a few of them are told to
// instead, all at once, and in between they are drawings like any other.

import { atRest } from "./frame.ts";
import { sliding } from "./slide.ts";

const LOOK_MS = 300;
/** How often a cat blinks and how often it flicks its tail, in milliseconds. */
const OFTEN = { blinks: 3000, flicks: 6000 };
/** For how long the eyes are closed, and when the tail is up. */
const CLOSED_MS = 120;
const UP_MS = [0, 360, 600, 1080];

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const cats = document.getElementsByClassName("cat");

/** Some of the cats, each as likely as any other, so that each has its turn about once in so many milliseconds. One that isn't looked at does nothing. */
const some = (every: number): Element[] => [...cats].filter((cat) => Math.random() < LOOK_MS / every && !cat.closest("[inert], .bench-free"));

setInterval(() => {
  // What slides or is scrolled has the phone to itself.
  if (document.hidden || calm.matches || sliding() || !atRest()) return;
  const [blinking, flicking] = [some(OFTEN.blinks), some(OFTEN.flicks)];
  const each = (which: Element[], what: string, on: boolean) => { for (const cat of which) cat.classList.toggle(what, on); };
  each(blinking, "blinks", true);
  setTimeout(() => each(blinking, "blinks", false), CLOSED_MS);
  UP_MS.forEach((at, i) => setTimeout(() => each(flicking, "flicks", i % 2 === 0), at));
}, LOOK_MS);
