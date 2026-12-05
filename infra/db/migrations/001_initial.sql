CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  role text NOT NULL DEFAULT 'traveler' CHECK (role IN ('traveler','property_manager','booking_support','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manager_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 160),
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  city text NOT NULL,
  country_code char(2) NOT NULL,
  timezone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  name text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  sellable_units integer NOT NULL CHECK (sellable_units > 0),
  UNIQUE (property_id, name)
);

CREATE TABLE rate_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
  name text NOT NULL,
  currency char(3) NOT NULL,
  nightly_minor_units integer NOT NULL CHECK (nightly_minor_units >= 0),
  cancellation_terms jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE inventory_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
  rate_plan_id uuid NOT NULL REFERENCES rate_plans(id) ON DELETE RESTRICT,
  traveler_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  check_in date NOT NULL,
  check_out date NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status text NOT NULL CHECK (status IN ('active','converted','expired','released')),
  expires_at timestamptz NOT NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  UNIQUE (traveler_id, idempotency_key)
);
CREATE INDEX inventory_holds_active_range ON inventory_holds (room_type_id, check_in, check_out, expires_at) WHERE status = 'active';

CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid NOT NULL UNIQUE REFERENCES inventory_holds(id) ON DELETE RESTRICT,
  traveler_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('pending_payment','confirmed','cancelled','refund_pending','refunded','payment_failed')),
  confirmation_code text NOT NULL UNIQUE,
  currency char(3) NOT NULL,
  total_minor_units bigint NOT NULL CHECK (total_minor_units >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE provider_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome text,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('sandbox')),
  idempotency_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('succeeded','failed')),
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units >= 0),
  currency char(3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reservation_id, idempotency_key)
);

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  process_key text UNIQUE,
  status text NOT NULL CHECK (status IN ('pending','succeeded','failed')),
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units >= 0),
  currency char(3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reservation_id, idempotency_key)
);
