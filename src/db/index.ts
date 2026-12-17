import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 3000,
      connectionTimeoutMillis: 25000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      maxUses: 5000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL scale-to-zero / idle connection recycling triggers 57P01 or socket resets on idle clients.
      // pg.Pool discards the dead client automatically; only log genuinely unexpected non-transient errors.
      if (isTransientDbError(err)) {
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

const TRANSIENT_PG_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  '57P01',
  '57P02',
  '57P03',
  '08001',
  '08003',
  '08006',
]);

export function isTransientDbError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const obj = current as { code?: unknown; message?: unknown; cause?: unknown };
    const code = typeof obj.code === 'string' ? obj.code : '';
    if (TRANSIENT_PG_CODES.has(code)) {
      return true;
    }
    const msg = typeof obj.message === 'string' ? obj.message.toLowerCase() : '';
    if (
      msg.includes('connection terminated unexpectedly') ||
      msg.includes('connection ended unexpectedly') ||
      msg.includes('connection reset') ||
      msg.includes('terminating connection due to administrator command') ||
      msg.includes('the database system is starting up') ||
      msg.includes('connection timeout')
    ) {
      return true;
    }
    current = obj.cause;
  }
  return false;
}

export async function withDbRetry<T>(operation: () => Promise<T>): Promise<T> {
  const maxAttempts = 4;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isTransientDbError(error)) {
        throw error;
      }
      const baseDelayMs = attempt * 500;
      const jitterMs = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs + jitterMs));
    }
  }
  throw lastError;
}
