ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE users
  ALTER COLUMN business_id DROP NOT NULL;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('super_admin', 'owner', 'admin'));

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_business_scope_check;

ALTER TABLE users
  ADD CONSTRAINT users_business_scope_check
  CHECK (
    (role = 'super_admin' AND business_id IS NULL)
    OR (role IN ('owner', 'admin') AND business_id IS NOT NULL)
  );
