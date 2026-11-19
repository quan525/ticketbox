package com.example.ticketbox.mail;

import java.net.URI;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.ThreadLocalRandom;

public final class ConfirmationWorker {
    private static final int MAX_ATTEMPTS = 10;
    private final DeliveryQueue queue;
    private final MailDelivery mail;

    private ConfirmationWorker(DeliveryQueue queue, MailDelivery mail) {
        this.queue = queue;
        this.mail = mail;
    }

    public static void main(String[] args) throws InterruptedException {
        String configuredMode = System.getenv("CONFIRMATION_MODE");
        String mode = configuredMode == null ? "SANDBOX" : configuredMode.strip().toUpperCase(Locale.ROOT);
        if (!mode.equals("SANDBOX") && !mode.equals("LIVE")) {
            throw new IllegalArgumentException("CONFIRMATION_MODE must be sandbox or live");
        }
        boolean live = mode.equals("LIVE");
        var queue = new DeliveryQueue(required("CONFIRMATION_DB_URL"), required("CONFIRMATION_DB_USER"),
                required("CONFIRMATION_DB_PASSWORD"), mode);
        var mail = new MailDelivery(live ? required("CONFIRMATION_FROM") : "sandbox@ticketbox.invalid",
                URI.create(live ? required("CONFIRMATION_SITE_URL") : "https://ticketbox.invalid/api/"),
                live ? required("RESEND_API_KEY") : null);
        System.out.println("confirmation_worker_started mode=" + mode);
        new ConfirmationWorker(queue, mail).run();
    }

    private static String required(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Missing " + key);
        return value;
    }

    private void run() throws InterruptedException {
        long lastReport = System.nanoTime() - Duration.ofMinutes(1).toNanos();
        while (!Thread.currentThread().isInterrupted()) {
            try (var db = queue.open()) {
                while (!Thread.currentThread().isInterrupted()) {
                    if (System.nanoTime() - lastReport >= Duration.ofMinutes(1).toNanos()) {
                        queue.report(db);
                        lastReport = System.nanoTime();
                    }
                    var job = queue.claim(db);
                    if (job == null) {
                        Thread.sleep(3000);
                    } else {
                        deliver(db, job);
                    }
                }
            } catch (SQLException unavailable) {
                System.err.println("confirmation_database_unavailable sql_state=" + unavailable.getSQLState());
                Thread.sleep(5000);
            }
        }
    }

    private void deliver(Connection db, DeliveryQueue.Job job) throws SQLException, InterruptedException {
        var body = mail.render(job);
        MailDelivery.Result result;
        if (job.attempts() > MAX_ATTEMPTS) {
            result = MailDelivery.Result.review("attempt_limit");
        } else if (!queue.authorizeSend(db, job, MailDelivery.hash(body))) {
            result = MailDelivery.Result.review("lease_payload_or_window_changed");
        } else {
            result = mail.send(job.id(), body);
        }
        if (result.status().equals("PENDING") && job.attempts() >= MAX_ATTEMPTS) {
            result = MailDelivery.Result.review(result.reason());
        }
        long delay = 0;
        if (result.status().equals("PENDING")) {
            long backoff = Math.min(3600L, 30L << (job.attempts() - 1));
            delay = Math.max(result.retryAfter(), backoff + ThreadLocalRandom.current().nextLong(15));
        }
        if (queue.finish(db, job, result, delay)) {
            System.out.printf("confirmation event=%s status=%s attempt=%d result=%s%n",
                    job.id(), result.status(), job.attempts(), result.reason());
        }
    }
}
