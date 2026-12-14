import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'password',
      'password_hash',
      'TELEGRAM_BOT_TOKEN',
      'JWT_SECRET',
    ],
    remove: true,
  },
});
