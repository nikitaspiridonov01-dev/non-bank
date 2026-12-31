// A receipt that everyone ticks their own items of (core `Waiting`): the
// screen one does that on, and what the card of such a split says while it
// waits, come in a file of their own (../claims), fetched once the app
// stands.

import { later } from "./later.ts";

export const claimsPart = later(() => import("../claims/index.ts"), true);
