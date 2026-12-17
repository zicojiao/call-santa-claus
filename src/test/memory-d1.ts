import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A minimal in-memory D1 stand-in for tests, running the real migration SQL. */
export function memoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const migrations = join(__dirname, "../db/migrations");
  for (const name of readdirSync(migrations).sort()) sqlite.exec(readFileSync(join(migrations, name), "utf8"));
  const statement = (sql: string, params: unknown[] = []): D1PreparedStatement => ({
    bind: (...values: unknown[]) => statement(sql, values.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value)),
    first: async () => (sqlite.prepare(sql).get(...(params as never[])) ?? null) as never,
    run: async () => {
      const result = sqlite.prepare(sql).run(...(params as never[]));
      return { success: true, results: [], meta: { changes: Number(result.changes) } } as never;
    },
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...(params as never[])), meta: {} }) as never,
    raw: async () => sqlite.prepare(sql).all(...(params as never[])).map(row => Object.values(row)),
  }) as unknown as D1PreparedStatement;
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      sqlite.exec("BEGIN");
      try { const out = []; for (const s of statements) out.push(await s.run()); sqlite.exec("COMMIT"); return out; }
      catch (e) { sqlite.exec("ROLLBACK"); throw e; }
    },
    exec: async (sql: string) => { sqlite.exec(sql); return { count: 0, duration: 0 }; },
  } as unknown as D1Database;
}

export async function addUser(db: D1Database, id = "user-1") {
  await db.prepare("INSERT INTO user (id, name, email, updated_at) VALUES (?1, 'Sender', ?2, 0)").bind(id, `${id}@example.com`).run();
  return id;
}
