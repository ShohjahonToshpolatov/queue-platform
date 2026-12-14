# Queue Platform

A multi-tenant online booking platform for appointment-based businesses such as barbershops, beauty salons, dental clinics (`business_type`: `barbershop`, `salon`, `dental`, `other`).

Clients book appointments via a shared **Telegram bot** (`t.me/<bot>?start=<business_code>`), while business owners manage services, staff, working hours, and bookings through a **React admin panel**.

---

## Architecture Overview

- **Multi-Tenant Data Isolation (`business_id`)**
  - Every tenant-owned table (`users`, `staff`, `services`, `staff_services`, `working_hours`, `clients`, `bookings`) includes a `business_id` column and composite foreign keys `(business_id, id)` to prevent cross-tenant references at the database level.
  - Every authenticated API request extracts `businessId` exclusively from the verified JWT payload (`req.auth.businessId`), never from request parameters or body fields. Cross-tenant access returns `404`.
- **Double-Booking Prevention**
  - Availability slots are calculated in the business's IANA timezone (`businesses.timezone`) from staff `working_hours`, service `duration_minutes`, and active bookings.
  - Booking creation runs inside a PostgreSQL transaction locking the staff row (`SELECT ... FOR UPDATE`), backed by a PostgreSQL `EXCLUDE USING gist` constraint (`no_overlapping_active_bookings`) on `tstzrange(start_time, end_time, '[)') WHERE (status IN ('pending', 'confirmed'))`.
- **Privacy by Design**
  - No medical or clinical data (diagnoses, medical history) is stored. `clients` stores only `full_name`, `phone`, and `telegram_id`.

### Project Structure

```text
├── src/
│   ├── app.ts                  # Express app, Helmet, CORS, rate limiter, routes
│   ├── server.ts               # API server entrypoint
│   ├── config/env.ts           # Environment variable loader
│   ├── db/
│   │   ├── pool.ts             # PostgreSQL connection pool
│   │   ├── migrate.ts          # SQL migration runner
│   │   └── migrations/         # Versioned SQL schema migrations
│   ├── middleware/             # JWT authentication & JSON error handler
│   ├── controllers/            # HTTP request/response handlers
│   ├── routes/                 # Express routers (/api/auth, /api/services, /api/staff, /api/working-hours, /api/bookings)
│   ├── services/               # Business logic (auth, CRUD, availability, bookings)
│   ├── bot/                    # grammY Telegram booking bot & session state
│   └── utils/                  # Timezone math & UUID/auth validation helpers
├── admin/                      # Vite + React + TypeScript owner admin panel
├── docs/                       # Schema design, security audit, reminder proposal
├── tests/                      # Vitest isolation, booking, and bot flow tests
├── .env.example                # Backend environment template (no secret values)
└── render.yaml                 # Render multi-service deployment blueprint
```

---

## Tech Stack

- **Backend:** TypeScript, Node.js, Express, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`
- **Database:** PostgreSQL (`pg`, `btree_gist` exclusion constraint)
- **Telegram Bot:** `grammy`
- **Frontend Admin Panel:** React, TypeScript, Vite
- **Testing:** Vitest, Supertest

---

## Getting Started (Local Development)

### 1. Prerequisites

- Node.js 20+
- PostgreSQL 15+ (with `pgcrypto` and `btree_gist` extensions available)
- A Telegram bot token from `@BotFather` (only required to run the bot process)

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root and fill in your local values (never commit `.env`):

```bash
cp .env.example .env
```

For the admin panel, optionally copy `admin/.env.example` to `admin/.env` (leave empty in local dev to use Vite's `/api` proxy to `http://localhost:3000`):

```bash
cp admin/.env.example admin/.env
```

### 3. Install Dependencies & Run Database Migrations

```bash
npm install
npm run migrate
```

### 4. Start the Backend API, Bot, and Admin Panel

In separate terminals:

```bash
# Terminal 1: Express API (http://localhost:3000)
npm run dev

# Terminal 2: Telegram Bot (requires TELEGRAM_BOT_TOKEN in .env)
npm run bot

# Terminal 3: React Admin Panel (http://localhost:5173)
cd admin
npm install
npm run dev
```

### 5. Run Tests & Production Builds

```bash
# Backend TypeScript build + Vitest suite
npm run build
npm test

# Admin panel TypeScript check + Vite build
cd admin && npm run build
```

---

## Environment Variables Reference (`.env.example`)

| Variable | Description |
| --- | --- |
| `PORT` | HTTP port for the Express API (defaults to `3000`) |
| `NODE_ENV` | `development` or `production` (enables SSL on `DATABASE_URL` in production) |
| `DATABASE_URL` | Full PostgreSQL connection string (`postgres://user:pass@host:5432/db`) |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Individual PostgreSQL connection fields (used when `DATABASE_URL` is unset) |
| `JWT_SECRET` | Secret key (minimum 32 characters) used to sign/verify owner JWTs |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `24h`) |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated (e.g. `https://admin.example.com`) |
| `TELEGRAM_BOT_TOKEN` | Bot token issued by `@BotFather` |
| `TELEGRAM_BOT_USERNAME` | Bot username (without `@`) for generating `t.me/<bot>?start=<business_code>` links |
| `SUPER_ADMIN_EMAIL` | Optional email for seeding the platform `super_admin` account on startup |
| `SUPER_ADMIN_PASSWORD` | Optional password for seeding the platform `super_admin` account on startup |
| `REDIS_URL` | Redis connection URL used by BullMQ reminder jobs |
| `REMINDER_LEAD_MINUTES` | Reminder window in minutes (default `60`) |

In `admin/.env.example`:

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Public URL of the deployed Express API (e.g. `https://queue-platform-api.onrender.com`) |

---

## Deployment

### Option A: Render (using `render.yaml`)

1. Push the repository to GitHub (verify `.env` is ignored via `.gitignore`).
2. In the Render dashboard, select **New → Blueprint** and connect your `queue-platform` repository.
3. Render reads [`render.yaml`](./render.yaml) and provisions:
   - `queue-platform-db` (PostgreSQL)
   - `queue-platform-api` (runs `npm run migrate:prod && npm start` on deploy)
   - `queue-platform-bot` (background worker running `npm run bot:prod`)
   - `queue-platform-admin` (static site built from `admin/dist`)
4. Fill in the prompted secret environment variables in Render:
   - `JWT_SECRET` (random 32+ char string) on `queue-platform-api`
   - `CORS_ORIGIN` (the URL of `queue-platform-admin`) on `queue-platform-api`
   - `TELEGRAM_BOT_TOKEN` on `queue-platform-bot`
   - `VITE_API_BASE_URL` (the URL of `queue-platform-api`) on `queue-platform-admin`

### Option B: Railway

1. Create a new Railway project and add a **PostgreSQL** service.
2. Add three services from your GitHub repo:
   - **API Service:** Build `npm install && npm run build`, Start `npm run migrate:prod && npm start`, Variables: `NODE_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `JWT_SECRET`, `JWT_EXPIRES_IN=24h`, `CORS_ORIGIN`.
   - **Bot Worker:** Build `npm install && npm run build`, Start `npm run bot:prod`, Variables: `NODE_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `TELEGRAM_BOT_TOKEN`.
   - **Admin Panel:** Root directory `admin`, Build `npm install && npm run build`, Output directory `dist`, Variable: `VITE_API_BASE_URL`.

## Docker Development

Copy `.env.example` to `.env`, set `POSTGRES_PASSWORD`, `JWT_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, and `CORS_ORIGIN`, then run:

```bash
docker compose up --build
```

Services:

- API: `http://localhost:3000`
- Admin panel: `http://localhost:8080`
- PostgreSQL: internal Compose service `postgres`
- Redis: internal Compose service `redis`
- Telegram bot: `bot`
- Reminder worker: `reminders`

Health endpoints:

- `GET /health/live` checks process liveness
- `GET /health/ready` checks PostgreSQL connectivity
- `GET /health` remains the general database health endpoint

## CI

GitHub Actions validates backend tests, backend build, production dependency audit, admin dependencies, and admin production build on pushes and pull requests.
