import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { brief, recognise, shown, tronAddress } from "../../src/chains/address.ts";
import { crc16, fromBase58, fromBase58Check, fromBase64, fromBech32, fromHex, sha256, toBase58, toBase58Check, toBase64Url, toHex } from "../../src/chains/bytes.ts";

const text = (value: string) => new TextEncoder().encode(value);

describe("the hash addresses are summed with", () => {
  it("is SHA-256", () => {
    expect(toHex(sha256(text("")))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(toHex(sha256(text("abc")))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("agrees with the platform's own for every length around a block's edge", () => {
    for (const length of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000]) {
      const data = randomBytes(length);
      expect(toHex(sha256(data))).toBe(createHash("sha256").update(data).digest("hex"));
    }
  });
});

describe("the alphabets", () => {
  it("base58 keeps leading zeros, and goes there and back", () => {
    expect(toBase58(Uint8Array.from([0, 0, 1]))).toBe("112");
    expect([...fromBase58("112")!]).toEqual([0, 0, 1]);
    for (let i = 0; i < 20; i++) {
      const bytes = randomBytes(1 + i * 3);
      expect(toHex(fromBase58(toBase58(bytes))!)).toBe(bytes.toString("hex"));
    }
    expect(fromBase58("0OIl")).toBeNull();
  });

  it("base58check writes the address of Bitcoin's first block from its key's hash", () => {
    const payload = fromHex("0062e907b15cbf27d5425399ebf6f0fb50ebb88f18")!;
    expect(toBase58Check(payload)).toBe("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    expect(toHex(fromBase58Check("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")!)).toBe("0062e907b15cbf27d5425399ebf6f0fb50ebb88f18");
    // One letter off.
    expect(fromBase58Check("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb")).toBeNull();
  });

  it("bech32 tells a valid address in either of its spellings, and which version it is", () => {
    expect(fromBech32("BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4")).toEqual({ prefix: "bc", version: 0, letters: 32 });
    expect(fromBech32("bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3")).toEqual({ prefix: "bc", version: 0, letters: 52 });
    expect(fromBech32("bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0")).toEqual({ prefix: "bc", version: 1, letters: 52 });
    // A wrong sum; mixed case; a later version in the first spelling.
    expect(fromBech32("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5")).toBeNull();
    expect(fromBech32("bc1qW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBeNull();
    expect(fromBech32("bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd")).toBeNull();
  });

  it("base64 reads both spellings and writes the one for links", () => {
    expect([...fromBase64("-_8A")!]).toEqual([251, 255, 0]);
    expect([...fromBase64("+/8A")!]).toEqual([251, 255, 0]);
    expect(toBase64Url(Uint8Array.from([251, 255, 0]))).toBe("-_8A");
    expect(fromBase64("abc")).toBeNull();
    expect(fromBase64("ab=c")).toBeNull();
  });

  it("CRC-16 is the XMODEM one", () => {
    expect(crc16(text("123456789"))).toBe(0x31c3);
  });
});

describe("telling what an address is of", () => {
  it("knows each family by how its addresses are written", () => {
    expect(recognise("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toEqual({ family: "btc", address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" });
    expect(recognise("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")?.family).toBe("btc");
    expect(recognise("BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4")).toEqual({ family: "btc", address: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" });
    expect(recognise("bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0")?.family).toBe("btc");
    expect(recognise("ltc1qjf8n6nv8uzywx6hqqv3fzzfufwy9vpq4pc24ml")?.family).toBe("ltc");
    expect(recognise("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")).toEqual({ family: "tron", address: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" });
    expect(recognise("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toEqual({ family: "evm", address: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045" });
    expect(recognise("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg")?.family).toBe("sol");
    expect(recognise("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")?.family).toBe("sol");
  });

  it("makes a Litecoin address of a key's hash the way Bitcoin's is made, under Litecoin's own first byte", () => {
    const address = toBase58Check(fromHex("3062e907b15cbf27d5425399ebf6f0fb50ebb88f18")!);
    expect(address[0]).toBe("L");
    expect(recognise(address)).toEqual({ family: "ltc", address });
  });

  it("reads a TON address in every spelling as the same account", () => {
    const raw = "0:83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8";
    expect(recognise("EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N")).toEqual({ family: "ton", address: raw });
    expect(recognise(raw.toUpperCase().replace("0:", "0:"))).toEqual({ family: "ton", address: raw });
    // Shown the way wallets write one now: it reads back as the same account.
    const friendly = shown({ family: "ton", address: raw });
    expect(friendly).toMatch(/^UQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xq/);
    expect(friendly).toHaveLength(48);
    expect(recognise(friendly)).toEqual({ family: "ton", address: raw });
    // The spelling with "+" and "/" is the same address.
    const master = "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe";
    const link = shown({ family: "ton", address: master });
    expect(recognise(link.replaceAll("-", "+").replaceAll("_", "/"))).toEqual({ family: "ton", address: master });
  });

  it("takes spaces around an address, and nothing that is one letter off", () => {
    expect(recognise("  0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045\n")?.family).toBe("evm");
    for (const wrong of [
      "", "hello", "0x123", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA9604", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb",
      "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u", "EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2M",
      // TON's test network.
      "kQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqKYH",
      // A segwit address of a network the app doesn't read.
      "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx",
    ]) expect(recognise(wrong), wrong).toBeNull();
  });

  it("writes an address short, and TRON's from the hex its index gives", () => {
    expect(brief({ family: "btc", address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" })).toBe("1A1zP1…vfNa");
    expect(brief({ family: "ton", address: "0:83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8" })).toMatch(/^UQCD39…/);
    expect(tronAddress("41a614f803b6fd780986a42c78ec9c7f77e6ded13c")).toBe("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
    expect(tronAddress("nonsense")).toBe("nonsense");
  });
});
