// Where the user's cat goes while the first page is scrolled. It holds the
// beam of the seesaw at the top; as that leaves the screen it hops down
// onto the cards, from one to the next, like the hero of a game over its
// ledges, and up again on the way back. What is here only counts: heights
// in the page's own pixels, times in milliseconds. screens/Walk.tsx moves it.

/** What is seen of the page: from which of its pixels on, how much of it, and how much of that is taken at the top by Telegram's buttons. */
export interface View { top: number; tall: number; taken: number }
/** Between which sides of the page there is room over a ledge. */
export interface Room { from: number; to: number }

/** The cat as it walks: ten squares of five pixels by nine. Under the beam its squares are a pixel larger. */
export const [WIDE, TALL, AT_BEAM] = [50, 45, 60];

/** What a page goes on by itself once a finger let it go: every millisecond it loses this part of its speed, as on an iPhone. */
const KEEPS = 0.998;
/** How far a page let go of at a speed, in pixels a millisecond, goes on before it rests. */
export const glide = (speed: number): number => speed / -Math.log(KEEPS);

/** The highest a ledge with the cat on it may be on the screen, and the lowest, as a part of its height. */
const high = ({ taken }: View) => taken + TALL + 6;
const LOW = 0.9;
/** Which way it has to go: down when its ledge is about to leave at the top, up when it leaves at the bottom, nowhere while it is well in sight. */
export function leaves(top: number, view: View): "down" | "up" | null {
  const at = top - view.top;
  return at < high(view) ? "down" : at > view.tall * LOW ? "up" : null;
}

/** A ledge is worth a hop when the cat has this part of the screen's height to sit there before it has to go on. */
const STAY = 0.05;
/**
 * The ledge to go for, of those with these upper edges, or -1 when there is
 * none in sight: going down the first one that leaves the cat some time to
 * sit, going up the last one. `view` is where the page is going to be.
 */
export function goal(tops: readonly number[], view: View, way: "down" | "up"): number {
  const [least, most] = [high(view), view.tall * (LOW - 0.04)];
  const seen = tops.map((top, i) => ({ at: top - view.top, i })).filter(({ at }) => at >= least && at <= most);
  const room = view.tall * STAY;
  const good = way === "down" ? seen.find(({ at }) => at >= least + room) ?? seen.at(-1) : seen.findLast(({ at }) => at <= most - room) ?? seen[0];
  return good?.i ?? -1;
}

/** How a cat falls, in pixels by millisecond and millisecond: a pixel one is light on its feet. */
const PULL = 0.0036;
export interface Arc {
  /** The highest point of the hop, on the page. */
  peak: number;
  /** How long it takes, and which part of that is on the way up. */
  ms: number; rise: number;
}
/** From one height to another by a hop: a little over the higher of the two, and down as things fall. */
export function arc(from: number, to: number, over = 26): Arc {
  const peak = Math.min(from, to) - over;
  const [up, down] = [Math.sqrt((2 * (from - peak)) / PULL), Math.sqrt((2 * (to - peak)) / PULL)];
  return { peak, ms: Math.round(up + down), rise: up / (up + down) };
}
/** Only down, from where it is: what has been falling already doesn't jump off the air. */
export const drop = (from: number, to: number): Arc => ({ peak: from, ms: Math.round(Math.sqrt((2 * Math.max(to - from, 1)) / PULL)), rise: 0 });

/** Where on a ledge it lands: in the room over it, and not right under where it was, so that it crosses the page on its way. `dice` is from 0 to 1. */
export function spot({ from, to }: Room, was: number, dice: number): number {
  const room = to - from - WIDE;
  if (room <= 0) return Math.max(0, to - WIDE);
  const at = from + room * dice;
  if (Math.abs(at - was) >= WIDE || room < WIDE * 1.5) return Math.round(at);
  // To whichever side there is more of it.
  return Math.round(was - from > room / 2 ? Math.max(from, was - WIDE - room * 0.2 * dice) : Math.min(from + room, was + WIDE + room * 0.2 * dice));
}

/** How far over the upper edge a cloud is when it has left for certain. */
const OVER = 60;
/**
 * Where a cloud far behind the page is on the screen, `part` of its height
 * from the top when nothing is scrolled: it goes up more slowly than the
 * page, and one that has left comes again from below. There are two screens
 * of clouds, one of them under the lower edge.
 */
export function cloudAt(part: number, slow: number, top: number, tall: number): number {
  const all = tall * 2;
  return (((part * tall - top * slow + OVER) % all) + all) % all - OVER;
}

/**
 * The whole way of a cloud on a page that can be scrolled by `most`: where
 * it is at which part of that. In between it goes evenly, and where two
 * places have the same part, it is at the lower edge again from there on.
 */
export function cloudWay(part: number, slow: number, tall: number, most: number): { offset: number; y: number }[] {
  const from = cloudAt(part, slow, 0, tall);
  const way = [{ offset: 0, y: from }];
  for (let top = (from + OVER) / slow; top < most; top += (tall * 2) / slow) way.push({ offset: top / most, y: -OVER }, { offset: top / most, y: tall * 2 - OVER });
  return [...way, { offset: 1, y: cloudAt(part, slow, most, tall) }];
}
