// The lock on a copy. Everything here is what browsers, Cloudflare's Worker
// and Node have in common; as this package knows none of them, what is used
// of it is described here.

interface Key { readonly type: string }
interface How { name: "AES-GCM"; iv: Uint8Array<ArrayBuffer>; additionalData: Uint8Array<ArrayBuffer> }
declare const crypto: {
  getRandomValues(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
  subtle: {
    digest(name: "SHA-256", data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
    importKey(format: "raw", key: ArrayBuffer, name: "AES-GCM", readable: false, uses: ("encrypt" | "decrypt")[]): Promise<Key>;
    encrypt(how: How, key: Key, data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
    decrypt(how: How, key: Key, data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
  };
};
declare const TextEncoder: new () => { encode(text: string): Uint8Array<ArrayBuffer> };
declare const TextDecoder: new () => { decode(bytes: Uint8Array<ArrayBuffer>): string };
declare const btoa: (bytes: string) => string;
declare const atob: (text: string) => string;
interface Through {
  readable: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array<ArrayBuffer> }> } };
  writable: { getWriter(): { write(bytes: Uint8Array<ArrayBuffer>): Promise<void>; close(): Promise<void> } };
}
declare const CompressionStream: (new (format: "deflate-raw") => Through) | undefined;
declare const DecompressionStream: new (format: "deflate-raw") => Through;

/** The secret in an address: letters and digits, 131 bits of chance. */
export const ACCESS_SECRET = /^[0-9A-Za-z]{22}$/;
export const ACCESS_SECRET_LENGTH = 22;
/** What the server knows a copy by, and a mark of what is in a part of it. */
export const ACCESS_ID = /^[0-9a-f]{40}$/;
export const ACCESS_MARK = /^[0-9a-f]{24}$/;
/** A locked part: how it was packed, and the bytes. */
export const ACCESS_SEALED = /^[zj][A-Za-z0-9+/]+={0,2}$/;

/** Random bytes a part is locked with: new ones every time. */
const IV = 12;

const bytesOf = (text: string) => new TextEncoder().encode(text);
const digest = (text: string) => crypto.subtle.digest("SHA-256", bytesOf(text));
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** What the server knows the copy by. The secret can't be told from it. */
export async function accessId(secret: string): Promise<string> {
  return hex(await digest(`non-bank/access/id\n${secret}`)).slice(0, 40);
}

export interface Lock {
  id: string;
  /** Changes with what is in a part. Without the secret nobody can tell from it what that is, or whether two people have the same. */
  mark: (part: string, text: string) => Promise<string>;
  seal: (part: string, text: string) => Promise<string>;
  /** Rejects when it was locked with another secret, or is another part. */
  open: (part: string, sealed: string) => Promise<string>;
}

export async function lockOf(secret: string): Promise<Lock> {
  const key = await crypto.subtle.importKey("raw", await digest(`non-bank/access/key\n${secret}`), "AES-GCM", false, ["encrypt", "decrypt"]);
  // The name of the part is locked in with it: one can't be passed off as another.
  const how = (part: string, iv: Uint8Array<ArrayBuffer>): How => ({ name: "AES-GCM", iv, additionalData: bytesOf(part) });
  return {
    id: await accessId(secret),
    mark: async (part, text) => hex(await digest(`non-bank/access/mark\n${secret}\n${part}\n${text}`)).slice(0, 24),
    seal: async (part, text) => {
      const plain = bytesOf(text);
      const small = await packed(plain);
      const iv = crypto.getRandomValues(new Uint8Array(IV));
      const locked = new Uint8Array(await crypto.subtle.encrypt(how(part, iv), key, small ?? plain));
      return (small ? "z" : "j") + toBase64(join([iv, locked]));
    },
    open: async (part, sealed) => {
      const bytes = fromBase64(sealed.slice(1));
      const plain = new Uint8Array(await crypto.subtle.decrypt(how(part, bytes.slice(0, IV)), key, bytes.slice(IV)));
      return new TextDecoder().decode(sealed.startsWith("z") ? await through(plain, new DecompressionStream("deflate-raw")) : plain);
    },
  };
}

/** Lists of expenses pack to a fifth. Null on a phone that can't (iOS before 16.4): there they go as they are. */
async function packed(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    return await through(bytes, new CompressionStream("deflate-raw"));
  } catch {
    return null;
  }
}

async function through(bytes: Uint8Array<ArrayBuffer>, stream: Through): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter();
  // What goes wrong on the way in is told on the way out.
  void writer.write(bytes).catch(() => {});
  void writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let part = await reader.read(); !part.done; part = await reader.read()) if (part.value) parts.push(part.value);
  return join(parts);
}

function join(parts: readonly Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** So many bytes at a time: a function takes only so many arguments. */
const AT_A_TIME = 8192;

function toBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += AT_A_TIME) text += String.fromCharCode(...bytes.subarray(at, at + AT_A_TIME));
  return btoa(text);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bytes = atob(text);
  const out = new Uint8Array(bytes.length);
  for (let at = 0; at < bytes.length; at++) out[at] = bytes.charCodeAt(at);
  return out;
}
