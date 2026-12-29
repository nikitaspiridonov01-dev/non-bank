// On Solana an address holds the network's own coin and nothing else. Every
// token it has is kept in an account of its own, whose address follows from
// the owner's and the token's: whoever knows those two can tell where to
// look. It is also where a token is sent to, and such a transfer doesn't
// name the owner at all.

import { fromBase58, sha256, toBase58 } from "./bytes.ts";

/** The program that keeps most tokens, and the later one, which keeps those made since. */
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const LATER_TOKEN_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/** The program that makes the accounts whose addresses follow from their owner's. */
const ACCOUNT_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

const P = 2n ** 255n - 19n;

function power(base: bigint, exponent: bigint): bigint {
  let out = 1n;
  let square = base % P;
  for (let left = exponent; left > 0n; left >>= 1n) {
    if (left & 1n) out = (out * square) % P;
    square = (square * square) % P;
  }
  return out;
}

/** What makes the curve this one: −121665/121666. */
const D = ((P - 121665n) * power(121666n, P - 2n)) % P;

/**
 * Whether 32 bytes are a point of the curve the keys of Solana are on. A
 * wallet's address is one, with a key to it; the address of an account that
 * a program made is chosen so that it isn't, and there can be no key.
 */
export function onCurve(bytes: Uint8Array): boolean {
  let y = 0n;
  // The highest bit is no part of the number: it says which of two points is meant.
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i]! & 0x7f : bytes[i]!);
  const yy = (y * y) % P;
  // There is a point at this height when (y² − 1) / (d·y² + 1) is a square: and it is one just when the two multiplied are.
  const product = ((yy + P - 1n) * (D * yy + 1n)) % P;
  return power(product, (P - 1n) / 2n) !== P - 1n;
}

const MARK = Uint8Array.from("ProgramDerivedAddress", (letter) => letter.charCodeAt(0));

/** The address a program has for what the seeds name. */
export function derived(seeds: readonly Uint8Array[], program: Uint8Array): Uint8Array {
  const length = seeds.reduce((sum, seed) => sum + seed.length, 0);
  const all = new Uint8Array(length + 1 + program.length + MARK.length);
  let at = 0;
  for (const seed of seeds) {
    all.set(seed, at);
    at += seed.length;
  }
  all.set(program, length + 1);
  all.set(MARK, length + 1 + program.length);
  for (let bump = 255; bump >= 0; bump--) {
    all[length] = bump;
    const address = sha256(all);
    if (!onCurve(address)) return address;
  }
  // Every other try is good: there is no such address.
  throw new Error("no address off the curve");
}

/** Where an address keeps a token. `owner`, `token` and `program` are addresses. */
export function tokenAccount(owner: string, token: string, program: string): string {
  return toBase58(derived([owner, program, token].map((address) => fromBase58(address)!), fromBase58(ACCOUNT_PROGRAM)!));
}
