# API Contract

All API routes except auth and health require a Bearer JWT.

## Authentication

- POST `/api/auth/register`
- POST `/api/auth/login`

Registration and login bodies use strict Zod schemas. The response contains a JWT and tenant/business context.

## Owner Routes

- `/api/business/me`
- `/api/clients`
- `/api/services`
- `/api/staff`
- `/api/working-hours`
- `/api/bookings`

Booking status changes accept `pending`, `confirmed`, `cancelled`, or `completed`. Terminal and invalid transitions return `400`; unknown tenant-owned resources return `404`.

## Super-Admin Routes

- GET `/api/admin/businesses`
- POST `/api/admin/businesses`
- PATCH `/api/admin/businesses/:id/status`

## Health

- GET `/health/live` returns process liveness.
- GET `/health/ready` returns PostgreSQL readiness.
- GET `/health` returns general database health.

## Errors

Validation errors return `400` with a details array. Authentication and role failures return `401` or `403`. Tenant mismatches return `404`. Booking conflicts return `409`. Unexpected errors return `500` with a generic message.
