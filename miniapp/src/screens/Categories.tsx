import { type Category, GENERAL, MAX_CATEGORY_TITLE, categoryOf } from "@nonbank/core";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header } from "../nav.tsx";
import { categoryTitle, nameTaken, namedCategory } from "../lib/categories.ts";
import { type Named, emojiNames, lookUp } from "../lib/emoji.ts";
import { PICTURES, freePicture, lastEmoji } from "../lib/pictures.ts";
import { haptic } from "../telegram.ts";
import { atOnce, keyboard, restKeys, restKeysNow } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Row, Sheet, Tap, typedInto } from "../ui/kit.tsx";
import { Pic, drawable, warm } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import "./categories.css";

export { categoryTitle };

/** "General" goes last: it is what one picks when nothing else fits. */
function ordered(categories: readonly Category[]): Category[] {
  return [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
}

/** Every category, to rename, give another picture, remove, or add to. */
export function CategoriesScreen() {
  const categories = useApp((s) => s.categories);
  // What the sheet is about stays while it slides away: null is a new one.
  const [editing, setEditing] = useState<Category | null>(null);
  const [open, setOpen] = useState(false);
  const edit = (category: Category | null) => { setEditing(category); setOpen(true); };
  return (
    <div className="layer">
      <Header title={t.category.title}>
        <IconButton icon="plus" label={t.category.add} onClick={() => edit(null)} />
      </Header>
      <div className="scroll categories-page">
        <div className="list">
          {ordered(categories).map((category) => (
            <Row key={category.id} left={<span className="tile"><Pic emoji={category.emoji} size={32} /></span>} title={categoryTitle(category)}
              right={<Icon name="next" size={18} />} onClick={() => edit(category)} />
          ))}
        </div>
        <p className="categories-note">{t.category.note(categoryTitle(categoryOf(categories, GENERAL)))}</p>
      </div>
      <CategoryEditor open={open} category={editing} onClose={() => setOpen(false)} />
    </div>
  );
}

/**
 * A category's picture and name. `category` is null for a new one.
 * A name can be used once, and so can a picture: in lists the picture is
 * all there is to tell two categories apart.
 */
export function CategoryEditor({ open, category, onClose, onSaved }: {
  open: boolean; category: Category | null; onClose: () => void; onSaved?: (category: Category) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={category ? t.category.edit : t.category.new} typed={!category}>
      {/* Mounted when it opens, and anew for another category: it starts from what that one is. */}
      <CategoryForm key={category?.id ?? ""} category={category} onClose={onClose} onSaved={onSaved} />
    </Sheet>
  );
}

/** The room between the name and what is under it: the form lays its rows out this far apart (.category-form). */
const GAP = 12;
/** As long as a word an emoji is looked up by gets. */
const LONGEST_WORD = 24;
/** How many found pictures are listed, and how many of them the row of the field has room for over the phone's keys. */
const MOST = 48;
const NEAR = 5;

/** The first of these that the phone can draw, as many as asked for. */
function drawn(emojis: readonly string[], most: number): string[] {
  const made: string[] = [];
  for (const emoji of emojis) {
    if (made.length >= most) break;
    if (drawable(emoji)) made.push(emoji);
  }
  return made;
}

/** What every emoji is called: a long list, fetched when a category is first given a picture. Null until it is here. */
function useEmojiNames(): readonly Named[] | null {
  const [names, setNames] = useState(emojiNames.now);
  useEffect(() => {
    if (names) return;
    let here = true;
    // Without it a picture is still picked, or typed as an emoji: only looking one up by a word has to wait.
    emojiNames.load().then((all) => { if (here) setNames(all); }, () => {});
    return () => { here = false; };
  }, [names]);
  return names;
}

function CategoryForm({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved?: (category: Category) => void }) {
  const store = useStore();
  const categories = useApp((s) => s.categories);
  const others = categories.filter(({ id }) => id !== category?.id);
  const taken = new Set(others.map(({ emoji }) => emoji));
  const [emoji, setEmoji] = useState(() => category?.emoji ?? freePicture(taken));
  const [title, setTitle] = useState(category ? categoryTitle(category) : "");
  // Two categories with one picture, as a file from elsewhere may bring them: the choice is open at once.
  const [picking, setPicking] = useState(() => taken.has(emoji));
  /** What is in the field of the pictures while it isn't an emoji: a word that one is looked up by. */
  const [typed, setTyped] = useState("");
  /** That field is typed into. */
  const [holding, setHolding] = useState(false);
  const keys = useSyncExternalStore(keyboard.listen, keyboard.now);
  const names = useEmojiNames();
  // The letter is in the field at once; the pictures it finds may come a moment after it.
  const asked = useDeferredValue(typed.trim());
  const found = useMemo(() => (asked && names ? drawn(lookUp(names, asked, PICTURES), MOST) : null), [asked, names]);
  const form = useRef<HTMLFormElement>(null);
  const name = useRef<HTMLInputElement>(null);
  // A new category begins with its name: typed at once, where the field stands.
  useLayoutEffect(() => { if (!category) typedInto(name.current); }, [category]);
  // A hundred pictures to pick from are drawn while the name is typed: they are there at once when asked for.
  useEffect(() => warm(PICTURES), []);

  /**
   * How tall the pictures are when they take the place of the keyboard: as
   * tall as what the keyboard held up, so the name above them stays where
   * it is. Null when they were asked for with no keyboard up.
   */
  const [room, setRoom] = useState<number | null>(null);
  /**
   * The pictures come where the keyboard was, and go for it to come back:
   * like another keyboard, one of pictures. The sheet is drawn in its new
   * shape at once, with nothing sliding in between.
   */
  const pick = (on: boolean) => {
    if (on === picking) return;
    atOnce(form.current, () => {
      if (on) {
        const lift = parseFloat(form.current?.closest<HTMLElement>(".sheet")?.style.getPropertyValue("--lift") ?? "") || 0;
        flushSync(() => {
          setRoom(lift > GAP ? lift - GAP : null);
          setPicking(true);
        });
        restKeysNow();
      } else {
        flushSync(() => {
          setPicking(false);
          setHolding(false);
          setTyped("");
        });
        if (room !== null) typedInto(name.current);
      }
    });
  };
  const choose = (picture: string) => {
    setEmoji(picture);
    pick(false);
  };
  const type = (text: string) => {
    const own = lastEmoji(text);
    if (own) choose(own);
    else setTyped(text.slice(0, LONGEST_WORD));
  };
  /** The key that ends the typing takes the first picture found, if there is one to take. */
  const enter = () => {
    const first = names && drawn(lookUp(names, typed, PICTURES).filter((picture) => !taken.has(picture)), 1)[0];
    if (first) choose(first);
    else restKeys();
  };
  /**
   * Over the phone's keys there is room for the field and nothing under
   * it: the likeliest of what was found stand in the row of the field
   * itself, and the rest wait under the keys. Nothing moves for them.
   * The few places go to pictures that can be taken, before those another
   * category has.
   */
  const free = found && [...found.filter((picture) => !taken.has(picture)), ...found.filter((picture) => taken.has(picture))];
  const near = holding && keys > 0 && free ? free.slice(0, free.length > NEAR ? NEAR - 1 : NEAR) : null;

  const clash = nameTaken(categories, category, title);
  const ready = title.trim() !== "" && !clash && !taken.has(emoji);
  // The picture of a category brought from elsewhere may be none of ours.
  const pictures = PICTURES.includes(emoji as never) ? PICTURES : [emoji, ...PICTURES];

  const save = async () => {
    if (!ready) return;
    const saved = namedCategory(categories, category, title, emoji);
    // It is on the screen at once, and can be chosen; the cloud gets it in its own time.
    const saving = store.saveCategory(saved);
    onClose();
    onSaved?.(saved);
    await saving.catch((error) => toast(explain(error)));
  };
  const remove = async () => {
    if (!category) return;
    onClose();
    haptic.thud();
    toast(t.category.deleted(categoryTitle(category)), { label: t.undo, run: () => void store.saveCategory(category) });
    await store.deleteCategory(category.id).catch((error) => toast(explain(error)));
  };

  return (
    <form ref={form} className="category-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="category-name">
        <Tap className={picking ? "category-picture on" : "category-picture"} aria-label={t.category.picture} aria-expanded={picking} onClick={() => pick(!picking)}>
          <Pic emoji={emoji} size={32} /><i><Icon name={picking && room !== null ? "keyboard" : "edit"} size={13} /></i>
        </Tap>
        <input id="category-title" ref={name} value={title} maxLength={MAX_CATEGORY_TITLE} placeholder={t.category.name} autoComplete="off" enterKeyHint="done"
          onChange={(event) => setTitle(event.target.value)} onFocus={() => { if (picking && room !== null) pick(false); }} />
      </div>
      {clash && <p className="category-warn">{t.category.taken}</p>}
      {!clash && taken.has(emoji) && <p className="category-warn">{t.category.pictureTaken}</p>}
      {picking && (
        <div className={room === null ? "pictures-box" : "pictures-box filling"} style={room === null ? undefined : { height: room }}>
          {/* A word finds the emoji called so, and any emoji of the phone's keyboard will do as it is: the ones below are only the likely ones. */}
          <div className="pictures-find">
            <Icon name="search" size={18} />
            <input id="category-emoji" value={typed} placeholder={t.category.ownPicture} aria-label={t.category.ownPicture} autoComplete="off" autoCapitalize="off"
              autoCorrect="off" enterKeyHint="search" onChange={(event) => type(event.target.value)} onFocus={() => setHolding(true)} onBlur={() => setHolding(false)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); enter(); } }} />
            {near && found && (near.length === 0 ? <span className="pictures-none">{t.nothingFound}</span> : (
              <span className="pictures-near" role="listbox" aria-label={t.category.found}>
                {near.map((picture) => (
                  <Tap key={picture} feel="select" role="option" aria-selected={picture === emoji} disabled={taken.has(picture)} onClick={() => choose(picture)}>
                    <Pic emoji={picture} size={32} />
                  </Tap>
                ))}
                {/* The rest are under the keys: they go, and all of what was found is there. */}
                {found.length > near.length && (
                  <Tap className="pictures-more" aria-label={t.category.moreFound(found.length - near.length)} onClick={restKeys}>+{found.length - near.length}</Tap>
                )}
              </span>
            ))}
            {!near && typed !== "" && <Tap className="search-clear" aria-label={t.erase} feel={null} onClick={() => setTyped("")}><Icon name="close" size={18} /></Tap>}
          </div>
          {found?.length === 0 ? <p className="pictures-empty">{t.nothingFound}</p>
            : <Pictures all={found ?? pictures} chosen={emoji} taken={taken} onPick={choose} />}
        </div>
      )}
      <div className={category && category.id !== GENERAL ? "leave-buttons" : "category-buttons"}>
        {category && category.id !== GENERAL && <Button kind="danger" icon="trash" onClick={() => void remove()}>{t.delete}</Button>}
        <Button submit disabled={!ready}>{t.save}</Button>
      </div>
    </form>
  );
}

/** How many pictures are drawn in one go. */
const AT_ONCE = 32;

/**
 * The pictures to pick from. A screenful of them is there at once and the
 * rest a moment later: a hundred drawn in one go would hold the sheet back.
 */
function Pictures({ all, chosen, taken, onPick }: { all: readonly string[]; chosen: string; taken: ReadonlySet<string>; onPick: (picture: string) => void }) {
  const [count, setCount] = useState(AT_ONCE);
  useEffect(() => {
    if (count >= all.length) return;
    const timer = setTimeout(() => setCount((now) => now + AT_ONCE), 40);
    return () => clearTimeout(timer);
  }, [count, all.length]);
  return (
    <div className="pictures" role="listbox" aria-label={t.category.picture}>
      {all.slice(0, count).map((picture) => (
        <Tap key={picture} className={picture === chosen ? "on" : ""} feel="select" role="option" aria-selected={picture === chosen} disabled={taken.has(picture)}
          onClick={() => onPick(picture)}><Pic emoji={picture} size={32} /></Tap>
      ))}
    </div>
  );
}
