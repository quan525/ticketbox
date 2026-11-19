package com.example.ticketbox.mail;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.Properties;
import java.util.UUID;

final class DeliveryQueue {
    record Job(UUID id, UUID lease, long booking, String recipient, String movie, String room,
               LocalDateTime showTime, int attempts) {}

    private final String url;
    private final Properties credentials = new Properties();
    private final String mode;

    DeliveryQueue(String url, String username, String password, String mode) {
        if (!url.startsWith("jdbc:postgresql://")) {
            throw new IllegalArgumentException("CONFIRMATION_DB_URL requires a PostgreSQL JDBC URL");
        }
        this.url = url;
        this.mode = mode;
        credentials.setProperty("user", username);
        credentials.setProperty("password", password);
        credentials.setProperty("connectTimeout", "5");
        credentials.setProperty("socketTimeout", "20");
    }

    Connection open() throws SQLException {
        return DriverManager.getConnection(url, credentials);
    }

    // Each statement commits independently. No transaction stays open during an HTTP call.
    Job claim(Connection db) throws SQLException {
        var lease = UUID.randomUUID();
        try (var query = db.prepareStatement("""
                WITH candidate AS (
                    SELECT event_id FROM notifications.confirmation_deliveries
                    WHERE mode = ? AND status IN ('PENDING', 'PROCESSING') AND available_at <= now()
                    ORDER BY available_at, event_id LIMIT 1 FOR UPDATE SKIP LOCKED
                ), claimed AS (
                    UPDATE notifications.confirmation_deliveries d
                    SET status = 'PROCESSING', lease_token = ?, attempts = attempts + 1,
                        available_at = now() + interval '90 seconds', updated_at = now()
                    FROM candidate c WHERE d.event_id = c.event_id
                    RETURNING d.event_id, d.attempts
                )
                SELECT e.*, c.attempts FROM claimed c
                JOIN notifications.confirmation_events e ON e.id = c.event_id
                """)) {
            query.setString(1, mode);
            query.setObject(2, lease);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) return null;
                return new Job(rows.getObject("id", UUID.class), lease, rows.getLong("booking_id"),
                        rows.getString("recipient"), rows.getString("movie"), rows.getString("room"),
                        rows.getObject("show_time", LocalDateTime.class), rows.getInt("attempts"));
            }
        }
    }

    // Save the request identity before dispatch. A restart can reuse it after an ambiguous send.
    boolean authorizeSend(Connection db, Job job, String hash) throws SQLException {
        try (var update = db.prepareStatement("""
                UPDATE notifications.confirmation_deliveries
                SET first_send_at = coalesce(first_send_at, now()), request_hash = ?
                WHERE event_id = ? AND lease_token = ? AND available_at > now()
                  AND (request_hash IS NULL OR request_hash = ?)
                  AND (first_send_at IS NULL OR first_send_at > now() - interval '23 hours')
                """)) {
            update.setString(1, hash);
            update.setObject(2, job.id());
            update.setObject(3, job.lease());
            update.setString(4, hash);
            return update.executeUpdate() == 1;
        }
    }

    boolean finish(Connection db, Job job, MailDelivery.Result result, long delay) throws SQLException {
        try (var update = db.prepareStatement("""
                UPDATE notifications.confirmation_deliveries
                SET status = ?, last_result = ?, provider_id = ?, lease_token = NULL,
                    updated_at = now(), available_at = now() + (? * interval '1 second')
                WHERE event_id = ? AND lease_token = ?
                """)) {
            update.setString(1, result.status());
            update.setString(2, result.reason());
            update.setString(3, result.receipt());
            update.setLong(4, delay);
            update.setObject(5, job.id());
            update.setObject(6, job.lease());
            return update.executeUpdate() == 1;
        }
    }

    void report(Connection db) throws SQLException {
        try (var query = db.prepareStatement("""
                SELECT count(*) FILTER (WHERE status IN ('PENDING','PROCESSING')) AS outstanding,
                       coalesce(extract(epoch FROM now() - min(occurred_at)
                           FILTER (WHERE status IN ('PENDING','PROCESSING'))), 0)::bigint AS oldest_seconds,
                       count(*) FILTER (WHERE attempts > 1) AS retried,
                       count(*) FILTER (WHERE status IN ('FAILED','REVIEW')) AS needs_attention,
                       coalesce(max(extract(epoch FROM updated_at - occurred_at))
                           FILTER (WHERE status IN ('SENT','SIMULATED') AND updated_at > now() - interval '1 hour'),
                           0)::bigint AS recent_max_latency_seconds
                FROM notifications.confirmation_deliveries d
                JOIN notifications.confirmation_events e ON e.id = d.event_id WHERE mode = ?
                """)) {
            query.setString(1, mode);
            try (var row = query.executeQuery()) {
                row.next();
                System.out.printf("mode=%s outstanding=%d oldest_seconds=%d retried=%d needs_attention=%d recent_max_latency_seconds=%d%n",
                        mode, row.getLong(1), row.getLong(2), row.getLong(3), row.getLong(4), row.getLong(5));
            }
        }
    }
}
