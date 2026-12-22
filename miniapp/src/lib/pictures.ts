// Pictures for the user's own categories.

/** Pictures that suit what money goes to. Any of them can be had by one category only. */
export const PICTURES = [
  "🛒", "🍽️", "🍕", "🍔", "🍣", "🥗", "🍜", "🥐", "🍰", "🍦", "☕", "🧋", "🍺", "🍷", "🥤", "🍎",
  "🚗", "🚕", "🚌", "🚇", "🚲", "🛵", "⛽", "🅿️", "✈️", "🚆", "⛴️", "🧳", "🏨", "🏖️", "🗺️", "🎫",
  "🏠", "🔑", "💡", "💧", "🔥", "📶", "🛋️", "🛏️", "🧹", "🧺", "🛠️", "🪴", "📦", "🧾", "🧼", "🚿",
  "🍿", "🎬", "🎮", "🎵", "🎸", "🎨", "📚", "🎭", "🎉", "🎁", "🎂", "⚽", "🏋️", "🧗", "🎣", "⛷️",
  "💊", "🏥", "🦷", "👓", "💇", "💅", "🧴", "🧘", "👶", "🧸", "🐶", "🐱", "🐾", "🫂", "💍", "❤️",
  "💰", "📈", "💳", "🏦", "🪙", "💼", "💻", "📱", "🖨️", "☁️", "🔌", "👕", "👟", "👜", "🎓", "✏️",
  "🙂", "⭐", "🌙", "🌳", "🔔", "🚬", "🎰", "🕊️", "🏷️", "🧩", "📷", "✨",
] as const satisfies readonly string[];

/** What a new category starts with: plain pictures that say nothing wrong about it. */
const FIRST = ["⭐", "🎉", "🌳", "🧩", "📦", "🎨", "🌙", "✨"] as const;

/** A picture nobody has yet, a different one from time to time. */
export function freePicture(taken: ReadonlySet<string>, random = Math.random): string {
  const left = (pictures: readonly string[]) => pictures.filter((picture) => !taken.has(picture));
  const choice = left(FIRST).length > 0 ? left(FIRST) : left(PICTURES);
  return choice[Math.floor(random() * choice.length)] ?? "✨";
}
