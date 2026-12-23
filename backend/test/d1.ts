// Just enough of D1 on Node's own SQLite to run the Worker against its real
// migrations.

import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import type { DatabaseSync } from "node:sqlite";

// Loaded this way because this version of vite doesn't know the module yet.
const sqlite = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: typeof DatabaseSync };
const MIGRATIONS = new URL("../migrations/", import.meta.url).pathname;

/** `asked`: how many times the database was asked so far, a batch being once, the way Cloudflare counts them for its limit per run. */
export function testDatabase(): { d1: D1Database; raw: DatabaseSync; asked: () => number } {
  const raw = new sqlite.DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort()) raw.exec(readFileSync(MIGRATIONS + file, "utf8"));
  let asked = 0;

  type Value = string | number | null;
  const statement = (sql: string, values: Value[] = []) => ({
    bind: (...next: Value[]) => statement(sql, next),
    all: async () => { asked += 1; return { success: true, results: raw.prepare(sql).all(...values), meta: {} }; },
    first: async () => { asked += 1; return raw.prepare(sql).get(...values) ?? null; },
    run: async () => { asked += 1; return execute(sql, values); },
    execute: () => execute(sql, values),
  });
  const execute = (sql: string, values: Value[]) =>
    ({ success: true, results: [], meta: { changes: Number(raw.prepare(sql).run(...values).changes) } });

  const d1 = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      asked += 1;
      raw.exec("BEGIN");
      try {
        const results = statements.map((s) => s.execute());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { d1: d1 as unknown as D1Database, raw, asked: () => asked };
}
