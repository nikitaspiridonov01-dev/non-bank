// Why a photo of a receipt could not be read. In a file of its own: a screen
// that only has to say so needs none of the reader (see ../../package.json).

export type ReadFailure =
  /** The photo could not be made into a JPEG. */
  | "badImage"
  | "network"
  /** Today's limit is used up; `resetAt` says until when. */
  | "rateLimited"
  /** No model could answer; `attempts` says what each one said. */
  | "providersUnavailable"
  /** Any other refusal; `status` has the HTTP status. */
  | "badStatus"
  | "badResponse"
  /** Something `read` wasn't expected to throw; see `cause`. */
  | "unexpected";

/** Why a photo could not be read. The message is for logs; screens go by `reason`. */
export class ReceiptReadError extends Error {
  readonly reason: ReadFailure;
  readonly status: number | null;
  readonly resetAt: Date | null;
  readonly attempts: readonly string[];

  constructor(
    reason: ReadFailure,
    details: {
      message?: string;
      status?: number;
      resetAt?: Date | null;
      attempts?: readonly string[];
      cause?: unknown;
    } = {},
  ) {
    super(details.message ?? reason, { cause: details.cause });
    this.name = "ReceiptReadError";
    this.reason = reason;
    this.status = details.status ?? null;
    this.resetAt = details.resetAt ?? null;
    this.attempts = details.attempts ?? [];
  }
}
