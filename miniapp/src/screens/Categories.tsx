import { type Category, GENERAL, MAX_CATEGORY_TITLE, categoryOf } from "@nonbank/core";
import { type MouseEvent, memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header, useNav } from "../nav.tsx";
import { categoryTitle, nameTaken, namedCategory } from "../lib/categories.ts";
import { type EmojiGroup, type Named, emojiNames, grouped, lookUp, picturesFor } from "../lib/emoji.ts";
import { PICTURES, freePicture, lastEmoji } from "../lib/pictures.ts";
import { haptic } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Row, Rows, Tap, typedInto } from "../ui/kit.tsx";
import { typing } from "../ui/frame.ts";
import { between } from "../ui/idle.ts";
import { swell } from "../ui/moves.ts";
import { Pic, drawable, warm } from "../ui/Pic.tsx";
import { Sky } from "../ui/Sky.tsx";
import { underway } from "../ui/slide.ts";
import { toast } from "../ui/toast.tsx";
import { useKindHue } from "./Bubbles.tsx";
import "./categories.css";

/** "General" goes last: it is what one picks when nothing else fits. */
function ordered(categories: readonly Category[]): Category[] {
  return [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
}

/** Every category, to rename, give another picture, remove, or add to. */
export function CategoriesScreen() {
  const categories = useApp((s) => s.categories);
  const nav = useNav();
  return (
    <div className="layer">
      <Header title={t.category.title}>
        <IconButton icon="plus" label={t.category.add} onClick={() => nav.open({ name: "category" })} />
      </Header>
      <div className="scroll categories-page">
        <div className="list">
          {ordered(categories).map((category) => (
            <Row key={category.id} left={<span className="tile"><Pic emoji={category.emoji} size={32} /></span>} title={categoryTitle(category)}
              right={<Icon name="next" size={18} />} onClick={() => nav.open({ name: "category", id: category.id })} />
          ))}
        </div>
        <p className="categories-note">{t.category.note(categoryTitle(categoryOf(categories, GENERAL)))}</p>
      </div>
    </div>
  );
}

/** How tall a row of pictures is, and the line that names a group of them: see `.pictures-row`. */
const ROW = 46;
/** As long as a word an emoji is looked up by gets. */
const LONGEST_WORD = 24;
/** How many pictures a word finds at most. The likeliest come first: past these nobody looks, and each has to be drawn to be shown. */
const MOST = 96;

/** The first of these that the phone can draw, as many as asked for. */
function drawn(emojis: readonly string[], most: number): string[] {
  const made: string[] = [];
  for (const emoji of emojis) {
    if (made.length >= most) break;
    if (drawable(emoji)) made.push(emoji);
  }
  return made;
}

// The pictures a category is offered first are drawn while nothing else is going on, from the moment this part of the app is here:
// the screen opens with them ready.
warm(PICTURES);

/** What every emoji is called: a long list, fetched when a category is first given a picture. Null until it is here. */
function useEmojiNames(): readonly Named[] | null {
  const [names, setNames] = useState(emojiNames.now);
  useEffect(() => {
    if (names) return;
    let here = true;
    // Without it a picture is still picked, or typed as an emoji: only looking one up by a word, and the groups under the likely ones, have to wait.
    emojiNames.load().then((all) => { if (here) setNames(all); }, () => {});
    return () => { here = false; };
  }, [names]);
  return names;
}

type Group = { group: EmojiGroup; emojis: readonly string[] };

/**
 * Every emoji the phone has a picture for, by its group. Whether it has
 * one is found out by drawing it, and there are seventeen hundred: a few
 * are drawn at a moment when nothing else is going on, and a group is told
 * of when all of it is known: the groups come one by one under the
 * pictures that are offered first, and nobody waits for them. Done once:
 * the pictures stay drawn for as long as the app is open.
 */
const every = (() => {
  let known: readonly Group[] = [];
  let begun = false;
  const heard = new Set<() => void>();
  const begin = (names: readonly Named[]) => {
    if (begun) return;
    begun = true;
    const left = grouped(names).map(({ group, emojis }) => ({ group, emojis: [...emojis].reverse() }));
    let made: string[] = [];
    between(() => {
      const now = left[0];
      if (!now) return false;
      const next = now.emojis.pop();
      if (next !== undefined) {
        if (drawable(next)) made.push(next);
        return true;
      }
      left.shift();
      if (made.length > 0) known = [...known, { group: now.group, emojis: made }];
      made = [];
      for (const tell of heard) tell();
      return left.length > 0;
    });
  };
  return {
    begin,
    now: () => known,
    listen: (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; },
  };
})();

/** A line of the list of pictures: the name of a group, or a row of them. */
type Line = { key: string; caption: string } | { key: string; pictures: readonly string[] };

/**
 * The pictures there are to pick from, line by line. Drawn anew only when
 * the lines or the pick change: a letter typed into the name is none of
 * its business. Each is a plain button that gives under the finger by the
 * styles alone: there are a hundred and more of them on the page at once,
 * and all of them come and go with the screen.
 */
const Pictures = memo(function Pictures({ lines, chosen, taken, about, onChoose }: {
  lines: readonly Line[];
  chosen: string;
  taken: ReadonlySet<string>;
  /** The word they were looked up by: another one starts the list from its top. */
  about: string;
  onChoose: (picture: string) => void;
}) {
  const pressed = (event: MouseEvent<HTMLElement>) => {
    const picture = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-picture]")?.dataset.picture : undefined;
    if (picture === undefined) return;
    // As every button of the app: a finger doesn't leave the focus behind on it.
    if (event.detail > 0) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-picture]")?.blur();
    haptic.select();
    onChoose(picture);
  };
  return (
    <Rows items={lines} tall={ROW} about={about} className="pictures-all" empty={<p className="pictures-empty">{t.nothingFound}</p>}>
      {(line) => ("caption" in line ? <p key={line.key} className="pictures-caption">{line.caption}</p> : (
        <div key={line.key} className="pictures-row" onMouseDown={(event) => { if (typing()) event.preventDefault(); }} onClick={pressed}>
          {line.pictures.map((picture) => (
            <button key={picture} type="button" className={picture === chosen ? "on" : undefined} data-picture={picture} aria-pressed={picture === chosen} disabled={taken.has(picture)}>
              <Pic emoji={picture} size={32} />
            </button>
          ))}
        </div>
      ))}
    </Rows>
  );
});

/**
 * A category's picture and name, on a screen of its own: a new one, or one
 * to change. Its bubble is in the sky as it will be in the field of
 * categories, saying the name as it is typed.
 *
 * The name of a new one is typed at once, so the screen is laid out for a
 * keyboard from the start: the name, the field a picture is looked up in
 * and the button that saves stand above where the keys come, and nothing
 * moves when they do. The keys cover only the far end of the pictures,
 * which go on under them.
 *
 * A name can be used once, and so can a picture: in lists the picture is
 * all there is to tell two categories apart.
 */
export function CategoryScreen({ id, called = "", onSaved }: {
  id?: string | undefined;
  /** What a new one is called, where that was typed already: it was looked for and wasn't there. */
  called?: string | undefined;
  onSaved?: ((category: Category) => void) | undefined;
}) {
  const store = useStore();
  const nav = useNav();
  const categories = useApp((s) => s.categories);
  // What it was when the screen opened is what the screen is about, whatever comes from another device meanwhile.
  const [category] = useState(() => categories.find((one) => one.id === id) ?? null);
  const taken = useMemo(() => new Set(categories.filter((one) => one.id !== category?.id).map(({ emoji }) => emoji)), [categories, category]);
  /** What a new one has until it is given a picture: a plain one nobody has yet. */
  const [plain] = useState(() => category?.emoji ?? freePicture(taken));
  const [emoji, setEmoji] = useState(plain);
  const [title, setTitle] = useState(category ? categoryTitle(category) : called);
  /** The picture was picked by hand, or is the one the category came with: the name no longer says which it is. */
  const [picked, setPicked] = useState(category !== null);
  /** What is in the field of the pictures: a word that one is looked up by. */
  const [typed, setTyped] = useState("");
  const names = useEmojiNames();
  const groups = useSyncExternalStore(every.listen, every.now);
  useEffect(() => { if (names) every.begin(names); }, [names]);
  // A hundred pictures to pick from are drawn while the name is typed.
  useEffect(() => warm(PICTURES), []);

  // The letter is in the field at once; the pictures it finds may come a moment after it.
  const asked = useDeferredValue(typed.trim());
  const found = useMemo(() => (asked && names ? drawn(lookUp(names, asked, PICTURES), MOST) : null), [asked, names]);

  // A new category gets the picture its name says, while nobody has picked one: "Coffee" is a cup at the last letter.
  const said = useDeferredValue(title);
  useEffect(() => {
    if (picked || !names) return;
    setEmoji(picturesFor(names, said, PICTURES).find((picture) => !taken.has(picture) && drawable(picture)) ?? plain);
  }, [said, names, picked, taken, plain]);

  // The bubble shows that it has a new picture.
  const preview = useRef<HTMLSpanElement>(null);
  const shown = useRef(emoji);
  useEffect(() => {
    if (shown.current === emoji) return;
    shown.current = emoji;
    swell(preview.current);
  }, [emoji]);

  const choose = useCallback((picture: string) => {
    setEmoji(picture);
    setPicked(true);
  }, []);
  const type = (text: string) => {
    // Any emoji of the phone's keyboard is the picture as it is.
    const own = lastEmoji(text);
    if (!own) return setTyped(text.slice(0, LONGEST_WORD));
    choose(own);
    setTyped("");
  };
  /** The key that ends the typing takes the first picture found, if there is one to take. The keyboard goes by itself: the field is one that finds. */
  const enter = () => {
    const first = found?.find((picture) => !taken.has(picture));
    if (!first) return;
    choose(first);
    setTyped("");
  };

  const clash = nameTaken(categories, category, title);
  const ready = title.trim() !== "" && !clash && !taken.has(emoji);
  const save = async () => {
    if (!ready) return;
    const saved = namedCategory(categories, category, title, emoji);
    haptic.success();
    // The screen leaves at once, and what a category changes on the ones under it is drawn while it does. The cloud gets it in its own time.
    nav.close();
    await underway();
    const saving = store.saveCategory(saved);
    onSaved?.(saved);
    await saving.catch((error) => toast(explain(error)));
  };
  const remove = async () => {
    if (!category) return;
    nav.close();
    haptic.thud("drop");
    await underway();
    toast(t.category.deleted(categoryTitle(category)), { label: t.undo, run: () => void store.saveCategory(category) });
    await store.deleteCategory(category.id).catch((error) => toast(explain(error)));
  };

  // As many in a row as a finger can tell apart: a narrow phone has one fewer.
  const screen = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(8);
  useLayoutEffect(() => { if (screen.current) setColumns(screen.current.clientWidth < 360 ? 7 : 8); }, []);
  // The picture a category came with may be none of ours: it is the first of them here. Picked ones are not added, so nothing in the list moves for a pick.
  const offered = useMemo(() => (category && !PICTURES.includes(category.emoji as never) ? [category.emoji, ...PICTURES] : PICTURES), [category]);
  const lines = useMemo((): Line[] => {
    const rows = (pictures: readonly string[], key: string): Line[] =>
      Array.from({ length: Math.ceil(pictures.length / columns) }, (_, row) => ({ key: `${key}${row}`, pictures: pictures.slice(row * columns, (row + 1) * columns) }));
    if (found) return rows(found, "found");
    return [
      ...rows(offered, "likely"),
      ...groups.flatMap(({ group, emojis }): Line[] => [{ key: group, caption: t.category.groups[group] }, ...rows(emojis, group)]),
    ];
  }, [found, offered, groups, columns]);

  const hue = useKindHue(category?.id);
  const name = title.trim();
  return (
    <div className="layer category-screen" ref={screen} style={{ "--columns": columns } as React.CSSProperties}>
      <div className="hero category-hero">
        <Sky />
        <Header plain title={category ? t.category.edit : t.category.new}>
          {category && category.id !== GENERAL && <IconButton icon="trash" label={t.delete} onClick={() => void remove()} />}
          <Button disabled={!ready} onClick={() => void save()}>{t.save}</Button>
        </Header>
        <div className="category-place">
          <span ref={preview} className="category-preview" style={{ "--hue": hue } as React.CSSProperties}>
            <span className="bubble-face">
              <Pic emoji={emoji} size={48} />
              {/* The line of the name is there before the name is: the picture doesn't move for the first letter. */}
              <span className={`bubble-name${name.length > 11 ? " long" : ""}`}>{name || "\u00a0"}</span>
            </span>
          </span>
          {/* What stands in the way of saving is said in the sky, where there is room for it: the page below doesn't move for it. */}
          {(clash || taken.has(emoji)) && <p className="category-warn" role="alert">{clash ? t.category.taken : t.category.pictureTaken}</p>}
        </div>
      </div>
      <form className="category-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <input id="category-title" ref={category ? undefined : typedInto} value={title} maxLength={MAX_CATEGORY_TITLE} placeholder={t.category.name} aria-label={t.category.name}
          autoComplete="off" enterKeyHint="done" onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            // Held down, it is still the press that has led here from the line where a category was looked up.
            if (!event.repeat) void save();
          }} />
        {/* A word finds the emoji called so, and any emoji of the phone's keyboard will do as it is. What is found is listed under the field, over the keys. */}
        <label className="search pictures-find">
          <Icon name="search" size={20} />
          <input id="category-emoji" value={typed} placeholder={t.category.ownPicture} aria-label={t.category.ownPicture} autoComplete="off" autoCapitalize="off"
            autoCorrect="off" enterKeyHint="search" data-finds="" onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); enter(); } }} />
          {typed !== "" && <Tap className="search-clear" aria-label={t.erase} feel={null} onClick={() => setTyped("")}><Icon name="close" size={18} /></Tap>}
        </label>
        {/* A finger that moves the pictures has no use for the keys, of the name or of a word: see `data-rests-keys`. */}
        <div className="pictures-hold" role="group" aria-label={t.category.picture} data-rests-keys="">
          <Pictures lines={lines} chosen={emoji} taken={taken} about={found ? asked : ""} onChoose={choose} />
        </div>
      </form>
    </div>
  );
}
