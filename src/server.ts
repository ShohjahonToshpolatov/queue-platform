import { createApp } from './app';
import { loadConfig } from './config/env';

const config = loadConfig();
const app = createApp();

app.listen(config.port, () => {
  console.log(`Queue Platform API listening on port ${config.port}`);
});
