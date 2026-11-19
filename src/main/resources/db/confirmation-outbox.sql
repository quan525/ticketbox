BEGIN;

CREATE SCHEMA IF NOT EXISTS notifications;

CREATE TABLE IF NOT EXISTS notifications.confirmation_events (
    id uuid PRIMARY KEY,
    booking_id bigint NOT NULL,
    event_type text NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    recipient text,
    movie text NOT NULL,
    room text NOT NULL,
    show_time timestamp,
    UNIQUE (booking_id, event_type)
);

CREATE TABLE IF NOT EXISTS notifications.confirmation_deliveries (
    event_id uuid PRIMARY KEY REFERENCES notifications.confirmation_events(id),
    mode text NOT NULL CHECK (mode IN ('SANDBOX', 'LIVE')),
    status text NOT NULL CHECK (status IN
        ('PENDING', 'PROCESSING', 'SENT', 'SIMULATED', 'SKIPPED', 'FAILED', 'REVIEW')),
    attempts integer NOT NULL DEFAULT 0,
    available_at timestamptz NOT NULL DEFAULT now(),
    lease_token uuid,
    first_send_at timestamptz,
    request_hash text,
    provider_id text,
    last_result text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'PROCESSING') = (lease_token IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS confirmation_due_idx
    ON notifications.confirmation_deliveries (mode, available_at, event_id)
    WHERE status IN ('PENDING', 'PROCESSING');

COMMIT;
