import { describe, expect, it } from "vitest";
import { TOKENS, WRAPPED_SOL, solanaAccounts } from "../../src/chains/index.ts";
import { fromBase58, toBase58 } from "../../src/chains/bytes.ts";
import { LATER_TOKEN_PROGRAM, TOKEN_PROGRAM, derived, onCurve, tokenAccount } from "../../src/chains/solana.ts";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Pools of exchanges, which programs hold and nobody has a key to, with where they really keep their tokens: read off block 487548047. */
const REAL = [
  ["E24cZ8FwoUwqZWD9zgWHNRKKG4S3QCiuD2U2DtsBbbdb", WRAPPED_SOL, "6sd6NaL4d8bkRGYtABL1mqjskvDyg67DxK93DDbntgxN"],
  ["Hst3grmE2ykeAofHGugGrxJtp2yY8STTQyBbDXSxgw42", WRAPPED_SOL, "ACEBdVZx2p7DotfZ2mFem4SZ8q8KbtvGS7So8zhshGiT"],
  ["AvnjAe6rFSwwFyhZCVgmsmqkPHLupJqAQnzN3QHad2gs", USDC, "3GurmTktSp9sdV3hsLzEiaGG6nSw2DvzqKJicCiVMvV1"],
  ["EHcege7dok1iYs7SxL2XzDPvhg6XzMVcx2V5SkMUurJP", USDC, "34WpFzQ1WE2nDLLEKJuvCXxapL7ak6CigJS8Ks5NDo5K"],
] as const;

describe("where a wallet of Solana keeps a token", () => {
  it("follows from the wallet and the token, and is where the network has it", () => {
    for (const [owner, token, at] of REAL) expect(tokenAccount(owner, token, TOKEN_PROGRAM)).toBe(at);
    // Kept by the later program, it is another place.
    expect(tokenAccount(REAL[0][0], REAL[0][1], LATER_TOKEN_PROGRAM)).not.toBe(REAL[0][2]);
  });

  it("is an address there can be no key to, unlike a wallet's", () => {
    for (const [owner, , at] of REAL) expect([owner, at].map((address) => onCurve(fromBase58(address)!))).toEqual([false, false]);
    // The key of the curve's own base point, and the one the app's demo made up.
    expect(onCurve(Uint8Array.from([0x58, ...Array.from({ length: 31 }, () => 0x66)]))).toBe(true);
    expect(onCurve(fromBase58("5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ")!)).toBe(true);
    // The first of the numbers that is no point's height.
    expect(onCurve(Uint8Array.from([2, ...Array.from({ length: 31 }, () => 0)]))).toBe(false);
  });

  it("is the first try that is off the curve, counted down from the highest", () => {
    const seed = Uint8Array.from("vault", (letter) => letter.charCodeAt(0));
    const program = fromBase58(TOKEN_PROGRAM)!;
    const address = derived([seed], program);
    expect([address.length, onCurve(address)]).toEqual([32, false]);
    expect(toBase58(derived([seed], program))).toBe(toBase58(address));
    expect(toBase58(derived([seed, seed], program))).not.toBe(toBase58(address));
  });

  it("is known for each of the tokens the app knows, nineteen of them: with the wallet itself, two questions of ten", () => {
    const mine = solanaAccounts("5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ");
    expect([mine.length, new Set(mine).size, Object.keys(TOKENS.sol).length]).toEqual([19, 19, 19]);
    expect(Object.keys(TOKENS.sol).map((mint) => fromBase58(mint)?.length)).toEqual(Array.from({ length: 19 }, () => 32));
  });
});
