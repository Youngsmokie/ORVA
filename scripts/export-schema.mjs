import fs from "node:fs";
const src = fs.readFileSync("lib/server/schema-sql.ts", "utf8");
const start = src.indexOf("export const SCHEMA_SQL");
const open = src.indexOf("`", start);
const close = src.indexOf("`;", open);
if (close < 0) throw new Error("Could not locate SCHEMA_SQL template literal");
let sql = src.slice(open + 1, close).trim();
if (sql.length < 5000) throw new Error("Schema SQL looks too short: " + sql.length);

// Resolve helper constants referenced inside SCHEMA_SQL (e.g. ${SYNC_ORDER_NUMBER_SEQ_SQL})
// so the generated migration is plain, runnable SQL.
sql = sql.replace(/\$\{([A-Z0-9_]+)\}/g, (_m, name) => {
  const re = new RegExp("export const " + name + " = /\\* sql \\*/ `([\\s\\S]*?)`;");
  const hit = src.match(re);
  if (!hit) throw new Error(`SCHEMA_SQL interpolates \${${name}} but no SQL constant with that name was found`);
  return hit[1].trim();
});
if (/\$\{/.test(sql)) throw new Error("Unresolved interpolation left in generated schema SQL");
const out = `-- ORVA marketplace schema (migration 0001)
-- Generated from lib/server/schema-sql.ts — the same idempotent DDL the app applies on boot.
-- Run this first in the Supabase SQL editor or with the Supabase CLI.
-- Safe to re-run: every statement is idempotent.

BEGIN;

${sql}

COMMIT;
`;
fs.mkdirSync("supabase/migrations", { recursive: true });
fs.writeFileSync("supabase/migrations/0001_init.sql", out);
console.log("wrote supabase/migrations/0001_init.sql", out.length, "bytes");
