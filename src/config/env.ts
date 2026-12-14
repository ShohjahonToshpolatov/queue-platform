import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  databaseUrl?: string;
  pgHost?: string;
  pgPort: number;
  pgDatabase?: string;
  pgUser?: string;
  pgPassword?: string;
}

/**
 * Reads runtime configuration from environment variables without hardcoded secrets.
 */
export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT || 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL || undefined,
    pgHost: process.env.PGHOST || undefined,
    pgPort: Number(process.env.PGPORT || 5432),
    pgDatabase: process.env.PGDATABASE || undefined,
    pgUser: process.env.PGUSER || undefined,
    pgPassword: process.env.PGPASSWORD || undefined,
  };
}
