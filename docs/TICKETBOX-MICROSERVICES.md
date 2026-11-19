# Ticket Box feature and microservice design

The booking application owns reservations, payments, and admissions. The [confirmation worker](CONFIRMATION-WORKER.md) is the first independently runnable microservice. It handles confirmation emails asynchronously and can be restarted or redeployed while customers continue booking. The ten features below use the current Spring Boot API, PostgreSQL, and React application.

## Features and acceptance criteria

| Feature | Where to use it | Expected behavior |
| --- | --- | --- |
| 1. Compare screenings | Find seats together | Compare up to three results by screening time, room, seat group, and total. Open the selected screening in the current seat picker. |
| 2. Share a screening | Screening result or seat picker | Open a shared link to one screening and fetch fresh details. An unavailable or malformed link leaves the catalog usable. The link carries only a public screening ID. |
| 3. Search booking history | My bookings | Find personal reservations by title, room, seat, or reference. Filter by status and sort upcoming screenings. The expiry filter follows the hold deadline. |
| 4. Add a booking to a calendar | An upcoming confirmed booking | Download an `.ics` event with the screening's actual start and end and enough detail to identify the reservation. Calendar clients receive UTC timestamps. [iCalendar specification](https://www.rfc-editor.org/rfc/rfc5545.html) |
| 5. Open a digital admission pass | A confirmed booking | The booking owner can open a QR and text code for their group. Ticket Box holds a hash of the code and rotates it when the owner opens a new pass. |
| 6. Check in a group once | Staff admissions desk | Authorized staff enter a pass code or scan it with a keyboard scanner. The admission window opens 30 minutes before the screening and closes at show end. A repeat displays the existing check-in. |
| 7. Review check-in history | Staff admissions desk | Staff with booking visibility can view recent admissions with screening, time, operator, and guest count. |
| 8. Export filtered records | Staff bookings and payments | Download CSV for the active filters and the data visible to the operator. Prevent text cells from executing spreadsheet formulas. |
| 9. Review sales and occupancy | Staff showtimes | Compare capacity, sold seats, held seats, and payment totals for a cinema day. The report follows the viewer's staff permissions and distinguishes verified payments from demos. |
| 10. Print a venue run sheet | Staff showtimes | Select a cinema day, find screenings by room or title, and print the schedule grouped by room, including screenings that run past midnight. |

Apply the [admission table migration](../src/main/resources/db/admission-passes.sql) before deploying the admissions features to PostgreSQL instances that manage their own schema. The default Hibernate update mode also creates the table for local development.

## Service boundaries

| Component | Owns | Interface |
| --- | --- | --- |
| Ticket Box API | Catalog, screening inventory, bookings, payment ledger, permissions, and admission records | Current HTTP API and versioned confirmation outbox events |
| Confirmation worker | Delivery attempts, recovery, provider acknowledgement, and delivery metrics | Private PostgreSQL connection with a narrowly scoped database role and outbound email API |
| Local showtime assistant | Transient interpretation of discovery filters | Existing discovery API in Ticket Box, with optional Ollama on loopback |

Keep reservation, payment and admission writes in the booking application. Its row locks and commit boundary determine which customer owns a seat. Send email from the worker because delivery can be delayed or retried independently of that decision. Customer emails should send recipients to the authenticated **My bookings** page so an admission credential is issued at the point of use.

```mermaid
sequenceDiagram
    participant Client as Customer or payment callback
    participant API as Ticket Box API
    participant DB as PostgreSQL
    participant Worker as Confirmation worker
    participant Mail as Email provider
    Client->>API: Settle payment
    API->>DB: Commit payment, booking, seats and outbox event
    DB-->>API: Commit succeeded
    API-->>Client: Booking confirmed
    Worker->>DB: Claim a due event and commit its lease
    Worker->>Mail: Send with stable event ID
    Mail-->>Worker: Provider acknowledgement
    Worker->>DB: Record delivery result using current lease token
```

## Event and delivery contract

- Write `booking.confirmed.v1` inside the common payment settlement transaction. Give it a stable UUID, `bookingId`, `occurredAt`, and a delivery payload with the recipient and the screening facts needed in the message. Use a unique constraint on event type and booking ID. Existing confirmed bookings should start without queued deliveries when the worker first rolls out. [Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)
- Start with one PostgreSQL instance and a separate schema for the delivery state. Grant the worker access to the queue and its delivery records. The worker gets the information it needs from the event payload, so it needs no access to users, payments, or admissions tables. Apply additive migrations before enabling outbox writes.
- Claim a bounded batch in a short transaction with `FOR UPDATE SKIP LOCKED`. Store a lease token and expiry, then send outside the transaction. Update results only while the worker holds the current token. Use the event UUID as the provider idempotency key. [PostgreSQL locking](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- Retry transient errors with backoff. Record permanent errors for review. Reconcile an ambiguous send before replay if the provider's deduplication window has elapsed. Keep a bounded history for troubleshooting and avoid logging recipients, message contents, or admission codes.

## Rollout and demonstration

1. **Enable outbox capture.** Apply the migration, then enable sandbox capture in an isolated demo. Capture defaults to off.
2. **Run the Java worker.** Start with the sandbox delivery adapter. Demonstrate a booking while the worker is stopped, then restart it and follow that event's simulated delivery receipt.
3. **Deploy independently.** CI builds the worker's Docker image. Run it as a Render background worker with a scoped database account. Its periodic queue summary reports age, retries, review counts and delivery latency. [Setup and operations](CONFIRMATION-WORKER.md)
4. **Split the queue infrastructure when a second consumer needs it.** Introduce an event broker when there is a concrete requirement for additional consumers, independent retention, or replay. Keep one writer for bookings and inventory throughout the transition.

For a portfolio demo, use disposable data and a sandbox payment. Find and compare seats, complete a booking, download the calendar event, open the admission pass, and check the group in twice. The second attempt should show the original admission. Finish on the staff run sheet and follow the confirmation event UUID in the worker logs.
