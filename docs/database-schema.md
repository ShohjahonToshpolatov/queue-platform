# Queue Platform — PostgreSQL Schema Design

Multi-tenant online booking platform supporting `barbershop`, `salon`, `dental`, and `other` businesses.

## Core Design Principles

1. **Tenant Isolation (`business_id`)**: Every business-owned table includes a `business_id` column referencing `businesses(id)`. Cross-table relations (`staff_services`, `working_hours`, `bookings`) use composite foreign keys `(business_id, <entity_id>)` so the database itself rejects accidental cross-tenant links.
2. **Domain-Neutral Naming**: Generic terms (`businesses`, `staff`, `services`, `clients`, `bookings`) are used across all business types instead of industry-specific terms.
3. **Minimal Personal Data (No Medical Data)**: `clients` stores only `full_name`, `phone`, and `telegram_id`. No diagnosis, medical history, or clinical notes are stored.
4. **Concurrency-Safe Double-Booking Prevention**: A PostgreSQL `EXCLUDE USING gist` constraint on `tstzrange(start_time, end_time, '[)')` prevents overlapping active bookings for the same staff member even under simultaneous requests.

---

## Tables

### 1. `businesses`
Stores each tenant organization.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique tenant identifier |
| `name` | `VARCHAR(150)` | `NOT NULL` | Business display name |
| `business_type` | `VARCHAR(20)` | `NOT NULL CHECK (business_type IN ('barbershop', 'salon', 'dental', 'other'))` | Categorizes business domain |
| `business_code` | `VARCHAR(64)` | `NOT NULL UNIQUE` | Deep-link code for `t.me/<bot>?start=<business_code>` |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Asia/Tashkent'` | Local timezone for working-hour slot calculation |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Why:** Separating `business_code` from `id` gives Telegram links clean, human-readable codes without exposing internal UUIDs. Storing `timezone` ensures local wall-clock working hours map accurately to UTC `TIMESTAMPTZ` booking timestamps.

---

### 2. `users`
Stores business owners/admins who access the admin panel.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique user identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `email` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Login identifier |
| `password_hash` | `TEXT` | `NOT NULL` | Bcrypt password hash (never plaintext) |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Owner/admin name |
| `role` | `VARCHAR(20)` | `NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin'))` | Access role |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Indexes:**
- `idx_users_business_id` on `(business_id)` — fast lookup of admins belonging to a business.
- `email` has an automatic unique index for fast login queries.

**Why:** Keeping authentication credentials in `users` rather than `businesses` allows multiple admins per business later without changing auth tables.

---

### 3. `staff`
Stores service providers (barbers, stylists, dentists, specialists) for a business.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique staff identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Display name shown to clients |
| `role_title` | `VARCHAR(100)` | `NULL` | Optional label (e.g., "Senior Barber") |
| `phone` | `VARCHAR(30)` | `NULL` | Optional contact phone |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft-disable without breaking past bookings |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Unique & Indexes:**
- `UNIQUE (business_id, id)` — enables composite foreign keys from child tables.
- `idx_staff_business_active` on `(business_id, is_active)` — fast retrieval of active staff for booking flows.

**Why:** `is_active` avoids deleting staff who have historical bookings (`ON DELETE RESTRICT` on bookings).

---

### 4. `services`
Stores bookable services offered by a business.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique service identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `name` | `VARCHAR(150)` | `NOT NULL` | Service name |
| `duration_minutes` | `INTEGER` | `NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 480)` | Duration used to compute slot end times |
| `price_amount` | `NUMERIC(12, 2)` | `NOT NULL CHECK (price_amount >= 0)` | Service price |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft-disable without losing booking history |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Unique & Indexes:**
- `UNIQUE (business_id, id)` — enables composite foreign keys.
- `idx_services_business_active` on `(business_id, is_active)` — fast catalog loading in bot and admin panel.

**Why:** Explicit bounds on `duration_minutes` (1–480 minutes) and `price_amount >= 0` enforce data sanity at the storage layer.

---

### 5. `staff_services`
Many-to-many mapping defining which staff members perform which services.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `staff_id` | `UUID` | `NOT NULL` | Staff member |
| `service_id` | `UUID` | `NOT NULL` | Assigned service |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |

**Keys & Indexes:**
- `PRIMARY KEY (business_id, staff_id, service_id)`
- `FOREIGN KEY (business_id, staff_id) REFERENCES staff(business_id, id) ON DELETE CASCADE`
- `FOREIGN KEY (business_id, service_id) REFERENCES services(business_id, id) ON DELETE CASCADE`
- `idx_staff_services_service` on `(business_id, service_id)` — fast lookup of staff who offer a chosen service.

**Why:** Composite foreign keys make it structurally impossible to link a staff member from Business A to a service from Business B.

---

### 6. `working_hours`
Weekly recurring schedule for each staff member.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique row identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `staff_id` | `UUID` | `NOT NULL` | Staff member |
| `day_of_week` | `SMALLINT` | `NOT NULL CHECK (day_of_week BETWEEN 0 AND 6)` | Day index (`0` = Sunday .. `6` = Saturday) |
| `start_time` | `TIME` | `NOT NULL` | Shift start (business local time) |
| `end_time` | `TIME` | `NOT NULL` | Shift end (business local time) |
| `is_day_off` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Marks weekly day off |

**Constraints & Indexes:**
- `CHECK (end_time > start_time)`
- `UNIQUE (business_id, staff_id, day_of_week)`
- `FOREIGN KEY (business_id, staff_id) REFERENCES staff(business_id, id) ON DELETE CASCADE`
- `idx_working_hours_business_staff` on `(business_id, staff_id, day_of_week)`

**Why:** One row per `(staff_id, day_of_week)` keeps weekly availability lookups `O(1)` per staff member.

---

### 7. `clients`
Stores minimal contact records for clients per business.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique client identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `telegram_id` | `BIGINT` | `NULL` | Telegram user ID when booked via bot |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Client name |
| `phone` | `VARCHAR(30)` | `NOT NULL` | Contact phone number |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Unique & Indexes:**
- `UNIQUE (business_id, id)` — enables composite foreign key from `bookings`.
- `UNIQUE (business_id, telegram_id)` — prevents duplicate client rows per business for the same Telegram account while allowing multiple `NULL` rows for walk-in/manual bookings.
- `idx_clients_business_phone` on `(business_id, phone)`

**Why:** Scoping `clients` by `business_id` ensures one business cannot see or overwrite a client's profile at another business, and storing only name/phone/telegram_id satisfies the no-medical-data rule.

---

### 8. `bookings`
Stores scheduled appointments.

| Column | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique booking identifier |
| `business_id` | `UUID` | `NOT NULL REFERENCES businesses(id) ON DELETE CASCADE` | Owning tenant |
| `staff_id` | `UUID` | `NOT NULL` | Assigned staff member |
| `service_id` | `UUID` | `NOT NULL` | Booked service |
| `client_id` | `UUID` | `NOT NULL` | Booking client |
| `start_time` | `TIMESTAMPTZ` | `NOT NULL` | Appointment start (UTC) |
| `end_time` | `TIMESTAMPTZ` | `NOT NULL` | Appointment end (UTC) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed'))` | Lifecycle status |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last update timestamp |

**Constraints & Indexes:**
- `CHECK (end_time > start_time)`
- `FOREIGN KEY (business_id, staff_id) REFERENCES staff(business_id, id) ON DELETE RESTRICT`
- `FOREIGN KEY (business_id, service_id) REFERENCES services(business_id, id) ON DELETE RESTRICT`
- `FOREIGN KEY (business_id, client_id) REFERENCES clients(business_id, id) ON DELETE RESTRICT`
- `idx_bookings_business_start` on `(business_id, start_time)`
- `idx_bookings_business_status_start` on `(business_id, status, start_time)`
- `idx_bookings_business_staff_start` on `(business_id, staff_id, start_time)`

---

## Preventing Double Bookings for the Same Staff Member

Checking availability in Node.js before `INSERT` is **not enough on its own**, because two concurrent requests can both read "slot is free" and both insert overlapping rows (a race condition).

To guarantee at most one active booking per staff member per time interval:

1. **PostgreSQL Exclusion Constraint (Hard Guarantee)**
   Enable `btree_gist` and add an exclusion constraint on `bookings`:
   ```sql
   CREATE EXTENSION IF NOT EXISTS btree_gist;

   ALTER TABLE bookings
     ADD CONSTRAINT no_overlapping_active_bookings
     EXCLUDE USING gist (
       business_id WITH =,
       staff_id WITH =,
       tstzrange(start_time, end_time, '[)') WITH &&
     )
     WHERE (status IN ('pending', 'confirmed'));
   ```
   - `tstzrange(start_time, end_time, '[)')` uses a half-open interval so adjacent slots (`10:00–10:30` and `10:30–11:00`) do **not** conflict, while any overlap (`10:15–10:45`) does.
   - `WHERE (status IN ('pending', 'confirmed'))` ensures `cancelled` bookings free up the slot immediately.
   - PostgreSQL rejects any conflicting concurrent `INSERT` with SQLSTATE `23P01` (`exclusion_violation`), which the API maps to HTTP `409 Conflict`.

2. **Application Transaction + Row Lock (Clean UX)**
   Inside a `BEGIN ... COMMIT` transaction, lock the target `staff` row with `SELECT id FROM staff WHERE id = $1 AND business_id = $2 FOR UPDATE`, verify working hours and active overlaps, and insert. This serializes concurrent attempts for the same staff member cleanly while the `EXCLUDE` constraint acts as an unbreakable safety net.
