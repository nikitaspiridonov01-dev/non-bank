import { describe, expect, it } from "vitest";
import { BAR, CLEAR, DWELL_MS, type Frame, LATE_MS, LEAST, SETTLES_MS, SHORT, blurred, focused, frameOf, kept, late, likelyKeys, reveal, rise, shorter, sized } from "../src/lib/frame.ts";

/** An iPhone in Telegram, full screen: the window and Telegram's word about it are the same height. */
const whole = { wide: 393, tall: 852, told: 852 };
const calm = frameOf(whole);
/** Something is typed, and the keyboard was guessed to be 336 high. */
const waiting = focused(calm, whole, 336);

describe("the window while something is typed", () => {
  it("expects the keyboard as soon as a field is taken", () => {
    expect(waiting).toMatchObject({ typing: true, keys: 336, guessed: true, tall: 852 });
  });

  it("expects none where none was guessed", () => {
    expect(focused(calm, whole, 0)).toMatchObject({ typing: true, keys: 0, guessed: false });
  });

  it("takes Telegram's word for the keyboard before the window itself gets lower", () => {
    const told = sized(waiting, { ...whole, told: 524 }, 10);
    expect(told).toMatchObject({ keys: 328, guessed: false, tall: 852, told: 852 });
    // 0.4 s later the window follows: nothing changes.
    expect(sized(told, { wide: 393, tall: 524, told: 524 }, 400)).toEqual(told);
  });

  it("stays as tall as it was: the app isn't laid out anew for a keyboard", () => {
    const up = sized(waiting, { wide: 393, tall: 516, told: 516 }, 400);
    expect(up.tall).toBe(852);
    expect(up.tall > SHORT).toBe(true);
    expect(up.keys).toBe(336);
  });

  it("follows a keyboard that gets taller or lower", () => {
    const up = sized(waiting, { ...whole, told: 516 }, 10);
    expect(sized(up, { ...whole, told: 476 }, 900).keys).toBe(376);
    expect(sized(up, { ...whole, told: 560 }, 900).keys).toBe(292);
  });

  it("keeps a guess while the window is still whole, and drops it when no keyboard came", () => {
    expect(sized(waiting, whole, 100)).toMatchObject({ keys: 336, guessed: true });
    expect(late(waiting)).toMatchObject({ keys: 0, guessed: false, typing: true });
    expect(LATE_MS).toBeGreaterThan(400);
  });

  it("doesn't give a guess up for a window that is a little lower for another reason", () => {
    // Telegram's sheet, not yet at its full height, takes a few pixels back as the keyboard comes.
    expect(sized(waiting, { ...whole, told: 852 - 36 }, 10)).toMatchObject({ keys: 336, guessed: true });
    expect(sized(waiting, { ...whole, told: 852 - LEAST }, 10)).toMatchObject({ keys: LEAST, guessed: false });
    // Once the keyboard is seen, a small change of it is followed.
    const up = sized(waiting, { ...whole, told: 524 }, 10);
    expect(sized(up, { ...whole, told: 852 - 60 }, 900).keys).toBe(60);
  });

  it("leaves a keyboard that was seen alone when the guess is called late", () => {
    const up = sized(waiting, { ...whole, told: 524 }, 10);
    expect(late(up)).toBe(up);
  });

  it("knows the keyboard is gone when the window is whole again with the field still taken", () => {
    const up = sized(waiting, { wide: 393, tall: 524, told: 524 }, 400);
    expect(sized(up, whole, 2000)).toMatchObject({ keys: 0, typing: true, tall: 852 });
  });

  it("keeps the keyboard from one field to the next", () => {
    const up = sized(waiting, { ...whole, told: 524 }, 10);
    expect(focused(up, { ...whole, told: 524 }, 300)).toBe(up);
  });

  it("sees a keyboard that is still up from the field before", () => {
    const left = blurred(sized(waiting, { wide: 393, tall: 524, told: 524 }, 400), 1000);
    expect(focused(left, { wide: 393, tall: 524, told: 524 }, 300)).toMatchObject({ keys: 328, guessed: false, typing: true });
  });
});

describe("the window when the field is left", () => {
  const up = sized(waiting, { wide: 393, tall: 524, told: 524 }, 400);
  const left = blurred(up, 1000);

  it("lets what stood on the keyboard down at once", () => {
    expect(left).toMatchObject({ typing: false, keys: 0, tall: 852, left: 1000 });
  });

  it("waits for the window to be whole again instead of shrinking the app to it", () => {
    expect(sized(left, { wide: 393, tall: 524, told: 524 }, 1100)).toBe(left);
    expect(sized(left, { wide: 393, tall: 700, told: 700 }, 1300)).toBe(left);
    expect(sized(left, whole, 1400).tall).toBe(852);
  });

  it("takes a window that stays lower for the window itself", () => {
    expect(sized(left, { wide: 393, tall: 524, told: 524 }, 1000 + SETTLES_MS + 30)).toMatchObject({ tall: 524, told: 524, keys: 0 });
  });
});

describe("the window with nothing typed", () => {
  it("is followed at once, lower or taller", () => {
    expect(sized(calm, { wide: 393, tall: 600, told: 600 }, 5000).tall).toBe(600);
    expect(sized(calm, { wide: 393, tall: 900, told: 900 }, 5000).tall).toBe(900);
  });

  it("is measured anew when the phone is turned, typing or not", () => {
    expect(sized(calm, { wide: 852, tall: 393, told: 393 }, 0)).toMatchObject({ wide: 852, tall: 393 });
    expect(sized(waiting, { wide: 852, tall: 180, told: 180 }, 0)).toMatchObject({ wide: 852, tall: 180, keys: 0, guessed: false, typing: true });
  });

  it("doesn't take Telegram's silence for a keyboard", () => {
    const plain: Frame = frameOf({ wide: 390, tall: 780, told: 0 });
    expect(sized(focused(plain, { wide: 390, tall: 780, told: 0 }, 0), { wide: 390, tall: 780, told: 0 }, 10).keys).toBe(0);
    // Telegram's word comes later than the window: it is a height to remember, not a keyboard.
    expect(sized(plain, { wide: 390, tall: 780, told: 780 }, 10)).toMatchObject({ told: 780, keys: 0 });
  });
});

describe("how tall a keyboard is likely to be", () => {
  it("is near the real one on iPhones", () => {
    expect(likelyKeys(667, "ios")).toBe(260);
    expect(likelyKeys(852, "ios")).toBe(336);
    expect(likelyKeys(932, "ios")).toBe(346);
  });

  it("is lower on an iPhone by the bar of suggestions, for a field whose spelling isn't checked", () => {
    expect(likelyKeys(852, "ios") - likelyKeys(852, "ios", true)).toBe(BAR);
    expect(likelyKeys(667, "ios", true)).toBe(260 - BAR);
  });

  it("is a share of the screen on Android, where keyboards differ", () => {
    expect(likelyKeys(800, "android")).toBe(288);
    expect(likelyKeys(800, "android", true)).toBe(288);
  });
});

describe("a sheet and the keyboard", () => {
  // A small sheet with a field and a button: 220 tall, 42 of it room for the bar at the bottom of the phone.
  const small = { tall: 852, top: 100, sheet: 220, pad: 28, field: { top: 60, tall: 56 } };

  it("stays where it is with no keyboard", () => {
    expect(rise({ ...small, keys: 0 })).toBe(0);
  });

  it("stands on the keys, whole, when it fits above them", () => {
    expect(rise({ ...small, keys: 336 })).toBe(308);
  });

  it("stays down when it is too tall to stand on the keys and its field is clear of them", () => {
    // The sheet of a receipt line: keys of its own under the name.
    expect(rise({ ...small, sheet: 480, field: { top: 30, tall: 48 }, keys: 336 })).toBe(0);
  });

  it("rises as far as the field needs when the field would be covered", () => {
    const up = rise({ ...small, sheet: 480, field: { top: 140, tall: 44 }, keys: 336 });
    // The field began at 852 - 480 + 140 = 512, and has to begin 56 above the keys at 516.
    expect(up).toBe(52);
  });

  it("has nothing to rise for without a field", () => {
    expect(rise({ ...small, sheet: 480, field: null, keys: 336 })).toBe(0);
    expect(rise({ ...small, sheet: 480, field: null, fields: [{ top: 300, tall: 44 }], keys: 336 })).toBe(0);
  });

  it("rises at once as far as the lowest of its fields needs, and stands still from one to the next", () => {
    // Too tall to stand on the keys as a whole: 480 of it, and 516 seen over them. The second field would need 152, and there is room for that.
    const fields = [{ top: 60, tall: 44 }, { top: 240, tall: 44 }];
    const lifts = fields.map((field) => rise({ ...small, sheet: 480, field, fields, keys: 336 }));
    expect(lifts).toEqual([152, 152]);
  });

  it("doesn't push its own top out of sight for a field that isn't typed into yet", () => {
    // The third field would need more than the room over the sheet: from the first one it goes up by that room, and by all it takes only for the third itself.
    const fields = [{ top: 60, tall: 44 }, { top: 420, tall: 44 }];
    const [first, last] = fields.map((field) => rise({ ...small, sheet: 600, field, fields, keys: 336 }));
    expect(first).toBe(852 - 100 - 8 - 600);
    expect(last).toBe(212);
  });
});

describe("a field in a list and the keyboard", () => {
  it("is left alone above the keys", () => {
    expect(reveal({ keys: 336, tall: 852, field: { top: 300, tall: 46 } })).toBe(0);
  });

  it("goes up until it stands clear of them, by more than Telegram would move the page for", () => {
    expect(reveal({ keys: 336, tall: 852, field: { top: 600, tall: 46 } })).toBe(600 - (852 - 336 - 58));
    expect(CLEAR).toBeGreaterThan(44);
  });

  it("stays put with no keyboard", () => {
    expect(reveal({ keys: 0, tall: 852, field: { top: 800, tall: 46 } })).toBe(0);
  });
});

describe("the room at the bottom of the phone", () => {
  it("doesn't go when Telegram says there is none under a keyboard", () => {
    expect(kept(34, 0, true)).toBe(34);
  });

  it("is taken at Telegram's word once nothing is typed", () => {
    expect(kept(34, 0, false)).toBe(0);
    expect(kept(0, 34, false)).toBe(34);
  });

  it("grows at once, also while something is typed", () => {
    expect(kept(0, 34, true)).toBe(34);
  });
});

describe("a window that is short", () => {
  it("is not the usual phone under Telegram's header, which is 720 high", () => {
    // A phone of 852 points with Telegram's header over the app leaves it 720: the layout of a full screen, not of a short one.
    expect(720 > SHORT).toBe(true);
    // The phones before it, a little under 700, and the small ones are short.
    expect(695 <= SHORT).toBe(true);
    expect(590 <= SHORT).toBe(true);
  });

  it("is laid out so at once when the app starts or the phone is turned", () => {
    expect(shorter(false, 590, true)).toBe("now");
    expect(shorter(true, 852, true)).toBe("now");
  });

  it("waits before it shrinks for a window that got lower by itself", () => {
    // Telegram's sheet on its way up, or pulled down a little, passes through every height.
    expect(shorter(false, 640, false)).toBe("wait");
    expect(DWELL_MS).toBeGreaterThanOrEqual(1000);
  });

  it("grows back without waiting", () => {
    expect(shorter(true, 720, false)).toBe("now");
  });

  it("has nothing to do while the window stays on its side of the line", () => {
    expect(shorter(false, 720, false)).toBe("same");
    expect(shorter(false, SHORT + 1, false)).toBe("same");
    expect(shorter(true, SHORT, false)).toBe("same");
    expect(shorter(true, 590, true)).toBe("same");
  });
});
