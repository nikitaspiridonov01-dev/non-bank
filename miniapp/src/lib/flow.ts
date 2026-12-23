// The order of the steps that say who an expense is shared with. One
// question per step and one way forward; "back" returns to the previous
// question, down to the choice of how to share it at all.

import { type Minor, unassigned } from "@nonbank/core";
import { type Draft, type Problem, draftPayers, draftWay } from "./draft.ts";

/** After a receipt: on to who had what, or back to the expense with its total. */
export type Then = "split" | "done";

export type Step =
  | { name: "ways" }
  | { name: "scan"; then: Then }
  | { name: "receipt"; then: Then }
  | { name: "people" }
  | { name: "shares" }
  | { name: "items"; at: number }
  | { name: "review" }
  | { name: "payer" }
  | { name: "payers" }
  | { name: "paid" }
  | { name: "forPayer" }
  | { name: "forOther"; payer: string };

/**
 * Where a run begins: at the choice of a way, at what the current way is
 * about ("focus"), at a receipt alone, at a photo of one that came from
 * the bot's chat ("photo"), or at what keeps the expense from being saved.
 */
export type Start = "ways" | "focus" | "scan" | "photo" | "receipt" | Exclude<Problem, "amount">;

export const stepKey = (step: Step): string =>
  step.name === "items" ? `items${step.at}` : step.name === "forOther" ? `for${step.payer}` : step.name;

/** Who paid comes last, and its amounts only when several people paid and there is something to divide. */
export function payerSteps(draft: Draft, total: Minor): Step[] {
  return draftPayers(draft).length > 1 && total > 0 ? [{ name: "payer" }, { name: "paid" }] : [{ name: "payer" }];
}

/** What a way asks between "who is in" and "who paid". */
function between(draft: Draft, total: Minor): Step[] {
  if (draft.mode === "amounts" && total > 0) return [{ name: "shares" }];
  if (draft.mode === "items") return [...draft.people.map((_, at): Step => ({ name: "items", at })), { name: "review" }];
  return [];
}

/** The steps that follow "who is in". */
export function afterPeople(draft: Draft, total: Minor): Step[] {
  const [next] = between(draft, total);
  return next ? [next] : payerSteps(draft, total);
}

/**
 * The pile of steps a run opens with: the last one is on the screen, the
 * ones under it are where "back" leads.
 */
export function firstSteps(draft: Draft, me: string, total: Minor, start: Start): Step[] {
  if (start === "scan" || start === "receipt") return [{ name: start, then: "done" }];
  const root: Step[] = [{ name: "ways" }];
  // A photo sent to the bot to be split: read it, then on to who had what. Back leads to the other ways.
  if (start === "photo") return [...root, { name: "scan", then: "split" }];
  if (start === "ways") return root;
  const way = draftWay(draft, me);
  if (start === "people") return [...root, { name: "people" }];
  if (start === "focus" && way === "own") return root;
  if (way === "for") return [...root, { name: "forPayer" }];
  if (way === "items" && draft.lines.length === 0) return [...root, { name: "scan", then: "split" }];

  const steps = [...root, { name: "people" } as Step, ...between(draft, total)];
  if (start.startsWith("paid")) return [...steps, ...payerSteps(draft, total)];
  if (way === "items") {
    const open = unassigned(draft.lines, draft.people).length;
    const items = draft.lines.filter((line) => line.kind === "item").length;
    // Nothing handed out yet: from the first person. Something left over: the last one can take it.
    if (open === items) return [...root, { name: "people" }, { name: "items", at: 0 }];
    if (open > 0) return steps.slice(0, -1);
  }
  return steps;
}
