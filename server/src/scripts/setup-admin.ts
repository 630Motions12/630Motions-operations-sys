import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { closeDatabase, db } from '../db/knex';

const LOCK_NAME = '630motions_initial_admin_setup';

export async function setupAdministrator(): Promise<void> {
  const username = env.initialAdmin.username?.trim();
  const fullName = env.initialAdmin.fullName?.trim();
  const password = env.initialAdmin.password;
  if (!username || !fullName || !password) {
    throw new Error('Set INITIAL_ADMIN_USERNAME, INITIAL_ADMIN_NAME and INITIAL_ADMIN_PASSWORD before running admin setup.');
  }
  if (!/^[A-Za-z0-9_.-]{3,60}$/.test(username)) {
    throw new Error('The administrator username must be 3–60 characters using letters, numbers, dots, underscores or hyphens.');
  }
  if (fullName.length > 150) throw new Error('The administrator name cannot exceed 150 characters.');
  if (password.length < 10 || password.length > 200 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('The administrator password must be 10–200 characters and include a letter and a number.');
  }

  const connection = await db.client.acquireConnection();
  let acquired = false;
  try {
    const lockRows = (await db.raw(
      'SELECT pg_try_advisory_lock(hashtext(?)::bigint) AS acquired',
      [LOCK_NAME],
    ).connection(connection)) as unknown as [Array<{ acquired: boolean | number }>];
    acquired = Number(lockRows[0][0]?.acquired ?? 0) === 1;
    if (!acquired) throw new Error('Another administrator setup is running. Try again shortly.');

    const [existing] = await db('users').connection(connection).count<{ count: string }>({ count: '*' });
    if (Number(existing?.count ?? 0) > 0) throw new Error('Administrator setup is already complete. Existing users were not changed.');
    await db('users').connection(connection).insert({
      username,
      full_name: fullName,
      email: null,
      password_hash: await bcrypt.hash(password, 12),
      role: 'admin',
      status: 'active',
      must_change_password: true,
      token_version: 0,
    });
  } finally {
    try {
      if (acquired) {
        await db.raw(
          'SELECT pg_advisory_unlock(hashtext(?)::bigint)',
          [LOCK_NAME],
        ).connection(connection);
      }
    } finally {
      await db.client.releaseConnection(connection);
    }
  }
}

async function main(): Promise<void> {
  await setupAdministrator();
  console.log(`Administrator “${env.initialAdmin.username}” created. Sign in and change the temporary password.`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('Administrator setup failed:', (error as Error).message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDatabase();
    });
}
