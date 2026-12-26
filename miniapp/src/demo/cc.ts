import type { Fetch } from "@nonbank/core";
import saved from "./cc.json";

/** Answers like CC, with its market rates of 22 December 2026, and the coins as they were four days later. */
export const savedCc: Fetch = async () => ({ ok: true, status: 200, json: async () => saved });
