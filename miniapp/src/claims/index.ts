// A receipt that waits for everyone's own ticks (core `Waiting`). Whoever
// scans it need not know what everyone had: on the step that asks whose
// items are whose, the rest can be left to the others (screens/flow/Items.tsx).
// The split is saved then, with nobody owing anybody; each of them ticks
// their own on a screen of its own (Mark.tsx), and with the last of them
// the server shares it out. Until then its card says who is still to do so
// (Card.tsx), and anyone in it can end the waiting by sharing it out by
// hand, as they always could.

import "./claims.css";

export { Again, Waits, WaitsFoot } from "./Card.tsx";
export { Mark } from "./Mark.tsx";
