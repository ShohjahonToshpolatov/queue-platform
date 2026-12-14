import { requireTelegramBotToken } from '../config/env';
import { pool } from '../db/pool';
import { createBookingBot } from './bookingBot';

const token = requireTelegramBotToken();
const bot = createBookingBot(token, pool);

bot.catch((err) => {
  console.error('Telegram bot error:', err.error);
});

console.log('Starting Queue Platform Telegram bot...');
bot.start();
