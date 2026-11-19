# Ticket Box implementation plan

The first release is a working booking demo with manual seat discovery. The next release adds Vietnamese and English natural-language search over the same discovery API. A separate Java worker delivers booking confirmations in the final release. The [portfolio roadmap](PORTFOLIO-ROADMAP.md) explains the product choices and how to present the project on a CV.

## 0. Establish the demo baseline

- Check the latest live commit and startup logs in the Render dashboard once access is available. Confirm the live service responds at `/api/actuator/health` and `/api/`. If the timeout persists, use the logs to identify the dependency or startup step that failed. [Render troubleshooting](https://render.com/docs/troubleshooting-deploys)
- Prepare an isolated demo deployment and database with fictional users, future screenings, and a sandbox payment flow. Use the existing `local` profile to develop the feature. For the public demo, seed screenings relative to the cinema date so the inventory stays usable. Keep the public demo's payment and email destinations in sandbox mode. [Current demo flow](../README.md)
- Record the starting commit and capture a booking in a fresh browser. Local development for the remaining work can begin while Render access is pending.

**Exit criterion.** A user can complete a sandbox booking. The hosted demo link goes on the CV once the same flow passes on Render.

## 1. Build manual showtime discovery

**PR 1. Add the search endpoint and connect it to the seat picker.**

1. Add `POST /api/discovery/search` with a `filters` object and a viewer `timeZone`. Start with optional `movieTitle`, `date`, `earliestTime`, `seatCount`, `maxTotalVnd` and `budgetComparison`. Default the comparison to inclusive. Default to two seats and the next seven days when count or date is omitted. Limit the search horizon to 14 days and group size to six seats. Reject invalid inputs with a field-level error.
2. Bind the Spring route and security matcher at `/discovery/search` because the servlet already adds `/api`. Use the public catalog's movie and show rules. Convert viewer-local bounds to instants with a server clock and then to the stored cinema-local time for the query. Exclude past screenings and archived films. Fetch candidates and seat snapshots in bounded queries. [Show repository](../src/main/java/com/example/ticketbox/show/repository/ShowRepository.java) · [Cinema time zone](../src/main/java/com/example/ticketbox/config/TicketboxTime.java)
3. Add a read-only seat projection for discovery. Treat a pending hold with an elapsed deadline as effectively available. The current seat picker takes write locks and clears expired holds, so reuse its expiry rule in the projection while leaving discovery free of those locks. Find consecutive seat numbers in the same row and on the same side of the aisle, using the full row layout to locate the aisle. Match the current seat map's aisle convention for the demo rooms. Calculate totals from database prices and rank by total, showtime, then seat group. Return up to three choices with `movieId`, `showId`, `startsAt`, displayed seat labels and IDs, `totalVnd`, and `checkedAt`. [Seat service](../src/main/java/com/example/ticketbox/showseat/service/ShowSeatServiceImpl.java)
4. Add the filters and result cards to the movie lineup in `App.jsx`. Use `api.js` and the existing time and money formatting helpers. **Choose seats** opens the selected screening, reloads its seat data, and preselects the suggested group only if every seat is still available. If the group has changed, show the refreshed map and let the user choose. The existing reservation transaction decides who gets the hold. [React lineup and seat picker](../frontend/src/App.jsx) · [Booking service](../src/main/java/com/example/ticketbox/booking/service/BookingServiceImpl.java)

**Exit criterion.** With two available adjacent seats beneath a chosen total budget, the result opens the intended screening. Taking one of those seats in another browser refreshes the picker and clears the stale suggestion. A search with no matches returns an empty list and keeps the applied filters editable.

## 2. Add natural-language input

**PR 2. Translate one prompt into the same search filters.**

1. Accept `prompt` and `time_zone` at `POST /api/discovery/assistant`. Use a local Ollama adapter with a structured output schema for the supported intent fields. The adapter returns only filters or a clarification. Apply the same Java validation and inventory query as manual search. Resolve relative dates in the backend. Preserve a strict comparison for “under 250,000₫” and an inclusive one for “up to 250,000₫”. Compare against the stored decimal total. [Local setup and CI plan](AI-DISCOVERY-CI.md)
2. Display the interpreted constraints before the result cards and let users edit and rerun them through the manual path. Distinguish a valid search with zero matches from ambiguous input and provider failure. For a timeout, unavailable provider, or invalid model response, keep manual search available and display a concise status.
3. Leave the model unset by default. Start with one local model call per submitted prompt, a 300-character request limit, a 15-second provider deadline, and one in-flight call per application instance. Send prompt text and date interpretation context only. Record latency and outcomes without logging prompts or customer data.

**Exit criterion.** Both languages can express a date, earliest time, seat count and total budget. Results satisfy the displayed constraints. The existing discovery UI remains useful with the AI feature flag off or the provider unavailable.

## 3. Add the durable confirmation job and worker

**PR 3. Persist `BookingConfirmed` alongside the payment transaction.**

- Add an additive schema migration under `src/main/resources/db` and document its application order. Include a unique event key per booking, versioned delivery payload, timestamps, attempt count, next attempt time, lease token and expiry, delivery state, and provider message ID when available.
- Insert the event inside `PaymentServiceImpl.settlePayment`, the common path for operator, mock, and SePay settlement. Persist it in the same transaction as the payment, booking, and seat updates. Enable capture on the demo only after applying the migration. Replayed successful callbacks must leave one event, and a rolled-back or declined payment must leave zero. [Settlement code](../src/main/java/com/example/ticketbox/payment/service/PaymentServiceImpl.java) · [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)

**PR 4. Run the worker as its own Java process.**

- Package a separate worker image and run it with PostgreSQL in Compose first. Give it a database role scoped to the outbox and delivery state. Claim due jobs in a short transaction using `FOR UPDATE SKIP LOCKED`, assign a lease token, and commit before sending. Set the send timeout shorter than the lease. Condition result updates on the lease token so an expired owner cannot overwrite the current owner's work. [PostgreSQL locking clauses](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- Start with a sandbox delivery adapter that can fail on demand. For hosted mail, use a provider that accepts an idempotency key and pass the stable event ID on each attempt. Back off on transient failures. Record terminal and ambiguous delivery separately. Keep retries inside the provider's deduplication window and reconcile ambiguous deliveries before replay outside it.
- Record oldest due job age, failed job count, and confirmation-to-delivery latency. Deploy as a Render Background Worker after verifying the worker's compute cost. It can be stopped independently while the API continues to record jobs. [Render Background Workers](https://render.com/docs/background-workers) · [Render pricing](https://render.com/pricing)

**Exit criterion.** With the worker stopped, one sandbox payment commits and leaves one pending job. After restart and a forced transient failure, the job recovers and the sandbox receives one confirmation. Replaying the payment callback and the delivery attempt exercises deduplication at both boundaries.

## 4. Collect evidence for the CV

- Preserve the existing reservation concurrency scenario as the starting point. On isolated PostgreSQL fixture data, measure 50 competing requests for one seat and record winner count, active holds and p95 latency. [Existing concurrency test](../src/test/java/com/example/ticketbox/service/ReservationConcurrencyTest.java)
- Evaluate 40 labeled Vietnamese and English prompts, including relative dates, strict budgets, sold-out shows, and provider failures. Record exact filter match, fallback count, and p95 search latency. Verify returned groups against the fixture inventory.
- Capture the worker recovery demo and record retries, delivery count and queue delay. Link the measured results, hosted demo, two-minute recording, and architecture diagram from the README.

Automated tests and benchmark runs are planned for when testing is resumed, per the repository's verification preference. [Repository instructions](../AGENTS.md)
