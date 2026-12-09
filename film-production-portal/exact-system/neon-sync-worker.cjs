'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { serialize } = require('node:v8');
const { Pool, types } = require('pg');

types.setTypeParser(20, value => {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
});
types.setTypeParser(1700, value => {
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= Number.MAX_SAFE_INTEGER ? number : value;
});

function restoreBuffers(value) {
  if (value instanceof Uint8Array && !Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.map(restoreBuffers);
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) value[key] = restoreBuffers(value[key]);
  }
  return value;
}

const shared = workerData.shared;
const header = new Int32Array(shared, 0, 2);
const payload = new Uint8Array(shared, 8);
const pool = new Pool({ connectionString: workerData.connectionString, max: 1, idleTimeoutMillis: 30_000, keepAlive: true });
pool.on('error', () => {});
let transactionClient = null;

function send(ok, value) {
  const bytes = serialize(ok ? { ok: true, value } : { ok: false, error: value });
  if (bytes.length > payload.length) {
    const errorBytes = serialize({ ok: false, error: { message: 'Neon query result exceeds the configured response limit.' } });
    payload.set(errorBytes);
    Atomics.store(header, 1, errorBytes.length);
    Atomics.store(header, 0, 2);
  } else {
    payload.set(bytes);
    Atomics.store(header, 1, bytes.length);
    Atomics.store(header, 0, ok ? 1 : 2);
  }
  Atomics.notify(header, 0);
}

const ready = (async () => {
  await pool.query(`CREATE OR REPLACE VIEW active_role_assignments AS
    SELECT * FROM role_assignments
    WHERE revoked_at IS NULL AND status='Active'
      AND (starts_at IS NULL OR starts_at <= to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      AND (expires_at IS NULL OR expires_at > to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`);
})();
ready.catch(() => {});

async function execute(request) {
  if (request.operation === 'close') {
    if (transactionClient) {
      await transactionClient.query('ROLLBACK').catch(() => {});
      transactionClient.release();
      transactionClient = null;
    }
    await pool.end();
    return { rows: [], rowCount: 0 };
  }
  const begins = /^\s*BEGIN\b/i.test(request.sql);
  const finishes = /^\s*(?:COMMIT|END|ROLLBACK)\b/i.test(request.sql);
  let client = transactionClient;
  let acquired = false;
  if (!client) {
    client = await pool.connect();
    acquired = true;
  }
  try {
    const result = request.operation === 'exec'
      ? await client.query(request.sql)
      : await client.query(request.sql, restoreBuffers(request.params));
    if (begins) { transactionClient = client; acquired = false; }
    if (finishes && transactionClient) { transactionClient = null; client.release(); acquired = false; }
    if (acquired) client.release();
    return Array.isArray(result) ? { rows: [], rowCount: 0 } : { rows: result.rows || [], rowCount: result.rowCount || 0 };
  } catch (error) {
    if (acquired) client.release(error);
    throw error;
  }
}

parentPort.on('message', async request => {
  try {
    await ready;
    if (request.operation === 'close') {
      const result = await execute(request);
      send(true, result);
      parentPort.close();
      return;
    }
    send(true, await execute(request));
  } catch (error) {
    send(false, { message: error.message, code: error.code || undefined });
  }
});
