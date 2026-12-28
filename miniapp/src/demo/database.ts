import type { Database } from "sql.js";
import initSqlJs from "sql.js/dist/sql-asm.js";
import { type Db, type Statement, positional } from "@nonbank/server";
import tables from "../../../backend/migrations/0010_miniapp.sql?raw";
import muted from "../../../backend/migrations/0011_miniapp_muted.sql?raw";
import named from "../../../backend/migrations/0012_miniapp_named.sql?raw";
import plans from "../../../backend/migrations/0013_miniapp_plans.sql?raw";
import photos from "../../../backend/migrations/0014_miniapp_photos.sql?raw";
import syncIndex from "../../../backend/migrations/0015_miniapp_sync_index.sql?raw";
import syncStamps from "../../../backend/migrations/0016_miniapp_sync_stamps.sql?raw";
import weights from "../../../backend/migrations/0017_miniapp_weights.sql?raw";
import debtLinks from "../../../backend/migrations/0018_miniapp_debt_links.sql?raw";
import usernames from "../../../backend/migrations/0019_miniapp_usernames.sql?raw";
import tips from "../../../backend/migrations/0020_miniapp_tips.sql?raw";
import details from "../../../backend/migrations/0021_miniapp_details.sql?raw";
import zones from "../../../backend/migrations/0022_miniapp_zones.sql?raw";
import groups from "../../../backend/migrations/0023_miniapp_groups.sql?raw";

/** An empty database with the Mini App's tables, in the browser's memory. */
export async function memoryDatabase(): Promise<Db> {
  const { Database: Sqlite } = await initSqlJs();
  const sqlite: Database = new Sqlite();
  sqlite.exec(tables);
  sqlite.exec(muted);
  sqlite.exec(named);
  sqlite.exec(plans);
  sqlite.exec(photos);
  sqlite.exec(syncIndex);
  sqlite.exec(syncStamps);
  sqlite.exec(weights);
  sqlite.exec(debtLinks);
  sqlite.exec(usernames);
  sqlite.exec(tips);
  sqlite.exec(details);
  sqlite.exec(zones);
  sqlite.exec(groups);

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
