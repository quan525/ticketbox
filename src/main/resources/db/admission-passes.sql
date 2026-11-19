BEGIN;

CREATE TABLE IF NOT EXISTS admission_passes (
    booking_id BIGINT PRIMARY KEY REFERENCES bookings (id),
    code_digest VARCHAR(64) NOT NULL UNIQUE,
    checked_in_at TIMESTAMP(6) WITH TIME ZONE,
    checked_in_by VARCHAR(255),
    admitted_seats INTEGER,
    CONSTRAINT ck_admission_passes_check_in CHECK (
        (checked_in_at IS NULL AND checked_in_by IS NULL AND admitted_seats IS NULL)
        OR (checked_in_at IS NOT NULL AND checked_in_by IS NOT NULL AND admitted_seats IS NOT NULL AND admitted_seats > 0)
    )
);

CREATE INDEX IF NOT EXISTS ix_admission_passes_checked_in_at ON admission_passes (checked_in_at);

COMMIT;
