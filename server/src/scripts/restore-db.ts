import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { env } from '../config/env';
import { createMySqlOptionsFile, removeMySqlOptionsFile, resolveMySqlExecutable } from './mysql-cli';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (!args.includes('--yes')) {
    throw new Error('Restore overwrites the configured database. Re-run with --yes after taking a backup.');
  }
  const files = args.filter((argument) => argument !== '--yes');
  if (files.length !== 1) throw new Error('Usage: npm run db:restore -- <backup.sql> --yes');

  const database = env.database.database;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unsafe database name: ${database}`);
  const backupPath = path.resolve(files[0]!);
  const stat = await fsp.stat(backupPath);
  if (!stat.isFile() || stat.size === 0) throw new Error('The backup must be a non-empty SQL file.');

  const optionsFile = await createMySqlOptionsFile();
  const executable = resolveMySqlExecutable('MYSQL_PATH', 'mysql');
  const input = fs.createReadStream(backupPath);

  try {
    const child = spawn(executable, [`--defaults-extra-file=${optionsFile}`, database], {
      stdio: [input, 'inherit', 'pipe'],
    });
    let inputError: Error | null = null;
    input.on('error', (error) => {
      inputError = error;
      child.kill();
    });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    const exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    if (inputError) throw inputError;
    if (exitCode !== 0) throw new Error(`mysql exited with code ${exitCode}: ${stderr.trim()}`);
    console.log(`Database restored from: ${backupPath}`);
  } finally {
    input.destroy();
    await removeMySqlOptionsFile(optionsFile);
  }
}

main().catch((error) => {
  console.error('Database restore failed:', (error as Error).message);
  process.exitCode = 1;
});
