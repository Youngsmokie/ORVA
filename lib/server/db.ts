import "server-only";
import fs from "node:fs";
import { SCHEMA_SQL } from "./schema-sql";
import { dataDir, getDatabaseUrl } from "./runtime-config";
import { friendlyDbError, inspectDatabaseUrl } from "./db-url";

export type Row = Record<string, any>;

export interface Queryable {
  query<T = Row>(sql: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }>;
}

export interface Db extends Queryable {
  kind: "pglite" | "postgres";
  label: string;
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  info(): Promise<{ version: string; database: string }>;
}

type Cache = { key: string; db: Db; ready: Promise<void> };
const g = globalThis as unknown as { __orvaDb?: Cache };

function normalizePgResult(r: { rows: any[]; rowCount?: number | null; affectedRows?: number }): { rows: any[]; rowCount: number } {
  return { rows: r.rows ?? [], rowCount: r.rowCount ?? r.affectedRows ?? (r.rows?.length ?? 0) };
}

async function createPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  // Uses data/pglite locally and the OS temp dir on serverless hosts (read-only project dir).
  const dir = dataDir("pglite");
  // PGlite creates its root directory non-recursively, so ensure the parent exists first.
  fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  await pg.waitReady;

  // PGlite is a single-connection engine: serialise every statement so a query from
  // one request can never run inside another request's transaction.
  let chain: Promise<unknown> = Promise.resolve();
  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  const db: Db = {
    kind: "pglite",
    label: "PGlite (embedded PostgreSQL, local data/pglite)",
    query(sql, params = []) {
      return enqueue(async () => normalizePgResult((await pg.query(sql, params)) as any));
    },
    exec(sql) {
      return enqueue(async () => {
        await pg.exec(sql);
      });
    },
    tx(fn) {
      return enqueue(async () => {
        const tx: Queryable = {
          async query(sql, params = []) {
            return normalizePgResult((await pg.query(sql, params)) as any);
          },
        };
        await pg.exec("BEGIN");
        try {
          const result = await fn(tx);
          await pg.exec("COMMIT");
          return result;
        } catch (err) {
          try {
            await pg.exec("ROLLBACK");
          } catch {
            /* ignore rollback failure */
          }
          throw err;
        }
      });
    },
    async close() {
      await enqueue(async () => {
        await pg.close();
      });
    },
    async info() {
      const r = await db.query<{ version: string; database: string }>(
        "select version() as version, current_database() as database",
      );
      return r.rows[0];
    },
  };
  return db;
}

async function createPostgres(connectionString: string): Promise<Db> {
  const check = inspectDatabaseUrl(connectionString);
  if (!check.ok) throw new Error(`Invalid database URL: ${check.error}`);
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX || 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    ssl: check.ssl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on("error", (err) => {
    console.error("[orva:db] idle postgres client error", err.message);
  });

  const db: Db = {
    kind: "postgres",
    label: "Supabase Postgres (DATABASE_URL)",
    async query(sql, params = []) {
      try {
        const r = await pool.query(sql, params);
        return normalizePgResult(r as any);
      } catch (err) {
        throw new Error(friendlyDbError(err, connectionString));
      }
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const q: Queryable = {
          async query(sql, params = []) {
            const r = await client.query(sql, params);
            return normalizePgResult(r as any);
          },
        };
        const result = await fn(q);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          /* ignore */
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
    async info() {
      const r = await db.query<{ version: string; database: string }>(
        "select version() as version, current_database() as database",
      );
      return r.rows[0];
    },
  };
  return db;
}

async function initDb(key: string): Promise<Db> {
  const db = key === "local" ? await createPglite() : await createPostgres(key);
  // Never run schema DDL or seeds during `next build` prerendering. Production
  // schema changes must happen at runtime (or via explicit migrations), not as a
  // side effect of generating static pages.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    await db.exec(SCHEMA_SQL);
    // Seeds run once schema exists. Dynamic import avoids a static circular dependency.
    const seed = await import("./seed");
    await seed.bootstrapSeed(db);
    await seed.syncDemoProductPhotos(db);
    await seed.syncExpandedCatalog(db);
  }
  return db;
}

/** Returns the process-wide database handle, initialising schema + seeds on first use. */
export async function getDb(): Promise<Db> {
  const dbKey = getDatabaseUrl() || "local";
  const cached = g.__orvaDb;
  if (cached && cached.key === dbKey) {
    await cached.ready;
    return cached.db;
  }
  const dbPromise = (async () => {
    if (cached) {
      try {
        await cached.db.close();
      } catch {
        /* ignore */
      }
    }
    return initDb(dbKey);
  })();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const entry: any = { key: dbKey, db: null, ready: null };
  entry.ready = dbPromise.then((resolved: Db) => {
    entry.db = resolved;
  });
  g.__orvaDb = entry as Cache;
  try {
    await entry.ready;
  } catch (err) {
    if (g.__orvaDb === entry) g.__orvaDb = undefined;
    throw err;
  }
  return entry.db as Db;
}

/** Close and drop the cached handle (used after changing database configuration). */
export async function resetDb(): Promise<void> {
  const cached = g.__orvaDb;
  g.__orvaDb = undefined;
  if (cached) {
    try {
      await cached.ready.catch(() => undefined);
      if (cached.db) await cached.db.close();
    } catch {
      /* ignore */
    }
  }
}

export function isLocalDbKey(key: string | null): boolean {
  return !key || key === "local";
}
