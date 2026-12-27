import { later } from "./later.ts";

/**
 * The pages of people, the sheets on which they are paid back, and what the
 * card of a split says about where to pay (people/). A reminder from a friend opens the app on one of those
 * pages: then the part is asked for at once.
 */
export const peoplePart = later(() => import("../people/index.ts"), true);
