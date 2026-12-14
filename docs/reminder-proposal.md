# Pre-Appointment Reminder Proposal (Future Step)

As requested, no reminder scheduler code has been added yet. Below is the recommended design when implementing pre-appointment reminders in a future step:

## Proposed Approach

1. **Tracking Column on `bookings`**
   - Add `reminder_sent_at TIMESTAMPTZ NULL` (and optionally a partial index `WHERE status = 'confirmed' AND reminder_sent_at IS NULL`).
   - Prevents duplicate reminders if the worker restarts or runs multiple cycles.

2. **Scheduled Poller (`node-cron` or `setInterval` worker)**
   - Run every 5 minutes, querying confirmed bookings whose `start_time` falls within `[NOW() + 55 minutes, NOW() + 65 minutes]` (e.g., 1-hour reminder) and `reminder_sent_at IS NULL`.
   - Join `clients` (`telegram_id`), `businesses` (`name`, `timezone`), `services` (`name`), and `staff` (`full_name`) strictly scoped by `business_id`.

3. **Delivery & Idempotency**
   - Send reminder message via `bot.api.sendMessage(client.telegram_id, ...)` only when `telegram_id IS NOT NULL`.
   - Update `bookings.reminder_sent_at = NOW()` inside a safe update (`WHERE id = $1 AND business_id = $2 AND reminder_sent_at IS NULL`).
   - Handle Telegram `403 Forbidden` (client blocked the bot) gracefully without crashing the worker loop.
