import { useEffect, useRef, useState } from "react";
import { type Picture, SWEEPS, begun, spots, turned } from "../lib/morph.ts";

/** The colours the pictures are painted in, by their letters. */
const INK: Record<string, string> = {
  k: "#2a2238", w: "#fffdf8", g: "#b9b1c6", y: "#ffc94a", d: "#d8962a", o: "#f08a3c",
  r: "#e5484d", n: "#5bbf6a", b: "#8a5a3c", c: "#f6d7a8", p: "#f2a0b5",
};

const RECEIPT: Picture = [
  "..kkkkkkkk..",
  "..kwwwwwwk..",
  "..kwggggwk..",
  "..kwwwwwwk..",
  "..kwgggwwk..",
  "..kwwwwwwk..",
  "..kwggggwk..",
  "..kwwwwwwk..",
  "..kwgwyywk..",
  "..kwwwwwwk..",
  "..kwkwwkwk..",
  "..kk.kk.kk..",
];
const CUP: Picture = [
  "............",
  "....kkkk....",
  "...kwwwwk...",
  "..kkkkkkkk..",
  "..kwwwwwwk..",
  "..kkkkkkkk..",
  "...kooook...",
  "...kobbok...",
  "...kobbok...",
  "...kooook...",
  "....kook....",
  "....kkkk....",
];
const PIZZA: Picture = [
  "............",
  ".kkkkkkkkkk.",
  ".kcccccccck.",
  ".kkyyryyykk.",
  "..kyyyyryk..",
  "..kyryyyyk..",
  "...kyyryk...",
  "...kyyyyk...",
  "....kyrk....",
  "....kyyk....",
  ".....kk.....",
  "............",
];
const APPLE: Picture = [
  "......kn....",
  ".....kbnn...",
  "...kkkbkk...",
  "..krrrrrrk..",
  ".krrrrrrrrk.",
  ".krwrrrrrrk.",
  ".krwrrrrrrk.",
  ".krrrrrrrrk.",
  ".krrrrrrrrk.",
  "..krrrrrrk..",
  "...krrrrk...",
  "....kkkk....",
];
const BURGER: Picture = [
  "............",
  "...kkkkkk...",
  "..kcccccck..",
  ".kccwcccwck.",
  ".kcccccccck.",
  ".kkkkkkkkkk.",
  ".knnnnnnnnk.",
  ".kbbbbbbbbk.",
  ".kyyyyyyyyk.",
  ".kcccccccck.",
  "..kcccccck..",
  "...kkkkkk...",
];
const COIN: Picture = [
  "............",
  "....kkkk....",
  "..kkyyyykk..",
  ".kyyyyyyyyk.",
  ".kyyddddyyk.",
  ".kyydyydyyk.",
  ".kyydyydyyk.",
  ".kyyddddyyk.",
  ".kyyyyyyyyk.",
  "..kkyyyykk..",
  "....kkkk....",
  "............",
];
const CAT: Picture = [
  "............",
  ".kk......kk.",
  ".krk....krk.",
  ".krrkkkkrrk.",
  ".krrrrrrrrk.",
  ".krkrrrrkrk.",
  ".krrrrrrrrk.",
  ".krrrpprrrk.",
  ".krrrrrrrrk.",
  "..knnnnnnk..",
  "...kkkkkk...",
  "............",
];
/** Read: a tick, in the white of the paper. */
const TICK: Picture = [
  "............",
  "............",
  "..........ww",
  ".........www",
  "........www.",
  ".......www..",
  "ww....www...",
  "www..www....",
  ".wwwwww.....",
  "..wwww......",
  "...ww.......",
  "............",
];

/** What receipts are about, one after another: the paper itself, what was had, what it cost, and who is going to split it. */
const LOOP: readonly Picture[] = [RECEIPT, CUP, PIZZA, APPLE, BURGER, COIN, CAT];
/** As many squares as the largest picture needs. */
const COUNT = Math.max(...[...LOOP, TICK].map((picture) => spots(picture).length));
/** A picture stands this long, its coming together included. */
const TURN_MS = 2100;
/** The last square sets off this long after the first. */
const SPREAD_MS = 380;

/**
 * Something to watch while a receipt is read: pictures of what receipts are
 * about, made of squares that fly from one into the next. `done`: it is
 * read, and the squares come together as a tick. Whoever asked the phone
 * for less motion gets the first picture, standing still.
 */
export function Things({ done }: { done: boolean }) {
  const [squares, setSquares] = useState(() => begun(LOOP[0]!, COUNT));
  const at = useRef(0);
  useEffect(() => {
    if (done) {
      setSquares((now) => turned(now, TICK, SWEEPS[2]!));
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      const next = (at.current += 1);
      setSquares((now) => turned(now, LOOP[next % LOOP.length]!, SWEEPS[next % SWEEPS.length]!));
    }, TURN_MS);
    return () => window.clearInterval(timer);
  }, [done]);
  return (
    <div className={done ? "things done" : "things"} aria-hidden="true">
      {squares.map((square, index) => (
        <i key={index} style={{ "--x": square.x, "--wait": `${Math.round(square.turn * (done ? SPREAD_MS / 2 : SPREAD_MS))}ms` } as React.CSSProperties}>
          <b style={{ "--y": square.y, "--shown": square.shown ? 1 : 0, background: INK[square.ink] } as React.CSSProperties} />
        </i>
      ))}
    </div>
  );
}
