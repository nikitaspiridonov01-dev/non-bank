import { ApiError } from "./errors.ts";

// Checks on what the app sends. Each reads one field and either returns a
// value of the right type or refuses the request naming the field.

export type Input = Readonly<Record<string, unknown>>;

export function object(value: unknown, field = "input"): Input {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw bad(field);
  return value as Input;
}

export function text(input: Input, field: string, max: number, { empty = false } = {}): string {
  const value = input[field];
  if (typeof value !== "string") throw bad(field);
  // Control characters have no place in names and titles and break bot messages.
  const clean = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
  if ((!clean && !empty) || clean.length > max) throw bad(field);
  return clean;
}

/**
 * A text of a few lines, for what is written to be read as it was written:
 * breaks between lines stay, any other control character becomes a space.
 * Empty is allowed: that is how such a text is taken away.
 */
export function lines(input: Input, field: string, max: number, most = 8): string {
  const value = input[field];
  if (typeof value !== "string") throw bad(field);
  const clean = value.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .split("\n").map((line) => line.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length > max || clean.split("\n").length > most) throw bad(field);
  return clean;
}

export function integer(input: Input, field: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const value = input[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) throw bad(field);
  return value;
}

export function oneOf<T extends string>(input: Input, field: string, values: readonly T[]): T {
  const value = input[field];
  if (!values.includes(value as T)) throw bad(field);
  return value as T;
}

export function list(input: Input, field: string, max: number): unknown[] {
  const value = input[field];
  if (!Array.isArray(value) || value.length > max) throw bad(field);
  return value;
}

export function matching(input: Input, field: string, pattern: RegExp): string {
  const value = input[field];
  if (typeof value !== "string" || !pattern.test(value)) throw bad(field);
  return value;
}

export function bad(field: string): ApiError {
  return new ApiError("bad_request", field);
}

/** Ids of splits and tokens: made by the app or by us, never by hand. */
export const ID = /^[0-9A-Za-z-]{8,64}$/;
export const PERSON = /^(u[1-9]\d{0,15}|p[0-9A-Za-z]{8,32})$/;
