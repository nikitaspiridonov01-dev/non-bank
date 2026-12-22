export interface Category {
  id: string;
  emoji: string;
  title: string;
}

/** For anything that has no category of its own. Can't be deleted. */
export const GENERAL = "general";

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
  { id: GENERAL, emoji: "🙂", title: "General" },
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
