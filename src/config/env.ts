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
  jwtSecret?: string;
  jwtExpiresIn: string;
  corsOrigin?: string;
  telegramBotToken?: string;
  telegramBotUsername?: string;
  superAdminEmail?: string;
  superAdminPassword?: string;
  redisUrl?: string;
  reminderLeadMinutes?: number;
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
    jwtSecret: process.env.JWT_SECRET || undefined,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
    corsOrigin: process.env.CORS_ORIGIN || undefined,
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || undefined,
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || undefined,
    superAdminEmail: process.env.SUPER_ADMIN_EMAIL || undefined,
    superAdminPassword: process.env.SUPER_ADMIN_PASSWORD || undefined,
    redisUrl: process.env.REDIS_URL || undefined,
    reminderLeadMinutes: Number(process.env.REMINDER_LEAD_MINUTES || 60),
  };
}

/**
 * Validates environment-dependent settings required by production processes.
 */
export function validateAppConfig(config: AppConfig): void {
  if (config.nodeEnv !== 'production') {
    return;
  }

  if (!config.jwtSecret || config.jwtSecret.trim().length < 32) {
    throw new Error('JWT_SECRET must be set in production and be at least 32 characters long');
  }

  if (!config.corsOrigin || config.corsOrigin.trim().length === 0) {
    throw new Error('CORS_ORIGIN must be set in production');
  }

  if (
    !config.databaseUrl &&
    (!config.pgDatabase || !config.pgHost || !config.pgUser)
  ) {
    throw new Error(
      'DATABASE_URL or PGHOST, PGDATABASE, and PGUSER must be set in production'
    );
  }
}

/**
 * Returns JWT_SECRET from environment or throws so secrets are never silently defaulted.
 */
export function requireJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error('JWT_SECRET must be set in .env and be at least 32 characters long');
  }
  return secret;
}

/**
 * Returns TELEGRAM_BOT_TOKEN from environment or throws when starting the bot.
 */
export function requireTelegramBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token.trim().length === 0) {
    throw new Error('TELEGRAM_BOT_TOKEN must be set in .env');
  }
  return token;
}
