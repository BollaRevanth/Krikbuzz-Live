# Architecture

## System Architecture Diagram

```mermaid
flowchart LR
    client["React PWA<br/>Match centre and offline scorecard"]
    railway["Railway proxy<br/>Production"]
    nginx["Nginx<br/>Local Compose load balancer"]
    api["Express 5 + raw ws hub<br/>SPA, REST, simulator and AI workers per replica"]
    pg[("PostgreSQL<br/>Event log, matches, users and predictions")]
    redis[("Redis<br/>Leader lease, Pub/Sub, rate limiting and AI queue")]

    subgraph ai["AI provider order"]
        gemini["Gemini"] -->|"Unavailable or empty response"| groq["Groq"]
        groq -->|"Unavailable or empty response"| fallback["Deterministic commentary and summaries<br/>SQL-grounded answers and local chat rules"]
    end

    client <-->|"HTTPS and WebSocket"| railway
    client <-->|"HTTP and WebSocket"| nginx
    railway <--> api
    nginx <-->|"api-1 or api-2"| api
    api <-->|"Transactions, replay and LISTEN/NOTIFY"| pg
    api <-->|"Coordination and wake-up signals"| redis
    api -->|"Eligible AI work"| gemini
```

Railway and Nginx represent separate deployment paths. Each replica runs the same Docker image, reads shared PostgreSQL state, and fans out updates to its own sockets. Redis coordinates replicas when available. The server writes deterministic commentary and innings highlights before it queues an AI upgrade.

## Data Model

The three [SQL migrations](server/src/db/migrations/) define the match schema. The [migration runner](server/src/db/migrate.js) also creates `schema_migrations` to track applied files.

```mermaid
erDiagram
    matches ||..o{ balls : records
    matches ||..o{ predictions : receives
    matches ||..o{ chat : hosts
    matches ||--o{ innings_summaries : summarizes
    matches ||..o{ match_events : emits
    matches ||--o{ completed_matches : archives
    users ||..o{ predictions : submits
    users ||..o{ chat : posts
    users ||--o| all_time_prediction_totals : accumulates

    users {
        uuid id PK
        text email UK
        text role
        boolean demo_login
    }
    matches {
        text id PK
        integer current_cycle
        jsonb scorecard
        bigint latest_ball_seq
        timestamptz next_delivery_at
    }
    balls {
        bigint seq PK
        text match_id FK
        integer cycle_id
        smallint innings
        smallint over_number
    }
    predictions {
        uuid id PK
        text match_id FK
        uuid user_id FK
        integer cycle_id
        smallint innings
        smallint over_number
        smallint points
    }
    chat {
        uuid id PK
        text match_id FK
        uuid user_id FK
        integer cycle_id
        timestamptz created_at
    }
    innings_summaries {
        text match_id PK, FK
        integer cycle_id PK
        smallint innings PK
        jsonb highlights
    }
    match_events {
        bigint id PK
        text match_id FK
        jsonb payload
        timestamptz created_at
    }
    completed_matches {
        text match_id PK, FK
        integer cycle_id PK
        timestamptz completed_at
        jsonb scorecard
    }
    all_time_prediction_totals {
        uuid user_id PK, FK
        bigint points
        bigint total_predictions
    }
    demo_leaderboard_fans {
        uuid id PK
        text name
    }
    schema_migrations {
        text name PK
    }
```

All `match_id` foreign keys reference `matches.id`, and all `user_id` foreign keys reference `users.id`. The application scopes match data by `cycle_id` within a match. The schema has no foreign key from those cycle IDs to `completed_matches`.

| Table | Role and key columns | Keys, constraints and indexes |
| --- | --- | --- |
| `users` | Accounts with `email`, `name`, `role`, `password_hash` and `demo_login`. | UUID `id` PK, unique `email`, role limited to `fan` or `admin`. `demo_login` defaults off. |
| `matches` | One row per match stream. Holds `teams` and live `scorecard` as JSONB, `current_cycle`, `total_overs`, `simulator_running`, `next_delivery_at` and `latest_ball_seq`. | Text `id` PK, `total_overs > 0`. The delivery watermark survives pruning. |
| `balls` | Delivery history with cycle, innings, over, runs, extras, legality, wicket and player details, commentary, scorecard snapshot and timestamp. | `BIGSERIAL` `seq` PK and `match_id` FK. Innings 1 or 2, positive over and nonnegative runs and extra runs. Indexes on `(match_id, seq)` for replay and `(match_id, cycle_id, innings, over_number)` for over queries. |
| `predictions` | Fan picks per cycle, innings and over. Stores `bucket`, nullable `actual_bucket`, and `points`, which remains null until settlement. | UUID `id` PK and match/user FKs. Unique `(match_id, cycle_id, user_id, innings, over_number)`. Innings 1 or 2, positive over, pick buckets `0-5`, `6-10`, `11+`, and scored points restricted to `0`, `3`, or `10`. |
| `chat` | Moderated fan messages with `cycle_id`, `text` and `created_at`. | UUID `id` PK and match/user FKs. Index on `(match_id, cycle_id, created_at DESC)` for recent chat. |
| `innings_summaries` | JSONB highlights for completed innings, with optional AI enrichment. | PK `(match_id, cycle_id, innings)` and `match_id` FK. |
| `match_events` | Ordered, transactional event batches in JSONB `payload`, with a `created_at` timestamp. | `BIGSERIAL` `id` PK and `match_id` FK. Indexes on `(match_id, id)` for fan-out and `created_at` for age-based pruning. |
| `completed_matches` | Archived final scorecards. `completed_at` comes from the final delivery. | PK `(match_id, cycle_id)` and `match_id` FK. Index on `(completed_at DESC, match_id, cycle_id DESC)` orders retention. |
| `all_time_prediction_totals` | Per-user rollups of pruned scored picks. Stores bigint `points`, `exact_hits`, `adjacent_hits` and `total_predictions`. | `user_id` is both PK and FK to `users`. Rollover adds to the row in the prune transaction. |
| `demo_leaderboard_fans` | Seeded display-only names for empty Match and All-Time standings. | UUID `id` PK and `name`. These rows have no relationship to account records. |
| `schema_migrations` | Applied migration filenames. | Text `name` PK. |

On rollover, the simulator archives the outgoing cycle if it completed and keeps the latest 20 completed cycles across match streams. It prunes balls, predictions, chat and summaries for expired completed cycles. An unfinished cycle is eligible for pruning after it falls outside the two preceding cycles. The same transaction moves scored picks from pruned cycles into `all_time_prediction_totals`, leaving user accounts intact. All-Time standings combine those rollups with scored picks still in `predictions`. Match standings read only the current cycle. Rollover also removes `match_events` older than five minutes for that stream.

## Delivery and prediction transactions

A simulator tick locks the due `matches` row. In one transaction it appends the ball, updates the scorecard and delivery watermark, settles any completed over, and appends the resulting event batch. Prediction entry takes the same lock before checking for the first delivery of the over. The unique constraint allows one pick per fan, cycle, innings and over. Settlement awards 10 points for an exact bucket, 3 for an adjacent bucket and 0 otherwise.

The T5 demo uses five overs per innings. Wides and no-balls advance the delivery sequence and add to the total without consuming a legal ball. An admin override supplies the total runs for the delivery, including any wide or no-ball penalty. Resets increment `current_cycle`. The PostgreSQL delivery sequence keeps advancing across resets and pruning.

## Real-time delivery

Each API process subscribes to Redis Pub/Sub and listens for transactional PostgreSQL notifications. Both signals trigger a per-match drain of `match_events` in ID order. The hub serializes the drain and checks the log every 500 ms while channels are open, so a missed signal can be recovered from PostgreSQL.

A fresh socket gets a consistent snapshot with delivery and event watermarks. For reconnects, the hub starts buffering before replaying retained balls after `since`, then catches up from the snapshot's event watermark and flushes the buffer. Delivery sequence and event cursors filter duplicates. The browser also refreshes its REST snapshot when reconnecting. The hub closes overloaded sockets so they can resume from their last delivery sequence.

The Redis simulator lease expires after eight seconds and renews about every three seconds. When Redis coordination is healthy, the lease holder drives automatic deliveries. During Redis outages, replicas can attempt a tick, and the PostgreSQL row lock and persisted next-delivery timestamp guard against duplicate deliveries even as coordination changes.

## AI, moderation and Q&A

The asynchronous queue upgrades commentary only for wickets, fours and sixes off the bat, and the sixth legal ball of an over. It also handles innings summaries. Redis provides leased claims and two shared worker slots, with a bounded per-process queue when Redis is unavailable. Workers skip provider calls without activity in the last three minutes. HTTP requests and live WebSocket activity keep that window fresh.

Eligible work tries Gemini first, then Groq if Gemini is unavailable or returns no text. Timeouts and cooldowns bound provider retries, including Gemini's retry delay on quota errors. If a provider returns unusable commentary or highlights, the stored deterministic text remains available.

Chat checks its per-user sliding window before local moderation and optional provider classification. It persists accepted messages and their events together. Ask the Match builds answers from a repeatable-read PostgreSQL snapshot. A provider can validate a supported answer, and any accepted model text must match the grounded answer and pass numeric verification. Unsupported questions receive a refusal.

## Browser and operations

Express serves the built React SPA, REST and raw WebSockets from one origin. The PWA caches the app shell and bundled assets in its service worker and stores the latest public scorecard locally for offline viewing. API responses use `Cache-Control: no-store`.

`GET /api/auth/config` tells the client whether to show demo buttons. The rate-limited `POST /api/auth/demo` checks `DEMO_LOGIN_ENABLED` again, looks up a marked account with the requested role, and issues the usual session token. Redis provides shared sliding-window rate limits, with per-process limits during outages.

`/api/health` provides liveness. Admin-only `/api/metrics` reports database and Redis health, lease status, queue depth, live sockets and AI counters. Socket counts and AI counters are per process. Server fan-out p95 measures elapsed time from the database event timestamp to local dispatch. The load harness separately measures end-to-end delivery from the admin request to each test client.

## Architectural Trade-offs

| Decision | What we gained | What we traded off |
| --- | --- | --- |
| One multi-stage Docker image serving SPA, REST and WebSockets in each container vs separate frontend and backend hosting | One deployable artifact and one browser origin for assets, API and sockets. | UI and API releases are coupled. Separate hosting could scale and deploy frontend assets independently. |
| PostgreSQL event log with Redis Pub/Sub vs Kafka or Redis Streams | State and events share one transaction. Redis wake-ups keep fan-out fast while replicas can recover missed signals from PostgreSQL. | Replicas poll and read PostgreSQL. The app owns cursor management and retention, with no broker consumer groups or long-lived stream replay. |
| Redis single-leader lease with PostgreSQL fallback vs stateless cron or a worker queue | One simulator drives the short delivery cadence, and the database guards it through coordination failures. | Lease expiry can delay takeover. During Redis outages, replicas compete for the database row instead of delegating scheduling to a separate service. |
| Budgeted Gemini to Groq to deterministic fallback vs an LLM call on every delivery | Routine balls appear immediately. High-impact events can receive richer text within quota, and the core match flow survives provider failure. | Most balls use templates. Optional upgrades can arrive later, and synchronous Ask or chat checks can wait on provider timeouts. |
| Raw `ws` with ordered replay vs Socket.IO | A small native WebSocket protocol with explicit sequence-based replay and no client transport adapter. | The app owns heartbeats, reconnects, buffering, slow-client handling and deduplication. |
| Server-gated `DEMO_LOGIN_ENABLED` vs hardcoded frontend credentials | A disabled deployment rejects demo login. An enabled deployment issues normal sessions for marked accounts without shipping credentials in the frontend. | Enabled deployments share demo account state and intentionally grant the demo admin's privileges. Turning off the flag blocks new demo sessions. Existing tokens retain their usual expiry. |
| Rolling match retention and durable all-time totals vs keeping every historical row | Predictable storage for completed match detail while earned points and hit counts survive pruning. | Expired scorecards, deliveries and individual picks are unavailable for replay or later analysis. Rollups cannot reconstruct them. |
