/** Comes to its place from as far to the left as `from`, in a few leaps, each of them lower than the one before. Done when it has landed. */
export async function leap(element: HTMLElement, from: number, ms = 900): Promise<void> {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cat = element.firstElementChild!;
  const foot = { transformOrigin: "50% 100%" };
  const highs = [34, 28, 22];
  // Along the ground evenly, and up and down over it: two movements, for each has a pace of its own.
  const over = element.animate([{ transform: `translateX(${-Math.round(from)}px)` }, { transform: "none" }], { duration: ms, fill: "backwards" });
  cat.animate(highs.flatMap((high, i) => [
    { ...foot, transform: "translateY(0) scale(1.08, 0.88)", easing: "ease-out", offset: i / highs.length },
    { ...foot, transform: `translateY(${-high}px) scale(0.96, 1.05)`, easing: "ease-in", offset: (i + 0.5) / highs.length },
  ]).concat({ ...foot, transform: "translateY(0) scale(1.08, 0.88)", easing: "ease-out", offset: 1 }), { duration: ms, fill: "backwards" });
  await over.finished.catch(() => {});
  cat.animate([{ ...foot, transform: "scale(1.14, 0.82)" }, { ...foot, transform: "scale(0.97, 1.05)", offset: 0.6 }, { ...foot, transform: "none" }], { duration: 300, easing: "ease-out" });
}
