import type { Database } from "sql.js";
import initSqlJs from "sql.js/dist/sql-asm.js";
import { type Db, type Statement, positional } from "@nonbank/server";

/** What makes the Mini App's tables, step by step: the first nine steps are of the iPhone app. */
const TABLES = import.meta.glob<string>("../../../backend/migrations/00[1-9][0-9]_*.sql", { query: "?raw", import: "default", eager: true });

/** An empty database with the Mini App's tables, in the browser's memory. */
export async function memoryDatabase(): Promise<Db> {
  const { Database: Sqlite } = await initSqlJs();
  const sqlite: Database = new Sqlite();
  for (const name of Object.keys(TABLES).sort()) sqlite.exec(TABLES[name]!);

  const select = (sql: string, params: Statement["params"]) => {
    const query = positional(sql, params);
    const statement = sqlite.prepare(query.sql, query.values);
    const rows: unknown[] = [];
    while (statement.step()) rows.push(statement.getAsObject());
    statement.free();
    return rows;
  };
  const run = ({ sql, params }: Statement) => {
    const query = positional(sql, params);
    sqlite.run(query.sql, query.values);
    return sqlite.getRowsModified();
  };
  return {
    all: async (sql, params) => select(sql, params) as never,
    get: async (sql, params) => (select(sql, params)[0] ?? null) as never,
    run: async (sql, params) => run({ sql, params }),
    batch: async (statements) => {
      sqlite.run("BEGIN");
      try {
        const changes = statements.map(run);
        sqlite.run("COMMIT");
        return changes;
      } catch (error) {
        sqlite.run("ROLLBACK");
        throw error;
      }
    },
  };
}
