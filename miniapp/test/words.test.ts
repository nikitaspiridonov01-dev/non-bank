import { describe, expect, it } from "vitest";
import { MAX_NOTE, MAX_TITLE, endedTitle, erasedIntoTitle, typedTitle } from "../src/lib/words.ts";

describe("the title and the note on one sheet of paper", () => {
  it("keeps what is typed on the first line as the title", () => {
    expect(typedTitle("Dinner", "with Mila")).toEqual({ title: "Dinner", note: "with Mila", broke: false });
    // A title is no longer than it could be before.
    expect(typedTitle("x".repeat(80), "").title).toHaveLength(MAX_TITLE);
  });

  it("knows the key that ends a line from a text that was pasted", () => {
    // Nothing but a line break put into the title as it stood, wherever in it: that key was pressed, and the name is done.
    expect([endedTitle("Dinner\n", "Dinner"), endedTitle("Din\nner", "Dinner"), endedTitle("\nDinner", "Dinner"), endedTitle("\n", ""), endedTitle("Dinner\r\n", "Dinner")])
      .toEqual([true, true, true, true, true]);
    // Anything else is typing, or a text that is taken apart.
    expect([endedTitle("Dinner", "Dinner"), endedTitle("Dinners", "Dinner"), endedTitle("Groceries\nmilk", ""), endedTitle("Dinner\n\n", "Dinner"), endedTitle("Dinner\nat Luigi's", "Dinner")])
      .toEqual([false, false, false, false, false]);
  });

  it("begins the note at a line break in what was pasted: what follows it moves to the top of the note", () => {
    // A break at the end of it: nothing moves but the caret.
    expect(typedTitle("Dinner\n", "with Mila")).toEqual({ title: "Dinner", note: "with Mila", broke: true });
    // One in the middle: the rest of the line is the first line of the note now.
    expect(typedTitle("Dinner\n at Luigi's", "with Mila")).toEqual({ title: "Dinner", note: "at Luigi's\nwith Mila", broke: true });
    expect(typedTitle("Dinner\nat Luigi's", "")).toEqual({ title: "Dinner", note: "at Luigi's", broke: true });
  });

  it("takes a pasted text apart the same way, whatever its line ends", () => {
    expect(typedTitle("Groceries\r\nmilk\r\neggs\n\nbread", "")).toEqual({ title: "Groceries", note: "milk\neggs\n\nbread", broke: true });
    expect(typedTitle(`Trip\n${"a".repeat(MAX_NOTE)}`, "old").note).toHaveLength(MAX_NOTE);
    // A long first line is cut like a typed one; the lines after it are still the note.
    expect(typedTitle(`${"t".repeat(70)}\nrest`, "")).toEqual({ title: "t".repeat(MAX_TITLE), note: "rest", broke: true });
  });

  it("joins the first line of the note to the title when erasing at its start", () => {
    expect(erasedIntoTitle("Dinner", "at Luigi's\nwith Mila")).toEqual({ title: "Dinnerat Luigi's", note: "with Mila" });
    expect(erasedIntoTitle("Dinner", "")).toEqual({ title: "Dinner", note: "" });
    // An empty first line is simply gone.
    expect(erasedIntoTitle("Dinner", "\nwith Mila")).toEqual({ title: "Dinner", note: "with Mila" });
  });

  it("leaves both as they are when the title has no room for that line", () => {
    const title = "t".repeat(MAX_TITLE - 3);
    expect(erasedIntoTitle(title, "four\nmore")).toEqual({ title, note: "four\nmore" });
    expect(erasedIntoTitle(title, "abc\nmore")).toEqual({ title: `${title}abc`, note: "more" });
  });

  it("gives back what was broken apart", () => {
    const { title, note } = typedTitle("Dinner\nat Luigi's", "with Mila");
    expect(erasedIntoTitle(title, note)).toEqual({ title: "Dinnerat Luigi's", note: "with Mila" });
  });
});
