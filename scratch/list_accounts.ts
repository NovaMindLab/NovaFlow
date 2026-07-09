/**
 * Print all accounts schema and data.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { loadEnv } from '../src/common/env';

async function listAccounts() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();
  const accounts = await db.all('SELECT * FROM accounts');
  console.log('Accounts:');
  accounts.forEach((acc: any) => {
    // Delete decrypted cookies before logging
    const clean = { ...acc };
    delete clean.cookies;
    console.log(JSON.stringify(clean, null, 2));
  });
  await db.close();
}

listAccounts().catch(err => console.error(err));
