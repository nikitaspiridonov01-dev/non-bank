// The order of the steps that say who an expense is shared with. One
// question per step and one way forward; "back" returns to the previous
// question, down to the expense itself. How to share it at all is not a
// step: the ways stand side by side on the expense, see ways.ts.

import { type Minor, unassigned } from "@nonbank/core";
import { type Draft, type Problem, type Way, draftPayers } from "./draft.ts";

/**
 * After a receipt: on to who had what, or back to the expense with its
 * total. Or that is asked under the receipt itself ("ask"): with a receipt
 * in hand an expense can be shared by what everyone had, and that this is
 * two turns away from the user's own expense nobody could know.
 */
export type Then = "split" | "done" | "ask";

export type Step =
  | { name: "scan"; then: Then }
  | { name: "receipt"; then: Then }
  | { name: "people" }
  | { name: "shares" }
  | { name: "items"; at: number }
  /** One line of the receipt: who shares it, and how. It is turned to from the items and from the review, and leads back there. */
  | { name: "line"; id: string }
  | { name: "review" }
  | { name: "payer" }
  | { name: "payers" }
  | { name: "paid" }
  | { name: "forPayer" }
  | { name: "forOther"; payer: string };

/**
 * Where a run begins: at what the way in the middle is about ("focus"), at
 * a receipt alone, at a photo of one that came from the bot's chat
 * ("photo"), or at what keeps the expense from being saved.
 */
export type Start = "focus" | "scan" | "photo" | "receipt" | Exclude<Problem, "amount">;

/**
 * Whether a run is over as soon as what the way asks is answered. It is
 * when it was opened to put right the shares, the items or who is in it:
 * who paid was said already and isn't asked again. It isn't when it walks
 * through everything, or when who paid is what is wrong.
 */
export function endsEarly(start: Start): boolean {
  return start === "people" || start === "unassigned" || start.startsWith("owed");
}

/**
 * The steps that leave the cats of the expense in sight: who is in it and
 * who paid are a list of people to tap, on a sheet under the plank they
 * stand on. Everything else needs the whole screen.
 */
/**
 * The people who are ticked, in the order they stand in the split. Whoever
 * was in it already keeps their place, and whoever is ticked now follows
 * them, in the order of the list. So a sixth person added to a receipt that
 * was handed out already is the sixth to be asked what they had, and not the
 * second because the list happens to rank them there; and a split made anew
 * stands in the order of the list, so the same people always share the odd
 * cent the same way.
 */
export function standing(before: readonly string[], ticked: readonly string[], list: readonly string[]): string[] {
  const known = new Set(list);
  const stayed = before.filter((id) => ticked.includes(id) && known.has(id));
  return [...stayed, ...list.filter((id) => ticked.includes(id) && !stayed.includes(id))];
}

/**
 * The step that takes a receipt in is a sheet over the expense, not a
 * screen: it is two or three buttons, and at the bottom of the screen a
 * thumb reaches them. What it reads opens as a screen of its own.
 */
export function isSheet(step: Step): boolean {
  return step.name === "scan";
}

export function isLow(step: Step): boolean {
  return step.name === "people" || step.name === "payer" || step.name === "payers" || step.name === "forPayer" || step.name === "forOther";
}

export const stepKey = (step: Step): string =>
  step.name === "items" ? `items${step.at}` : step.name === "line" ? `line${step.id}` : step.name === "forOther" ? `for${step.payer}` : step.name;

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
 * ones under it are where "back" leads. `way` is the one in the middle of
 * the expense: while nobody is in it yet, the draft alone doesn't tell.
 */
export function firstSteps(draft: Draft, way: Way, total: Minor, start: Start): Step[] {
  // A receipt just read may be the user's own, or shared by its items. Where a way was chosen that has nothing to do with items, it only
  // brings the amount; and one that is opened to be corrected leads back to where it was opened.
  if (start === "scan") return [{ name: "scan", then: way === "own" || way === "equal" ? "ask" : "done" }];
  if (start === "receipt") return [{ name: "receipt", then: "done" }];
  // A photo sent to the bot to be split: read it, then on to who had what.
  if (start === "photo") return [{ name: "scan", then: "split" }];
  if (way === "for") return [{ name: "forPayer" }];
  // By items there is nothing to hand out before there is a receipt.
  if (way === "items" && draft.lines.length === 0) return [{ name: "scan", then: "split" }];
  // Nobody is in it yet: that comes first, whatever else is missing.
  if (start === "people" || draft.people.length === 0) return [{ name: "people" }];

  // Whatever is wrong, the run opens at what the way itself asks: the shares, the items, or who is in it. What is wrong with
  // who paid is put right where that is asked, which comes after: the shares are in sight first, then who paid how much.
  const steps = [{ name: "people" } as Step, ...between(draft, total)];
  if (way === "items") {
    const open = unassigned(draft.lines, draft.people).length;
    const items = draft.lines.filter((line) => line.kind === "item").length;
    // Nothing handed out yet: from the first person. Something left over: the last one can take it.
    if (open === items) return [{ name: "people" }, { name: "items", at: 0 }];
    if (open > 0) return steps.slice(0, -1);
  }
  return steps;
}
