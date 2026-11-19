# Booking confirmation email

Ticket Box records a `booking.confirmed.v1` event when manual, mock or SePay settlement first confirms a booking. The booking and event commit together. Replayed payments return the original result. A database constraint allows one event per booking and event type. Accounts without an email produce a skipped delivery. Capture is off by default and starts with new confirmations.

## Enable a sandbox deployment

1. Apply [confirmation-outbox.sql](../src/main/resources/db/confirmation-outbox.sql) to the application's PostgreSQL database as the migration owner. The Hibernate setting does not create this schema. Provision a separate login for the worker. The example below uses placeholder role names.

   ```sql
   GRANT USAGE ON SCHEMA notifications TO ticketbox_api_role, ticketbox_worker_role;
   GRANT INSERT ON notifications.confirmation_events,
       notifications.confirmation_deliveries TO ticketbox_api_role;
   GRANT SELECT ON notifications.confirmation_events,
       notifications.confirmation_deliveries TO ticketbox_worker_role;
   GRANT UPDATE (status, attempts, available_at, lease_token, first_send_at,
       request_hash, provider_id, last_result, updated_at)
       ON notifications.confirmation_deliveries TO ticketbox_worker_role;
   ```

2. Set `TICKETBOX_CONFIRMATIONS=sandbox` on the web service after the migration and grants are in place. The API can accept payments while the worker is offline.
3. Build the worker from the repository root with `./gradlew -p confirmation-worker installDist` or `docker build -t ticketbox-confirmations confirmation-worker`. The Gradle distribution starts with `confirmation-worker/build/install/confirmation-worker/bin/confirmation-worker` (use the corresponding `.bat` on Windows).
4. For Render, create a Background Worker in the same region as your database or use [the worker Blueprint](../confirmation-worker/render.yaml) with the Blueprint path `confirmation-worker/render.yaml`. The root web Blueprint can deploy independently. Review the worker's compute charge before creating the service. Set `CONFIRMATION_DB_URL` to a JDBC URL such as `jdbc:postgresql://<private-host>:5432/<database>`, and supply `CONFIRMATION_DB_USER` and `CONFIRMATION_DB_PASSWORD` in private service settings. Use TLS as required by your database. [Render background workers](https://render.com/docs/background-workers)
5. Use `CONFIRMATION_MODE=sandbox`. Sandbox jobs are marked `SIMULATED` with a stable receipt and make zero provider calls. A sandbox worker consumes only events captured in sandbox mode.

## Live delivery

Use a verified sender on Resend. Set the worker's `CONFIRMATION_MODE=live`, `CONFIRMATION_FROM`, `RESEND_API_KEY`, and `CONFIRMATION_SITE_URL`. For this site the application URL is `https://ticketbox-1.onrender.com/api/`. The email links to its authenticated `#bookings` view. Set `TICKETBOX_CONFIRMATIONS=live` on the API when you want real confirmations, including any bookings made using an enabled demo payment flow. Set capture to `off` to stop adding new events. Suspend the worker to pause queued delivery.

## Recovery and monitoring

The worker claims one due job at a time using PostgreSQL row locking. Each claim commits a 90-second lease. A replacement worker can reclaim an expired lease. The current lease token fences completion. Every send uses the event UUID in the provider key and records the hash of the exact request before dispatch. A payload change, an ambiguous attempt outside the 23-hour retry window, or exhaustion of ten attempts requires operator review. The worker backs off after timeouts, rate limits and temporary provider errors. Permanent rejections are recorded as `FAILED`. Provider acceptance is recorded as `SENT`; inbox placement and bounces require provider delivery telemetry. [Resend idempotency keys](https://resend.com/changelog/idempotency-keys)

Logs include the event UUID, attempt number, outcome and a minute-by-minute summary of outstanding jobs, oldest queue age, retries, terminal problems and maximum recent delivery latency. Use the process startup message to identify restarts. For `REVIEW`, reconcile the event key and provider receipt in the provider dashboard before considering manual recovery. Keep the original event and deduplication key.

Only current delivery state is kept per event. To limit retention of recipient addresses, schedule the following as the migration owner according to your retention policy. This example clears addresses 30 days after a completed, simulated or skipped delivery and keeps the deduplication record. Failed and ambiguous jobs are retained for reconciliation.

```sql
UPDATE notifications.confirmation_events e SET recipient = NULL
FROM notifications.confirmation_deliveries d
WHERE e.id = d.event_id AND e.recipient IS NOT NULL
  AND d.status IN ('SENT', 'SIMULATED', 'SKIPPED')
  AND d.updated_at < now() - interval '30 days';
```
