import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../data/api.ts";
import { useStore } from "../data/view.ts";
import { Header, useNav } from "../nav.tsx";
import { Failed } from "../screens/Failed.tsx";
import { Cat } from "../ui/Cat.tsx";
import { Empty } from "../ui/kit.tsx";
import { opens, tell } from "./Arrivals.tsx";
import { take } from "./take.ts";
import { p } from "./words.ts";

/** The first four letters of the id of a payment say that it is one: a split made of it goes by the rest (screens/Compose.tsx). */
const splitOf = (id: string) => id.slice(4);

/**
 * The bot has written of a purchase, and one of its buttons led here: it is
 * opened as soon as it is in the list, to be split or only to `look` at, and
 * the picture the app opens with stays until then. One that was split before
 * is opened as what it is now.
 */
export function Bought({ id, look }: { id: string; look: boolean }) {
  const store = useStore();
  const nav = useNav();
  const [lost, setLost] = useState<{ error?: unknown } | null>(null);
  /** Still on the screen: whoever has gone back in the meantime isn't brought here again. */
  const here = useRef(false);

  const find = async () => {
    setLost(null);
    const lead = (): boolean => {
      const expense = store.state.expenses.find((one) => one.id === id);
      const split = store.state.splits.find((one) => one.id === splitOf(id));
      if (here.current && expense) nav.replace(look ? { name: "expense", id } : { name: "compose", expense, flow: expense.amount > 0 });
      else if (here.current && split) nav.replace({ name: "split", id: split.id });
      return !here.current || expense !== undefined || split !== undefined;
    };
    if (lead()) return;
    let failed: unknown = null;
    try {
      await store.sync(true);
      await take(store, store.state.bought, (fresh) => tell(store, nav, fresh));
      if (lead()) return;
      // Another device of the user's may have taken it, and this one hasn't read yet what that has written.
      await store.refresh();
    } catch (error) {
      failed = error;
    }
    const { trouble } = store.state;
    if (!lead()) setLost({ error: failed ?? (trouble && new ApiFailure(trouble)) });
  };
  useEffect(() => {
    here.current = true;
    opens(id);
    void find();
    return () => { here.current = false; };
    // Once for a message: what comes of it is on this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!lost) return <div className="layer" data-coming=""><Header /></div>;
  return (
    <div className="layer">
      <Header />
      {lost.error ? <Failed error={lost.error} again={() => void find()} /> : <Empty picture={<Cat id="p-late" size={80} asleep />} title={p.gone} note={p.goneNote} />}
    </div>
  );
}
