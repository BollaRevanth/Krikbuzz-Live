# Architecture

## Delivery and prediction transactions

A simulator tick takes the match row lock. The transaction appends one delivery to `balls`, updates the scorecard, resolves any completed over's predictions, and writes the resulting events to `match_events`. Prediction entry takes the same lock before checking the cycle, innings, and existing deliveries. PostgreSQL's unique constraint rejects a second prediction for the same fan, cycle, innings, and over.

The T5 demo uses five overs per innings. Wides and no-balls advance the delivery sequence and team total without consuming a legal ball. Override runs represent the total runs on that delivery, including the penalty on a wide or no-ball. Automatic resets increment the cycle and retain the two preceding cycles. The PostgreSQL sequence is shared and continues across resets and pruning.

## Real-time delivery

Each API process subscribes to Redis and listens for transactional PostgreSQL notifications. Notifications wake a drain of the PostgreSQL event log. Reads are ordered and serialized per match, so duplicates or differences in notification timing cannot change delivery order. A periodic read covers notification interruptions.

A reconnecting socket is registered before reading its replay. The hub sends every retained ball after the caller's sequence in order, catches up to the event log, flushes the per-socket buffer with duplicate filtering, and switches to live delivery. A fresh connection receives a consistent snapshot with a delivery and event watermark. Slow clients reconnect using their last received sequence.

A Redis lease at `krikbuzz:sim:leader:demo` has an eight-second expiry and is renewed about every three seconds. Only the lease owner ticks while Redis is reachable. During Redis outages, the PostgreSQL row lock and persisted next-delivery timestamp still fence each delivery, including during a transition between Redis and PostgreSQL coordination.

## AI, moderation and Q&A

Deterministic commentary and completed-innings highlights are committed with the delivery. Optional upgrades run on a Redis-backed queue with leased claims and two distributed worker slots. A process uses a bounded local queue when Redis is unavailable. Upgrades can use a provider while a WebSocket viewer is present or HTTP activity occurred in the past three minutes. Providers have bounded timeouts and cooldown periods. Provider errors leave the deterministic text available.

Chat checks the per-user sliding window before the local moderation rules and the optional AI classification. Clean messages are persisted and published together. Ask computes batting, bowling, wicket, partnership and over facts in PostgreSQL using a consistent snapshot. Answers are constructed from those facts. A provider can confirm a supported answer, and its response must match that answer and pass numeric verification. Unsupported requests receive a grounded refusal.

## Browser and operations

Express serves the built React SPA, REST, and raw WebSockets on one origin. The browser uses the stream for live state and caches the latest public scorecard locally. The service worker caches the app shell and bundled assets for offline reopening. Authenticated API responses use `Cache-Control: no-store`.

WebSocket fan-out p95 measures elapsed time from the database event timestamp through local socket dispatch. The separate load harness measures end-to-end time from the admin request to receipt on each client. AI counters and the WebSocket count in `/api/metrics` are per process.
