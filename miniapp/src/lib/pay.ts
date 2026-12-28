import { later } from "./later.ts";

/** What makes expenses of payments with the phone, and shows how to set that up: fetched for whoever has one waiting, or asks for it (pay/). */
export const payPart = later(() => import("../pay/index.ts"));
