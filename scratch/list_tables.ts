/**
 * List all tables in SQLite database.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { loadEnv } from '../src/common/env';

async function listTables() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();
  const tables = await db.all("SELECT name FROM sqlite_master WHERE type='table'") as any[];
  console.log('Tables:', tables);
  for (const t of tables) {
    const rows = await db.all(`SELECT * FROM ${t.name} LIMIT 5`);
    console.log(`Table: ${t.name}, first 5 rows:`);
    console.log(JSON.stringify(rows, null, 2));
  }
  await db.close();
}

listTables().catch(err => console.error(err));
