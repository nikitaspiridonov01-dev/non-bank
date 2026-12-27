import { type ReactNode, memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ROW, near } from "../lib/near.ts";

/** How far over and under what is seen the rows are drawn as well, in pixels: a fast finger finds them there. */
const AROUND = 1400;
/** What is drawn changes only every so many pixels: a few rows at a time, and not with every one that comes into sight. */
const STEP = 512;
/** When the rows around what is seen are drawn, after the list has come: the screen it is on slides in first, with as little as it can. */
const LATER_MS = 600;

/**
 * A long list within a page that scrolls. It is as tall as all of its rows,
 * while only the ones near what is seen are on the page: a friend with a
 * few years of splits, brought from another app, has thousands of them, and
 * a page with all of them on it opens late and stumbles when it is pulled.
 *
 * The rows stand in groups, with a name over each when `head` gives one.
 * They are all of one height (see lib/near.ts). A row that stays is not
 * drawn again while the list moves.
 */
export function Long<G extends { id: string; items: readonly { id: string }[] }>({ groups, head, children }: {
  groups: readonly G[];
  head?: (group: G) => ReactNode;
  children: (item: G["items"][number]) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** What of the list is drawn, in pixels from its top. Nothing until it is known where on the page it stands. */
  const [seen, setSeen] = useState({ from: 0, to: 0 });
  const around = useRef(0);
  useLayoutEffect(() => {
    const [list, page] = [box.current, box.current?.closest<HTMLElement>(".scroll")];
    if (!list || !page) return;
    const look = () => {
      const [at, view] = [list.getBoundingClientRect(), page.getBoundingClientRect()];
      // A page can be drawn smaller than it is laid out: what is measured on the screen is brought back to its own pixels.
      const drawn = page.offsetWidth > 0 && view.width > 0 ? view.width / page.offsetWidth : 1;
      const top = (view.top - at.top) / drawn;
      const from = Math.floor((top - around.current) / STEP) * STEP;
      const to = Math.ceil((top + page.clientHeight + around.current) / STEP) * STEP;
      setSeen((now) => (now.from === from && now.to === to ? now : { from, to }));
    };
    look();
    const wider = () => { around.current = AROUND; look(); };
    const later = setTimeout(wider, LATER_MS);
    // The rows that come into sight are there with the frame that shows them, not one after it.
    const scrolled = () => flushSync(wider);
    page.addEventListener("scroll", scrolled, { passive: true });
    // Whatever comes or goes over the list, or in it, changes how tall the page is; and the page itself is taller or lower by the keyboard.
    const watch = new ResizeObserver(look);
    for (const part of [page, ...page.children]) watch.observe(part);
    return () => {
      clearTimeout(later);
      page.removeEventListener("scroll", scrolled);
      watch.disconnect();
    };
  }, []);

  const counts = useMemo(() => groups.map(({ items }) => items.length), [groups]);
  const { parts, before, after } = useMemo(() => near(counts, head !== undefined, seen.from, seen.to), [counts, head !== undefined, seen]);
  return (
    <div ref={box} className="long" style={{ paddingTop: before, paddingBottom: after }}>
      {parts.map(({ group: at, from, to }) => {
        const group = groups[at]!;
        const rows = (
          <div key={group.id} className="list" style={{ paddingTop: from * ROW, paddingBottom: (group.items.length - to) * ROW }}>
            {group.items.slice(from, to).map((item) => <Kept key={item.id} item={item} draw={children as (item: unknown) => ReactNode} />)}
          </div>
        );
        return head ? <div key={group.id} className="day-group"><h3 className="day">{head(group)}</h3>{rows}</div> : rows;
      })}
    </div>
  );
}

const Kept = memo(function Kept({ item, draw }: { item: unknown; draw: (item: unknown) => ReactNode }) {
  return draw(item);
});
