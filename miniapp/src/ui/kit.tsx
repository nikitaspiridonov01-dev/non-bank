import type { Minor } from "@nonbank/core";
import { moneyParts } from "@nonbank/core";
import { AnimatePresence, type HTMLMotionProps, animate, motion, useDragControls, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n/index.ts";
import { useBack } from "../lib/back.ts";
import type { Key } from "../lib/typed.ts";
import { haptic } from "../telegram.ts";
import { Icon, type IconName } from "./Icon.tsx";
import "./kit.css";

/** Springs of the app: `quick` for controls, `soft` for things that travel. */
export const spring = {
  quick: { type: "spring", stiffness: 520, damping: 34 },
  soft: { type: "spring", stiffness: 340, damping: 34 },
  bouncy: { type: "spring", stiffness: 420, damping: 18 },
} as const;

type TapProps = Omit<HTMLMotionProps<"button">, "type"> & { feel?: keyof typeof haptic | null; submit?: boolean };

/** A button that gives under the finger. */
export function Tap({ feel = "tap", submit = false, onClick, disabled, ...rest }: TapProps) {
  return (
    <motion.button
      type={submit ? "submit" : "button"}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={spring.quick}
      onClick={(event) => {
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
      {busy ? <span className="spinner" /> : icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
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

/** An amount with its decimals set smaller. */
export function Money({ amount, currency, sign, className = "" }: {
  amount: Minor; currency: string; sign?: "auto" | "always" | "never"; className?: string;
}) {
  return (
    <span className={`money ${className}`}>
      {moneyParts(amount, currency, { locale: t.locale, sign }).map((part, i) =>
        part.type === "fraction" ? <small key={i}>{part.value}</small> : part.value)}
    </span>
  );
}

/** A size at which a large amount stays on one line of a narrow phone. */
export function fit(text: string, size: number): number {
  return Math.round(Math.min(size, size * (9.5 / text.length) + 4));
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

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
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

/** A row that can be pulled to the left to do something with it. */
export function Swipe({ label, icon, danger = false, onSwipe, children }: {
  label: string; icon: IconName; danger?: boolean; onSwipe: () => void; children: ReactNode;
}) {
  const x = useMotionValue(0);
  const armed = useRef(false);
  const reveal = useTransform(x, [-96, -24, 0], [1, 0.4, 0]);
  return (
    <div className="swipe">
      <motion.div className={danger ? "swipe-action danger" : "swipe-action"} style={{ opacity: reveal }} aria-hidden="true">
        <Icon name={icon} size={20} />{label}
      </motion.div>
      <motion.div
        className="swipe-front" style={{ x }} drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.55, right: 0 }} dragMomentum={false}
        onDrag={() => {
          const now = x.get() < -84;
          if (now !== armed.current) haptic.select();
          armed.current = now;
        }}
        onDragEnd={() => {
          if (armed.current) onSwipe();
          armed.current = false;
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  const id = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <Tap key={option.value} role="radio" aria-checked={option.value === value} feel={option.value === value ? null : "select"}
          onClick={() => onChange(option.value)}>
          {option.value === value && <motion.span layoutId={id} className="segmented-thumb" transition={spring.quick} />}
          <span>{option.label}</span>
        </Tap>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <Tap className={on ? "switch on" : "switch"} role="switch" aria-checked={on} aria-label={label} feel="select" onClick={() => onChange(!on)}>
      <motion.span layout transition={spring.quick} />
    </Tap>
  );
}

const KEYS: readonly Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

/** The app's own keys: a phone keyboard would cover half of the screen. */
export function Keypad({ onKey, decimals = true }: { onKey: (key: Key) => void; decimals?: boolean }) {
  // On a computer the number keys work too.
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key === "Backspace" ? "back" : event.key === "," ? "." : event.key;
      if (!(KEYS as readonly string[]).includes(key)) return;
      event.preventDefault();
      latest.current(key as Key);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  return (
    <div className="keypad">
      {KEYS.map((key) => (
        <Tap key={key} aria-label={key === "back" ? t.delete : key} disabled={key === "." && !decimals} whileTap={{ scale: 0.9 }}
          onClick={() => onKey(key)}>
          {key === "back" ? <Icon name="backspace" /> : key === "." && !decimals ? "" : key}
        </Tap>
      ))}
    </div>
  );
}

/** A panel from below: pull it down, tap outside or go back to close it. */
export function Sheet({ open, onClose, title, tall = false, children }: {
  open: boolean; onClose: () => void; title?: string; tall?: boolean; children: ReactNode;
}) {
  const controls = useDragControls();
  useBack(open, onClose);
  const root = document.getElementById("sheets");
  if (!root) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="sheet-frame" key="sheet">
          <motion.div className="sheet-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className={tall ? "sheet tall" : "sheet"} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: "100%" }} animate={{ y: "0%" }} exit={{ y: "100%" }} transition={spring.soft}
            drag="y" dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.05, bottom: 0.9 }}
            onDragEnd={(_, { offset, velocity }) => {
              if (offset.y > 110 || velocity.y > 600) onClose();
            }}
          >
            <div className="sheet-grip" onPointerDown={(event) => controls.start(event)}>
              <i />
              {title && <h2>{title}</h2>}
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    root,
  );
}

/** The amount being typed, large. The zeros still to come are pale. */
export function TypedAmount({ parts, currency, onCurrency, shaking = 0 }: {
  parts: { before: string; typed: string; ghost: string; after: string }; currency: string; onCurrency?: () => void; shaking?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shaking > 0 && ref.current) animate(ref.current, { x: [0, -9, 8, -6, 4, 0] }, { duration: 0.35 });
  }, [shaking]);
  const length = (parts.before + parts.typed + parts.ghost + parts.after).length;
  return (
    <div className="typed" ref={ref} style={{ fontSize: length > 9 ? 38 : length > 7 ? 46 : 56 }}>
      <span>{parts.before}</span>
      <AnimatePresence initial={false} mode="popLayout">
        {[...parts.typed].map((char, i) => (
          <motion.span key={`${i}${char}`} initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }}
            transition={spring.quick}>{char}</motion.span>
        ))}
      </AnimatePresence>
      <span className="typed-ghost">{parts.ghost}</span>
      <span>{parts.after}</span>
      {onCurrency && (
        <Tap className="typed-currency" onClick={onCurrency}>{currency}<Icon name="down" size={14} /></Tap>
      )}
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
