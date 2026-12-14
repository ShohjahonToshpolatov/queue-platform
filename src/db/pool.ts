import { Pool, PoolConfig } from 'pg';
import { loadConfig } from '../config/env';

/**
 * Builds PostgreSQL connection options from .env (either DATABASE_URL or individual PG* vars).
 */
export function buildPoolConfig(): PoolConfig {
  const config = loadConfig();

  if (config.databaseUrl) {
    return {
      connectionString: config.databaseUrl,
      ssl: config.nodeEnv === 'production' ? { rejectUnauthorized: false } : false,
    };
  }

  return {
    host: config.pgHost,
    port: config.pgPort,
    database: config.pgDatabase,
    user: config.pgUser,
    password: config.pgPassword,
  };
}

export const pool = new Pool(buildPoolConfig());
