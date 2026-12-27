import { motion, useAnimationControls } from "motion/react";
import { useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import { newPersonId } from "../data/store.ts";
import { explain, useStore } from "../data/view.ts";
import { Header, useNav } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { burst } from "../ui/burst.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, spring, typedInto } from "../ui/kit.tsx";
import { Sky } from "../ui/Sky.tsx";
import { toast } from "../ui/toast.tsx";
import "./newfriend.css";

/**
 * A new friend, by name. Their cat is there before the name is: the app
 * gives the id a cat is drawn from, so the one on this screen is the one
 * that stands in the lists afterwards. It stands on a block that says the
 * name as it is typed, the way the people of a split stand on theirs, and
 * the block in the grass of the garden that the pages of people are.
 *
 * The name is typed at once, so the screen is laid out for a keyboard from
 * the start: the field and the button stand above where the keys come, and
 * nothing moves when they do.
 */
export function NewFriend({ onAdded }: { onAdded?: ((id: string) => void) | undefined }) {
  const store = useStore();
  const nav = useNav();
  const [id] = useState(newPersonId);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const cat = useRef<HTMLDivElement>(null);
  const hop = useAnimationControls();
  const typed = name.trim();

  const type = (text: string) => {
    setName(text);
    // The cat hears every letter.
    void hop.start({ y: [0, -9, 0], transition: { duration: 0.2 } });
  };
  const save = async () => {
    if (!typed || busy) return;
    setBusy(true);
    try {
      const made = await store.addPerson(typed, id);
      haptic.success();
      const box = cat.current?.getBoundingClientRect();
      if (box) burst(box.left + box.width / 2, box.top + box.height / 2);
      onAdded?.(made);
      nav.close();
    } catch (error) {
      toast(explain(error));
      setBusy(false);
    }
  };

  return (
    <div className="layer newfriend garden">
      <div className="hero newfriend-hero">
        <Sky />
        <Header plain />
        <div className="newfriend-place">
          <motion.div ref={cat} initial={{ y: -160, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.bouncy, delay: 0.18 }}>
            <motion.div animate={hop}><Cat id={id} size={140} /></motion.div>
          </motion.div>
          <b className={typed ? "newfriend-block" : "newfriend-block empty"}>{typed || t.friend.noName}</b>
        </div>
        <span className="hero-ground" />
      </div>
      <form className="newfriend-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <h1>{t.friend.new}</h1>
        <input id="new-person" value={name} maxLength={35} placeholder={t.flow.people.newName} autoComplete="off" autoCapitalize="words" ref={typedInto} enterKeyHint="done"
          onChange={(event) => type(event.target.value)} />
        {/* The name stands on the cat's block and in the field already: the button doesn't say it a third time. */}
        <Button submit busy={busy} disabled={!typed}>{t.add}</Button>
        {/* Good to know, not needed to go on: on a small phone it is under the keys. */}
        <p>{t.friend.newNote}</p>
      </form>
    </div>
  );
}
