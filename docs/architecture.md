# Architecture

Queue Platform is a multi-tenant appointment SaaS built from four runtime processes:

- Express API: tenant authentication, business configuration, scheduling, and booking lifecycle.
- PostgreSQL: tenant-owned data, transactions, composite foreign keys, and overlap exclusion constraints.
- React/Vite admin: owner, staff, client, booking, and super-admin workflows.
- grammY Telegram bot: public deep-link booking and client booking cancellation.

An optional Redis-backed BullMQ reminder worker processes due confirmed bookings. It is isolated from the API and bot processes and uses database idempotency state to prevent duplicate Telegram delivery.

## Request Flow

Browser or Telegram requests enter the API or bot. Tenant API requests authenticate a Bearer JWT and derive `businessId` from the verified token. Each tenant query applies `business_id` filters and the database also constrains cross-table tenant relationships with composite keys.

Booking creation uses a staff-row lock, service and working-hour validation, an explicit overlap query, and a PostgreSQL exclusion constraint as the final concurrency guard.

## Process Boundaries

- API process: serves HTTP and runs super-admin seeding.
- Bot process: owns grammY update handling.
- Reminder worker: scans due bookings and sends BullMQ jobs.
- Migration job: applies versioned SQL in lexical order.
- Admin process: serves static files and proxies `/api` to the API.
