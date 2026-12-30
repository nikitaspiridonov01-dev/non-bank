import type { Minor } from "@nonbank/core";
import { AnimatePresence, type HTMLMotionProps, PresenceContext, motion, useMotionValue, usePresence, useTransform } from "motion/react";
import { type ContextType, type ReactNode, type Ref, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { t } from "../i18n/index.ts";
import { useBack } from "../lib/back.ts";
import { OPERATORS, OPERATOR_SIGN, type Operator } from "../lib/calc.ts";
import { type Sum, amountsIn, moneyPieces, plainAmount } from "../lib/format.ts";
import { type Key, pointOf } from "../lib/typed.ts";
import { haptic } from "../telegram.ts";
import { letGo, restKeys, typing } from "./frame.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Pic } from "./Pic.tsx";
import { layOver, run, shakeHead } from "./moves.ts";
import { keep } from "./pull.ts";
import { Rise, pullable } from "./rise.ts";
import { underway } from "./slide.ts";
import "./kit.css";

/** Springs of the app: `quick` for controls, `soft` for things that travel, `slide` for screens that come in from the side. */
export const spring = {
  quick: { type: "spring", stiffness: 520, damping: 34 },
  soft: { type: "spring", stiffness: 340, damping: 34 },
  slide: { type: "spring", stiffness: 380, damping: 38 },
  bouncy: { type: "spring", stiffness: 420, damping: 18 },
} as const;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Whether the phone was asked for less movement. */
export const isCalm = (): boolean => calm.matches;

type TapProps = Omit<HTMLMotionProps<"button">, "type"> & { feel?: keyof typeof haptic | null; submit?: boolean };

/**
 * A button that gives under the finger. It doesn't take the focus from a
 * field that is typed into: the field keeps its keyboard until the app
 * lets it go, on every phone alike. Otherwise a finger or a mouse doesn't
 * leave the focus behind on it: on a computer the next Enter belongs to
 * the keys on the screen.
 */
export function Tap({ feel = "tap", submit = false, onClick, disabled, ...rest }: TapProps) {
  return (
    <motion.button
      type={submit ? "submit" : "button"}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={spring.quick}
      onMouseDown={(event) => { if (typing()) event.preventDefault(); }}
      onClick={(event) => {
        if (event.detail > 0) event.currentTarget.blur();
        if (feel) haptic[feel]();
        onClick?.(event);
      }}
      {...rest}
    />
  );
}

type ButtonProps = TapProps & { kind?: "main" | "quiet" | "danger" | "ink"; icon?: IconName; busy?: boolean; children: ReactNode };

export function Button({ kind = "main", icon, busy = false, children, className = "", disabled, ...rest }: ButtonProps) {
  return (
    <Tap className={`button ${kind} ${className}`} disabled={disabled || busy} aria-busy={busy} {...rest}>
      {/* The sign is in the line with the words, not beside all of them: where they take two lines, it stays by the first of them. */}
      <span>{(busy || icon) && <i className="button-sign">{busy ? <span className="spinner" /> : <Icon name={icon!} size={20} />}</i>}{children}</span>
    </Tap>
  );
}

export function IconButton({ icon, label, className = "", ...rest }: TapProps & { icon: IconName; label: string }) {
  return (
    <Tap className={`icon-button ${className}`} aria-label={label} {...rest}>
      <Icon name={icon} size={22} />
    </Tap>
  );
}

/** An amount with its decimals set smaller. Held for a moment, it is copied as a plain number (see hold.ts). */
export function Money({ amount, currency, sign, className = "" }: {
  amount: Minor; currency: string; sign?: "auto" | "always" | "never"; className?: string;
}) {
  return (
    <span className={`money ${className}`} data-copy={plainAmount(amount, currency)}>
      {moneyPieces(amount, currency, sign).map((part, i) =>
        part.type === "fraction" ? <small key={i}>{part.value}</small> : part.value)}
    </span>
  );
}

/** A sentence with amounts in it: each of them can be held to copy it, like one that stands by itself. */
export function Said({ text, sums }: { text: string; sums: readonly Sum[] }) {
  return <>{amountsIn(text, sums).map((piece, i) => (typeof piece === "string" ? piece : <span key={i} data-copy={piece.plain}>{piece.text}</span>))}</>;
}

/** The picture of a row. `came`: by itself, from an expense or a split that repeats, or from a payment with the phone. */
export function Tile({ emoji, came, unsent }: {
  emoji: string; came?: "repeat" | "phone" | false;
  /** Made without a connection and not on the server yet: null while it waits, or why it wasn't taken. Says more than that it repeats. */
  unsent?: string | null | undefined;
}) {
  return (
    <span className="tile">
      <Pic emoji={emoji} size={32} />
      {unsent !== undefined
        ? <i className={unsent === null ? "tile-mark" : "tile-mark warn"} role="img" aria-label={unsent === null ? t.unsent.mark : t.unsent.refusedMark}><Icon name="clock" size={12} /></i>
        : came && <i className="tile-mark" role="img" aria-label={came === "phone" ? t.byPhone : t.repeats}><Icon name={came} size={12} /></i>}
    </span>
  );
}

/** A field to look something up in a long list. */
export function Search({ id, value, hint, typed = false, onChange }: { id: string; value: string; hint: string; /** It is typed into as soon as it is there. */ typed?: boolean; onChange: (value: string) => void }) {
  return (
    <label className="search">
      <Icon name="search" size={20} />
      <input id={id} ref={typed ? typedInto : undefined} type="search" enterKeyHint="search" value={value} placeholder={hint} autoComplete="off" autoCorrect="off" data-finds=""
        onChange={(event) => onChange(event.target.value)} />
      {value !== "" && <Tap className="search-clear" aria-label={t.erase} feel={null} onClick={() => onChange("")}><Icon name="close" size={18} /></Tap>}
    </label>
  );
}

/** A size at which a large amount stays on one line of a narrow phone. */
export function fit(text: string, size: number): number {
  return Math.round(Math.min(size, (size * 9) / text.length));
}

/** A line of text that names what stands in another app, *between asterisks*: those names are looked for over there, and stand out. */
export function Named({ children }: { children: string }) {
  return children.split("*").map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

/** Text whose digits roll to their new values. */
export function Rolling({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="rolling">
      <span className="sr">{text}</span>
      <span aria-hidden="true">
        {chars.map((char, i) => {
          // Counted from the right, so a longer number doesn't move the digits it already had.
          const place = chars.length - i;
          return /\d/.test(char)
            ? <Digit key={place} value={Number(char)} />
            : <span key={`${place}${char}`}>{char}</span>;
        })}
      </span>
    </span>
  );
}

function Digit({ value }: { value: number }) {
  return (
    <span className="digit">
      <motion.span initial={{ y: "0%" }} animate={{ y: `${-value * 10}%` }} transition={{ type: "spring", stiffness: 90, damping: 17 }}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{n}</span>)}
      </motion.span>
    </span>
  );
}

export function Section({ title, action, children, ref }: { title?: string; action?: ReactNode; children: ReactNode; ref?: Ref<HTMLElement> }) {
  return (
    <section ref={ref} className="section">
      {(title || action) && <header><h2>{title}</h2>{action}</header>}
      {children}
    </section>
  );
}

export function Row({ left, title, note, right, onClick, className = "" }: {
  left?: ReactNode; title: ReactNode; note?: ReactNode; right?: ReactNode; onClick?: () => void; className?: string;
}) {
  const content = (
    <>
      {left}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {note && <span className="row-note">{note}</span>}
      </span>
      {right && <span className="row-right">{right}</span>}
    </>
  );
  return onClick
    ? <Tap className={`row ${className}`} whileTap={{ scale: 0.985 }} onClick={onClick}>{content}</Tap>
    : <div className={`row ${className}`}>{content}</div>;
}

/** How many rows above and below the ones that are seen are kept on the page, and how long after the list has come they are added: it comes with a screen or a sheet that is on its way. */
const MORE = 6;
const MORE_MS = 600;

/**
 * A long list of rows of one height, to scroll through. Only the rows that
 * are seen, and a few above and below them, are on the page: every
 * currency there is, each with a picture to draw, would take a second to
 * come otherwise. A new `about` starts the list from its top.
 */
export function Rows<T>({ items, tall, about, className = "", empty, children }: {
  items: readonly T[];
  /** How tall a row is, in pixels. */
  tall: number;
  about?: unknown;
  className?: string;
  /** What stands there when there is nothing to list. */
  empty?: ReactNode;
  children: (item: T) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState({ from: 0, to: 8 });
  const more = useRef(0);
  const look = () => {
    const list = box.current;
    if (!list) return;
    const from = Math.max(0, Math.floor(list.scrollTop / tall) - more.current);
    const to = Math.ceil((list.scrollTop + list.clientHeight) / tall) + more.current;
    setSeen((now) => (now.from === from && now.to === to ? now : { from, to }));
  };
  const latest = useRef(look);
  latest.current = look;
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0;
    latest.current();
  }, [about]);
  useLayoutEffect(() => latest.current(), [items.length]);
  useEffect(() => {
    if (!box.current) return;
    const later = setTimeout(() => { more.current = MORE; latest.current(); }, MORE_MS);
    // The list gets taller or lower: the keyboard of its search comes and goes.
    const watch = new ResizeObserver(() => latest.current());
    watch.observe(box.current);
    return () => { clearTimeout(later); watch.disconnect(); };
  }, []);
  const from = Math.min(seen.from, Math.max(0, items.length - 1));
  return (
    <div ref={box} className={`scroll ${className}`} onScroll={() => { more.current = MORE; look(); }}>
      {/* As tall as all of the rows: the list scrolls as if they were there. */}
      <div style={{ height: items.length * tall }}>
        <div style={{ transform: `translateY(${from * tall}px)` }}>{items.slice(from, seen.to).map(children)}</div>
      </div>
      {items.length === 0 && empty}
    </div>
  );
}

/** How far a row is pulled before letting go of it does something, and how much of the finger's way it goes along. */
const [SWIPED, GIVES] = [84, 0.55];
/** A row that can be pulled to the left to do something with it. */
export function Swipe({ label, icon, danger = false, onSwipe, children }: {
  label: string; icon: IconName; danger?: boolean;
  /** Hears which row it was, for whoever takes it off the list. */
  onSwipe: (row: HTMLElement) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const armed = useRef(false);
  const aside = useRef(false);
  const reveal = useTransform(x, [-96, -24, 0], [1, 0.4, 0]);
  useEffect(() => keep(box.current!, () => aside.current), []);
  return (
    <div ref={box} className="swipe">
      <motion.div className={danger ? "swipe-action danger" : "swipe-action"} style={{ opacity: reveal }} aria-hidden="true">
        <Icon name={icon} size={20} />{label}
      </motion.div>
      <motion.div
        className="swipe-front" style={{ x }} drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: GIVES, right: 0 }} dragMomentum={false}
        onDirectionLock={(axis) => { aside.current = axis === "x"; }}
        onDrag={() => {
          const now = x.get() < -SWIPED;
          if (now !== armed.current) haptic.select();
          armed.current = now;
        }}
        onDragEnd={(_, { offset }) => {
          // A quick finger on a busy phone is off the glass before the row has been drawn on its way.
          if ((armed.current || offset.x * GIVES < -SWIPED) && box.current) onSwipe(box.current);
          armed.current = aside.current = false;
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/** How long the plate under the chosen one takes to the next. */
const PLATE_MS = 260;
/**
 * A few choices side by side, all of them read whole. How long their words
 * are depends on the language, and how much room there is on the phone. Four
 * that would stand close to one another go in two rows, and five always do.
 * Fewer are set tighter where they would run over the end, and then a little
 * smaller. What is too long even so, a name perhaps, is cut in its place.
 *
 * There is one plate, and it lies under all of them: on its way to the next
 * it passes beneath the words, and none of them is covered. The browser
 * moves it by itself, whatever the page has to draw for the new choice.
 */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLSpanElement>(null);
  const said = options.map((option) => option.label).join("\n");
  const count = options.length;
  /** Under the one that is chosen now, if any is. */
  const lay = (ms: number) => {
    // Another font may come when the row is gone already.
    if (!row.current || !plate.current) return;
    const chosen = row.current.querySelector<HTMLElement>("[aria-checked=true]");
    plate.current.hidden = !chosen;
    if (chosen) layOver(plate.current, chosen, ms);
  };
  useLayoutEffect(() => {
    const element = row.current!;
    const spread = () => {
      const [first, last] = [element.children[1] as HTMLElement, element.lastElementChild as HTMLElement];
      delete element.dataset.rows;
      for (const tight of ["", "1", "2", "3", "4"]) {
        if (tight) element.dataset.tight = tight;
        else delete element.dataset.tight;
        // The row has three pixels to spare at either side.
        if (count < 5 && last.offsetLeft + last.offsetWidth - first.offsetLeft <= element.clientWidth - 6) return;
        if (count > 3) { element.dataset.rows = String(Math.ceil(count / 2)); return; }
      }
    };
    const fit = () => { spread(); lay(0); };
    fit();
    // Letters of another font are not as wide.
    void document.fonts.ready.then(fit);
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    return () => watch.disconnect();
  }, [said, count]);
  useLayoutEffect(() => lay(PLATE_MS), [value]);
  return (
    <div ref={row} className="segmented" role="radiogroup" aria-label={label}>
      <span ref={plate} className="segmented-plate" />
      {options.map((option) => (
        <Tap key={option.value} role="radio" aria-checked={option.value === value} feel={option.value === value ? null : "select"}
          onClick={() => onChange(option.value)}>
          <span>{option.label}</span>
        </Tap>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <Tap className={on ? "switch on" : "switch"} role="switch" aria-checked={on} aria-label={label} feel="select" onClick={() => onChange(!on)}>
      <span />
    </Tap>
  );
}

const KEYS: readonly Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

/** Keys of a real keyboard go to one set of keys: the last one put on the screen that is still listening. */
const keypads: { current: { onKey: (key: Key) => void; onDone: () => void; active: boolean; onOperator?: ((op: Operator) => void) | undefined; onPercent?: (() => void) | undefined } }[] = [];
window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.metaKey || event.ctrlKey || event.altKey) return;
  const top = keypads.filter((keys) => keys.current.active).pop()?.current;
  if (!top) return;
  if (event.key === "Enter") {
    // A focused button answers Enter itself.
    if (event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    return top.onDone();
  }
  // Keys that work a sum out, where the keys on the screen do.
  if (top.onOperator && ((OPERATORS as readonly string[]).includes(event.key) || event.key === "=" || event.key === "%")) {
    event.preventDefault();
    if (event.key === "=") return top.onDone();
    if (event.key === "%") return top.onPercent?.();
    return top.onOperator(event.key as Operator);
  }
  const key = event.key === "Backspace" ? "back" : event.key === "," ? "." : event.key;
  if (!(KEYS as readonly string[]).includes(key)) return;
  event.preventDefault();
  top.onKey(key as Key);
});

/**
 * The app's own keys: a phone keyboard would cover half of the screen. The
 * last of them ends the typing, on every screen alike; what takes a digit
 * back stands over the keys at their right end (`Erase`), which the screen
 * puts into the row it has there. On a computer the number keys work too,
 * unless something lies over these keys (`active` is false then).
 *
 * With `onOperator` the keys work a sum out as well: what to do with the
 * amount stands in a narrow column at their right, under the key that
 * takes a digit back, and the digits stay where they are on every screen.
 * While a sum stands (`equals`), the last key says what it comes to before
 * it ends the typing. Where a sum can be by a percent (`onPercent`), the
 * keys that add and take off carry a small percent sign in their corner:
 * the offer itself comes under the sum once it is typed.
 *
 * While nothing is typed there is nothing to end, and the last key can be
 * for something else (`first`): on a new expense, for the receipt that says
 * the amount by itself. It is drawn in outline then, and what is on it
 * moves: it isn't the key that ends the typing, and doesn't look like it.
 * Whenever it becomes another key it turns over to show what it is now.
 * Enter on a computer is never the first of them: that isn't what the key
 * of a computer has on it.
 */
export function Keypad({ onKey, decimals = true, onDone, ready = true, done = t.done, active = true, onOperator, onPercent, equals = false, first }: {
  onKey: (key: Key) => void; decimals?: boolean; onDone: () => void; ready?: boolean; done?: string; active?: boolean;
  onOperator?: ((op: Operator) => void) | undefined; onPercent?: (() => void) | undefined; equals?: boolean;
  first?: { face: ReactNode; label: string; onClick: () => void } | undefined;
}) {
  const latest = useRef({ onKey, onDone, active, onOperator, onPercent });
  latest.current = { onKey, onDone, active, onOperator, onPercent };
  useEffect(() => {
    keypads.push(latest);
    return () => { keypads.splice(keypads.indexOf(latest), 1); };
  }, []);
  // A key is a block of pixels with an edge under it: pressed, its face goes down onto the edge.
  const face = (content: ReactNode, says?: string) => <motion.span key={says} className="key-face" variants={PRESSED} transition={{ duration: 0.05 }}>{content}</motion.span>;
  // Which key the last one is. It turns over when that changes, not as the keys come in.
  const says = first ? "first" : equals ? "equals" : "done";
  const said = useRef(says);
  const turned = useRef(false);
  if (said.current !== says) [said.current, turned.current] = [says, true];
  // The key that starts the decimals shows what the language writes there, as the amount over the keys does.
  const shown = (key: Key) => (key === "." ? pointOf(t.locale) : key);
  return (
    <div className={onOperator ? "keypad sums" : "keypad"} data-holds="">
      {KEYS.map((key) => key !== "back" && (
        // These keys take over from a field that was typed into: its keyboard goes.
        <Tap key={key} aria-label={shown(key)} disabled={key === "." && !decimals} whileTap="down"
          onClick={() => { restKeys(); onKey(key); }}>
          {face(key === "." && !decimals ? "" : shown(key))}
        </Tap>
      ))}
      {/* At the end of each row of digits, one thing to do with the amount. Each has its place in the column: the keys before and after it fill the rest in their order. */}
      {onOperator && OPERATORS.map((op, row) => (
        <Tap key={op} className="keypad-op" style={{ gridArea: `${row + 1} / 4` }} aria-label={t.calc.operators[op]} whileTap="down" onClick={() => { restKeys(); onOperator(op); }}>
          {/* Adding and taking off can be by a percent as well (`onPercent`): a small sign in the corner of the two keys says so before the sum is typed. */}
          {face(onPercent && (op === "+" || op === "-") ? <>{OPERATOR_SIGN[op]}<small className="key-also" aria-hidden="true">%</small></> : OPERATOR_SIGN[op])}
        </Tap>
      ))}
      <Tap key="done" className={`keypad-done${first ? " first" : `${ready ? " ready" : ""}${equals ? " equals" : ""}`}${turned.current ? " turned" : ""}`}
        aria-label={first ? first.label : equals ? t.calc.equals : done} feel={first ? "tap" : null} whileTap="down" onClick={first ? first.onClick : onDone}>
        {face(first ? first.face : equals ? "=" : <Icon name="check" size={28} />, says)}
      </Tap>
    </div>
  );
}

/**
 * Takes back the last digit typed with the keys. It is not one of them: it
 * stands over them at their right end, in the same place on every screen
 * that has keys, so the finger that knows it from one knows it from all.
 * With nothing to take back it is pale, and stays where it is.
 */
export function Erase({ disabled = false, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <Tap className="erase" aria-label={t.erase} disabled={disabled} onClick={() => { restKeys(); onClick(); }}>
      <Icon name="backspace" size={26} />
    </Tap>
  );
}
const PRESSED = { down: { y: 4 } };

/**
 * A field that is typed into as soon as it is there: `ref={typedInto}`. The
 * page isn't moved to bring it into view, it stands where it will be. What
 * is in it already is added to, not typed in front of.
 */
export function typedInto(field: HTMLInputElement | HTMLTextAreaElement | null): void {
  if (!field) return;
  field.focus({ preventScroll: true });
  try {
    field.setSelectionRange(field.value.length, field.value.length);
  } catch { /* a field of a kind that has no caret to put */ }
  caretAtRest(field);
}

/** For how many frames a field has to stand still to be in its place, and after how many it is taken to be there anyway. */
const STILL_FRAMES = 3;
const ARRIVED_FRAMES = 90;

/**
 * The caret of a field that arrives with its screen or its sheet. A phone
 * draws the caret itself, over the page, and looks up where the field is
 * only now and then: while the screen slides in, the caret follows it in
 * jerks, from out of sight at the right. So it isn't shown until the field
 * stands still, and is put anew then. What is typed meanwhile is typed.
 */
function caretAtRest(field: HTMLInputElement | HTMLTextAreaElement): void {
  field.style.caretColor = "transparent";
  let [last, still, frames] = ["", 0, 0];
  const watch = () => {
    if (!field.isConnected) return;
    const { left, top } = field.getBoundingClientRect();
    const at = `${left.toFixed(1)} ${top.toFixed(1)}`;
    still = at === last ? still + 1 : 0;
    last = at;
    frames += 1;
    if (still < STILL_FRAMES && frames < ARRIVED_FRAMES) return void requestAnimationFrame(watch);
    field.style.caretColor = "";
    if (document.activeElement !== field) return;
    try {
      field.setSelectionRange(field.selectionStart, field.selectionEnd);
    } catch { /* no caret to put */ }
  };
  requestAnimationFrame(watch);
}

/**
 * A tap on what is around a sheet closes it, but not the tap that opened it,
 * made twice. Nor does the end of that tap take the field of the sheet out
 * of the hands: a finger's tap ends with a press and a click sent to
 * whatever is under it by then, and that is the shade of the sheet it opened.
 */
const FRESH_MS = 350;

/**
 * A screen or a sheet that is covered, or on its way out, lets go of the
 * field typed into on it: the keyboard leaves together with it, not after.
 */
export function useLetGo(holder: RefObject<HTMLElement | null>, away: boolean): void {
  useLayoutEffect(() => {
    if (away) letGo(holder.current);
  }, [holder, away]);
}

/**
 * What stands on a sheet or a screen isn't told that it is leaving with it:
 * every button on it would be drawn once more for that, in the very moment
 * it is to start moving, and none of them has anything to do about it.
 */
export const THERE: NonNullable<ContextType<typeof PresenceContext>> = { id: "there", isPresent: true, register: () => () => {} };

/**
 * A sheet and what it stands in. On its way out it is no longer in the way:
 * a tap goes to what is under it, and the field in it is let go at once. A
 * sheet that comes without a field of its own lets go of the one typed into
 * under it: it would stand behind that field's keyboard otherwise.
 */
function SheetFrame({ onClose, title, label, tall, typed, held, children }: {
  onClose: () => void; title: string | undefined; label: string | undefined; tall: boolean; typed: boolean; held: boolean; children: ReactNode;
}) {
  const [present, gone] = usePresence();
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const [rise] = useState(() => new Rise());
  const born = useRef(0);
  const latest = useRef({ onClose, held, present });
  latest.current = { onClose, held, present };
  // New on the page, a sheet is put where it belongs at once: one that is typed into is drawn on the keyboard from its first frame, not on its way there.
  const [fresh, setFresh] = useState(true);
  useLayoutEffect(() => {
    born.current = performance.now();
    letGo(frame.current, true);
    const timer = setTimeout(() => setFresh(false), 150);
    return () => clearTimeout(timer);
  }, []);
  useLetGo(frame, !present);
  useLayoutEffect(() => {
    if (present) rise.come(sheet.current!, shade.current!, typed);
    else void rise.leave(typed).then(gone);
  }, [present]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => pullable(sheet.current!, rise, {
    held: () => latest.current.held || !latest.current.present,
    gone: (pace) => {
      // It is on its way before anybody is asked: what the answer takes to be drawn would be seen as a halt.
      void rise.leave(false, pace);
      void underway().then(() => {
        if (!latest.current.present) return;
        flushSync(() => latest.current.onClose());
        // Something may be going on that it has to stay for.
        if (latest.current.present) rise.back();
      });
    },
  }), [rise]);
  return (
    <div ref={frame} className={present ? "sheet-frame" : "sheet-frame leaving"} inert={!present} data-fresh={fresh ? "" : undefined}>
      <div ref={shade} className="sheet-shade"
        onMouseDown={(event) => { if (performance.now() - born.current <= FRESH_MS) event.preventDefault(); }}
        onClick={() => { if (!held && performance.now() - born.current > FRESH_MS) onClose(); }} />
      <div ref={sheet} className={`sheet${tall ? " tall" : ""}${typed ? " typed-into" : ""}`} role="dialog" aria-modal="true" aria-label={title ?? label}>
        <div className="sheet-grip">
          <i />
          {title && <h2>{title}</h2>}
        </div>
        <PresenceContext value={THERE}>{children}</PresenceContext>
      </div>
    </div>
  );
}

/** A panel from below: pull it down, tap outside or go back to close it. */
export function Sheet({ open, onClose, title, label, tall = false, typed = false, held = false, children }: {
  open: boolean; onClose: () => void; title?: string;
  /** What it is called when it has no title to show. */
  label?: string;
  tall?: boolean;
  /** It opens with the keyboard: a field in it is typed into at once. */
  typed?: boolean;
  /** Something is going on in it that a stray finger shouldn't end: a tap around it and a pull down leave it open. Going back closes it. */
  held?: boolean;
  children: ReactNode;
}) {
  useBack(open, onClose);
  const root = document.getElementById("sheets");
  if (!root) return null;
  return createPortal(
    <AnimatePresence>
      {open && <SheetFrame key="sheet" {...{ onClose, title, label, tall, typed, held }}>{children}</SheetFrame>}
    </AnimatePresence>,
    root,
  );
}

/**
 * What it holds, as tall as that is, and on to a new height smoothly when
 * what it holds changes: a sheet doesn't jump when its buttons give way to
 * a picture.
 */
export function Fit({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const height = useMotionValue(0);
  // Until it is measured it is as tall as what it holds, by itself. From then on its height is a number that moves to the next one.
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const box = inner.current;
    if (!box) return;
    let first = true;
    const measure = () => {
      const tall = box.offsetHeight;
      height.stop();
      if (first || isCalm()) height.jump(tall);
      else if (Math.abs(height.get() - tall) >= 1) void run(height, tall, spring.soft);
      if (first) setMeasured(true);
      first = false;
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => { watch.disconnect(); height.stop(); };
  }, [height]);
  return (
    <motion.div className="fit" style={measured ? { height } : undefined}>
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

/** The size the amount is set in while it fits its line, and the smallest it gets for the longest ones. */
const LARGE = 56;
const SMALL = 22;
const SMALLEST = 15;

/**
 * The amount being typed, large. The zeros still to come are pale. Where the
 * currency can be changed, its sign is the way to do that: it is set like
 * the digits it stands by, in the colour of what can be tapped, and the
 * currency is said once. The line stands in the middle of its place and
 * gets smaller only as far as it has to, to fit: nothing in it moves apart.
 */
export function TypedAmount({ parts, currency, onCurrency, shaking = 0, plus = false, lead }: {
  parts: { before: string; typed: string; ghost: string; after: string }; currency: string; onCurrency?: () => void; shaking?: number;
  /** Money that came in: it has a plus before it, as in the list. */
  plus?: boolean;
  /** A sum is being worked out: what stands before the number that is typed, "80 − ". */
  lead?: string | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (shaking > 0) shakeHead(ref.current);
  }, [shaking]);
  // A long amount: the whole line, sign and digits alike, is set as small as its place needs.
  const fit = () => {
    const [row, text] = [ref.current, line.current];
    if (!row || !text || row.offsetWidth === 0) return;
    text.style.fontSize = `${LARGE}px`;
    // Small screens draw the line smaller than it is laid out: that leaves it room at its sides.
    const drawn = row.getBoundingClientRect().width / row.offsetWidth;
    const room = row.offsetWidth / drawn;
    const needed = text.offsetWidth;
    // A sum is two numbers long: it may get smaller than one ever does.
    if (needed > room) text.style.fontSize = `${Math.max(lead === undefined ? SMALL : SMALLEST, Math.floor((LARGE * room * 10) / needed) / 10)}px`;
  };
  useLayoutEffect(fit);
  // And again when its place changes: the phone is turned, Telegram makes the app taller.
  const refit = useRef(fit);
  refit.current = fit;
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(() => refit.current());
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  /** What stands before the digits or after them: the sign of the currency, or its letters where it has no sign. */
  const sign = (text: string) => {
    const symbol = text.trim();
    if (!onCurrency || !symbol) return <span>{text}</span>;
    const [before, after] = text.split(symbol);
    return (
      <>
        {before && <span>{before}</span>}
        {/* Read aloud it is the currency by its letters: a sign alone is said in too many ways. */}
        <Tap className={symbol.length > 1 ? "typed-currency word" : "typed-currency"} aria-label={currency} onClick={onCurrency}>{symbol}</Tap>
        {after && <span>{after}</span>}
      </>
    );
  };
  return (
    <div className={plus ? "typed plus" : "typed"} ref={ref}>
      <span className="typed-line" ref={line}>
        {/* While a sum stands, its own signs are the only ones in the line: "+€80 + 15" would read as two things added. */}
        {plus && lead === undefined && <span className="typed-plus">+</span>}
        {sign(parts.before)}
        {lead !== undefined && <span className="typed-lead">{lead}</span>}
        <AnimatePresence initial={false} mode="popLayout">
          {[...parts.typed].map((char, i) => (
            <motion.span key={`${i}${char}`} initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }}
              transition={spring.quick}>{char}</motion.span>
          ))}
        </AnimatePresence>
        <span className="typed-ghost">{parts.ghost}</span>
        {sign(parts.after)}
      </span>
    </div>
  );
}

export function Empty({ picture, title, note, children }: { picture: ReactNode; title: string; note: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {picture}
      <h2>{title}</h2>
      <p>{note}</p>
      {children}
    </div>
  );
}

/** True for a moment after something was wrong, to shake it. Each call counts up. */
export function useShake(): [number, () => void] {
  const [count, setCount] = useState(0);
  return [count, () => {
    haptic.error();
    setCount((n) => n + 1);
  }];
}

/**
 * A question before something is deleted: what will be gone, the button
 * that does it, and the one that leaves all as it is. Asked wherever a tap
 * on a bin would take a whole expense or split away.
 */
export function Confirm({ open, title, note, yes, no = t.cancel, icon = "trash", kind = "danger", onYes, onClose }: {
  open: boolean; title: string; note: string; yes: string;
  /** "main": nothing is lost by saying yes. */
  kind?: "danger" | "main";
  /** What leaves all as it is. "Cancel", unless cancelling is the very thing asked about. */
  no?: string;
  icon?: IconName; onYes: () => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="leave-note">{note}</p>
      <div className="leave-buttons">
        <Button kind={kind} icon={icon} onClick={() => { onClose(); onYes(); }}>{yes}</Button>
        <Button kind="quiet" onClick={onClose}>{no}</Button>
      </div>
    </Sheet>
  );
}
