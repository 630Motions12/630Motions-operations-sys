'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { deserialize } = require('node:v8');

const CONTROL_BYTES = 8;
const RESPONSE_BYTES = 64 * 1024 * 1024;
const QUERY_TIMEOUT_MS = 120_000;

function toPostgresSql(source) {
  let sql = String(source);
  sql = sql.replace(/^\s*BEGIN\s+IMMEDIATE\b/i, 'BEGIN');
  const ignored = /\bINSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql);
  sql = sql.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
  if (ignored && !/\bON\s+CONFLICT\b/i.test(sql)) {
    const semicolon = /;\s*$/.test(sql);
    sql = sql.replace(/;\s*$/, '');
    sql += ' ON CONFLICT DO NOTHING' + (semicolon ? ';' : '');
  }
  sql = sql.replace(/\bgroup_concat\s*\(/ig, 'string_agg(')
    .replace(/\bchar\s*\(/ig, 'chr(');

  let result = '';
  let state = '';
  let parameter = 0;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], next = sql[i + 1];
    if (state === 'single') {
      result += c;
      if (c === "'" && next === "'") { result += next; i++; }
      else if (c === "'") state = '';
      continue;
    }
    if (state === 'double') {
      result += c;
      if (c === '"' && next === '"') { result += next; i++; }
      else if (c === '"') state = '';
      continue;
    }
    if (state === 'line') {
      result += c;
      if (c === '\n') state = '';
      continue;
    }
    if (state === 'block') {
      result += c;
      if (c === '*' && next === '/') { result += next; i++; state = ''; }
      continue;
    }
    if (c === "'") { state = 'single'; result += c; continue; }
    if (c === '"') { state = 'double'; result += c; continue; }
    if (c === '-' && next === '-') { state = 'line'; result += c + next; i++; continue; }
    if (c === '/' && next === '*') { state = 'block'; result += c + next; i++; continue; }
    if (c === '?') {
      parameter++;
      result += '$' + parameter;
      if (/[0-9]/.test(next || '')) {
        let digits = next;
        while (/[0-9]/.test(sql[i + 2] || '')) { digits += sql[i + 2]; i++; }
        parameter = Number(digits);
        result = result.slice(0, -(digits.length + 1)) + '$' + parameter;
      }
      continue;
    }
    result += c;
  }
  result = result.replace(/\bIS\s+NOT\s+(\$\d+)\b/ig, 'IS DISTINCT FROM $1')
    .replace(/\bIS\s+(\$\d+)\b/ig, 'IS NOT DISTINCT FROM $1');
  return result;
}

function openNeonDatabase(connectionString) {
  if (!connectionString) throw new Error('FILM_DATABASE_URL is required for the Neon backend.');
  const shared = new SharedArrayBuffer(CONTROL_BYTES + RESPONSE_BYTES);
  const header = new Int32Array(shared, 0, 2);
  const payload = new Uint8Array(shared, CONTROL_BYTES);
  const worker = new Worker(path.join(__dirname, 'neon-sync-worker.cjs'), {
    workerData: { connectionString, shared }
  });
  let closed = false;

  function restoreBuffers(value) {
    if (value instanceof Uint8Array && !Buffer.isBuffer(value)) return Buffer.from(value);
    if (Array.isArray(value)) return value.map(restoreBuffers);
    if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) value[key] = restoreBuffers(value[key]);
    }
    return value;
  }

  function call(sql, params = [], operation = 'query') {
    if (closed) throw new Error('Neon database connection is closed.');
    Atomics.store(header, 0, 0);
    Atomics.store(header, 1, 0);
    worker.postMessage({ sql, params, operation });
    const wait = Atomics.wait(header, 0, 0, QUERY_TIMEOUT_MS);
    if (wait === 'timed-out') throw new Error('Neon database query timed out.');
    const length = Atomics.load(header, 1);
    if (length < 1 || length > payload.length) throw new Error('Invalid response from Neon database worker.');
    const response = restoreBuffers(deserialize(Buffer.from(payload.subarray(0, length))));
    if (!response.ok) {
      const error = new Error(response.error?.message || 'Neon database query failed.');
      if (response.error) Object.assign(error, response.error);
      throw error;
    }
    return response.value;
  }

  return {
    prepare(source) {
      const sql = toPostgresSql(source);
      return {
        get(...params) { return call(sql, params).rows[0]; },
        all(...params) { return call(sql, params).rows; },
        run(...params) {
          const result = call(sql, params);
          return { changes: result.rowCount || 0, lastInsertRowid: undefined };
        }
      };
    },
    exec(source) {
      const sql = String(source).trim();
      if (!sql || /^PRAGMA\b/i.test(sql)) return;
      call(toPostgresSql(sql), [], 'exec');
    },
    close() {
      if (closed) return;
      call('', [], 'close');
      closed = true;
    }
  };
}

module.exports = { openNeonDatabase, toPostgresSql };
