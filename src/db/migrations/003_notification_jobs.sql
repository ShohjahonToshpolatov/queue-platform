ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL,
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('telegram')),
  idempotency_key VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('queued', 'sending', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, booking_id) REFERENCES bookings(business_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bookings_reminder_due
  ON bookings (start_time)
  WHERE status = 'confirmed' AND reminder_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status
  ON notification_deliveries (business_id, status, updated_at);
