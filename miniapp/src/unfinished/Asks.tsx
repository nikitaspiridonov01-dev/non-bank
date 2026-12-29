import { useStore } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import type { HalfExpense, Resumed } from "../lib/unfinished.ts";
import { useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Button, Sheet, Tap } from "../ui/kit.tsx";
import { toast } from "../ui/toast.tsx";
import { kindOf } from "./half.ts";
import { keeperOf } from "./keeper.ts";
import { u } from "./words.ts";
import "./unfinished.css";

/**
 * Over an expense that is opened where it was left: what this is, and that
 * nothing of it is lost. Going on is what most come for, and any way to
 * close the sheet does that. Whoever has no use for it any more says so
 * here, instead of finding the way out of its steps first.
 */
export function Asks({ of: { run, half }, open, onClose }: { of: Resumed<HalfExpense>; open: boolean; onClose: () => void }) {
  const store = useStore();
  const nav = useNav();
  const drop = () => {
    haptic.warning("drop");
    const again = keeperOf(store).end(run);
    onClose();
    nav.close();
    toast(u.dropped, { label: t.undo, run: again });
  };
  return (
    <Sheet open={open} onClose={onClose} title={u.heads[kindOf(half)]}>
      <p className="leave-note">{u.note}</p>
      <Button onClick={onClose}>{u.go}</Button>
      <Tap className="link unfinished-drop" onClick={drop}>{u.drop}</Tap>
    </Sheet>
  );
}
