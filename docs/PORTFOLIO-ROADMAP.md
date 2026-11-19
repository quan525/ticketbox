# Ticket Box portfolio roadmap

For Java backend and microservices applications, build the portfolio around a single demo that shows a seat reservation under contention, natural-language search backed by live inventory, and a confirmation worker recovering from failure.

Ticket Box already has Spring Boot, React, PostgreSQL, Redis-backed sessions, transactional seat holds, SePay webhook deduplication, staff permissions, and a Docker build in GitHub Actions. The previous public Render check timed out, so verify the live demo before putting its URL on a CV. [Current capabilities](../README.md) · [Render configuration](../render.yaml) · [Build workflow](../.github/workflows/build.yml)

The [implementation plan](PORTFOLIO-IMPLEMENTATION-PLAN.md) breaks this roadmap into reviewable PRs with API contracts and acceptance criteria.

## What the research suggests

- Ticketmaster offers natural-language event discovery and sends buyers to its own checkout. SeatGeek embeds conversational search in its existing search bar and returns live listings and seat maps. For Ticket Box, that suggests a search box that returns showtime and seat cards and opens the existing seat picker. [Ticketmaster](https://business.ticketmaster.com/ticketmaster-expands-live-event-discovery-across-ai-powered-experiences/) · [Ask SeatGeek](https://seatgeek.com/press/seatgeek-launches-ask-seatgeek-bringing-conversational-ai-search-to-its-marketplace)
- Carousell's Vietnam backend posting calls out end-to-end ownership, reliability, events, and judgment about where LLMs fit. NAVER Vietnam's Java posting emphasizes concurrency, deployment troubleshooting, and architecture documentation. These are examples of relevant hiring signals. Ticket Box can show them through a reproducible booking scenario and an independently deployed worker. [Carousell posting](https://jobs.smartrecruiters.com/carousellgroup/744000150378686) · [NAVER Vietnam posting](https://job-boards.greenhouse.io/navervietnam/jobs/4945991004)

## Build order

| Priority | Deliverable | Evidence for the application |
| --- | --- | --- |
| 1 | A working hosted demo with synthetic data, future-dated screenings, sandbox checkout, and an external alert on `/api/actuator/health` | A reviewer can open the app and finish a booking. A recording covers cold starts or demo downtime. [Render health checks](https://render.com/docs/health-checks) · [Render notifications](https://render.com/docs/notifications) |
| 2 | Vietnamese and English showtime search with adjacent-seat suggestions | The demo shows one prompt, visible filters, real inventory, and a result that opens the existing seat picker. |
| 3 | An independently deployed booking confirmation worker | The demo shows a confirmed booking, an email provider failure, and delivery after recovery using the same event ID. |
| 4 | Measured results and a concise project page | The README links to the demo, diagrams, reproducible validation, and a two-minute walkthrough. |

## Feature design

### Natural-language showtime search

Add a search field above the existing movie lineup that can handle a request like “Tìm 2 ghế cạnh nhau tối thứ Sáu sau 19h, tổng dưới 250.000₫.” Show the interpreted date, time, party size and total budget as editable filters. Return up to three cards with movie, screening time, suggested seats, total price and a **Choose seats** action. If no group fits, say which filters were applied and let the user edit them.

1. Add `POST /api/discovery/search` in Spring Boot. Pass the prompt and viewer time zone. Use one structured model call to extract a small set of intent fields such as title, date or relative day, earliest local time, seat count and total budget in VND. Ask for clarification when an essential constraint is ambiguous. [Structured model outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
2. Validate the intent in Java and resolve relative dates with the viewer's time zone and a server clock. Filter upcoming screenings to a bounded date window. Fetch seat snapshots with a read-only query using the existing expiry rule. The current seat picker takes write locks to clear expired holds, so reuse the rule and keep those locks out of discovery. Compute contiguous groups using row labels and seat numbers, and use a shared aisle boundary for the demo room so a suggested pair agrees with the seat map. Calculate the total from stored seat prices. Rank valid groups by total price, then screening time, with a stable tie-breaker. [Show service](../src/main/java/com/example/ticketbox/show/service/ShowServiceImpl.java) · [Seat service](../src/main/java/com/example/ticketbox/showseat/service/ShowSeatServiceImpl.java)
3. Return cards with IDs and prices from Ticket Box. Treat each suggestion as a snapshot. Opening the seat picker reloads availability, and the existing reservation transaction makes the final decision if two users select the same seats. [Booking service](../src/main/java/com/example/ticketbox/booking/service/BookingServiceImpl.java)
4. Use the same search logic for manual filters. If the model times out or fails validation, leave those controls available. Limit prompt length and request rate on the public demo. Keep model access scoped to intent extraction, send the search text and interpretation context only, and record aggregate latency and outcomes without retaining raw prompts.

Use structured search over current database fields. Add semantic movie recommendations once there is a catalog with enough verified metadata and a clear query the existing filters cannot serve. Treat a public MCP integration as a later distribution channel for the same read-only search API.

### Booking confirmation worker

Write a `BookingConfirmed` outbox record in the same PostgreSQL transaction that confirms the booking. Use a unique event key per confirmed booking. Run a separately deployable Java worker that claims jobs with expiring leases, sends the confirmation, and records the outcome. Restrict the worker's database role to the outbox and delivery data it needs. Keep the payload versioned and limited to what goes into the email. For the portfolio demo, route delivery to a sandbox mailbox. [Payment service](../src/main/java/com/example/ticketbox/payment/service/PaymentServiceImpl.java) · [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) · [Render Background Workers](https://render.com/docs/background-workers)

Retry transient failures with backoff and record terminal failures for review. Reuse the event ID as the email provider's idempotency key. Set the automatic retry window within the provider's deduplication window. If the worker loses the response after sending and the deduplication window has elapsed, require reconciliation before replay. Track oldest pending job age, failed deliveries and time from confirmation to delivery. PostgreSQL is sufficient as the initial job store. Add a broker when a second consumer or a specific job target gives you a reason to demonstrate one.

```mermaid
flowchart LR
    Web[React booking site] --> API[Spring Boot API]
    API -->|Search intent| Model[Model provider]
    API -->|Inventory, reservations and outbox| DB[(PostgreSQL)]
    DB -->|Committed confirmation jobs| Worker[Confirmation worker]
    Worker --> Mail[Email provider]
```

## Evidence to collect before applying

| Scenario | Acceptance criterion | Evidence to publish |
| --- | --- | --- |
| Competing reservations | With 50 simultaneous requests for one seat on isolated demo data, exactly one succeeds and one active hold exists. | Request count, results, environment and p95 latency. |
| AI intent and inventory | Evaluate at least 40 labeled Vietnamese and English prompts, including ambiguous budgets, time zones, unavailable shows and provider failures. Every displayed result must satisfy the confirmed constraints against the fixture inventory. | Exact intent-match rate, clarification and fallback counts, and p95 search latency. Compare with the manual-filter path on the same data. |
| Worker recovery | Commit a booking with the worker stopped and replay the payment callback. Verify that one event exists. Restart the worker, simulate a transient provider failure, and replay the same event within the deduplication window. The booking stays confirmed and the sandbox receives one email. | Run log or recording, retry count, delivery latency and the expected alert when jobs back up. |
| Public demo | Verify the health endpoint and complete a sandbox booking from a fresh browser. Use a stable fixture schedule so screenings remain bookable on review day. | Live link once verified, short recording, and a local setup path. |

These checks are proposed acceptance criteria. Use measured values from a documented run in the README and CV.

## CV and interview packaging

Put the live demo, source, and a two-minute walkthrough at the top of the project README. Verify the links from a signed-out browser. In the recording, search in Vietnamese, open a real screening, race two clients for one seat, then show the worker recover from a simulated delivery failure. Include a short explanation of why booking and payment share a database transaction and why email delivery has its own deployment and retry policy.

**CV bullet you can use today**

> Built Ticket Box, a Spring Boot and React cinema reservation platform with transaction-safe seat holds, SePay webhook deduplication, Redis-backed sessions, and staff access controls.

**CV bullet after implementing and verifying the upgrades**

> Added bilingual AI showtime search grounded in live seat inventory and a separately deployed confirmation worker using a PostgreSQL transactional outbox, retries, and idempotent delivery.
