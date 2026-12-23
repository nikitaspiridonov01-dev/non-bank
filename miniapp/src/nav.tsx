import { AnimatePresence, motion, useDragControls, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, createContext, useContext, useMemo, useState } from "react";
import { t } from "./i18n/index.ts";
import { goBack, useBack } from "./lib/back.ts";
import type { Composing } from "./screens/Compose.tsx";
import { inTelegram } from "./telegram.ts";
import { IconButton, spring } from "./ui/kit.tsx";

export type Route =
  | { name: "split"; id: string; fresh?: boolean }
  | { name: "friend"; id: string }
  /** An expense or income of the user's own, to look at. */
  | { name: "expense"; id: string }
  /** A new friend, by name. Whoever asked for them hears who it is. */
  | { name: "person"; onAdded?: (id: string) => void }
  /** A new expense, or one to change: the user's own or a split. */
  | ({ name: "compose" } & Composing)
  | { name: "invite"; token: string }
  | { name: "settings" }
  | { name: "categories" };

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
const entry = (route: Route) => ({ key: ++keys, route });

/** The home screen at the bottom of the pile, screens sliding in over it. */
export function Navigation({ first, home, screen }: {
  first: Route | null; home: ReactNode; screen: (route: Route) => ReactNode;
}) {
  const [stack, setStack] = useState(() => (first ? [entry(first)] : []));
  const nav = useMemo<Nav>(() => ({
    open: (route) => setStack((now) => [...now, entry(route)]),
    replace: (route) => setStack((now) => [...now.slice(0, -1), entry(route)]),
    close: () => setStack((now) => now.slice(0, -1)),
  }), []);
  return (
    <NavContext value={nav}>
      <Under depth={stack.length}>{home}</Under>
      <AnimatePresence initial={false}>
        {stack.map(({ key, route }, i) => (
          <Layer key={key} depth={stack.length - 1 - i} onBack={nav.close}>{screen(route)}</Layer>
        ))}
      </AnimatePresence>
    </NavContext>
  );
}

const slide = { ...spring.soft, stiffness: 380, damping: 38 };

/** What is below moves aside a little and gets darker. */
function Under({ depth, children }: { depth: number; children: ReactNode }) {
  return (
    <motion.div className="layer" initial={false} animate={{ x: depth > 0 ? "-22%" : "0%" }} transition={slide} inert={depth > 0}>
      {children}
      <Shade on={depth > 0} />
    </motion.div>
  );
}

function Layer({ depth, onBack, children }: { depth: number; onBack: () => void; children: ReactNode }) {
  const pull = useDragControls();
  const x = useMotionValue(0);
  const shadow = useTransform(x, (value) => (value > 0 ? "0 0 40px rgb(0 0 0 / 0.25)" : "none"));
  useBack(true, onBack);
  return (
    <motion.div
      className="layer" style={{ zIndex: 1 }} inert={depth > 0}
      initial={{ x: "100%" }} animate={{ x: depth > 0 ? "-22%" : "0%" }} exit={{ x: "100%" }} transition={slide}
    >
      {/* Pulled from the left edge, a screen goes back like in the phone's own apps. */}
      <motion.div
        className="layer" style={{ x, boxShadow: shadow }} drag="x" dragListener={false} dragControls={pull}
        dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0, right: 1 }} dragMomentum={false}
        onDragEnd={(_, { offset, velocity }) => {
          if (offset.x > 120 || velocity.x > 500) goBack();
        }}
      >
        {children}
        <div className="edge" onPointerDown={(event) => pull.start(event)} />
      </motion.div>
      <Shade on={depth > 0} />
    </motion.div>
  );
}

function Shade({ on }: { on: boolean }) {
  return <motion.div className="layer-shade" initial={false} animate={{ opacity: on ? 0.12 : 0 }} transition={{ duration: 0.25 }} />;
}

/** Title and actions of a screen. Telegram draws the back button itself. */
export function Header({ title, children, plain = false }: { title?: ReactNode; children?: ReactNode; plain?: boolean }) {
  return (
    <header className={plain ? "header plain" : "header"}>
      {inTelegram ? <span /> : <IconButton icon="back" label={t.back} onClick={() => goBack()} />}
      <h1>{title}</h1>
      <span className="header-actions">{children}</span>
    </header>
  );
}
