# Krikbuzz Live — Master Technical Specification (SPEC.md)

## 1. Product Goal
Build **Krikbuzz Live**, a production-grade, mobile-first real-time cricket match centre with AI commentary, grounded Q&A ("Ask the match"), over-by-over fan predictions, live leaderboard, moderated fan chat, and offline-capable PWA scorecard.

The application runs as a **single deployable Node.js service** (serving the built React SPA at `/`, REST API at `/api/*`, and raw WebSockets at `/ws`) so automated tests and browsers hit one origin with zero WebSocket proxy issues.

---

## 2. Locked Tech Stack (Pure JavaScript ESM — Verified Dec 2026)
- **Language:** Pure modern JavaScript (`"type": "module"` ESM) across both `server/` and `client/`. No TypeScript. Use JSDoc annotations for core domain models and Zod 4 for runtime validation.
- **Runtime:** Node.js `26-alpine` (v26 LTS Lithium) in Docker/production; compatible with Node.js `>=22` locally.
- **Backend:** Express `^5.3.0`, native raw WebSockets via `ws` `^8.18.0` (NO Socket.IO), `pg` (node-postgres), `ioredis` `^6.2.0`, `zod` `^4.0.0`, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `pino` + `pino-http`.
- **Frontend:** React `^19.0.0`, Vite `^8.0.0`, Tailwind CSS `^4.0.0` via `@tailwindcss/vite` (CSS-first `@import "tailwindcss";`, no `tailwind.config.js`), Lucide icons (`lucide-react`).
- **Database:** PostgreSQL 19 (`postgres:19-alpine` locally; Supabase PostgreSQL in production).
- **Cache / Pub-Sub / Queue:** Redis 8 (`redis:8-alpine` locally; Redis Cloud Free in production) with graceful in-memory fallback if `REDIS_URL` is absent or temporarily unreachable.
- **Load Balancer (Local / G1 Proof):** Nginx (`nginx:alpine`) in `docker-compose.yml` load-balancing 2 API replicas (`api-1`, `api-2`) with WebSocket `Upgrade` headers.
- **AI Providers:** Primary: official `@google/genai` SDK (`gemini-3.5-flash-lite` for fast commentary/moderation, `gemini-3.8-flash` for "Ask the match" & innings summary). Secondary fallback: Groq OpenAI-compatible API (`openai/gpt-oss-20b`). Final safety net: deterministic data-driven cricket fallback so the app never fails if API keys are missing or rate-limited.
- **Testing:** Vitest `^5.1.0` + Supertest + custom 50-client WebSocket load & reconnect replay harness.

---

## 3. Exact Required Contract (MUST Match 100%)

### REST Endpoints
1. `GET /api/health`
   - Public, exempt from rate limiting.
   - Returns HTTP `200`: `{ "status": "ok" }` (may include optional non-breaking fields like `uptime`, `db`, `redis`, `wsClients`, or keep exact `{ "status": "ok" }` — **always include `"status": "ok"`**).
2. `POST /api/auth/signup`
   - Body: `{ "email": string, "password": string (min 6), "name": string (min 1) }`.
   - Server ALWAYS assigns `role = "fan"` (ignore any client-sent `role` to prevent privilege escalation).
   - Returns HTTP `201`: `{ "token": "<jwt>", "user": { "id", "email", "name", "role" } }`.
   - Duplicate email returns HTTP `409`.
3. `POST /api/auth/login`
   - Body: `{ "email": string, "password": string }`.
   - Returns HTTP `200`: `{ "token": "<jwt>", "user": { "id", "email", "name", "role" } }`.
   - Invalid credentials return HTTP `401`.
   - All authenticated routes use `Authorization: Bearer <token>`.
4. `GET /api/matches`
   - Public. Returns `{ "matches": [...] }` including the always-live match with `id: "demo"`, current `cycleId`, status, teams, current innings, scorecard summary, and recent highlights.
5. `GET /api/matches/:id/balls?since=<seq>`
   - Public. `since` defaults to `0` if omitted (validate non-negative integer; invalid returns `400`).
   - Returns `{ "balls": [...] }` containing strictly every ball for match `:id` with `seq > since`, ordered by `seq ASC`.
   - Non-existent match returns `404`.
6. `POST /api/matches/:id/predictions`
   - Auth required (`Bearer`).
   - Body: `{ "innings": number (1 or 2), "over": number (integer >= 1), "bucket": "0-5" | "6-10" | "11+" }`.
   - Locked once `(innings, over)` has started (at least 1 delivery bowled in that over or match already past that over/innings) → returns `409 Conflict`.
   - One prediction per user per `(match_id, cycle_id, innings, over)` enforced by DB `UNIQUE` constraint → duplicate returns `409 Conflict`.
   - Returns `201 Created` with the created prediction.
7. `GET /api/matches/:id/leaderboard`
   - Public. Returns `{ "matchId": "...", "cycleId": ..., "leaderboard": [{ "rank", "userId", "name", "points", "exactHits", "adjacentHits", "totalPredictions" }] }`.
8. `POST /api/matches/:id/chat`
   - Auth required (`Bearer`).
   - Body: `{ "text": string (1..500 chars) }`.
   - Rate limit checked FIRST: max **5 messages per 10 seconds per user** → `429 Too Many Requests` + `Retry-After` header.
   - Moderation checked SECOND (fast local slur/profanity/leetspeak check → LLM toxicity check): abusive messages return **HTTP `422`** and are NEVER persisted or broadcast.
   - Clean messages persist to Postgres, publish to WS/Redis, and return `201`.
9. `POST /api/matches/:id/ask`
   - Auth required (`Bearer`), rate limited (10 req/min per user).
   - Body: `{ "question": string (2..300 chars) }`.
   - Returns HTTP `200`: `{ "answer": "...", "grounded": true, "sources": [...] }`.
   - Must compute ground-truth stats in SQL FIRST, never invent a number, and refuse questions the stored match data cannot answer.
10. `POST /api/matches/:id/simulate`
    - **Admin only** (`role === "admin"`). Unauthenticated → `401`, non-admin fan → `403`.
    - Empty body `{}` defaults to delivering one simulated ball immediately (`201` with `{ ball, scorecard }`).
    - Also supports `{ "action": "ball" | "start" | "stop" | "reset", "override"?: { runs, extraType, isWicket, wicketType } }`.
11. `GET /api/metrics` (Admin only)
    - Returns operational telemetry: active WS clients, instance ID, leader lock status, DB/Redis health, p95 WS fan-out ms, AI queue depth, LLM call & fallback counters.

### WebSocket Contract
- Endpoint: `ws://<host>/ws?matchId=<id>&since=<seq>` (or `wss://` in prod).
- Publicly subscribable (optional `?token=<jwt>` for identifying user).
- Every ball message MUST be JSON with `"type": "ball"` and a strictly increasing integer `"seq"`.
- Other event types:
  - `{"type": "snapshot", "matchId": ..., "scorecard": ..., "recentBalls": [...], "recentChat": [...], "leaderboard": [...], "inningsSummaries": [...]}` (optional initial state when `since` is omitted, AFTER or alongside replay rules — never violating replay ordering!)
  - `{"type": "commentary", "matchId": ..., "seq": ..., "commentary": "..."}` (async AI commentary upgrade)
  - `{"type": "chat", "matchId": ..., "message": {...}}`
  - `{"type": "leaderboard_update", "matchId": ..., "leaderboard": [...]}`
  - `{"type": "innings_summary", "matchId": ..., "innings": ..., "highlights": [...]}`
  - `{"type": "ping"}` / `{"type": "pong"}` heartbeat for dead-socket pruning.

---

## 4. Non-Negotiable Edge Cases & Production Rules
1. **Monotonic `seq` Forever:** `balls.seq` is Postgres `BIGSERIAL` and NEVER resets when the `demo` match loops. Each restart increments `matches.current_cycle`. Old completed cycles (>2 cycles old) are periodically pruned so Supabase stays well under 500 MB.
2. **Race-Free Reconnect Replay (M3):** On `/ws?matchId=demo&since=N`:
   - Step A: Register socket in a temporary `replaying` state with a per-socket `pendingBuffer = []` BEFORE querying Postgres.
   - Step B: Query `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`.
   - Step C: Send each missed ball in order, tracking `lastSentSeq`.
   - Step D: Flush `pendingBuffer` sending only balls with `seq > lastSentSeq` in order.
   - Step E: Switch socket to `live` state for direct fan-out.
3. **Leader Lock for Multi-Instance Simulator (G1):** When running 2 API instances behind Nginx, only the instance holding Redis lock `krikbuzz:sim:leader:demo` (`SET key instanceId NX PX 8000`, renewed every 3s) advances the 3-second simulator loop. If the leader dies, the other instance takes over automatically within seconds.
4. **Cricket Rules Accuracy (M2):**
   - Wides (`WD`) and No-Balls (`NB`) add runs and extras (`extra_runs`) but do NOT increment `legal_balls`.
   - Overs display strictly from legal balls: `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)` (e.g. `0.5` -> `1.0`, never `0.6`).
   - Run rate when `legalBalls === 0` is `0.00` (never `NaN` or `Infinity`).
   - Use 5-over T5 quick-loop format (or 6-over) for the `demo` match so fans and evaluators see overs complete, predictions score, innings summaries generate, and second-innings chases finish within minutes!
5. **Prediction Locking & Scoring (M4):**
   - Over numbering is 1-based (`1..totalOvers`).
   - Over `N` locks immediately when the 1st delivery (legal or extra) of Over `N` is bowled.
   - Scored atomically in a Postgres transaction when Over `N` completes (6th legal ball or innings ends early): exact bucket = `10 pts`, adjacent bucket = `3 pts`, opposite bucket = `0 pts`.
6. **Non-Blocking AI & Quota Guard (M6):**
   - Ball insert + WS broadcast happens immediately (<50ms).
   - AI commentary runs via an async worker queue (Redis-backed with in-memory fallback, max concurrency 2) and ONLY invokes the live LLM when at least 1 WS client is connected OR HTTP activity occurred in the last 3 minutes; otherwise uses crisp deterministic cricket commentary.
7. **Zero-Hallucination "Ask the Match" (M6b):**
   - Compute deterministic SQL ground-truth JSON first (batting card, bowling card, scorecard, partnerships, wickets, recent overs, match metadata).
   - Pass ONLY that JSON to the LLM with strict grounding prompt + prompt-injection refusal.
   - Run a post-response **numeric verifier**: extract numbers from the LLM reply and verify they exist in the ground-truth payload (or small derived integers); if hallucinated or unanswerable, return a grounded refusal or direct SQL-computed answer.
8. **Express 5 & Security Guardrails:**
   - Express 5 forbids bare `*` route wildcards — use `app.get('/{*splat}', ...)` for React SPA fallback.
   - `app.set('trust proxy', 1)` for accurate IP rate limiting behind Nginx/Railway.
   - Parameterized SQL queries only (`$1, $2`). Never interpolate user input into SQL.
   - Redact `password`, `authorization`, and API keys in `pino` logs.

---

## 5. Folder Structure
```text
Krikbuzz-Live/
├── SPEC.md
├── AGENT.md
├── README.md
├── ARCHITECTURE.md
├── .env.example
├── .gitignore
├── package.json              # Root workspace scripts
├── Dockerfile                # Multi-stage Node 26 LTS (builds client + runs server)
├── docker-compose.yml        # Postgres 19 + Redis 8 + api-1 + api-2 + Nginx LB
├── nginx/
│   └── nginx.conf            # HTTP + WebSocket load balancer config
├── server/
│   ├── package.json
│   ├── src/
│   │   ├── index.js          # HTTP + WS server bootstrap & graceful shutdown
│   │   ├── app.js            # Express 5 app factory (testable via Supertest)
│   │   ├── config/           # env.js (Zod validated), logger.js (pino), db.js, redis.js
│   │   ├── db/
│   │   │   ├── migrations/   # Numbered SQL migrations (001_init.sql, ...)
│   │   │   ├── migrate.js    # Idempotent migration runner
│   │   │   └── seed.js       # Admin & demo match seeder
│   │   ├── domain/
│   │   │   ├── cricketEngine.js    # Pure cricket state, overs, RR, scorecard, simulator logic
│   │   │   ├── predictionRules.js  # Bucket mapping, lock check, 10/3/0 scoring
│   │   │   ├── moderationRules.js  # Deterministic abuse/leetspeak filter
│   │   │   └── askVerifier.js      # Ground-truth SQL stats + numeric hallucination verifier
│   │   ├── services/         # authService, matchService, simulatorService, predictionService, chatService, aiService, queueService
│   │   ├── ws/               # wsHub.js (replay buffer + pub/sub fan-out + heartbeat)
│   │   ├── middleware/       # auth.js, validate.js, rateLimiter.js, errorHandler.js
│   │   └── routes/           # health, auth, matches, predictions, chat, ask, metrics
│   └── tests/
│       ├── unit/             # Pure unit tests (cricketEngine, predictionRules, moderation, askVerifier)
│       ├── contract/         # Supertest API & WS contract tests
│       └── load/             # 50-client WS latency & reconnect replay test script
└── client/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    ├── public/               # manifest.webmanifest, sw.js, icons
    └── src/
        ├── main.jsx
        ├── index.css         # @import "tailwindcss"; + custom broadcast theme
        ├── App.jsx
        ├── context/          # AuthContext, MatchStreamContext (WS + reconnect + offline cache)
        ├── services/         # api.js, notifications.js, voice.js
        └── components/       # Scoreboard, BallFeed, PredictionsPanel, Leaderboard, FanChat, AskMatch, InningsSummary, AuthModal, AdminControls