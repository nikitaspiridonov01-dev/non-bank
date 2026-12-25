/** How many friends the first page has rows for. */
export const AT_HAND = 5;

/**
 * The friends the first page lists. Everyone, while they fit. With more of
 * them only those with an open debt, the largest first and no more than
 * fit: the page answers who owes whom, and a long list of friends with
 * nothing owed pushed everything under it out of sight. The rest are a tap
 * away, on a page of their own.
 *
 * `open` are those with a debt, the largest first; `settled` everyone
 * else. `fresh` were added a moment ago on this very page: they keep a row
 * until the page is opened anew, or adding a friend would look like
 * nothing had happened.
 */
export function atHand(open: readonly string[], settled: readonly string[], fresh: readonly string[] = [], room = AT_HAND): { open: string[]; settled: string[]; rest: string[] } {
  if (open.length + settled.length <= room) return { open: [...open], settled: [...settled], rest: [] };
  const kept = settled.filter((id) => fresh.includes(id));
  return { open: open.slice(0, room), settled: kept, rest: [...open.slice(room), ...settled.filter((id) => !kept.includes(id))] };
}
