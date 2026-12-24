import { type Category, GENERAL, MAX_CATEGORY_TITLE, categoryOf } from "@nonbank/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header } from "../nav.tsx";
import { categoryTitle, nameTaken, namedCategory } from "../lib/categories.ts";
import { PICTURES, freePicture, lastEmoji } from "../lib/pictures.ts";
import { haptic } from "../telegram.ts";
import { atOnce, restKeysNow } from "../ui/frame.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Row, Sheet, Tap, typedInto } from "../ui/kit.tsx";
import { Pic, warm } from "../ui/Pic.tsx";
import { toast } from "../ui/toast.tsx";
import { CategoryField } from "./Bubbles.tsx";
import "./categories.css";

export { categoryTitle };

/** "General" goes last: it is what one picks when nothing else fits. */
function ordered(categories: readonly Category[]): Category[] {
  return [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
}

/** Picks a category for an expense. One that is missing can be made on the spot. */
export function CategorySheet({ open, value, onChoose, onClose }: {
  open: boolean; value: string; onChoose: (category: Category) => void; onClose: () => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Sheet open={open} onClose={onClose} title={t.compose.category} tall>
        {open && <CategoryField value={value} onChoose={(category) => { onChoose(category); onClose(); }} onNew={() => setAdding(true)} />}
      </Sheet>
      <CategoryEditor open={open && adding} category={null} onClose={() => setAdding(false)} onSaved={(category) => { onChoose(category); onClose(); }} />
    </>
  );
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

function CategoryForm({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved?: (category: Category) => void }) {
  const store = useStore();
  const categories = useApp((s) => s.categories);
  const others = categories.filter(({ id }) => id !== category?.id);
  const taken = new Set(others.map(({ emoji }) => emoji));
  const [emoji, setEmoji] = useState(() => category?.emoji ?? freePicture(taken));
  const [title, setTitle] = useState(category ? categoryTitle(category) : "");
  // Two categories with one picture, as a file from elsewhere may bring them: the choice is open at once.
  const [picking, setPicking] = useState(() => taken.has(emoji));
  /** What is in the field for an emoji of one's own while it isn't one yet. */
  const [typed, setTyped] = useState("");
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
        flushSync(() => setPicking(false));
        if (room !== null) typedInto(name.current);
      }
    });
  };
  const type = (text: string) => {
    const own = lastEmoji(text);
    if (!own) return setTyped(text.slice(0, 12));
    setEmoji(own);
    setTyped("");
    pick(false);
  };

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
          {/* Any emoji of the phone's keyboard will do: the ones below are only the likely ones. */}
          <input id="category-emoji" value={typed} placeholder={t.category.ownPicture} aria-label={t.category.ownPicture} autoComplete="off" autoCapitalize="off"
            autoCorrect="off" enterKeyHint="done" onChange={(event) => type(event.target.value)} />
          <Pictures all={pictures} chosen={emoji} taken={taken} onPick={(picture) => { setEmoji(picture); setTyped(""); pick(false); }} />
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
