import { readdir, readFile } from 'node:fs/promises';
import { transaction } from '../config/db.js';

const directory = new URL('./migrations/', import.meta.url);

export async function migrate(pool) {
  await transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(85999031)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const { rows } = await db.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map(row => row.name));
    const files = (await readdir(directory)).filter(file => /^\d+_.+\.sql$/.test(file)).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      await db.query(await readFile(new URL(file, directory), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
  });
}
