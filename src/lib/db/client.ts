import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA } from "./schema";
import { seedCatalog } from "./seed";

/**
 * Storage layer.
 *
 * The platform ships on SQLite (`node:sqlite`, no native build required). All
 * statements are plain SQLite SQL, so the same schema and queries run unchanged
 * on Cloudflare D1 when the app is deployed to the edge — only this module's
 * connection factory needs to switch to `env.DB`.
 */

type GlobalCache = typeof globalThis & { __orbitaiDb?: DatabaseSync };

const DB_PATH = process.env.ORBITAI_DB_PATH ?? path.join(process.cwd(), "data", "orbitai.db");

export function getDb(): DatabaseSync {
  const g = globalThis as GlobalCache;
  if (g.__orbitaiDb) return g.__orbitaiDb;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  g.__orbitaiDb = db;
  return db;
}

export function catalogEpoch(): number {
  const db = getDb();
  const row = db.prepare("SELECT value FROM meta WHERE key = 'catalog_epoch'").get() as
    | { value: string }
    | undefined;
  if (row) return Number(row.value);
  return Date.now();
}

/** Seed on first run; safe to call from any request handler. */
export function ensureSeeded(): void {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) AS n FROM objects").get() as { n: number };
  if (row.n > 0) return;
  seedCatalog(db, Date.now());
}

/** Rebuild the catalog around the current time (used by the sync endpoint). */
export function refreshCatalog(nowMs = Date.now()): { objects: number; conjunctions: number; ms: number } {
  const db = getDb();
  const started = Date.now();
  const result = seedCatalog(db, nowMs);
  return { ...result, ms: Date.now() - started };
}

export function exec(sql: string, params: (string | number | null)[] = []): void {
  getDb().prepare(sql).run(...params);
}

/**
 * node:sqlite returns rows with a null prototype, which React refuses to
 * serialise across the server/client boundary. Spreading normalises them.
 */
export function queryAll<T>(sql: string, params: (string | number | null)[] = []): T[] {
  const rows = getDb().prepare(sql).all(...params) as T[];
  return rows.map((row) => ({ ...row }));
}

export function queryOne<T>(sql: string, params: (string | number | null)[] = []): T | null {
  const row = getDb().prepare(sql).get(...params) as T | undefined;
  return row ? ({ ...row } as T) : null;
}
