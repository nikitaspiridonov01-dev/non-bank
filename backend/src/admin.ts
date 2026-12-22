// Gate for the `/v1/admin/*` routes.
//
// The admin routes are expensive — the provider probe fans one request out
// to every LLM provider and spends the shared free-tier quotas that
// `/v1/parse-receipt` lives on — so they answer only to a caller holding the
// `ADMIN_TOKEN` Worker secret, sent as `Authorization: Bearer <token>`.
//
// With the secret unset (the default) the routes are off: every caller gets
// the same 404 as an unknown path, so they can't be found by probing either.
// Set the secret (`wrangler secret put ADMIN_TOKEN`, 32+ random characters)
// only while the probe is needed, and delete it afterwards.

/// Shorter secrets are treated as unset: a guessable token would reopen the
/// routes it is meant to close.
export const MIN_ADMIN_TOKEN_LENGTH = 32;

/// Whether `req` carries the admin bearer token. Never throws.
export async function isAdminRequest(
  req: Request,
  token: string | undefined,
): Promise<boolean> {
  if (!token || token.length < MIN_ADMIN_TOKEN_LENGTH) return false;
  const match = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!match) return false;
  return sameSecret(match[1], token);
}

/// Constant-time comparison. Both sides are hashed to 32 bytes first, so
/// neither the token's length nor the position of the first wrong
/// character shows in the response time.
export async function sameSecret(given: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(given)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
