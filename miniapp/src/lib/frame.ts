// The window the app stands in, and the phone's keyboard.
//
// The app is laid out once, for its window as it is with no keyboard, and
// stays that way while something is typed. Telegram on an iPhone says that
// the keyboard is coming at once, makes the window lower only 0.4 s later,
// and then moves the page by itself if it finds the field under the keys.
// An app that follows the window jumps twice for one keyboard; one whose
// fields already stand clear of the keys isn't touched at all.
//
// So whatever holds the field that is typed into is told how much of the
// bottom the keyboard covers, as soon as that is known or can be guessed,
// and moves for it by itself. Everything else stays where it is.

/**
 * A short phone gets everything a little smaller. Under Telegram's header
 * about 590 pixels are left on a small one, and a little under 700 on the
 * first ones without a button below the screen. A phone of today's usual
 * size has 720 there, and stands as it was drawn: the line is between the
 * two, clear of both, so a pixel more or less never turns one into the other.
 */
export const SHORT = 706;
/** A window that got lower by itself has to stay so this long before the app is laid out for a short phone. */
export const DWELL_MS = 1200;
/** After a field is left the keyboard takes about this long to go, and the window to be whole again. */
export const SETTLES_MS = 1000;
/** A keyboard that hasn't come by now isn't coming: the phone has keys of its own. */
export const LATE_MS = 2000;
/** Telegram moves the page when the top of the field is within 44 pixels of the keys: a field keeps at least this far above them. */
export const CLEAR = 56;
/** No keyboard is lower than this. */
export const LEAST = 120;
/** The bar with suggestions over the keys of an iPhone. A field whose spelling isn't checked has none, and its keyboard is lower by this much. */
export const BAR = 45;

export interface Frame {
  wide: number;
  /** How tall the window is with no keyboard: what the app is laid out for. */
  tall: number;
  /** Telegram's own word about the height of the app, with no keyboard. Zero where it says nothing. */
  told: number;
  /** How much of the bottom of the app the keyboard covers. */
  keys: number;
  /** The keyboard is expected, not seen yet: `keys` is a guess. */
  guessed: boolean;
  typing: boolean;
  /** When the last field was left. */
  left: number;
}

/**
 * What a window that tall means for an app laid out as `short` or not:
 * nothing new, a change at once, or one that waits until the window has
 * stayed that low. A window that grows is believed at once, and so is one
 * that `turned`, of another width or seen for the first time. One that only
 * got lower may be a keyboard late in going: laid out anew for it, a tall
 * phone would be a short one for the blink of an eye, with everything on
 * the screen smaller and then large again.
 */
export function shorter(short: boolean, tall: number, turned: boolean): "same" | "now" | "wait" {
  const next = tall <= SHORT;
  if (next === short) return "same";
  return !next || turned ? "now" : "wait";
}

/** The window as it is right now, a keyboard counted. */
export interface Seen { wide: number; tall: number; told: number }

export function frameOf(seen: Seen): Frame {
  return { ...seen, keys: 0, guessed: false, typing: false, left: -Infinity };
}

/** By how much the window is lower than it stands with no keyboard. Telegram says so before the window itself does. */
function lower(frame: Frame, seen: Seen): number {
  return Math.max(frame.tall - seen.tall, frame.told > 0 && seen.told > 0 ? frame.told - seen.told : 0);
}

/**
 * The window changed. While something is typed, a lower window is the
 * keyboard, and the app stays as tall as it was. A window that grew, or
 * that got lower with nothing typed and no keyboard on its way out, is the
 * window itself: the app is measured anew. So is a turned phone.
 */
export function sized(frame: Frame, seen: Seen, now: number): Frame {
  if (seen.wide !== frame.wide) return { ...frame, ...seen, keys: 0, guessed: false };
  const by = lower(frame, seen);
  const grown = { ...frame, tall: Math.max(frame.tall, seen.tall), told: Math.max(frame.told, seen.told) };
  if (frame.typing) {
    // A keyboard that is expected gives way to one that is seen, not to a window that is a little lower for another reason.
    if (by > 0 && !(frame.guessed && by < LEAST)) return { ...frame, keys: by, guessed: false };
    // As tall as it was: a guess goes on waiting for its keyboard, keys that were seen are gone.
    return frame.guessed ? grown : { ...grown, keys: 0 };
  }
  if (by <= 0) return grown;
  // Right after a field is left the window is still low for a moment.
  if (now - frame.left < SETTLES_MS) return frame;
  return { ...frame, tall: seen.tall, told: seen.told };
}

/**
 * A field is typed into. The keyboard isn't there yet, and what stands on
 * it must be in place before it is: `guess` is how tall it is likely to be,
 * zero where no keyboard is expected.
 */
export function focused(frame: Frame, seen: Seen, guess: number): Frame {
  // From one field to the next the keyboard stays.
  if (frame.typing) return frame;
  const by = seen.wide === frame.wide ? lower(frame, seen) : 0;
  // Still up from the field before: seen, not guessed.
  if (by > 0) return { ...frame, typing: true, keys: by, guessed: false };
  return { ...frame, typing: true, keys: Math.max(0, guess), guessed: guess > 0 };
}

/** No field is typed into any more: what stood on the keyboard comes down with it. */
export function blurred(frame: Frame, now: number): Frame {
  return { ...frame, typing: false, keys: 0, guessed: false, left: now };
}

/** The keyboard that was expected hasn't come. */
export function late(frame: Frame): Frame {
  return frame.guessed ? { ...frame, keys: 0, guessed: false } : frame;
}

/**
 * How tall the keyboard is likely to be on a phone where it hasn't been
 * seen yet, `bare` of the bar with suggestions or with it. Telegram says the
 * real height as soon as the keyboard starts to come, so this only has to be
 * near for a moment.
 */
export function likelyKeys(screen: number, phone: "ios" | "android", bare = false): number {
  if (phone === "android") return Math.round(screen * 0.36);
  return (screen < 700 ? 260 : screen < 900 ? 336 : 346) - (bare ? BAR : 0);
}

/**
 * How far a sheet rises for the keyboard. One that fits above the keys
 * stands on them, whole: `pad` of it, the room it leaves for the phone's
 * own bar at the bottom, may go under them. One too tall for that stays
 * where it is, and rises only as far as its fields need: the one typed into,
 * and the lowest of them too while the top of the sheet stays in sight, so
 * that the sheet stands still on the way from one field to the next.
 */
export function rise({ keys, tall, top, sheet, pad, field, fields = [] }: {
  keys: number;
  /** How tall the app is, and how much of its top Telegram's own buttons take. */
  tall: number; top: number;
  /** How tall the sheet is. */
  sheet: number; pad: number;
  /** Where the field begins, counted from the top of the sheet, and how tall it is. */
  field: Field | null;
  /** Everything on the sheet that can be typed into, that field too. */
  fields?: readonly Field[];
}): number {
  if (keys <= 0) return 0;
  const whole = Math.max(0, keys - pad);
  const room = tall - top - 8 - sheet;
  if (whole <= room) return whole;
  if (!field) return 0;
  const needs = (one: Field) => reveal({ keys, tall, field: { top: tall - sheet + one.top, tall: one.tall } });
  return Math.min(whole, Math.max(needs(field), Math.min(Math.max(0, room), Math.max(0, ...fields.map(needs)))));
}

interface Field { top: number; tall: number }

/** How far a field has to go up to stand clear of the keyboard. Its top is counted from the top of the app. */
export function reveal({ keys, tall, field }: { keys: number; tall: number; field: Field }): number {
  if (keys <= 0) return 0;
  const line = tall - keys - Math.max(CLEAR, field.tall + 12);
  return Math.max(0, Math.ceil(field.top - line));
}

/**
 * The room the phone keeps for itself at the bottom, after Telegram said it
 * is `seen` now. With the keyboard up Telegram says there is none, and says
 * it again as it was when the keyboard is gone: while the app is `busy`
 * with a keyboard the room only ever grows.
 */
export function kept(before: number, seen: number, busy: boolean): number {
  return busy ? Math.max(before, seen) : seen;
}
