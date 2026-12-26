// The title of an expense and its note are typed on one sheet of paper: the
// first line is the title, what comes under it is the note.

export const MAX_TITLE = 60;
export const MAX_NOTE = 1000;

export interface Words {
  title: string;
  note: string;
}

/**
 * Whether `text` is the title as it stood with nothing but a line break put
 * into it: the key that ends a line was pressed, on a keyboard that says so
 * only by what it types. In the title that key says the name is done; a
 * text pasted with line breaks in it is another thing, and is taken apart.
 */
export function endedTitle(text: string, title: string): boolean {
  return /\r?\n/.test(text) && text.replace(/\r?\n/, "") === title;
}

/**
 * What the paper holds once `text` is in the title's place. A line break
 * in what was pasted there is where the note begins: what follows it moves
 * to the top of the note. `broke` says that it did, and the caret goes
 * with it.
 */
export function typedTitle(text: string, note: string): Words & { broke: boolean } {
  const [first = "", ...rest] = text.split(/\r?\n/);
  const title = first.slice(0, MAX_TITLE);
  if (rest.length === 0) return { title, note, broke: false };
  const moved = rest.join("\n").replace(/^\s+/, "");
  return { title, note: (moved && note ? `${moved}\n${note}` : moved || note).slice(0, MAX_NOTE), broke: true };
}

/**
 * Erasing at the very start of the note, as in any text: its first line
 * joins the title. When the title has no room for that line, nothing moves
 * but the caret.
 */
export function erasedIntoTitle(title: string, note: string): Words {
  const [line = "", ...rest] = note.split("\n");
  if (title.length + line.length > MAX_TITLE) return { title, note };
  return { title: title + line, note: rest.join("\n") };
}
