import { requireTelegramBotToken } from '../config/env';
import { pool } from '../db/pool';
import { logger } from '../utils/logger';
import { createBookingBot } from './bookingBot';

const token = requireTelegramBotToken();
const bot = createBookingBot(token, pool);

bot.catch((err) => {
  logger.error({ err: err.error }, 'Telegram bot error');
});

logger.info('Starting Queue Platform Telegram bot');
bot.start();
