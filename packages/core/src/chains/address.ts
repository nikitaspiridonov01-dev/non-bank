// Which network an address is of, told from how it is written. Each family
// of networks spells its addresses its own way, most with a sum at the end
// that a mistyped letter breaks: a typo is told before anything is asked.

import { crc16, fromBase58, fromBase58Check, fromBase64, fromBech32, fromHex, toBase58Check, toBase64Url, toHex } from "./bytes.ts";

/** Networks that spell an address the same way. "evm" is Ethereum and all that follow it: one address there is good on each. */
export type Family = "ton" | "btc" | "ltc" | "tron" | "evm" | "sol";

/** An address in the one spelling the app keeps it in: what two spellings of the same one both come to. */
export interface Recognised {
  family: Family;
  address: string;
}

/** The first byte of a base58check address says what it is of. */
const VERSIONS: Readonly<Record<number, Family>> = {
  // Bitcoin: to a key, to a script.
  0x00: "btc", 0x05: "btc",
  // Litecoin: to a key, to a script as it is written now.
  0x30: "ltc", 0x32: "ltc",
  0x41: "tron",
};

/** TON marks how an address is to be treated in its first byte; both ways are the same account. Others are for its test network. */
const TON_TAGS = [0x11, 0x51];

/** Null for what is no address the app can read. */
export function recognise(text: string): Recognised | null {
  const typed = text.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(typed)) return { family: "evm", address: typed.toLowerCase() };
  if (/^(-1|0):[0-9a-fA-F]{64}$/.test(typed)) return { family: "ton", address: typed.toLowerCase() };
  if (/^[A-Za-z0-9+/_-]{48}$/.test(typed)) {
    const bytes = fromBase64(typed);
    if (bytes && TON_TAGS.includes(bytes[0]!) && (bytes[1] === 0 || bytes[1] === 255) && crc16(bytes.subarray(0, 34)) === (bytes[34]! << 8 | bytes[35]!)) {
      return { family: "ton", address: `${bytes[1] === 0 ? "0" : "-1"}:${toHex(bytes.subarray(2, 34))}` };
    }
  }
  if (/^(bc|ltc)1/i.test(typed)) {
    const segwit = fromBech32(typed);
    // The first version has programs of twenty or thirty-two bytes, the one after it of thirty-two.
    const fits = segwit && (segwit.version === 0 ? segwit.letters === 32 || segwit.letters === 52 : segwit.letters === 52);
    return segwit && fits && (segwit.prefix === "bc" || segwit.prefix === "ltc")
      ? { family: segwit.prefix === "bc" ? "btc" : "ltc", address: typed.toLowerCase() } : null;
  }
  const checked = fromBase58Check(typed);
  if (checked?.length === 21 && VERSIONS[checked[0]!]) return { family: VERSIONS[checked[0]!]!, address: typed };
  // Solana has no sum to check: an address is a key of thirty-two bytes, and that is all that tells it.
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(typed) && fromBase58(typed)?.length === 32) return { family: "sol", address: typed };
  return null;
}

/**
 * An address as people know it. TON's is kept as the network itself writes
 * it, "0:83df…", and shown the way wallets show one, "UQ…"; the others are
 * kept as they are shown.
 */
export function shown({ family, address }: Recognised): string {
  if (family !== "ton") return address;
  const [chain = "0", hash = ""] = address.split(":");
  const bytes = new Uint8Array(36);
  bytes.set([0x51, chain === "0" ? 0 : 255]);
  bytes.set(fromHex(hash) ?? [], 2);
  const sum = crc16(bytes.subarray(0, 34));
  bytes.set([sum >> 8, sum & 255], 34);
  return toBase64Url(bytes);
}

/** Its beginning and its end, which is what people compare: "UQCD39…qB2N". */
export function brief(address: Recognised): string {
  const text = shown(address);
  return text.length <= 14 ? text : `${text.slice(0, 6)}…${text.slice(-4)}`;
}

/** TRON's own index writes addresses in hex, "41…"; everyone else writes them "T…". */
export function tronAddress(hex: string): string {
  const bytes = fromHex(hex);
  return bytes?.length === 21 ? toBase58Check(bytes) : hex;
}
