import { createApp } from './app';
import { loadConfig, validateAppConfig } from './config/env';
import { ensureSuperAdminFromEnv } from './db/seedAdmin';
import { logger } from './utils/logger';

const config = loadConfig();
validateAppConfig(config);
const app = createApp();

ensureSuperAdminFromEnv()
  .then((seeded) => {
    if (seeded) {
      logger.info('Initialized platform super_admin account from .env');
    }
  })
  .catch((err) => {
    logger.error({ err }, 'Could not seed super_admin on startup');
  });

app.listen(config.port, () => {
  logger.info({ port: config.port }, 'Queue Platform API listening');
});
