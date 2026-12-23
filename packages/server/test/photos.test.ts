import { beforeEach, describe, expect, it } from "vitest";
import type { Update } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
let boris: User;
beforeEach(() => {
  world = new World();
  [anna, boris] = [world.user(1, "Anna"), world.user(2, "Boris")];
});

type Message = NonNullable<Update["message"]>;
let sentSoFar = 0;
/** A message to the bot in a private chat. */
const message = (user: User, more: Partial<Message>): Update =>
  ({ message: { message_id: ++sentSoFar, from: user.telegram, chat: { id: user.telegram.id, type: "private" }, ...more } });
/** A photo as Telegram sends it: the same picture in several sizes. */
const photo = (name: string, sizes = [4_000, 40_000, 180_000]) => sizes.map((file_size, i) => ({ file_id: `${name}-${i}`, file_size, width: 90 * 2 ** i, height: 160 * 2 ** i }));
const refOf = (url: string | undefined) => new URL(url ?? "").searchParams.get("startapp")?.slice(2) ?? "";

describe("a photo sent to the bot", () => {
  it("is answered with a button that opens the app on it", async () => {
    await world.update(message(anna, { photo: photo("receipt") }));
    expect(world.sent).toHaveLength(1);
    const [answer] = world.sent;
    expect(answer).toMatchObject({ to: 1, replyTo: sentSoFar, text: "🧾 A receipt? I’ll read what is on it, and you say who had what." });
    expect(answer!.buttons).toEqual([{ text: "Split it", url: expect.stringMatching(/^https:\/\/t\.me\/test_bot\?startapp=f_[0-9A-Za-z]{16}$/) }]);
    // The largest size of it, and for the one who sent it only.
    const id = refOf(answer!.buttons[0]!.url);
    expect(await anna.call("photo_file", { id })).toEqual({ file: "receipt-2", count: 1 });
    expect(await anna.call("photo_file", { id, n: 0 })).toEqual({ file: "receipt-2", count: 1 });
    expect(await code(anna.call("photo_file", { id, n: 1 }))).toBe("not_found: photo");
    expect(await code(boris.call("photo_file", { id }))).toBe("not_found: photo");
    expect(await code(anna.call("photo_file", { id: "nosuchphoto00000" }))).toBe("not_found: photo");
    expect(await code(anna.call("photo_file", { id: "../etc" }))).toBe("bad_request: id");
    expect(await code(anna.call("photo_file", { id, n: 3 }))).toBe("bad_request: n");
    // Writing to the bot lets it write back, as with any message.
    expect(world.rows("SELECT id, can_write FROM users")).toEqual([{ id: 1, can_write: 1 }, { id: 2, can_write: 1 }]);
    expect(world.rows("SELECT event, n FROM stats WHERE event = 'photos'")).toEqual([{ event: "photos", n: 1 }]);
  });

  it("gets one answer for photos sent together, and they are read as one receipt of up to three parts", async () => {
    for (const name of ["top", "middle", "bottom", "extra"]) await world.update(message(anna, { photo: photo(name), media_group_id: "album-1" }));
    expect(world.sent).toHaveLength(1);
    const id = refOf(world.sent[0]!.buttons[0]!.url);
    expect(await Promise.all([0, 1, 2].map((n) => anna.call("photo_file", { id, n })))).toEqual([
      { file: "top-2", count: 3 }, { file: "middle-2", count: 3 }, { file: "bottom-2", count: 3 },
    ]);
    // Photos sent one by one are receipts of their own, and so is another album, or the same album number from someone else.
    await world.update(message(anna, { photo: photo("alone") }));
    await world.update(message(anna, { photo: photo("other"), media_group_id: "album-2" }));
    await world.update(message(boris, { photo: photo("his"), media_group_id: "album-1" }));
    expect(world.sent.map((sent) => sent.to)).toEqual([1, 1, 1, 2]);
    expect(await boris.call("photo_file", { id: refOf(world.sent[3]!.buttons[0]!.url) })).toEqual({ file: "his-2", count: 1 });
    expect(await anna.call("photo_file", { id })).toEqual({ file: "top-2", count: 3 });
  });

  it("may come as a file, when it is a picture", async () => {
    await world.update(message(anna, { document: { file_id: "scan-png", mime_type: "image/png", file_size: 900_000 } }));
    expect(await anna.call("photo_file", { id: refOf(world.sent[0]!.buttons[0]!.url) })).toEqual({ file: "scan-png", count: 1 });
    // Anything else gets no button: a document, a picture too large to be a receipt, a word.
    world.sent = [];
    await world.update(message(anna, { document: { file_id: "contract", mime_type: "application/pdf", file_size: 90_000 } }));
    await world.update(message(anna, { document: { file_id: "poster", mime_type: "image/png", file_size: 13_000_000 } }));
    await world.update(message(anna, { text: "hello" }));
    expect(world.sent).toEqual([]);
    expect(world.rows("SELECT count(*) AS n FROM photos")).toEqual([{ n: 1 }]);
  });

  it("is taken in a smaller size when the largest is too large", async () => {
    await world.update(message(anna, { photo: photo("huge", [4_000, 300_000, 14_000_000]) }));
    expect(await anna.call("photo_file", { id: refOf(world.sent[0]!.buttons[0]!.url) })).toEqual({ file: "huge-1", count: 1 });
  });

  it("is not looked at in a group, where the bot has no business", async () => {
    await world.update({ message: { message_id: 7, from: anna.telegram, chat: { id: -100, type: "group" }, photo: photo("party") } });
    expect([world.sent, world.rows("SELECT id FROM photos")]).toEqual([[], []]);
  });

  it("can be opened for a day, and is forgotten after it", async () => {
    await world.update(message(anna, { photo: photo("receipt") }));
    const id = refOf(world.sent[0]!.buttons[0]!.url);
    world.wait(86_000);
    expect(await anna.call("photo_file", { id })).toEqual({ file: "receipt-2", count: 1 });
    world.wait(500);
    expect(await code(anna.call("photo_file", { id }))).toBe("not_found: photo");
    // The row itself goes with the next photo anyone sends.
    expect(world.rows("SELECT id FROM photos")).toHaveLength(1);
    await world.update(message(boris, { photo: photo("new") }));
    expect(world.rows<{ user_id: number }>("SELECT user_id FROM photos")).toEqual([{ user_id: 2 }]);
  });

  it("goes with the account of whoever sent it", async () => {
    await world.update(message(anna, { photo: photo("receipt") }));
    await world.update(message(boris, { photo: photo("his") }));
    await anna.call("me_delete", { confirm: true });
    expect(world.rows<{ user_id: number }>("SELECT user_id FROM photos")).toEqual([{ user_id: 2 }]);
  });
});
