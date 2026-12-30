import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from './config.js';

const require = createRequire(import.meta.url);

/**
 * Table definitions shared by SQLite and PostgreSQL. Timestamps are epoch
 * milliseconds stored as BIGINT so no SQL date functions are needed.
 */
export function schemaStatements(dialect) {
  const id = dialect === 'postgres' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${id},
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS subscriptions (
      id ${id},
      user_id INTEGER NOT NULL UNIQUE,
      plan TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      payment_id INTEGER,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS payments (
      id ${id},
      user_id INTEGER NOT NULL,
      plan TEXT NOT NULL,
      amount BIGINT NOT NULL,
      currency TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'mvola',
      status TEXT NOT NULL,
      msisdn TEXT,
      reference TEXT,
      our_reference TEXT,
      correlation_id TEXT,
      server_correlation_id TEXT,
      provider_transaction_id TEXT,
      provider_status TEXT,
      failure_reason TEXT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      expires_at BIGINT,
      verified_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS payment_events (
      id ${id},
      payment_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      detail TEXT,
      created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id)',
    'CREATE INDEX IF NOT EXISTS idx_payments_correlation ON payments (server_correlation_id)',
    'CREATE INDEX IF NOT EXISTS idx_events_payment ON payment_events (payment_id)',
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)',
  ];
}

export async function initSchema(db) {
  for (const statement of schemaStatements(db.dialect)) {
    await db.exec(statement);
  }
}

function cleanParams(params) {
  return (params || []).map((value) => (value === undefined ? null : value));
}

async function createSqliteDatabase(filePath) {
  const initSqlJs = require('sql.js');
  let wasmDir;
  try {
    wasmDir = path.dirname(require.resolve('sql.js'));
  } catch {
    wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
  }
  const SQL = await initSqlJs({ locateFile: (file) => path.join(wasmDir, file) });

  const persistent = Boolean(filePath) && filePath !== ':memory:';
  if (persistent) fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  const existing = persistent && fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  const database = existing && existing.length > 0
    ? new SQL.Database(new Uint8Array(existing))
    : new SQL.Database();
  database.run('PRAGMA foreign_keys = ON');

  function persist() {
    if (!persistent) return;
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(database.export()));
    fs.renameSync(tmp, filePath);
  }

  function querySync(sql, params) {
    const stmt = database.prepare(sql);
    try {
      stmt.bind(cleanParams(params));
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  async function query(sql, params) {
    return querySync(sql, params);
  }

  async function get(sql, params) {
    const rows = querySync(sql, params);
    return rows[0] || null;
  }

  async function run(sql, params) {
    database.run(sql, cleanParams(params));
    const changes = database.getRowsModified();
    let lastID = null;
    const result = database.exec('SELECT last_insert_rowid() AS id');
    if (result.length && result[0].values.length) lastID = Number(result[0].values[0][0]);
    persist();
    return { changes, lastID };
  }

  async function exec(sql) {
    database.run(sql);
    persist();
  }

  async function close() {
    if (persistent) persist();
    database.close();
  }

  return { dialect: 'sqlite', query, get, run, exec, close, location: persistent ? filePath : ':memory:' };
}

function toDollarPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

async function createPostgresDatabase(connectionString, caCert) {
  const pg = require('pg');
  // BIGINT (int8) arrives as a string by default; epoch milliseconds are safe numbers.
  pg.types.setTypeParser(20, (value) => Number(value));

  let conn = connectionString;
  try {
    const url = new URL(connectionString);
    url.searchParams.delete('sslmode');
    conn = url.toString();
  } catch {
    // keep the original string when it is not a parseable URL
  }
  const ssl = caCert
    ? { ca: caCert.replace(/\\n/g, '\n'), rejectUnauthorized: true }
    : { rejectUnauthorized: false };

  const pool = new pg.Pool({
    connectionString: conn,
    ssl,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', (error) => {
    console.error('[db] postgres pool error:', error.message);
  });

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    await pool.end().catch(() => {});
    throw new Error(`Unable to connect to PostgreSQL (DATABASE_URL): ${error.message}`);
  }

  async function query(sql, params) {
    const result = await pool.query(toDollarPlaceholders(sql), cleanParams(params));
    return result.rows;
  }

  async function get(sql, params) {
    const rows = await query(sql, params);
    return rows[0] || null;
  }

  async function run(sql, params) {
    let text = toDollarPlaceholders(sql);
    const isInsert = /^\s*insert/i.test(sql);
    if (isInsert && !/returning/i.test(text)) text += ' RETURNING id';
    const result = await pool.query(text, cleanParams(params));
    return {
      changes: result.rowCount || 0,
      lastID: result.rows && result.rows[0] ? result.rows[0].id : null,
    };
  }

  async function exec(sql) {
    await pool.query(sql);
  }

  async function close() {
    await pool.end();
  }

  return { dialect: 'postgres', query, get, run, exec, close, location: 'postgres' };
}

export async function createDatabase(options = {}) {
  const databaseUrl = options.databaseUrl !== undefined ? options.databaseUrl : config.databaseUrl;
  if (databaseUrl) {
    return createPostgresDatabase(databaseUrl, options.caCert !== undefined ? options.caCert : config.caCert);
  }
  return createSqliteDatabase(options.sqlitePath !== undefined ? options.sqlitePath : config.sqlitePath);
}
