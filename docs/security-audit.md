# Security Audit Report (Steps 3–5)

## Findings & Resolutions

1. **Missing HTTP security headers, CORS policy, and JSON body size limit**
   - *Risk:* Express defaults expose `X-Powered-By` and accept unbounded or unconfigured cross-origin requests.
   - *Fix:* Added `helmet()`, configurable `cors({ origin })` via `CORS_ORIGIN`, and `express.json({ limit: '100kb' })` in `src/app.ts`.

2. **No rate limiting on authentication endpoints**
   - *Risk:* `/api/auth/register` and `/api/auth/login` could be brute-forced without throttling.
   - *Fix:* Added `express-rate-limit` (30 requests per 15 minutes per IP) on `/api/auth`.

3. **Malformed JSON request bodies produced `500 Internal server error`**
   - *Risk:* Express `SyntaxError` during body parsing fell through to the catch-all 500 handler.
   - *Fix:* Explicitly mapped `entity.parse.failed` errors to `400 Invalid JSON payload` in `src/middleware/errorHandler.ts`.

4. **Unvalidated IANA timezone strings at registration**
   - *Risk:* Arbitrary strings in `timezone` could fail later in PostgreSQL `AT TIME ZONE` queries.
   - *Fix:* Added `Intl.DateTimeFormat` validation in `registerSchema` (`src/services/auth.service.ts`) and `.strict()` on auth schemas.

5. **Unique day conflict on `PATCH /api/working-hours/:id` returned 500**
   - *Risk:* Moving a working hour entry to an already configured `day_of_week` triggered PostgreSQL error `23505`.
   - *Fix:* Caught SQLSTATE `23505` and returned `409 Conflict` in `src/services/workingHours.service.ts`.

## Verified Controls

- **Multi-Tenant Isolation:** Every CRUD query scopes `WHERE ... AND business_id = $N` using `req.auth.businessId` from the verified JWT. Request bodies use `.strict()` Zod schemas so `business_id` / `businessId` cannot be injected. Cross-tenant access attempts return `404`.
- **SQL Injection:** All database queries use parameterized `$1, $2, ...` placeholders. Dynamic `UPDATE` statements only interpolate hardcoded column names.
- **Password Storage:** Passwords are hashed with `bcryptjs` (`SALT_ROUNDS = 12`) and `password_hash` is never returned in API responses.
- **JWT Handling:** Tokens require `JWT_SECRET` (minimum 32 characters, no fallback secret in code), pin `HS256`, and enforce finite expiration via `JWT_EXPIRES_IN`.
