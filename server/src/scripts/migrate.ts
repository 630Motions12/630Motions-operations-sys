import knex from 'knex';
import { buildKnexConfig } from '../db/config';

async function main(): Promise<void> {
  const instance = knex(buildKnexConfig());
  try {
    const [batch, applied] = await instance.migrate.latest();
    if (!applied.length) console.log(`Schema is up to date (batch ${batch}).`);
    else {
      console.log(`Applied ${applied.length} migration(s) in batch ${batch}:`);
      for (const file of applied) console.log(`  - ${file}`);
    }
  } finally {
    await instance.destroy();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exitCode = 1;
});
