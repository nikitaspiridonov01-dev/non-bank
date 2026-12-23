import { Buffer } from "node:buffer";

// Bytes as base64, for a photo that goes to a model inside JSON.
//
// The runtime's own encoder does it: `btoa` takes only strings, and building
// one from the bytes by hand cost about 9 ms of processor time for a photo
// of 400 KB, of the 10 ms a request has on Cloudflare's free plan, and that
// again for every model tried. This way it is a fraction of a millisecond.
export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
}
