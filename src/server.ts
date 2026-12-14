import { createApp } from './app';
import { loadConfig, validateAppConfig } from './config/env';
import { ensureSuperAdminFromEnv } from './db/seedAdmin';

const config = loadConfig();
validateAppConfig(config);
const app = createApp();

ensureSuperAdminFromEnv()
  .then((seeded) => {
    if (seeded) {
      console.log('Initialized platform super_admin account from .env');
    }
  })
  .catch((err) => {
    console.error('Could not seed super_admin on startup:', err);
  });

app.listen(config.port, () => {
  console.log(`Queue Platform API listening on port ${config.port}`);
});
