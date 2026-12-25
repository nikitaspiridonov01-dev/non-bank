// A picture for what is being typed: "Pizza with Mila" → 🍕.

/** Words an expense is named with, the picture they call for and the category that picture belongs to. */
export const WORDS: readonly [words: string, emoji: string, category: string][] = [
  ["pizza pizzeria trattoria", "🍕", "food"], ["sushi ramen", "🍣", "food"], ["burger mcdonald", "🍔", "food"],
  ["coffee cafe café starbucks", "☕️", "food"], ["beer pub", "🍺", "food"], ["wine", "🍷", "food"], ["cocktail bar drinks", "🍸", "food"],
  ["breakfast brunch", "🥐", "food"], ["dinner lunch restaurant food", "🍽️", "food"], ["ice cream gelato", "🍦", "food"], ["bbq grill", "🍖", "food"],
  ["groceries grocery supermarket market lidl", "🛒", "groceries"],
  ["taxi uber bolt cab", "🚕", "transport"], ["train", "🚆", "transport"], ["flight plane ticket airport", "✈️", "transport"],
  ["bus tram metro subway", "🚌", "transport"], ["fuel petrol gas", "⛽️", "transport"], ["parking car", "🚗", "transport"], ["ferry boat", "⛴️", "transport"],
  ["hotel hostel", "🏨", "hotel"], ["airbnb house villa cabin", "🏡", "hotel"], ["rent flat apartment", "🏠", "rent"],
  ["electricity water internet utilities bill", "💡", "utilities"], ["netflix spotify subscription", "☁️", "subscription"],
  ["cinema movie", "🍿", "entertainment"], ["concert gig festival", "🎸", "entertainment"], ["museum theatre theater", "🎭", "entertainment"],
  ["karaoke", "🎤", "entertainment"], ["bowling", "🎳", "entertainment"], ["ski skiing snowboard", "⛷️", "entertainment"],
  ["present gift birthday flowers", "🎁", "gift"], ["party", "🎉", "entertainment"],
  ["pharmacy doctor medicine", "💊", "healthcare"], ["gym yoga", "🏋️", "healthcare"], ["cat dog vet", "🐾", "pet"], ["repair tools", "🛠️", "maintenance"],
];

export function guess(title: string): { emoji: string; category: string } | null {
  const text = ` ${title.toLowerCase()} `;
  for (const [words, emoji, category] of WORDS) {
    // At the start of a word: "bar" is in "Bar Luce", not in "Zanzibar".
    if (words.split(" ").some((word) => text.includes(` ${word}`))) return { emoji, category };
  }
  return null;
}
