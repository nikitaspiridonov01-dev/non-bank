/** Named parameters, written as `:name` in the SQL. */
export type Params = Readonly<Record<string, string | number | null>>;

export interface Statement {
  sql: string;
  params?: Params;
}

/**
 * All the server needs from a database. `batch` is one transaction where the
 * platform has them (D1, SQLite). Telegram Serverless doesn't: there the
 * statements simply run one after another, so every batch is written to be
 * safe to stop at any point.
 */
export interface Db {
  all<T>(sql: string, params?: Params): Promise<T[]>;
  get<T>(sql: string, params?: Params): Promise<T | null>;
  /** Returns the number of rows changed. */
  run(sql: string, params?: Params): Promise<number>;
  batch(statements: readonly Statement[]): Promise<number[]>;
}

/**
 * Rewrites `:name` to `?1`, `?2`… for databases without named parameters.
 * SQL here must not have a colon anywhere else, string literals included.
 */
export function positional(sql: string, params: Params = {}): { sql: string; values: (string | number | null)[] } {
  const order = new Map<string, number>();
  const values: (string | number | null)[] = [];
  const text = sql.replace(/:([a-z_]\w*)/gi, (_, name: string) => {
    let place = order.get(name);
    if (place === undefined) {
      const value = params[name];
      if (value === undefined) throw new TypeError(`no value for :${name}`);
      values.push(value);
      order.set(name, (place = values.length));
    }
    return `?${place}`;
  });
  return { sql: text, values };
}

/** The parameters a statement uses. Databases refuse the ones it doesn't. */
export function pick(values: Params, names: readonly string[]): Params {
  return Object.fromEntries(names.map((name) => [name, values[name] ?? null]));
}
