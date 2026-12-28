import { createRoot } from "react-dom/client";
import { t } from "../i18n/index.ts";
import { Cat } from "./Cat.tsx";

// The app opens with a picture that stands in the page itself (index.html):
// the balloon of the icon in the sky of the first page. Here is what the
// app does with it: seats the user's own cat, and lands it once there is
// something to show.

/** Under this name the device keeps whose cat it was and where it stood on the first page: the next time the picture begins with both. */
const KEPT = "nb-splash";
/** As large as the cat under the seesaw, which it turns into. */
const SIZE = 60;
/** With all else there, the letters of the app are waited for this long. */
const LETTERS_MS = 1200;

/** The picture, while it is on the screen. */
const picture = () => document.querySelector<HTMLElement>("#splash:not([data-over])");

/**
 * Whose app this is, is known: their cat holds on to the balloon. After the
 * first time it has been there from the start. The letters of the headings
 * are sent for as well: the browser itself does that only when there is a
 * page to write with them, and that waits for the server.
 */
export function boards(id: string): void {
  void document.fonts?.load("1em Rubik", `${t.home.getBack} 0`).catch(() => {});
  const seat = picture()?.querySelector(".splash-cat");
  if (seat && !seat.firstChild) createRoot(seat).render(<Cat id={id} size={SIZE} />);
}

/** What is worth being seen from its beginning waits for this: that the picture is no longer over the app. */
export async function uncovered(): Promise<void> {
  while (picture()) await new Promise((later) => setTimeout(later, 60));
}

/**
 * There is something to show: the sky of the picture clears, and what is
 * under it can be used at once. If that is the first page, the balloon
 * brings the cat to its place under the seesaw and flies off without it.
 * Over any other screen they fly on together.
 */
export function lands(id = "", lettered = false): void {
  const splash = picture();
  if (!splash) return;
  // It is a pity to miss it: with everything there at once it would be a flash. The page says how long it is looked at (index.html).
  const seen = performance.now() - Number(splash.dataset.since ??= String(performance.now()));
  if (seen < Number(splash.dataset.least)) return void setTimeout(lands, Number(splash.dataset.least) - seen, id);
  // The screen the app opens with may have nothing on it yet: it says so.
  if (document.querySelector("[data-coming]")) return void setTimeout(lands, 60, id);
  const above = splash.getBoundingClientRect().top;
  // And it isn't there before its letters are. In others a heading may take two lines, and what stands under it would move just as the cat has
  // come to its place. They have been on their way for a while (`boards`), and nobody waits long for looks.
  if (!lettered && document.fonts?.status === "loading") {
    return void Promise.race([document.fonts.ready, new Promise((enough) => setTimeout(enough, LETTERS_MS))]).then(() => lands(id, true));
  }
  const [fly, swing, balloon] = ["fly", "swing", "balloon"].map((name) => splash.querySelector<HTMLElement>(`.splash-${name}`)!) as [HTMLElement, HTMLElement, HTMLElement];
  const were = [fly, swing, balloon].map((one) => getComputedStyle(one).transform);
  splash.dataset.over = "";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return splash.remove();

  const feet = fly.getBoundingClientRect().top - above;
  const off = `translate(14px, ${-Math.round(feet) - 60}px) rotate(4deg)`;
  const gone = (from: string) => fly.animate([{ transform: from }, { transform: off }], { duration: 640, easing: "cubic-bezier(0.4, 0, 0.9, 0.7)", fill: "forwards" }).finished.then(() => splash.remove());
  const mine = document.querySelector(".app > .layer.over") ? null : document.querySelector<HTMLElement>(".seesaw-me");
  if (!mine) return void gone(were[0]!);

  const place = mine.getBoundingClientRect().bottom - above;
  try {
    // The place is right for a window that starts as tall as this one did: Telegram may have made it taller since.
    localStorage.setItem(KEPT, JSON.stringify({ id, cat: mine.innerHTML.replace(" asleep", ""), tall: Number(splash.dataset.tall), feet: Math.round(place) }));
  } catch { /* it will begin with the balloon alone */ }
  mine.style.visibility = "hidden";
  const down = `translateY(${place - feet}px)`;
  // After the first time it hangs over its place from the start, and has only to stop swinging.
  const settle = { duration: Math.abs(place - feet) < 12 ? 160 : 340, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" } as const;
  swing.animate([{ transform: were[1] }, { transform: "none" }], settle);
  balloon.animate([{ transform: were[2] }, { transform: "none" }], settle);
  void fly.animate([{ transform: were[0] }, { transform: down }], settle).finished.then(() => {
    splash.querySelector(".splash-cat")!.remove();
    mine.style.visibility = "";
    const foot = { transformOrigin: "50% 100%" };
    mine.firstElementChild?.animate([{ ...foot, transform: "scale(1.14, 0.82)" }, { ...foot, transform: "scale(0.97, 1.05)", offset: 0.6 }, { ...foot, transform: "none" }], { duration: 300, easing: "ease-out" });
    return gone(down);
  });
}
