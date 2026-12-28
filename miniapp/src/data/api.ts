import type { ErrorCode, Method, Result } from "@nonbank/server";
import { spoken } from "../i18n/index.ts";
import { within } from "../lib/within.ts";

export type FailureCode = ErrorCode | "offline" | "unauthorized" | "internal";

export class ApiFailure extends Error {
  readonly code: FailureCode;
  readonly detail: string;
  constructor(code: FailureCode, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ApiFailure";
    this.code = code;
    this.detail = detail;
  }
}

/** Calls a method of packages/server for the current user. Throws `ApiFailure`. */
export type Api = <M extends Method>(method: M, input?: Record<string, unknown>) => Promise<Result<M>>;

/** The time zone of this device by its name: "Europe/Belgrade". Empty where it isn't told. */
export const zone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";

const TIMEOUT_MS = 20_000;
/** Megabytes over a slow connection. */
const FILE_TIMEOUT_MS = 120_000;

/** The Worker, which checks Telegram's signature in the init data. */
export function httpApi(initData: string): Api {
  return async (method, input = {}) => {
    // A file is the body itself, and what it is called goes into the address: the
    // server passes megabytes on without reading them, see the Worker's readFile.
    const { file, ...about } = input;
    const upload = method === "file_send" && typeof file === "string";
    let response: Response;
    try {
      response = await fetch(upload ? `/v2/${method}?${new URLSearchParams(about as Record<string, string>)}` : `/v2/${method}`, {
        method: "POST",
        // The language the app speaks goes with every request: it is the one the bot then writes in. So does the time zone of the
        // phone: the picture a link is shown with has a day on it.
        headers: {
          "content-type": upload ? "text/plain;charset=utf-8" : "application/json", authorization: `tma ${initData}`, "x-language": spoken(), "x-zone": zone(),
        },
        body: upload ? file : JSON.stringify(input),
        signal: within(upload ? FILE_TIMEOUT_MS : TIMEOUT_MS),
      });
    } catch {
      throw new ApiFailure("offline");
    }
    const body = (await response.json().catch(() => null)) as { result?: unknown; error?: FailureCode; detail?: string } | null;
    if (response.ok && body && "result" in body) return body.result as never;
    throw new ApiFailure(body?.error ?? "internal", body?.detail);
  };
}

/**
 * One of the photos the user sent to the bot's chat. The Worker gets it
 * from Telegram with the bot's token and hands the bytes on; how many
 * photos came together is in a header.
 */
export function httpPhoto(initData: string): (id: string, n: number) => Promise<{ file: File; count: number }> {
  return async (id, n) => {
    let response: Response;
    try {
      response = await fetch("/v2/photo_get", {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${initData}` }, body: JSON.stringify({ id, n }),
        signal: within(FILE_TIMEOUT_MS),
      });
    } catch {
      throw new ApiFailure("offline");
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: FailureCode; detail?: string } | null;
      throw new ApiFailure(body?.error ?? "internal", body?.detail);
    }
    const type = response.headers.get("content-type") ?? "image/jpeg";
    const file = new File([await response.blob()], `receipt-${n + 1}.${type.split("/")[1] ?? "jpg"}`, { type });
    return { file, count: Number(response.headers.get("x-photos")) || 1 };
  };
}
