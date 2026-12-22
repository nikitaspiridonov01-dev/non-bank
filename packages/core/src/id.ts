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
