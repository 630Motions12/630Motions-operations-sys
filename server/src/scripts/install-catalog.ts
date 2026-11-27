import { closeDatabase, db } from '../db/knex';
import catalog from '../db/seed-data/checklists.json';

interface CatalogItem {
  id: string;
  text: string;
}

interface CatalogSection {
  id: string;
  number: number;
  name: string;
  isFinance: boolean;
  items: CatalogItem[];
}

interface CatalogService {
  id: string;
  name: string;
  description: string;
  accent: string;
  sections: CatalogSection[];
}

const book = catalog as unknown as {
  currency: string;
  briefing: unknown[];
  metrics: unknown[];
  services: CatalogService[];
};

export async function installCatalog(): Promise<void> {
  await db.transaction(async (trx) => {
    for (const [index, service] of book.services.entries()) {
      await trx('services')
        .insert({
          id: service.id,
          name: service.name,
          description: service.description,
          accent: service.accent,
          display_order: index + 1,
        })
        .onConflict('id')
        .ignore();

      for (const [sectionIndex, section] of service.sections.entries()) {
        await trx('checklist_sections')
          .insert({
            id: section.id,
            service_id: service.id,
            number: section.number,
            name: section.name,
            is_finance: section.isFinance,
            display_order: sectionIndex + 1,
          })
          .onConflict('id')
          .ignore();

        const items = section.items.map((item, itemIndex) => ({
          id: item.id,
          section_id: section.id,
          text: item.text,
          display_order: itemIndex + 1,
        }));
        for (let offset = 0; offset < items.length; offset += 200) {
          await trx('checklist_items').insert(items.slice(offset, offset + 200)).onConflict('id').ignore();
        }
      }
    }

    await trx('app_settings')
      .insert({
        setting_key: 'checklist',
        setting_value: JSON.stringify({ currency: book.currency, briefing: book.briefing, metrics: book.metrics }),
      })
      .onConflict('setting_key')
      .ignore();
  });
}

async function main(): Promise<void> {
  await installCatalog();
  const [services] = await db('services').count<{ count: string }>({ count: '*' });
  const [items] = await db('checklist_items').count<{ count: string }>({ count: '*' });
  console.log(`Operational catalog ready: ${services.count} service lines and ${items.count} checklist items. No user or business records were created.`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('Catalog installation failed:', (error as Error).message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDatabase();
    });
}
