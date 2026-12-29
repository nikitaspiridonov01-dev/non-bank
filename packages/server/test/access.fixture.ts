// The app's side of a copy of expenses, for tests: what it holds, and how it gets to the server.

import { type AccessAbout, type AccessRow, ABOUT, lockOf, monthOf } from "../../core/src/access/index.ts";

/** Whoever calls the server's methods: a user of the tests' world, or one of the Worker's (backend/test/access.test.ts). */
export interface Caller { id: string; call: (method: "access_link" | "access_copy", input?: Record<string, unknown>) => Promise<any> }

export const SECRET = "Abcdefghijklmnopqrstu1";

export const about = (more: Partial<AccessAbout> = {}): AccessAbout => ({
  zone: "Europe/Belgrade", language: "en", currency: "EUR", me: "u1",
  categories: { groceries: "Groceries", food: "Food", transport: "Transport", salary: "Salary", general: "Other", "c-kot": "Кот Ёлкин" },
  people: { u2: "Mila", p3: "Boris" }, groups: { g1: "Weekend crew" },
  rates: { base: "USD", updatedAt: 1, rates: { EUR: 0.8, RSD: 93.6 } },
  debts: [["u2", "EUR", 7577], ["p3", "EUR", -1615], ["p3", "RSD", -120000]],
  ...more,
});

/** On 22 December 2026, when the tests' clock stands at 13:00 in Belgrade. */
export const ROWS: readonly AccessRow[] = [
  { id: "ahead", at: "2026-12-31T10:00", type: "expense", title: "Not yet", category: "food", amount: 99900, currency: "EUR" },
  { id: "e6", at: "2026-12-22T09:05", type: "expense", title: "Maxi", category: "groceries", amount: 1250, currency: "EUR" },
  { id: "s1", at: "2026-12-21T20:30", type: "share", title: "Dinner | at\nMario’s", category: "food", amount: 2500, currency: "EUR", total: 7500, paid: ["u1", "p3"], people: ["u2", "p3"], group: "g1", note: "with wine" },
  { id: "e5", at: "2026-12-21T08:00", type: "expense", title: "", category: "transport", amount: 120000, currency: "RSD" },
  { id: "e4", at: "2026-12-05T12:00", type: "income", title: "December", category: "salary", amount: 240000, currency: "EUR" },
  { id: "e3", at: "2026-12-01T12:00", type: "expense", title: "Lari", category: "food", amount: 500, currency: "GEL" },
  { id: "e2", at: "2026-11-30T23:59", type: "expense", title: "Кофе ещё", category: "c-kot", amount: 300, currency: "EUR", note: "=1+1" },
  { id: "e1", at: "2025-12-31T23:59", type: "expense", title: "Fireworks", category: "general", amount: 4000, currency: "EUR" },
];

/** The parts of a copy as the app makes them: a month each, and what they are read with. */
export function partsOf(rows: readonly AccessRow[], of: AccessAbout = about()): Map<string, string> {
  const months = new Map<string, AccessRow[]>();
  for (const row of rows) months.set(monthOf(row.at), [...months.get(monthOf(row.at)) ?? [], row]);
  return new Map([[ABOUT, JSON.stringify(of)], ...[...months].map(([month, those]): [string, string] => [month, JSON.stringify(those)])]);
}

/** Turns it on for somebody, and brings everything there. */
export async function given(user: Caller, { secret = SECRET, rows = ROWS, of = about({ me: user.id }) }: { secret?: string; rows?: readonly AccessRow[]; of?: AccessAbout } = {}): Promise<string> {
  const lock = await lockOf(secret);
  const link = await user.call("access_link", { set: "on", id: lock.id });
  await bring(user, secret, partsOf(rows, of));
  return `${link!.base}${secret}`;
}

/** What the app does whenever something has changed: says what there is, and sends what is asked for. */
export async function bring(user: Caller, secret: string, parts: ReadonlyMap<string, string>): Promise<{ sent: string[]; at: number }> {
  const lock = await lockOf(secret);
  const marks = await Promise.all([...parts].map(async ([part, text]) => [part, await lock.mark(part, text)] as const));
  const { wanted, at } = await user.call("access_copy", { id: lock.id, marks });
  if (wanted.length === 0) return { sent: [], at };
  const sealed = await Promise.all(marks.filter(([part]) => wanted.includes(part)).map(async ([part, mark]) => [part, mark, await lock.seal(part, parts.get(part)!)] as const));
  const after = await user.call("access_copy", { id: lock.id, marks, parts: sealed });
  if (after.wanted.length > 0) throw new Error(`still wanted: ${after.wanted.join(", ")}`);
  return { sent: wanted, at: after.at };
}
