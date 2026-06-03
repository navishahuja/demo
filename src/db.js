import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function q(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function openDatabase(filename = process.env.DB_PATH || path.join(process.cwd(), 'data', 'enrolment.db')) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  return { filename, close() {} };
}

export function execSql(db, sql) {
  execFileSync('sqlite3', [db.filename], { input: `PRAGMA foreign_keys=ON;\n${sql}`, encoding: 'utf8' });
}

export function all(db, sql) {
  const out = execFileSync('sqlite3', ['-json', db.filename], { input: `PRAGMA foreign_keys=ON;\n${sql}`, encoding: 'utf8' });
  return out.trim() ? JSON.parse(out) : [];
}

export function get(db, sql) {
  return all(db, sql)[0];
}

export function runMigrations(db) {
  execSql(db, `CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  const applied = new Set(all(db, 'SELECT name FROM schema_migrations;').map((row) => row.name));
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    execSql(db, `BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES (${q(file)});\nCOMMIT;`);
  }
}
