import { beforeEach, describe, expect, it } from "vitest";
import { BotError, MAX_FILE_SIZE, call } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

let world: World;
let anna: User;
beforeEach(() => {
  world = new World();
  anna = world.user(1, "Anna");
});

const SECRET = "Dentist-4711";
const json = { name: "non-bank-2026-12-22.json", kind: "export", file: `{"expenses":[{"title":"${SECRET}"}]}` };
const counted = () => Object.fromEntries(world.rows<{ event: string; n: number }>("SELECT event, n FROM stats").map(({ event, n }) => [event, n]));

describe("a file with the user's own data", () => {
  it("goes to their chat as a document and leaves nothing behind", async () => {
    expect(await anna.call("file_send", json)).toEqual({});
    expect(world.files).toEqual([{ to: 1, name: json.name, type: "application/json", text: json.file, caption: "📦 Your Non Bank data, as you asked." }]);
    expect(counted()).toMatchObject({ exports: 1 });

    // The database knows that a file was sent, and not a word of it.
    const tables = world.rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => name);
    expect(tables.length).toBeGreaterThan(5);
    for (const table of tables) expect(JSON.stringify(world.rows(`SELECT * FROM ${table}`))).not.toContain(SECRET);
  });

  it("is a table for a spreadsheet, or the monthly copy with its own words", async () => {
    // As bytes, the way it comes over the network.
    const file = new TextEncoder().encode("date,title\r\n2026-12-22,Кофе ☕\r\n");
    await anna.call("file_send", { name: "non-bank-2026-12-22.csv", kind: "copy", file });
    expect(world.files).toEqual([expect.objectContaining({ type: "text/csv", name: "non-bank-2026-12-22.csv", text: "date,title\r\n2026-12-22,Кофе ☕\r\n" })]);
    expect(world.files[0]!.caption).toContain("every month");
    expect(counted()).toMatchObject({ copies: 1 });
    expect(counted()).not.toHaveProperty("exports");
  });

  it("is splits written for another app, counted apart", async () => {
    const file = "Date,Description,Category,Cost,Currency,Anna,Boris\n\n2026-12-22,Coffee,General,4.00,EUR,2.00,-2.00\n\n";
    await anna.call("file_send", { name: "non-bank-splitwise-2026-12-22.csv", kind: "other", file });
    expect(world.files).toEqual([{
      to: 1, name: "non-bank-splitwise-2026-12-22.csv", type: "text/csv", text: file,
      caption: "📤 Your splits, written for another app. Open its import and choose this file.",
    }]);
    expect(counted()).toMatchObject({ exports_other: 1 });
    expect(counted()).not.toHaveProperty("exports");
  });

  it("has the name of a JSON or CSV file, a known kind and a text of a sane size", async () => {
    for (const name of ["", "copy", "copy.txt", "../copy.json", "a/b.json", "copy.json.exe", "co py.json", `${"x".repeat(49)}.json`, 5]) {
      expect(await code(anna.call("file_send", { ...json, name }))).toBe("bad_request: name");
    }
    expect(await code(anna.call("file_send", { ...json, kind: "else" }))).toBe("bad_request: kind");
    for (const file of ["", 5, null, ["a"], new Uint8Array(0), "x".repeat(MAX_FILE_SIZE + 1), new Uint8Array(MAX_FILE_SIZE + 1)]) {
      expect(await code(anna.call("file_send", { ...json, file }))).toBe("bad_request: file");
    }
    expect(world.calls).toEqual([]);
    expect(await anna.call("file_send", { ...json, file: new Uint8Array(MAX_FILE_SIZE).fill(32) })).toEqual({});
  });

  it("waits for the user to let the bot write", async () => {
    const quiet = world.user(2, "Boris", { allows_write_to_pm: false });
    expect(await code(quiet.call("file_send", json))).toBe("cant_write");
    expect(world.calls).toEqual([]);
    // Nothing was tried, so nothing has to be waited for.
    await quiet.call("me_save", { canWrite: true });
    expect(await quiet.call("file_send", json)).toEqual({});
    expect(world.files).toHaveLength(1);
  });

  it("learns from Telegram that the bot was blocked", async () => {
    const boris = world.user(2, "Boris", { allows_write_to_pm: false });
    await world.update({ message: { from: boris.telegram, chat: { id: 2, type: "private" }, text: "/start" } });
    world.calls = [];
    world.refuse = new BotError(403, "sendDocument: Forbidden: bot was blocked by the user");
    expect(await code(boris.call("file_send", json))).toBe("cant_write");
    expect(world.rows("SELECT can_write FROM users WHERE id = 2")).toEqual([{ can_write: 0 }]);
    expect((await boris.call("sync")).me.canWrite).toBe(false);
    // Asking again doesn't reach Telegram until they allow it.
    expect(await code(boris.call("file_send", json))).toBe("cant_write");
    expect(world.calls).toEqual(["sendDocument"]);
    expect(counted()).not.toHaveProperty("exports");

    // They unblock the bot: a moment later the file goes through, not after the whole pause.
    await world.update({ my_chat_member: { from: boris.telegram, chat: { type: "private" }, new_chat_member: { status: "member" } } });
    expect(await code(boris.call("file_send", json))).toBe("too_often");
    world.wait(2);
    expect(await boris.call("file_send", json)).toEqual({});
    expect(world.files).toHaveLength(1);
  });

  it("comes one at a time", async () => {
    await anna.call("file_send", json);
    expect(await code(anna.call("file_send", json))).toBe("too_often");
    world.wait(14);
    expect(await code(anna.call("file_send", { ...json, kind: "copy" }))).toBe("too_often");
    // Somebody else's file doesn't wait for Anna's.
    expect(await world.user(2, "Boris").call("file_send", json)).toEqual({});
    world.wait(1);
    expect(await anna.call("file_send", json)).toEqual({});
    expect(world.files.map((file) => file.to)).toEqual([1, 2, 1]);
    expect(counted()).toMatchObject({ exports: 3 });
  });

  it("says to try later when Telegram is busy, and fails aloud when Telegram is broken", async () => {
    world.refuse = new BotError(429, "sendDocument: Too Many Requests: retry after 7", 7);
    expect(await code(anna.call("file_send", json))).toBe("too_often");
    world.wait(15);
    world.refuse = new BotError(500, "sendDocument: Internal Server Error");
    // Not one of the answers the app knows what to do with: the Worker logs it and says "internal".
    await expect(anna.call("file_send", json)).rejects.toThrow(BotError);
    expect(world.files).toEqual([]);
    expect(counted()).not.toHaveProperty("exports");
    expect(world.rows("SELECT can_write FROM users WHERE id = 1")).toEqual([{ can_write: 1 }]);
  });

  it("can't be sent where there is no bot to send it", async () => {
    await anna.call("sync");
    expect(await code(call(world.platform, anna.telegram, "file_send", json))).toBe("not_found: bot");
  });
});
