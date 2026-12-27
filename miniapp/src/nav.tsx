import { AnimatePresence, type MotionValue, motion, motionValue, useIsPresent, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { t } from "./i18n/index.ts";
import { goBack, useBack } from "./lib/back.ts";
import { ASIDE, aside, dim } from "./lib/swipe.ts";
import type { Category } from "@nonbank/core";
import type { Composing } from "./screens/Compose.tsx";
import { framed } from "./telegram.ts";
import { IconButton, settle, spring, useLetGo } from "./ui/kit.tsx";
import { usePull } from "./ui/pull.ts";

export type Route =
  | { name: "split"; id: string; fresh?: boolean }
  | { name: "friend"; id: string }
  /** Everyone the user splits with: the first page lists only those it has rows for. */
  | { name: "friends" }
  /** A group of friends to name and fill: a new one, with whoever it begins with, or the one with this id. */
  | { name: "group"; id?: string; first?: readonly string[] }
  /** An expense or income of the user's own, to look at. */
  | { name: "expense"; id: string }
  /** A new friend, by name. Whoever asked for them hears who it is. */
  | { name: "person"; onAdded?: (id: string) => void }
  /** A new expense, or one to change: the user's own or a split. */
  | ({ name: "compose" } & Composing)
  | { name: "invite"; token: string }
  | { name: "settings" }
  | { name: "categories" }
  /** A category to name and give a picture: a new one, or the one with this id. Whoever asked for it hears what it is. */
  | { name: "category"; id?: string; onSaved?: (category: Category) => void }
  /** The addresses the user watches: all of them, one, or one transfer. */
  | { name: "wallets"; wallet?: string; move?: string };

interface Nav {
  open: (route: Route) => void;
  /** The current screen gives way to another one. */
  replace: (route: Route) => void;
  close: () => void;
}

const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("no navigation above this screen");
  return nav;
}

let keys = 0;
/** A screen of the pile, and where it stands: "100%" is out of sight to the right, "0%" is in place, "-22%" is aside under the next one. */
const entry = (route: Route) => ({ key: ++keys, route, at: motionValue("100%") });

/** The home screen at the bottom of the pile, screens sliding in over it. `onTop` hears which one is on top: none is the home screen. */
export function Navigation({ first, home, screen, onTop }: {
  first: Route | null; home: ReactNode; screen: (route: Route) => ReactNode; onTop?: (name: Route["name"] | null) => void;
}) {
  const [stack, setStack] = useState(() => (first ? [entry(first)] : []));
  const top = stack.at(-1)?.route.name ?? null;
  useEffect(() => onTop?.(top), [onTop, top]);
  const homeAt = useMotionValue("0%");
  const nav = useMemo<Nav>(() => ({
    open: (route) => setStack((now) => [...now, entry(route)]),
    replace: (route) => setStack((now) => [...now.slice(0, -1), entry(route)]),
    close: () => setStack((now) => now.slice(0, -1)),
  }), []);
  return (
    <NavContext value={nav}>
      <Under depth={stack.length} at={homeAt}>{home}</Under>
      <AnimatePresence initial={false}>
        {stack.map(({ key, route, at }, i) => (
          <Layer key={key} depth={stack.length - 1 - i} at={at} under={stack[i - 1]?.at ?? homeAt} onBack={nav.close}>{screen(route)}</Layer>
        ))}
      </AnimatePresence>
    </NavContext>
  );
}

const { slide } = spring;
const covered = `-${ASIDE}%`;

/** What is below moves aside a little and gets darker. */
function Under({ depth, at, children }: { depth: number; at: MotionValue<string>; children: ReactNode }) {
  const screen = useRef<HTMLDivElement>(null);
  useLetGo(screen, depth > 0);
  return (
    <motion.div ref={screen} className="layer" style={{ x: at }} initial={false} animate={{ x: depth > 0 ? covered : "0%" }} transition={slide} inert={depth > 0}>
      {children}
      <Shade at={at} />
    </motion.div>
  );
}

/**
 * A screen over the ones before it. Pulled to the right it goes back like
 * in the phone's own apps: the screen follows the finger, and what is under
 * it comes back into place by as much.
 */
function Layer({ depth, at, under, onBack, children }: {
  depth: number; at: MotionValue<string>;
  /** Where the screen right under this one stands. */
  under: MotionValue<string>;
  onBack: () => void; children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const shadow = useTransform(x, (value) => (value > 0 ? "0 0 40px rgb(0 0 0 / 0.25)" : "none"));
  const present = useIsPresent();
  const here = useRef(present);
  here.current = present;
  useBack(true, onBack);
  useLetGo(sheet, depth > 0 || !present);
  usePull(sheet, {
    move: (by, width) => {
      x.set(by);
      under.set(aside(1 - by / width));
    },
    end: (gone) => {
      // Back is not always the way out: an expense with something typed asks first. Then the screen stays.
      if (gone) goBack();
      void settle(x, 0);
      requestAnimationFrame(() => {
        if (here.current) void settle(under, covered);
      });
    },
  });
  return (
    // The frame is clear: while the screen is pulled aside, the one under it shows. On its way out it is no longer in the way: a tap goes to the screen that comes back.
    <motion.div
      className={present ? "layer clear" : "layer clear leaving"} style={{ x: at, zIndex: 1 }} inert={depth > 0 || !present}
      initial={{ x: "100%" }} animate={{ x: depth > 0 ? covered : "0%" }} exit={{ x: "100%" }} transition={slide}
    >
      <motion.div ref={sheet} className="layer" data-pull="" style={{ x, boxShadow: shadow }}>
        {children}
        <div className="edge" />
        <Shade at={at} />
      </motion.div>
    </motion.div>
  );
}

/** Darkens a screen by how far aside it stands. */
function Shade({ at }: { at: MotionValue<string> }) {
  const opacity = useTransform(at, dim);
  return <motion.div className="layer-shade" style={{ opacity }} />;
}

/** Title and actions of a screen. Telegram draws the back button itself: a header with nothing else to show takes no room there. */
export function Header({ title, children, plain = false }: { title?: ReactNode; children?: ReactNode; plain?: boolean }) {
  const bare = framed && !title && !children;
  return (
    <header className={`header${plain ? " plain" : ""}${bare ? " bare" : ""}`}>
      {framed ? <span /> : <IconButton icon="back" label={t.back} onClick={() => goBack()} />}
      <h1>{title}</h1>
      <span className="header-actions">{children}</span>
    </header>
  );
}
