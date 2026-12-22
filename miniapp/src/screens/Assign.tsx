import { type Minor, type SplitLine, itemShares, linesTotal, unassigned } from "@nonbank/core";
import { formatQuantity } from "@nonbank/core/receipt";
import { AnimatePresence, animate, motion, useMotionValue } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n/index.ts";
import { nameOf, useApp } from "../data/view.ts";
import { money } from "../lib/format.ts";
import { Header } from "../nav.tsx";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Button, Money, Tap, spring } from "../ui/kit.tsx";
import { LineSheet } from "./LineSheet.tsx";
import "./assign.css";

const EVERYONE = "*";

/**
 * Who had what. Three ways to say it: drag a line onto a cat, pick a cat
 * and tap its lines, or give a line to everyone.
 */
export function Assign({ lines, people, currency, printed, onChange, onAddPerson, onDone }: {
  lines: readonly SplitLine[]; people: readonly string[]; currency: string;
  /** The receipt's own total, when it was read. */
  printed: Minor | null;
  onChange: (lines: SplitLine[]) => void; onAddPerson: () => void; onDone: () => void;
}) {
  const state = useApp((s) => s);
  const [brush, setBrush] = useState<string | null>(people[0] ?? null);
  const [editing, setEditing] = useState<SplitLine | "new" | null>(null);
  const shares = useMemo(() => itemShares(lines, people), [lines, people]);
  const left = unassigned(lines, people).length;
  const items = lines.filter((line) => line.kind === "item");
  const charges = lines.filter((line) => line.kind !== "item");
  const sum = linesTotal(lines);

  const update = (id: string, assignees: readonly string[]) =>
    onChange(lines.map((line) => (line.id === id ? { ...line, assignees } : line)));
  const give = (line: SplitLine, to: string) => {
    if (to === EVERYONE) return update(line.id, people);
    if (!line.assignees.includes(to)) update(line.id, [...line.assignees, to]);
  };
  const toggle = (line: SplitLine, id: string) =>
    update(line.id, line.assignees.includes(id) ? line.assignees.filter((other) => other !== id) : [...line.assignees, id]);

  const drag = useLineDrag((line, to) => {
    give(line, to);
    if (to !== EVERYONE) setBrush(to);
  });

  const who = brush === null ? null : nameOf(state, brush);
  return (
    <>
      <Header title={t.assign.title}>
        <motion.span key={left} className={left === 0 ? "assign-left done" : "assign-left"} initial={{ scale: 1.25 }} animate={{ scale: 1 }} transition={spring.bouncy}>
          {left === 0 ? <Icon name="check" size={18} /> : t.assign.left(left)}
        </motion.span>
      </Header>
      <div className="scroll assign" ref={drag.list}>
        <p className="assign-hint">{left === 0 ? t.assign.allDone : who === null ? t.assign.hint : brush === state.me.id ? t.assign.brushYou : t.assign.brush(who)}</p>
        {printed !== null && Math.abs(printed - sum) > 2 && (
          <p className="assign-mismatch">{t.assign.mismatch(money(sum, currency), money(printed, currency))}</p>
        )}
        <div className="paper">
          {items.map((line) => {
            const has = people.filter((id) => line.assignees.includes(id));
            return (
              <div key={line.id} className={`paper-line${has.length === 0 ? " open" : ""}${brush !== null && has.includes(brush) ? " mine" : ""}${drag.line?.id === line.id ? " lifted" : ""}`}
                onPointerDown={(event) => drag.press(event, line)}>
                <span className="paper-grip" data-grip><Icon name="grip" size={20} /></span>
                <Tap className="paper-name" feel={brush === null ? null : "select"} whileTap={{ scale: 0.98 }}
                  onClick={() => { if (brush !== null) toggle(line, brush); }}>
                  <span>{line.name || t.assign.line.new}{line.quantity ? <small> ×{formatQuantity(line.quantity)}</small> : null}</span>
                  <span className="paper-cats">
                    <AnimatePresence>
                      {has.map((id) => (
                        <motion.i key={id} initial={{ scale: 0, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0 }} transition={spring.bouncy}>
                          <Cat id={id} size={20} />
                        </motion.i>
                      ))}
                    </AnimatePresence>
                  </span>
                </Tap>
                <Tap className="paper-price" aria-label={`${line.name}, ${t.edit}`} onClick={() => setEditing(line)}>
                  <Money amount={line.amount} currency={currency} />
                </Tap>
              </div>
            );
          })}
          {charges.map((line) => (
            <div key={line.id} className="paper-line charge">
              <span className="paper-name"><span>{line.name || t.split.service[line.kind as "fee"]}</span><small>{t.assign.charges}</small></span>
              <Tap className="paper-price" aria-label={`${line.name}, ${t.edit}`} onClick={() => setEditing(line)}>
                <Money amount={line.amount} currency={currency} />
              </Tap>
            </div>
          ))}
          <Tap className="paper-add" onClick={() => setEditing("new")}><Icon name="plus" size={18} />{t.compose.addLine}</Tap>
        </div>
      </div>
      <div className="dock">
        <div className="dock-cats">
          {people.map((id) => (
            <DockCat key={id} id={id} name={nameOf(state, id)} amount={shares.get(id) ?? 0} currency={currency}
              on={brush === id} over={drag.over === id} onPick={() => setBrush(brush === id ? null : id)} />
          ))}
          <button type="button" className={drag.over === EVERYONE ? "dock-one all over" : "dock-one all"} data-drop={EVERYONE}
            onClick={() => { haptic.tap(); onChange(lines.map((line) => (line.kind === "item" && line.assignees.length === 0 ? { ...line, assignees: people } : line))); }}>
            <span><Icon name="people" /></span><b>{t.assign.everyone}</b>
          </button>
          <button type="button" className="dock-one add" aria-label={t.compose.addFriend} onClick={() => { haptic.tap(); onAddPerson(); }}>
            <span><Icon name="plus" /></span>
          </button>
        </div>
        <Button disabled={left > 0} onClick={onDone}>{left === 0 ? `${t.assign.next}, ${money(sum, currency)}` : t.assign.left(left)}</Button>
      </div>
      {drag.ghost(currency)}
      <LineSheet line={editing} currency={currency} onClose={() => setEditing(null)}
        onSave={(line) => onChange(lines.some(({ id }) => id === line.id) ? lines.map((old) => (old.id === line.id ? line : old)) : [...lines, line])}
        onDelete={(id) => onChange(lines.filter((line) => line.id !== id))} />
    </>
  );
}

function DockCat({ id, name, amount, currency, on, over, onPick }: {
  id: string; name: string; amount: Minor; currency: string; on: boolean; over: boolean; onPick: () => void;
}) {
  const hop = useMotionValue(0);
  const before = useRef(amount);
  // Fed: a small jump for every line it gets.
  useEffect(() => {
    if (amount > before.current) animate(hop, [0, -14, 0], { duration: 0.32, ease: "easeOut" });
    before.current = amount;
  }, [amount, hop]);
  return (
    <button type="button" className={`dock-one${on ? " on" : ""}${over ? " over" : ""}`} data-drop={id} aria-pressed={on} aria-label={`${name}: ${money(amount, currency)}`}
      onClick={() => { haptic.select(); onPick(); }}>
      <motion.span style={{ y: hop }} animate={{ scale: over ? 1.3 : 1 }} transition={spring.bouncy}><Cat id={id} size={40} /></motion.span>
      <b>{name}</b>
      <small>{money(amount, currency)}</small>
    </button>
  );
}

/** A finger rests this long before a line comes off the list; a mouse or the grip lifts it at once. */
const LIFT_MS = 200;

/** Lifting a line, carrying it over the cats and letting go. */
function useLineDrag(onDrop: (line: SplitLine, to: string) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<SplitLine | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const lifted = useRef(false);

  // Once a line is lifted the finger must not scroll the list under it.
  useEffect(() => {
    const element = list.current;
    const hold = (event: TouchEvent) => { if (lifted.current && event.cancelable) event.preventDefault(); };
    element?.addEventListener("touchmove", hold, { passive: false });
    return () => element?.removeEventListener("touchmove", hold);
  }, []);

  const press = (down: React.PointerEvent, pressed: SplitLine) => {
    if (down.button !== 0) return;
    const area = document.getElementById("sheets")!.getBoundingClientRect();
    const grip = (down.target as Element).closest("[data-grip]") !== null;
    let target: string | null = null;
    const move = (px: number, py: number) => { x.set(px - area.left); y.set(py - area.top); };
    const lift = (px: number, py: number) => {
      lifted.current = true;
      haptic.thud();
      scale.set(1);
      move(px, py);
      setLine(pressed);
    };
    const timer = grip || down.pointerType === "mouse" ? 0 : window.setTimeout(() => lift(down.clientX, down.clientY), LIFT_MS);
    if (grip) lift(down.clientX, down.clientY);

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      if (!lifted.current) {
        const far = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > 6;
        if (!far) return;
        if (event.pointerType === "mouse") lift(event.clientX, event.clientY);
        else return stop(); // a scroll
      }
      move(event.clientX, event.clientY);
      const found = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
      if (found !== target) {
        target = found;
        setOver(found);
        if (found) haptic.select();
      }
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      const dropped = lifted.current;
      stop();
      if (!dropped) return;
      // The click that follows a drag isn't a tap on the line.
      const swallow = (click: Event) => click.stopPropagation();
      window.addEventListener("click", swallow, true);
      setTimeout(() => window.removeEventListener("click", swallow, true), 50);
      if (target) {
        haptic.tap();
        const cat = document.querySelector(`[data-drop="${CSS.escape(target)}"]`)?.getBoundingClientRect();
        if (cat) {
          animate(x, cat.left - area.left + cat.width / 2, { duration: 0.16 });
          animate(y, cat.top - area.top + 24, { duration: 0.16 });
        }
        const to = target;
        void animate(scale, 0.1, { duration: 0.17 }).then(() => { setLine(null); onDrop(pressed, to); });
      } else {
        void animate(scale, 0, { duration: 0.14 }).then(() => setLine(null));
      }
    };
    const stop = () => {
      clearTimeout(timer);
      lifted.current = false;
      setOver(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
    const onCancel = () => { stop(); setLine(null); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };

  const ghost = (currency: string) => {
    const root = document.getElementById("sheets");
    return line && root && createPortal(
      <motion.div className="ghost" style={{ x, y, scale }} initial={{ rotate: 0 }} animate={{ rotate: -4 }} transition={spring.bouncy}>
        <span>{line.name}</span><Money amount={line.amount} currency={currency} />
      </motion.div>,
      root,
    );
  };
  return { list, line, over, press, ghost };
}
