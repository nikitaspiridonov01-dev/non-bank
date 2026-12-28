// What the user has paid for with their phone becomes an expense of theirs.
//
// The phone tells the server of a payment (packages/server/src/purchases.ts),
// and the server keeps it until the app has it: only the app can write to
// the user's Telegram cloud, where their expenses are. Here it is read,
// filed like an expense that was typed in, and put there; then the server
// is told to forget it.

import { type Category, type Expense, GENERAL } from "@nonbank/core";
import { readSum } from "@nonbank/core/purchase";
import type { Purchase, Store } from "../data/store.ts";
import { categoryTitle } from "../lib/categories.ts";
import { nearest, pastWith, told } from "../lib/guess.ts";

/** Each app takes its payments one batch after another: the next look for news may bring the same ones while the first are still on their way into the cloud. */
const turns = new WeakMap<Store, Promise<unknown>>();

/**
 * Takes what waits on the server. `onFresh` hears of the expenses that came
 * of it once they are in the list. Fails when the Telegram cloud or the
 * server can't be reached: nothing is lost then, the next look for news
 * brings the same payments again.
 */
export function take(store: Store, purchases: readonly Purchase[], onFresh: (expenses: readonly Expense[]) => void = () => {}): Promise<void> {
  const taken = (turns.get(store) ?? Promise.resolve()).then(() => taking(store, purchases, onFresh));
  turns.set(store, taken.catch(() => {}));
  return taken;
}

async function taking(store: Store, purchases: readonly Purchase[], onFresh: (expenses: readonly Expense[]) => void): Promise<void> {
  if (purchases.length === 0) return;
  const { log, api, quiet } = store.desk;
  // First what the user's other devices have written: one of them may have had a payment before, and it may be a split by now.
  await log.refresh();
  // The line of an expense in the log, see core's book.ts. One that was deleted since doesn't come back.
  const fresh = purchases.filter(({ id, dropped }) => !dropped && !log.seen(`e:${id}`));
  const unwanted = purchases.filter(({ id, dropped }) => dropped && log.get(`e:${id}`) !== undefined);
  if (fresh.length + unwanted.length > 0) {
    await quiet();
    const expenses = fresh.map((purchase) => expenseOf(store, purchase));
    const kept = [...(expenses.length > 0 ? [store.saveExpense(...expenses)] : []), ...unwanted.map(({ id }) => store.deleteExpense(id))];
    // They are in the list by now, whatever becomes of the way into the cloud: that is tried again.
    if (expenses.length > 0) onFresh(expenses);
    void file(store, expenses);
    await Promise.all(kept);
  }
  // Until a payment is in the cloud, the server is the only place that has it for sure.
  if (log.unsent === 0) await api("pay_taken", { ids: purchases.map(({ id }) => id) });
}

const pastOf = ({ state: { expenses, splits, categories } }: Store) => pastWith(expenses, splits, categories);

/** A payment as an expense: filed where the user files such a shop, or where everyone would. When the phone didn't say how much it was, it says nought, and asks. */
function expenseOf(store: Store, { id, shop, sum, at }: Purchase): Expense {
  const { home, languages } = store.desk;
  const main = store.state.settings.currency;
  const read = readSum(sum, { main, home, languages });
  return {
    id, income: false, amount: read?.amount ?? 0, currency: read?.currency ?? main, date: at, title: shop, note: "",
    category: told(shop, pastOf(store))?.category ?? GENERAL,
  };
}

/**
 * A shop that neither the user's past nor the app's words know is asked
 * about: a model on the server reads its name. What it says goes in only
 * where nobody has said anything in the meantime.
 */
async function file(store: Store, expenses: readonly Expense[]): Promise<void> {
  const kinds = store.state.categories.filter(({ id }) => id !== GENERAL).map((category: Category) => ({ id: category.id, name: categoryTitle(category) }));
  for (const { id, title, category } of expenses) {
    // A name without a word in it says nothing to anyone.
    if (category !== GENERAL || !/\p{L}{2}/u.test(title)) continue;
    const kind = (await store.kindOf(title, kinds)) ?? nearest(title, pastOf(store))?.category;
    const now = store.state.expenses.find((one) => one.id === id);
    if (kind && now?.title === title && now.category === GENERAL) await store.saveExpense({ ...now, category: kind }).catch(() => {});
  }
}
