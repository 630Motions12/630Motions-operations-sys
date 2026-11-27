import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { finished } from 'node:stream/promises';
import { env } from '../config/env';
import { createMySqlOptionsFile, removeMySqlOptionsFile, resolveMySqlExecutable } from './mysql-cli';

const backupDirectory = path.resolve(__dirname, '../../var/backups');

async function pruneBackups(database: string): Promise<number> {
  const configuredRetention = Number.parseInt(process.env.BACKUP_RETENTION ?? '14', 10);
  const retention = Number.isFinite(configuredRetention) ? Math.max(1, Math.min(365, configuredRetention)) : 14;
  const prefix = `${database}-`;
  const entries = await fsp.readdir(backupDirectory, { withFileTypes: true });
  const backups = entries
    .filter((entry) => entry.isFile() && entry.name.startsWith(prefix) && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((left, right) => right.localeCompare(left));
  let removed = 0;
  for (const name of backups.slice(retention)) {
    await fsp.unlink(path.join(backupDirectory, name));
    removed += 1;
  }
  return removed;
}

async function main(): Promise<void> {
  const database = env.database.database;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unsafe database name: ${database}`);

  await fsp.mkdir(backupDirectory, { recursive: true, mode: 0o700 });
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const outputPath = path.join(backupDirectory, `${database}-${timestamp}.sql`);
  const optionsFile = await createMySqlOptionsFile();
  const executable = resolveMySqlExecutable('MYSQLDUMP_PATH', 'mysqldump');
  const output = fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 });
  const outputFinished = finished(output);
  void outputFinished.catch(() => undefined);
  let child: ReturnType<typeof spawn> | undefined;

  try {
    child = spawn(executable, [
      `--defaults-extra-file=${optionsFile}`,
      '--single-transaction',
      '--quick',
      '--routines',
      '--events',
      '--triggers',
      '--hex-blob',
      '--no-tablespaces',
      database,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    child.stdout?.pipe(output);

    const exitCode = await new Promise<number>((resolve, reject) => {
      child!.once('error', reject);
      child!.once('close', (code) => resolve(code ?? 1));
    });
    await outputFinished;
    if (exitCode !== 0) throw new Error(`mysqldump exited with code ${exitCode}: ${stderr.trim()}`);

    const removed = await pruneBackups(database);
    console.log(`Database backup created: ${outputPath}`);
    if (removed) console.log(`Removed ${removed} expired backup(s).`);
  } catch (error) {
    output.destroy();
    await fsp.unlink(outputPath).catch(() => undefined);
    throw error;
  } finally {
    await removeMySqlOptionsFile(optionsFile);
  }
}

main().catch((error) => {
  console.error('Database backup failed:', (error as Error).message);
  process.exitCode = 1;
});
