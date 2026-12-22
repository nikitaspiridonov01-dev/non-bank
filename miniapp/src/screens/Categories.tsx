import { type Category, DEFAULT_CATEGORIES, GENERAL } from "@nonbank/core";
import { useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Sheet, Tap } from "../ui/kit.tsx";
import "./categories.css";

/** Category titles in the user's language; their own ones stay as typed. */
export function categoryTitle(category: Category): string {
  const known = DEFAULT_CATEGORIES.find(({ id, title }) => id === category.id && title === category.title);
  return known ? (t.categories[known.id as keyof typeof t.categories] ?? known.title) : category.title;
}

export function CategoryGrid({ value, onChoose }: { value: string; onChoose: (category: Category) => void }) {
  const categories = useApp((s) => s.categories);
  // "General" goes last: it is what one picks when nothing else fits.
  const ordered = [...categories.filter(({ id }) => id !== GENERAL), ...categories.filter(({ id }) => id === GENERAL)];
  return (
    <div className="categories">
      {ordered.map((category) => (
        <Tap key={category.id} className={category.id === value ? "category on" : "category"} feel="select" aria-pressed={category.id === value} onClick={() => onChoose(category)}>
          <i>{category.emoji}</i><span>{categoryTitle(category)}</span>
        </Tap>
      ))}
    </div>
  );
}

export function CategorySheet({ open, value, onChoose, onClose }: {
  open: boolean; value: string; onChoose: (category: Category) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={t.compose.category}>
      <div className="scroll"><CategoryGrid value={value} onChoose={(category) => { onChoose(category); onClose(); }} /></div>
    </Sheet>
  );
}
