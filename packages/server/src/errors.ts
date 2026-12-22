export type ErrorCode =
  /** The request itself is wrong; `detail` says where. */
  | "bad_request"
  | "not_found"
  /** Someone saved a newer version; the app has to load it first. */
  | "conflict"
  /** The person takes part in a split and can't be removed. */
  | "in_use"
  | "invite_expired"
  /** Somebody else has already said "that's me". */
  | "taken"
  | "too_often"
  /** The bot may not write to this user: they have to allow it first. */
  | "cant_write"
  | "unknown_method";

/** Something the app has to handle. Anything else thrown is a bug. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly detail: string;
  constructor(code: ErrorCode, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ApiError";
    this.code = code;
    this.detail = detail;
  }
}
