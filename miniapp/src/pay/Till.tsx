import { handDrawn } from "@nonbank/core";
import { memo } from "react";
import { Cat } from "../ui/Cat.tsx";
import { Drawn } from "../ui/Pic.tsx";
import "./till.css";

const PHONE = handDrawn([
  "...WWWWWWW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WPCCCPW...",
  "...WPSSSPW...",
  "...WPCCCPW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WPPPPPW...",
  "...WWWWWWW...",
], { W: "#f6f0ff", P: "#6e46b4", C: "#ffb547", S: "#fff3d6" });

const TERMINAL = handDrawn([
  "..GGGGGGGGGG..",
  ".GGGGGGGGGGGG.",
  ".GGLLLLLLLLGG.",
  ".GGLLLLLLLLGG.",
  ".GGLLLLLLLLGG.",
  ".GGLLLLLLLLGG.",
  ".GGGGGGGGGGGG.",
  ".GGKKGKKGKKGG.",
  ".GGGGGGGGGGGG.",
  ".GGKKGKKGKKGG.",
  ".GGGGGGGGGGGG.",
  ".GGRRGYYGVVGG.",
  ".DDDDDDDDDDDD.",
  "..DDDDDDDDDD..",
], { G: "#6fb08a", D: "#47846a", L: "#e6fbe9", K: "#e6fbe9", R: "#e8736a", Y: "#ffc233", V: "#2f8f5b" });

/** Paid: on the display of the terminal. And what it prints then: two colours of ink on the paper. */
const TICK = "M6 0h1v1h-1zM1 1h1v1h-1zM5 1h1v1h-1zM2 2h1v1h-1zM4 2h1v1h-1zM3 3h1v1h-1z";
const INK = "M1 1h3v1h-3zM6 1h1v1h-1zM1 3h2v1h-2zM5 3h2v1h-2zM1 5h4v1h-4zM6 5h1v1h-1z";
const TOTAL = "M1 7h2v1h-2zM5 7h2v1h-2z";

/**
 * What it is about, at a glance: the user's cat holds a phone to a terminal,
 * the terminal is content, and the slip comes out by itself. Where nothing
 * is to move, all of it has happened.
 */
export const Till = memo(function Till({ me }: { me: string }) {
  return (
    <div className="till" aria-hidden="true">
      <i className="till-cat"><Cat id={me} size={70} /></i>
      <i className="till-phone"><Drawn art={PHONE} size={45} /></i>
      <svg className="till-waves" viewBox="0 0 5 7" shapeRendering="crispEdges"><path d="M0 2h1v3h-1z" /><path d="M2 1h1v5h-1z" /><path d="M4 0h1v7h-1z" /></svg>
      <i className="till-slip">
        <svg viewBox="0 0 8 10" shapeRendering="crispEdges"><path fill="#fffaf0" d="M0 0h8v10h-8z" /><path fill="#b9afcc" d={INK} /><path fill="#6e46b4" d={TOTAL} /></svg>
      </i>
      <i className="till-terminal">
        <Drawn art={TERMINAL} size={64} />
        <svg className="till-tick" viewBox="0 0 8 4" shapeRendering="crispEdges"><path fill="#2f8f5b" d={TICK} /></svg>
      </i>
    </div>
  );
});
