import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { env } from '../config/env';

function quoteOption(value: string): string {
  return `"${value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\r', '\\r')
    .replaceAll('\n', '\\n')
    .replaceAll('\t', '\\t')}"`;
}

export async function createMySqlOptionsFile(): Promise<string> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), '630motions-mysql-'));
  const filePath = path.join(directory, 'client.cnf');
  const contents = [
    '[client]',
    `host=${quoteOption(env.database.host)}`,
    `port=${env.database.port}`,
    `user=${quoteOption(env.database.user)}`,
    `password=${quoteOption(env.database.password)}`,
    'default-character-set=utf8mb4',
    '',
  ].join('\n');
  await fs.writeFile(filePath, contents, { mode: 0o600 });
  return filePath;
}

export async function removeMySqlOptionsFile(filePath: string): Promise<void> {
  await fs.rm(path.dirname(filePath), { recursive: true, force: true });
}

export function resolveMySqlExecutable(variableName: string, fallback: string): string {
  return process.env[variableName]?.trim() || fallback;
}
