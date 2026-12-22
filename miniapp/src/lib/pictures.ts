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

/** As long as the server and a copy let a picture be. */
const MAX_PICTURE = 16;

/**
 * One emoji as a keyboard types it: a picture with what belongs to it (a
 * skin tone, a joiner and another picture), a flag of two letters, or a key
 * with a digit. Built when first needed: a browser too old for it gets no
 * typing of emoji, and everything else goes on working.
 */
let emoji: RegExp | null | undefined;
function emojiPattern(): RegExp | null {
  if (emoji === undefined) {
    const tail = "(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}]|[\\u{E0020}-\\u{E007F}])*";
    const picture = `\\p{Extended_Pictographic}${tail}`;
    try {
      emoji = new RegExp(`\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3|${picture}(?:\\u200D${picture})*`, "gu");
    } catch {
      emoji = null;
    }
  }
  return emoji;
}

/** The last emoji in what was typed, or null when there is none in it. */
export function lastEmoji(text: string): string | null {
  const found = text.match(emojiPattern() ?? /$^/g);
  const last = found?.[found.length - 1];
  return last && last.length <= MAX_PICTURE ? last : null;
}
