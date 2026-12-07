import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import 'server-only';
import * as schema from './schema';

function getDatabaseUrl(): string {
  const url =
    process.env.SUPABASE_DB_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    '';
  if (!url) {
    throw new Error(
      'Database URL is not configured. Set SUPABASE_DB_URL or DATABASE_URL.',
    );
  }
  return url;
}

// Lazy: the client is created on first query, not at module import, so that
// build-time route analysis does not require a live database URL.
let client: postgres.Sql | null = null;

function getClient(): postgres.Sql {
  if (!client) {
    client = postgres(getDatabaseUrl(), {
      prepare: false,
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
    });
  }
  return client;
}

const db = new Proxy({} as PostgresJsDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const real = drizzle(getClient(), { schema, logger: false }) as unknown as Record<
      string | symbol,
      unknown
    >;
    const value = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});

export { schema };
export * from './schema';
export { db };
