import { AnimatePresence, PresenceContext, usePresence } from "motion/react";
import { type ContextType, type ReactNode, createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { t } from "./i18n/index.ts";
import { goBack, useBack } from "./lib/back.ts";
import { ASIDE, aside, thrownMs } from "./lib/swipe.ts";
import type { Category } from "@nonbank/core";
import type { Composing } from "./screens/Compose.tsx";
import { framed } from "./telegram.ts";
import { IconButton, THERE, useLetGo } from "./ui/kit.tsx";
import { usePull } from "./ui/pull.ts";
import { OUT, Place, underway } from "./ui/slide.ts";

export type Route =
  | { name: "split"; id: string; fresh?: boolean }
  | { name: "friend"; id: string }
  /** Everyone the user splits with: the first page lists only those it has rows for. */
  | { name: "friends" }
  /** A group of friends: who is in it, what stands between them and the user, what they shared. `fresh`: the user has just come into it, and that many friends of theirs with it. */
  | { name: "group"; id: string; fresh?: number }
  /** The same to name and fill: a new one, with whoever it begins with, or the one with this id. */
  | { name: "groupEdit"; id?: string; first?: readonly string[] }
  /** An expense or income of the user's own, to look at. */
  | { name: "expense"; id: string }
  /** A new friend, by name. Whoever asked for them hears who it is. */
  | { name: "person"; onAdded?: (id: string) => void }
  /** A new expense, or one to change: the user's own or a split. */
  | ({ name: "compose" } & Composing)
  /** A link that somebody sent: to a split, and to a group. */
  | { name: "invite"; token: string }
  | { name: "join"; token: string }
  | { name: "settings" }
  | { name: "categories" }
  /** A category to name and give a picture: a new one, called so if it has a name already, or the one with this id. Whoever asked for it hears what it is. */
  | { name: "category"; id?: string; title?: string; onSaved?: (category: Category) => void }
  /** How payments with the phone come in by themselves; or the one of them the bot wrote about, to be split. */
  | { name: "pay"; bought?: string }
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

type Told = NonNullable<ContextType<typeof PresenceContext>>;
/** A screen of the pile, where it stands, and what the things on it are told about their coming and going: see `Inside`. */
interface Entry { key: number; route: Route; place: Place; told: Told }
let keys = 0;
const entry = (route: Route): Entry => ({ key: ++keys, route, place: new Place(OUT), told: THERE });
/** The one the app opens with is there from the start, and so is what is on it: nothing comes in. */
const opened = (route: Route): Entry => ({ ...entry(route), place: new Place(0), told: { ...THERE, initial: false } });
/** Where a screen stands under the next one. */
const COVERED = -ASIDE;

/** The home screen at the bottom of the pile, screens sliding in over it. `onTop` hears which one is on top: none is the home screen. */
export function Navigation({ first, home, screen, onTop }: {
  first: Route | null; home: ReactNode; screen: (route: Route) => ReactNode; onTop?: (name: Route["name"] | null) => void;
}) {
  const [stack, setStack] = useState(() => (first ? [opened(first)] : []));
  const top = stack.at(-1)?.route.name ?? null;
  useEffect(() => onTop?.(top), [onTop, top]);
  const [homePlace] = useState(() => new Place(first ? COVERED : 0));
  const nav = useMemo<Nav>(() => ({
    open: (route) => setStack((now) => [...now, entry(route)]),
    replace: (route) => setStack((now) => [...now.slice(0, -1), entry(route)]),
    close: () => setStack((now) => now.slice(0, -1)),
  }), []);
  return (
    <NavContext value={nav}>
      <Under depth={stack.length} place={homePlace}>{home}</Under>
      <AnimatePresence initial={false}>
        {stack.map(({ key, route, place, told }, i) => (
          <Layer key={key} depth={stack.length - 1 - i} place={place} under={stack[i - 1]?.place ?? homePlace} onBack={nav.close}>
            <Inside route={route} screen={screen} told={told} />
          </Layer>
        ))}
      </AnimatePresence>
    </NavContext>
  );
}

/**
 * What a screen shows. It is not drawn anew when another one comes over it
 * or leaves, and isn't told that it is leaving itself: every button on it
 * would be drawn once more for that, in the very moment the screen is to
 * start moving, and none of them has anything to do about it.
 */
const Inside = memo(function Inside({ route, screen, told }: { route: Route; screen: (route: Route) => ReactNode; told: Told }) {
  return <PresenceContext value={told}>{screen(route)}</PresenceContext>;
});

/** Keeps a screen where it belongs: in place, or aside and darker under the ones over it. */
function useStanding(place: Place, depth: number, present = true) {
  const screen = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => place.hold(screen.current!, shade.current!), [place]);
  useLayoutEffect(() => { if (present) void place.go(depth > 0 ? COVERED : 0); }, [place, depth, present]);
  return { screen, shade };
}

/** What is below moves aside a little and gets darker. */
function Under({ depth, place, children }: { depth: number; place: Place; children: ReactNode }) {
  const { screen, shade } = useStanding(place, depth);
  useLetGo(screen, depth > 0);
  return (
    <div ref={screen} className="layer" inert={depth > 0}>
      {children}
      <div ref={shade} className="layer-shade" />
    </div>
  );
}

/**
 * A screen over the ones before it. Pulled to the right it goes back like
 * in the phone's own apps: the screen follows the finger, and what is under
 * it comes back into place by as much.
 */
function Layer({ depth, place, under, onBack, children }: {
  depth: number; place: Place;
  /** Where the screen right under this one stands. */
  under: Place;
  onBack: () => void; children: ReactNode;
}) {
  const [present, gone] = usePresence();
  const here = useRef(present);
  here.current = present;
  const { screen, shade } = useStanding(place, depth, present);
  useBack(true, onBack);
  useLetGo(screen, depth > 0 || !present);
  useLayoutEffect(() => { if (!present) void place.go(OUT).then(gone); }, [place, present, gone]);
  usePull(screen, {
    // Over the screen under it a pulled one throws a shadow, until it is back in place or gone.
    start: () => screen.current?.toggleAttribute("data-pulled", true),
    move: (by, width) => {
      place.put((by / width) * 100);
      under.put(aside(1 - by / width));
    },
    end: (far, by, width, pace) => {
      const thrown = thrownMs(far ? width - by : by, pace);
      const stay = () => {
        if (!here.current) return;
        void place.go(0, thrown).then(() => screen.current?.toggleAttribute("data-pulled", false));
        void under.go(COVERED, thrown);
      };
      if (!far) return stay();
      // It goes on in the moment the finger lets go: what is asked and drawn for it takes a while.
      void place.go(OUT, thrown);
      void under.go(0, thrown);
      void underway().then(() => {
        if (!here.current) return;
        flushSync(() => { goBack(); });
        // Back is not always the way out: an expense with something typed asks first. Then the screen stays.
        stay();
      });
    },
  });
  return (
    // On its way out it is no longer in the way: a tap goes to the screen that comes back.
    <div ref={screen} className={present ? "layer over" : "layer over leaving"} data-pull="" inert={depth > 0 || !present}>
      {children}
      <div className="edge" />
      <div ref={shade} className="layer-shade" />
    </div>
  );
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
