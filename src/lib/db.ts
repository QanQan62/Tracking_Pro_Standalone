import { drizzle } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client/web';

const dbUrl = process.env.TURSO_DATABASE_URL;
if (!dbUrl) {
  console.warn('Warning: TURSO_DATABASE_URL is not set.');
}

const client = createClient({
  url: dbUrl || 'https://dummy.turso.io',
  authToken: process.env.TURSO_AUTH_TOKEN || '',
});

export const db = drizzle(client);

const sharedUrl = process.env.TURSO_SHARED_URL;
export const sharedClient = sharedUrl
  ? createClient({
      url: sharedUrl,
      authToken: process.env.TURSO_SHARED_TOKEN || '',
    })
  : (null as any);

export const sharedDb = sharedClient ? drizzle(sharedClient) : (null as any);
