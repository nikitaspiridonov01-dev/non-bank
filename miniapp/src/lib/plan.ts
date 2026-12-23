// A split that is made by itself: planned for a day ahead, or repeating.
// The server makes it at moments worked out here, on the user's device,
// which is the only place that knows their time zone.

import { type RepeatRule, ahead } from "@nonbank/core";
import type { Plan } from "@nonbank/server";

/** The time of day at which what was planned is added, and the bot writes about it. */
export const PLAN_TIME = "10:00";

/** A split a plan has made carries the plan in its id: "<plan>-<its minute>". See `runPlans` on the server. */
export const madeByPlan = (split: string): boolean => /^[0-9A-Za-z]{8,32}-[0-9a-z]{4,8}$/.test(split);

const midnight = (unix: number): Date => {
  const date = new Date(unix * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};
const seconds = (date: Date): number => Math.floor(date.getTime() / 1000);

/** The day of `date` has not come yet. */
export function isAhead(date: number | null, now: number): boolean {
  return date !== null && midnight(date) > midnight(now);
}

/** The moment of that day at which what was planned for it is added: a split, or an expense of one's own. */
export function onDay(date: number): number {
  const [hour, minute] = PLAN_TIME.split(":").map(Number) as [number, number];
  const day = midnight(date);
  return seconds(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute));
}

/**
 * What saving a split with this date and this rule comes to.
 *
 * A day that has come, today or before: the split itself is saved at once
 * (`first`), and a rule goes on after it. Nothing is ever made up for a
 * moment gone by, so a rule on an old expense starts with its next day.
 *
 * A day ahead: nothing now. The server makes the split on that day, and on
 * each day of the rule after it.
 */
export function planFor(date: number | null, rule: RepeatRule | null, now: number): { first: boolean; at: number[] } {
  if (date !== null && isAhead(date, now)) {
    // From that day on, that day included: the rule was chosen on it.
    return { first: false, at: rule ? ahead(rule, new Date((seconds(midnight(date)) - 60) * 1000)) : [onDay(date)] };
  }
  if (!rule) return { first: true, at: [] };
  // Not again on the day the split itself is of.
  const day = midnight(date ?? now);
  const end = seconds(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) - 1;
  return { first: true, at: ahead(rule, new Date(Math.max(now, end) * 1000)) };
}

/**
 * More moments for a repeating plan, when fewer than half of what is sent
 * ahead are left; null while there are enough. The app asks this each time
 * it is opened: that is what keeps a plan going.
 */
export function moreMoments(plan: Pick<Plan, "rule" | "last">, now: number): number[] | null {
  if (!plan.rule) return null;
  const at = ahead(plan.rule, new Date(now * 1000));
  return plan.last < at[Math.floor(at.length / 2)]! ? at : null;
}

/** When a plan comes next: the server's moment, or for one that has run out, the next day of its rule. */
export function planNext(plan: Pick<Plan, "rule" | "next">, now: number): number {
  if (plan.next > 0) return plan.next;
  return plan.rule ? ahead(plan.rule, new Date(now * 1000))[0]! : now;
}
