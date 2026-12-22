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

/** The Worker, which checks Telegram's signature in the init data. */
export function httpApi(initData: string): Api {
  return async (method, input = {}) => {
    let response: Response;
    try {
      response = await fetch(`/v2/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `tma ${initData}` },
        body: JSON.stringify(input),
        signal: within(TIMEOUT_MS),
      });
    } catch {
      throw new ApiFailure("offline");
    }
    const body = (await response.json().catch(() => null)) as { result?: unknown; error?: FailureCode; detail?: string } | null;
    if (response.ok && body && "result" in body) return body.result as never;
    throw new ApiFailure(body?.error ?? "internal", body?.detail);
  };
}
