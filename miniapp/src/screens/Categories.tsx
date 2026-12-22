import { type Category, GENERAL, MAX_CATEGORY_TITLE, categoryOf } from "@nonbank/core";
import { useState } from "react";
import { explain, useApp, useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Header } from "../nav.tsx";
import { categoryTitle, nameTaken, namedCategory } from "../lib/categories.ts";
import { PICTURES, freePicture, lastEmoji } from "../lib/pictures.ts";
import { haptic } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Button, IconButton, Row, Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import "./categories.css";

export { categoryTitle };

/** "General" goes last: it is what one picks when nothing else fits. */
function ordered(categories: readonly Category[]): Category[] {
  return [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
}

export function CategoryGrid({ value, onChoose, onNew }: { value: string; onChoose: (category: Category) => void; onNew?: () => void }) {
  const categories = useApp((s) => s.categories);
  return (
    <div className="categories">
      {ordered(categories).map((category) => (
        <Tap key={category.id} className={category.id === value ? "category on" : "category"} feel="select" aria-pressed={category.id === value} onClick={() => onChoose(category)}>
          <i>{category.emoji}</i><span>{categoryTitle(category)}</span>
        </Tap>
      ))}
      {onNew && (
        <Tap className="category new" onClick={onNew}>
          <i><Icon name="plus" size={22} /></i><span>{t.category.add}</span>
        </Tap>
      )}
    </div>
  );
}

/** Picks a category for an expense. One that is missing can be made on the spot. */
export function CategorySheet({ open, value, onChoose, onClose }: {
  open: boolean; value: string; onChoose: (category: Category) => void; onClose: () => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Sheet open={open} onClose={onClose} title={t.compose.category}>
        <div className="scroll"><CategoryGrid value={value} onChoose={(category) => { onChoose(category); onClose(); }} onNew={() => setAdding(true)} /></div>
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
            <Row key={category.id} left={<span className="tile">{category.emoji}</span>} title={categoryTitle(category)}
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
    <Sheet open={open} onClose={onClose} title={category ? t.category.edit : t.category.new}>
      {/* Mounted when it opens, and anew for another category: it starts from what that one is. */}
      <CategoryForm key={category?.id ?? ""} category={category} onClose={onClose} onSaved={onSaved} />
    </Sheet>
  );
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
  /** What is in the field for an emoji of one's own while it isn't one yet. */
  const [typed, setTyped] = useState("");
  const type = (text: string) => {
    const own = lastEmoji(text);
    if (!own) return setTyped(text.slice(0, 12));
    setEmoji(own);
    setTyped("");
    setPicking(false);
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
    <form className="category-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="category-name">
        <Tap className={picking ? "category-picture on" : "category-picture"} aria-label={t.category.picture} aria-expanded={picking} onClick={() => setPicking(!picking)}>
          <span>{emoji}</span><i><Icon name="edit" size={13} /></i>
        </Tap>
        <input id="category-title" value={title} maxLength={MAX_CATEGORY_TITLE} placeholder={t.category.name} autoComplete="off" autoFocus={!category} enterKeyHint="done"
          onChange={(event) => setTitle(event.target.value)} />
      </div>
      {clash && <p className="category-warn">{t.category.taken}</p>}
      {!clash && taken.has(emoji) && <p className="category-warn">{t.category.pictureTaken}</p>}
      {picking && (
        <div className="pictures-box">
          {/* Any emoji of the phone's keyboard will do: the ones below are only the likely ones. */}
          <input id="category-emoji" value={typed} placeholder={t.category.ownPicture} aria-label={t.category.ownPicture} autoComplete="off" autoCapitalize="off"
            autoCorrect="off" enterKeyHint="done" onChange={(event) => type(event.target.value)} />
          <div className="pictures" role="listbox" aria-label={t.category.picture}>
            {pictures.map((picture) => (
              <Tap key={picture} className={picture === emoji ? "on" : ""} feel="select" role="option" aria-selected={picture === emoji} disabled={taken.has(picture)}
                onClick={() => { setEmoji(picture); setTyped(""); setPicking(false); }}>{picture}</Tap>
            ))}
          </div>
        </div>
      )}
      <div className={category && category.id !== GENERAL ? "leave-buttons" : "category-buttons"}>
        {category && category.id !== GENERAL && <Button kind="danger" icon="trash" onClick={() => void remove()}>{t.delete}</Button>}
        <Button submit disabled={!ready}>{t.save}</Button>
      </div>
    </form>
  );
}
