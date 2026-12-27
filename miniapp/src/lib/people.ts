import { later } from "./later.ts";

/**
 * The pages of people, and what the card of a split says about where to
 * pay (people/). A reminder from a friend opens the app on one of those
 * pages: then the part is asked for at once.
 */
export const peoplePart = later(() => import("../people/index.ts"), true);
