import type { ErrorCode, Method, Result } from "@nonbank/server";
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
        headers: { "content-type": upload ? "text/plain;charset=utf-8" : "application/json", authorization: `tma ${initData}` },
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
