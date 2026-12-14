# Operations

## Deployments

Use the migration job before starting API, bot, or reminder processes. Never start application writes against an unmigrated schema.

For Docker Compose, set `POSTGRES_PASSWORD`, `JWT_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, and `CORS_ORIGIN` in the shell or local `.env`.

## Backups

Take regular PostgreSQL logical or provider-managed backups. Back up Redis only when queue state must be retained across a maintenance event; PostgreSQL remains the source of truth for reminder idempotency.

## Restores

Restore PostgreSQL into a clean database, run migrations, and verify business, user, booking, and notification counts. Re-drain BullMQ only after Redis connectivity is confirmed.

## Monitoring

Monitor API liveness/readiness, PostgreSQL connection saturation, API 5xx/4xx rates, booking 409/working-hour conflicts, BullMQ waiting/active/failed counts, reminder delivery failures, and Telegram bot process uptime.

Structured JSON logs redact authorization, passwords, password hashes, JWT secrets, and Telegram tokens.

## Scaling

Scale API instances independently after providing a shared PostgreSQL and Redis configuration. Keep bot processes at one instance unless grammY webhook or update deduplication is explicitly designed. Run multiple reminder worker instances safely; job IDs and database idempotency keys prevent duplicate delivery.

## Incidents

- Database unavailable: stop writes, restore readiness, and scale down API traffic if pool saturation is high.
- Redis unavailable: API remains operational; reminder worker jobs remain queue-dependent until Redis recovers.
- Telegram blocked by client: mark delivery permanently failed and do not repeatedly spam a blocked chat.
- Migration failure: stop deployment, inspect `schema_migrations`, restore only with the documented backup, and repair migrations without rewriting already-applied history.
