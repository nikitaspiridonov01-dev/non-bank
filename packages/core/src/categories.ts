export interface Category {
  id: string;
  emoji: string;
  title: string;
}

/** For anything that has no category of its own. Can't be deleted. */
export const GENERAL = "general";
const GENERAL_CATEGORY: Category = { id: GENERAL, emoji: "🙂", title: "General" };

/** What everyone starts with. Titles are English; screens translate them by id. */
export const DEFAULT_CATEGORIES: readonly Category[] = [
  { id: "groceries", emoji: "🛒", title: "Groceries" },
  { id: "food", emoji: "🍽️", title: "Food" },
  { id: "transport", emoji: "🚗", title: "Transport" },
  { id: "rent", emoji: "🏠", title: "Rent" },
  { id: "utilities", emoji: "💡", title: "Utilities" },
  { id: "subscription", emoji: "☁️", title: "Subscription" },
  { id: "entertainment", emoji: "🍿", title: "Entertainment" },
  { id: "hotel", emoji: "🏨", title: "Hotel" },
  { id: "fashion", emoji: "👕", title: "Fashion" },
  { id: "healthcare", emoji: "💊", title: "Healthcare" },
  { id: "electronics", emoji: "💻", title: "Electronics" },
  { id: "maintenance", emoji: "🛠️", title: "Maintenance" },
  { id: "education", emoji: "📚", title: "Education" },
  { id: "family", emoji: "🫂", title: "Family" },
  { id: "pet", emoji: "🐶", title: "Pet" },
  { id: "gift", emoji: "🎁", title: "Gift" },
  { id: "salary", emoji: "💰", title: "Salary" },
  { id: "investments", emoji: "📈", title: "Investments" },
  GENERAL_CATEGORY,
];

export const MAX_CATEGORY_TITLE = 32;

/** Finds a category by title, ignoring case and spaces around it. */
export function categoryByTitle(title: string, categories: Iterable<Category>): Category | undefined {
  const wanted = title.trim().toLowerCase();
  for (const category of categories) {
    if (category.title.trim().toLowerCase() === wanted) return category;
  }
  return undefined;
}

/** The color of a category by its place: from red at the first to violet at the last, whatever their number. */
export const categoryHue = (order: number, count: number): number => Math.round(12 + (order * 318) / Math.max(count - 1, 1));

/**
 * The category with this id. One that is gone (deleted, or made by a friend
 * for a split) counts as "General": the expense keeps its id, so it gets
 * its category back if that ever returns.
 */
export function categoryOf(categories: Iterable<Category>, id: string): Category {
  let general = GENERAL_CATEGORY;
  for (const category of categories) {
    if (category.id === id) return category;
    if (category.id === GENERAL) general = category;
  }
  return general;
}

/**
 * The id of a category the user names. It comes from the name it is given
 * first, so the same name typed on two devices, or brought over from the
 * iPhone app, is one category and not two. A later change of the name
 * leaves the id as it is.
 */
export function ownCategoryId(title: string): string {
  const key = title.trim().toLowerCase();
  // A short stable hash (FNV-1a). Not for security.
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return `x${(h >>> 0).toString(36)}`;
}
