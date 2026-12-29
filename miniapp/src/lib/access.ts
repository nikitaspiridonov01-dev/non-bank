import { later } from "./later.ts";

/** What keeps the copy an AI reads the user's expenses from, and the page its link is given away from: fetched for whoever has one, or asks for it (access/). */
export const accessPart = later(() => import("../access/index.ts"));
