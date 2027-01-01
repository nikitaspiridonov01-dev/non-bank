// The stickers with the user's own cat: the pictures that are kept in core
// are what the script draws, and the app gets a set of them from the bot
// (packages/server/src/stickers.ts) as the demo's world plays Telegram.

import { catStickers } from "@nonbank/core/stickers";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { type BotMessage, CAST, World } from "../src/demo/world.ts";

it("keeps in core the stickers its script draws: whoever changes a picture runs the script", () => {
  const script = fileURLToPath(new URL("../scripts/stickers.mjs", import.meta.url));
  // It says which sticker differs, and fails: that is the message of this test.
  const said = execFileSync(process.execPath, [script, "--check"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  expect(said).toContain("14 stickers in core are as drawn here");
}, 30_000);

describe("a set of stickers, asked for in the app", () => {
  let world: World;
  let messages: BotMessage[];
  beforeEach(async () => {
    world = await World.create(async (made) => void (await fill(made)));
    world.latency = 0;
    messages = [];
    world.messages.on((message) => void messages.push(message));
  });
  afterEach(() => world.close());

  /** A picture as the world keeps it: the address of the very bytes. */
  const link = (png: Uint8Array) => `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

  it("is made by the bot once, of the pictures of that person's own cat, and is the same one ever after", async () => {
    const alex = world.store("alex");
    await alex.start();
    const url = await alex.stickerSet();
    expect(url).toMatch(/^https:\/\/t\.me\/addstickers\/cat_[a-z0-9]{12}_by_nonbank_bot$/);
    const set = world.stickers(url)!;
    expect(set.title).toBe("My cat · @nonbank_bot");
    expect(set.pictures).toEqual(catStickers("u1001").map(({ png }) => link(png)));
    expect(set.pictures).toHaveLength(14);
    // Asked again, on this device or on another: nothing new is made.
    expect(await alex.stickerSet()).toBe(url);
    const elsewhere = new Store({ api: world.api(CAST.alex), user: CAST.alex, ...world.storage("alex"), fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error("no scanner"); } });
    await elsewhere.start();
    expect(await elsewhere.stickerSet()).toBe(url);
    // The app opens the set itself: the bot has nothing to write about it.
    expect(messages).toEqual([]);
  });

  it("is everyone's own: another person gets another set, with another cat", async () => {
    const [alex, boris] = [world.store("alex"), world.store("boris")];
    await Promise.all([alex.start(), boris.start()]);
    const [his, theirs] = [await alex.stickerSet(), await boris.stickerSet()];
    expect(theirs).not.toBe(his);
    expect(world.stickers(theirs)!.pictures).toEqual(catStickers("u1003").map(({ png }) => link(png)));
    expect(world.stickers(theirs)!.pictures.filter((picture, at) => picture === world.stickers(his)!.pictures[at])).toEqual([]);
  });

  it("knows a link to a set only when the bot has made that set", () => {
    expect(world.stickers("https://t.me/addstickers/cat_000000000000_by_nonbank_bot")).toBeNull();
    expect(world.stickers("https://t.me/nonbank_bot")).toBeNull();
  });

  it("goes where the app is told to go with it: to Telegram, or to what stands for it in the demo", async () => {
    const seen: string[] = [];
    const alex = world.store("alex", { stickers: (url) => void seen.push(url) });
    await alex.start();
    expect(world.store("boris").onStickers).toBeUndefined();
    const url = await alex.stickerSet();
    alex.onStickers!(url);
    expect(seen).toEqual([url]);
  });
});
