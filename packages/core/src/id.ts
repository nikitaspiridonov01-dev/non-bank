const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * A random id of letters and digits, safe in links and in Telegram's
 * `startapp`. `random` fills an array with random bytes.
 */
export function randomId(length: number, random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array): string {
  let id = "";
  while (id.length < length) {
    for (const byte of random(new Uint8Array(length * 2))) {
      // 248 = 4 × 62: above it some characters would come up more often.
      if (byte < 248 && id.length < length) id += ALPHABET[byte % 62];
    }
  }
  return id;
}

/**
 * The same id for the same parts, on every platform: for a row there may be
 * only one of. Letters and digits after `prefix`. Not a secret: anyone who
 * knows the parts can work it out.
 */
export function stableId(prefix: string, ...parts: readonly string[]): string {
  const text = parts.join("\n");
  return prefix + [1, 2].map((seed) => hash53(text, seed).toString(36).padStart(11, "0")).join("");
}

/** 53 bits that spread well (cyrb53). */
function hash53(text: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
