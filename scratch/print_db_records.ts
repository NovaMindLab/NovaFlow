/**
 * Print all publish tasks and article records from database.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { loadEnv } from '../src/common/env';

async function diagnose() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();

  const articles = await db.all('SELECT * FROM articles');
  console.log('Articles:');
  console.log(JSON.stringify(articles, null, 2));

  const tasks = await db.all('SELECT * FROM tasks');
  console.log('Tasks:');
  console.log(JSON.stringify(tasks, null, 2));

  await db.close();
}

diagnose().catch(err => console.error(err));
