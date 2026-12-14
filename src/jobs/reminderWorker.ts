import { Job, Queue, Worker } from 'bullmq';
import { Bot } from 'grammy';
import IORedis from 'ioredis';
import { loadConfig, requireTelegramBotToken } from '../config/env';
import { pool } from '../db/pool';
import { logger } from '../utils/logger';

interface ReminderJob {
  businessId: string;
  bookingId: string;
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.redisUrl) {
    throw new Error('REDIS_URL must be set to run the reminder worker');
  }

  const token = requireTelegramBotToken();
  const bot = new Bot(token);
  const connection = new IORedis(config.redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue<ReminderJob>('booking-reminders', { connection });

  const enqueueDueReminders = async (): Promise<void> => {
    const leadMinutes = config.reminderLeadMinutes ?? 60;
    const leadMs = leadMinutes * 60_000;
    const due = await pool.query<{
      business_id: string;
      id: string;
    }>(
      `SELECT b.business_id, b.id
       FROM bookings b
       WHERE b.status = 'confirmed'
         AND b.reminder_sent_at IS NULL
         AND b.start_time <= NOW() + $1::interval
         AND b.start_time > NOW()`,
      [`${leadMs / 60_000} minutes`]
    );

    for (const booking of due.rows) {
      await queue.add(
        'send-reminder',
        { businessId: booking.business_id, bookingId: booking.id },
        {
          jobId: `${booking.business_id}:${booking.id}`,
          removeOnComplete: true,
          removeOnFail: 100,
          attempts: 5,
          backoff: { type: 'exponential', delay: 30_000 },
        }
      );
    }
  };

  const worker = new Worker<ReminderJob>(
    'booking-reminders',
    async (job: Job<ReminderJob>) => {
      const details = await pool.query<{
        business_id: string;
        booking_id: string;
        telegram_id: number;
        business_name: string;
        service_name: string;
        start_time: string;
        timezone: string;
      }>(
        `SELECT
           b.business_id,
           b.id AS booking_id,
           c.telegram_id,
           biz.name AS business_name,
           sv.name AS service_name,
           b.start_time,
           biz.timezone
         FROM bookings b
         INNER JOIN clients c
           ON c.id = b.client_id AND c.business_id = b.business_id
         INNER JOIN businesses biz ON biz.id = b.business_id
         INNER JOIN services sv
           ON sv.id = b.service_id AND sv.business_id = b.business_id
         WHERE b.id = $1
           AND b.business_id = $2
           AND b.status = 'confirmed'
           AND b.reminder_sent_at IS NULL
           AND c.telegram_id IS NOT NULL`,
        [job.data.bookingId, job.data.businessId]
      );

      const booking = details.rows[0];
      if (!booking) {
        return;
      }

      const idempotencyKey = `booking-reminder:${booking.booking_id}`;
      await pool.query(
        `INSERT INTO notification_deliveries
           (business_id, booking_id, channel, idempotency_key, status, attempts)
         VALUES ($1, $2, 'telegram', $3, 'sending', $4)
         ON CONFLICT (business_id, idempotency_key)
         DO UPDATE SET status = 'sending', attempts = notification_deliveries.attempts + 1,
                       updated_at = NOW()`,
        [booking.business_id, booking.booking_id, idempotencyKey, job.attemptsMade + 1]
      );

      const start = new Intl.DateTimeFormat('en-GB', {
        timeZone: booking.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(booking.start_time));

      await bot.api.sendMessage(
        booking.telegram_id,
        `Reminder: ${booking.business_name} - ${booking.service_name} at ${start}.`
      );

      await pool.query(
        `UPDATE bookings
         SET reminder_sent_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND business_id = $2 AND reminder_sent_at IS NULL`,
        [booking.booking_id, booking.business_id]
      );
      await pool.query(
        `UPDATE notification_deliveries
         SET status = 'delivered', delivered_at = NOW(), updated_at = NOW(), last_error = NULL
         WHERE business_id = $1 AND idempotency_key = $2`,
        [booking.business_id, idempotencyKey]
      );
    },
    { connection }
  );

  worker.on('failed', (job, error) => {
    if (!job) return;
    void pool
      .query(
        `UPDATE notification_deliveries
         SET status = 'failed', attempts = GREATEST(attempts, $3),
             last_error = $4, updated_at = NOW()
         WHERE business_id = $1
           AND idempotency_key = $2`,
        [
          job.data.businessId,
          `booking-reminder:${job.data.bookingId}`,
          job.attemptsMade,
          error.message,
        ]
      )
      .catch((dbError) => {
        logger.error({ err: dbError }, 'Could not record notification failure');
      });
  });

  const scheduler = setInterval(() => {
    void enqueueDueReminders().catch((error) => {
      logger.error({ err: error }, 'Could not enqueue reminder jobs');
    });
  }, 60_000);

  await enqueueDueReminders();

  const shutdown = async (): Promise<void> => {
    clearInterval(scheduler);
    await worker.close();
    await queue.close();
    await connection.quit();
    await pool.end();
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

if (require.main === module) {
  main().catch((error) => {
    logger.error({ err: error }, 'Reminder worker failed to start');
    process.exitCode = 1;
  });
}
