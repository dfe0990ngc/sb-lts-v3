#!/usr/bin/env node
/**
 * Applies database indexes from directus/indexes.postgres.sql (PostgreSQL) or
 * directus/indexes.sqlite.sql (SQLite) using Directus's bundled DB drivers.
 *
 * Usage (inside Docker):
 *   docker compose exec sb-lts node /directus/sb-setup/apply-indexes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_FILE = process.env.DB_FILENAME || path.resolve(process.cwd(), 'data/database/data.db');

function parseStatements(sql) {
  const cleaned = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  return cleaned
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

function loadModule(moduleName) {
  const bases = ['/directus/package.json', path.resolve(__dirname, '../package.json')];
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    try {
      const req = createRequire(base);
      return req(moduleName);
    } catch {
      // try next base
    }
  }
  return null;
}

function execAsync(fn) {
  return new Promise((resolve, reject) => {
    fn((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function runWithNodePg(pgMod, sql, statements) {
  const Client = pgMod.Client || pgMod.default?.Client;
  if (!Client) throw new Error('pg Client constructor not found');

  const sslEnabled = String(process.env.DB_SSL || '').toLowerCase() === 'true';
  const client = new Client({
    ...(process.env.DB_CONNECTION_STRING
      ? { connectionString: process.env.DB_CONNECTION_STRING }
      : {
          host: process.env.DB_HOST || '127.0.0.1',
          port: Number(process.env.DB_PORT || 5432),
          database: process.env.DB_DATABASE || 'directus',
          user: process.env.DB_USER || 'directus',
          password: process.env.DB_PASSWORD || 'directus',
        }),
    ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  await client.connect();
  try {
    for (const stmt of statements) {
      await client.query(`${stmt};`);
    }
  } finally {
    await client.end().catch(() => {});
  }
  return statements.length;
}

async function runWithNodeSqlite3(sqlite3, dbPath, statements) {
  const Database = sqlite3.Database || sqlite3.default?.Database;
  if (!Database) throw new Error('sqlite3 Database constructor not found');
  const db = await new Promise((resolve, reject) => {
    const conn = new Database(dbPath, (err) => {
      if (err) reject(err);
      else resolve(conn);
    });
  });
  try {
    if (typeof db.configure === 'function') {
      db.configure('busyTimeout', 5000);
    }
    for (const stmt of statements) {
      try {
        await execAsync((cb) => db.run(`${stmt};`, cb));
      } catch (err) {
        throw new Error(`${err.message} (statement: ${stmt})`);
      }
    }
  } finally {
    await execAsync((cb) => db.close(cb)).catch(() => {});
  }
  return statements.length;
}

async function main() {
  const dbClient = (process.env.DB_CLIENT || 'pg').toLowerCase();

  if (dbClient === 'pg' || dbClient === 'postgres' || dbClient === 'postgresql') {
    const sqlFile = path.join(__dirname, 'indexes.postgres.sql');
    if (!fs.existsSync(sqlFile)) throw new Error(`Index SQL file not found: ${sqlFile}`);
    const sql = fs.readFileSync(sqlFile, 'utf8');
    const statements = parseStatements(sql);
    const pgMod = loadModule('pg');

    if (pgMod) {
      const count = await runWithNodePg(pgMod, sql, statements);
      console.log(`[sb-lts] Applied ${count} PostgreSQL indexes & pg_trgm extension.`);
    } else {
      const args = [
        '-h', process.env.DB_HOST || '127.0.0.1',
        '-p', String(process.env.DB_PORT || 5432),
        '-U', process.env.DB_USER || 'directus',
        '-d', process.env.DB_DATABASE || 'directus',
        '-f', sqlFile,
      ];
      execFileSync('psql', args, {
        env: { ...process.env, PGPASSWORD: process.env.DB_PASSWORD || '' },
        stdio: 'inherit',
      });
    }
    return;
  }

  if (dbClient === 'sqlite3') {
    const sqlFile = path.join(__dirname, 'indexes.sqlite.sql');
    if (!fs.existsSync(sqlFile)) throw new Error(`Index SQL file not found: ${sqlFile}`);
    if (!fs.existsSync(DB_FILE)) throw new Error(`SQLite database file not found: ${DB_FILE}`);
    const sql = fs.readFileSync(sqlFile, 'utf8');
    const statements = parseStatements(sql);
    const sqlite3 = loadModule('sqlite3');

    if (sqlite3) {
      const count = await runWithNodeSqlite3(sqlite3, DB_FILE, statements);
      console.log(`[sb-lts] Applied ${count} SQLite indexes to ${DB_FILE}.`);
    } else {
      execFileSync('sqlite3', [DB_FILE], { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
      console.log(`[sb-lts] Applied SQLite indexes to ${DB_FILE}.`);
    }
    return;
  }

  console.log(`[sb-lts] DB_CLIENT=${dbClient}; skipping automatic index script.`);
}

main().catch((err) => {
  console.error('[sb-lts] Index setup error:', err.message);
  process.exit(1);
});
