import { closeDatabase } from '../db/knex';
import { installCatalog } from './install-catalog';

export async function runSeed(): Promise<void> {
  await installCatalog();
}

if (require.main === module) {
  runSeed()
    .then(() => console.log('Operational catalog installed. No accounts or business records were created.'))
    .catch((error) => {
      console.error('Catalog installation failed:', (error as Error).message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDatabase();
    });
}
