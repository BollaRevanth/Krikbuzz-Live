# Krikbuzz Live

A real-time cricket match centre and progressive web app (PWA) for live ball-by-ball streaming, over predictions, moderated fan chat, and grounded match Q&A.

**Live Demo:** [krikbuzz-live.up.railway.app](https://krikbuzz-live.up.railway.app)  
**Docs:** [Architecture & Failure Handling](ARCHITECTURE.md) · [API & WebSocket Spec](SPEC.md)

> **Test Logins & Demo Access:** Open the live app and click **Sign in** to use the one-click **Demo Fan** (predictions, leaderboards, fan chat, Ask the Match) or **Demo Admin** (match simulator controls + live System Telemetry) buttons—no account setup required. Demo access is gated server-side by `DEMO_LOGIN_ENABLED` (default `false`), with zero hardcoded credentials in the frontend bundle.

---

## Preview

### Match Centre — Dark & Light Mode

|                     Night Stadium (Dark Mode)                     |                       Editorial (Light Mode)                        |
| :---------------------------------------------------------------: | :-----------------------------------------------------------------: |
| ![Match Centre Dark Mode](docs/screenshots/match-centre-dark.png) | ![Match Centre Light Mode](docs/screenshots/match-centre-light.png) |

### Live Commentary & Admin System Telemetry

|                  Ball-by-Ball Commentary & Predictions                   |                       Admin Controls & Live Telemetry                        |
| :----------------------------------------------------------------------: | :--------------------------------------------------------------------------: |
| ![Live Commentary and Predictions](docs/screenshots/live-commentary.png) | ![Admin Controls and System Telemetry](docs/screenshots/admin-telemetry.png) |

### Mobile Experience

<p align="center">
  <img src="docs/screenshots/mobile-view.jpeg" alt="Krikbuzz Live Mobile View" width="320" />
</p>

---

## Core Features

- **Broadcast-Grade Live Match Centre:** Real-time T5 match stream over WebSockets with live striker/non-striker and bowler stats, color-coded over strips (`4`, `6`, `W`, extras), full scorecard, smooth light/dark theme switching, and installable PWA support.
- **Over Predictions & Leaderboards:** Fans lock run-range predictions before each over starts (`Exact +10`, `Adjacent +3`) with automatic settlement across both **Match** and **All-Time** leaderboards.
- **Moderated Fan Chat:** Live match chat backed by rule-based moderation (including leetspeak and punctuation evasion checks) plus AI moderation fallback.
- **Ask the Match:** Scorecard-grounded Q&A that answers match and player questions from live match state while refusing out-of-scope prompts.
- **Admin Controls & Live Telemetry:** Authenticated simulator controls (bowl a ball, pause, resume, reset) paired with a live **System Telemetry** panel showing active WebSocket clients, Redis leader lock status, database/Redis health, and Gemini/Groq/fallback counters.

---

## Architecture & Real-Time Workflow

In production, a single multi-stage Docker container compiles the React frontend and serves the SPA, REST API, and raw WebSockets from one origin behind the platform proxy. Locally, Docker Compose runs two API replicas behind Nginx to verify horizontal fanout and leader failover.

```mermaid
flowchart LR
    Client["React + Vite PWA<br/>(HTTPS / WSS)"] <--> Server["Express + ws Hub<br/>(Single Container / Nginx Multi-Replica)"]

    subgraph State["Coordination & Persistence"]
        Sim["Match Simulator<br/>(Single-Leader Lease)"]
        Redis["Redis<br/>Leader Lock • Pub/Sub • Rate Limits"]
        PG["PostgreSQL<br/>Event Log • State • Picks • Leaderboard"]
    end

    subgraph AI["AI Layer (Budgeted + Failover)"]
        Gemini["Google Gemini"]
        Groq["Groq Fallback"]
        Rules["Deterministic Engine<br/>(Templates + SQL Grounding)"]
    end

    Server <--> PG
    Server <--> Redis
    Sim --> Redis
    Sim --> PG
    Server --> Gemini
    Gemini -. "429 / Timeout" .-> Groq
    Groq -. "Unavailable" .-> Rules
```

### How a Live Delivery Flows

1. **Single-leader simulation:** One node holds a Redis lease (with PostgreSQL coordination available during Redis outages) so duplicate deliveries are never generated across replicas.
2. **Ordered persistence & fanout:** Every delivery updates match state and appends to the PostgreSQL event log, settles completed over predictions, and broadcasts across replicas via Redis pub/sub. Reconnecting clients replay missed deliveries in order with no duplicates.
3. **Budgeted AI with resilient fallback:** High-impact deliveries (boundaries, wickets, over endings), innings summaries, Ask the Match, and moderation use Gemini first, fail over to Groq on rate limits or timeouts, and fall back to deterministic templates and SQL-grounded answers so the match centre never degrades.

---

## Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| Live T5 Match Simulator & WebSocket Fanout | Complete | Single-leader Redis lease with PostgreSQL fallback; ordered reconnect replay. |
| Broadcast Match Centre (Dark/Light + Mobile PWA) | Complete | Hero scoreboard, At the Crease stats, over strips, scorecard, smooth theme toggle. |
| Over Predictions & Leaderboards | Complete | Pre-over locking (`Exact +10`, `Adjacent +3`) with Match and All-Time standings. |
| Moderated Fan Chat | Complete | Live room chat with rule-based leetspeak/punctuation checks + AI moderation fallback. |
| Ask the Match (Grounded Q&A) | Complete | Answers from live scorecard/SQL state; refuses out-of-scope queries. |
| Budgeted AI Commentary & Summaries | Complete | Gemini primary, Groq failover, deterministic template fallback when quotas cap. |
| Auth, Demo Access & Admin Telemetry | Complete | JWT auth, confirm logout, welcome toasts, server-gated demo logins, `/api/metrics` UI. |

---

## AI Usage Log

- **Tools Used:** OpenAI Codex CLI (code generation, refactoring, automated Playwright/Chromium verification) and Gemini (architecture review, deployment troubleshooting, documentation editing).
- **How AI Was Used:**
  - Assisted with scaffolding Express 5 routes, React/Tailwind UI components, dark-mode CSS token transitions, and expanding the unit/contract test suite to 49 tests.
  - Ran adversarial QA passes against production hardening (graceful `SIGTERM` shutdown, WebSocket `PUBLIC_ORIGIN` checks, Redis failover rate-limiting, and mobile `375px` layout verification).
- **What I Owned & Verified:**
  - Architectural decisions (single multi-stage Docker container serving SPA + API + WS, PostgreSQL event log + Redis leader lease, budgeted Gemini→Groq failover, server-gated `DEMO_LOGIN_ENABLED` auth).
  - Manual verification of Supabase Session Pooler and Redis Cloud connectivity, Railway deployment/networking configuration, live Incognito end-to-end testing, and reviewing all committed code and tests.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, PWA manifest, WebSocket client with automatic state resync
- **Backend:** Node.js, Express, `ws`, Zod validation, JWT authentication, Pino logging, Redis-backed rate limiting
- **Data & Infrastructure:** PostgreSQL (event log, match state, predictions, all-time totals), Redis (leader election, pub/sub, rate limits), multi-stage non-root Docker image, Nginx (local multi-replica setup), Railway

---

## Verification & Load Testing

- **Automated Test Suite:** `npm test` passed all **49 tests** (domain cricket rules, prediction settlement, moderation rules, production hardening, demo auth gating, and PostgreSQL REST/WebSocket contracts). `npm run build` passed cleanly.
- **WebSocket Load & Replay:** Local load harness validated **50 concurrent clients**, **200 live deliveries**, and **3 ordered replay deliveries per client** at **32.7 ms p95** end-to-end latency on a single API instance.
- **Browser QA:** Headless Chromium verified desktop (`1280px`) and mobile (`375px`) layouts across light and dark modes—including registration, login, demo login, sign-out confirmation, and WebSocket reconnects—with zero console or network errors.

---

## Running Locally

### Option 1: Docker Compose (Recommended — 2 Replicas + Nginx)

Requires Docker with Compose.

```sh
cp .env.example .env
docker compose up -d --build
```

In PowerShell, run `Copy-Item .env.example .env`. Open [http://localhost:8080](http://localhost:8080).

The default template seeds `admin@krikbuzz.local` (`local-admin-change-me`) for local admin controls; register from the browser for a fan account or set `DEMO_LOGIN_ENABLED=true` in `.env` for one-click demo buttons. If a host port is occupied, override `POSTGRES_PORT`, `REDIS_PORT`, or `HTTP_PORT` in `.env` (and update `DATABASE_URL`/`REDIS_URL` if running Node directly on the host).

### Option 2: Local Node Process

Requires Node 22.12+ and PostgreSQL (plus optional Redis). Start only the backing stores via Compose, then boot the server on port `3000`:

```sh
docker compose up -d --wait postgres redis
npm ci
npm run build
npm start
```

For frontend development, keep the server running and run `npm run dev` in a second terminal—Vite proxies `/api` and `/ws` to port `3000` (override with `KRIKBUZZ_BACKEND`). Numbered SQL migrations run automatically on startup, and simulator start/stop state persists in PostgreSQL (`SIMULATOR_ENABLED=false` disables the automatic loop while keeping manual admin simulation endpoints active).

---

## Configuration & Deployment

Build the root `Dockerfile` and deploy one or more replicas pointing to shared PostgreSQL and Redis instances. The container serves the SPA, REST API, and WebSockets on `PORT` (default `3000`), trusts one proxy hop, and expects TLS termination and WebSocket upgrade forwarding at the platform edge.

| Variable                         | Purpose                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                   | Required PostgreSQL URL. Use a direct or session-mode pooler connection for PostgreSQL notifications.                             |
| `JWT_SECRET`                     | Required signing secret (32+ characters), shared across all replicas.                                                             |
| `PUBLIC_ORIGIN`                  | Public HTTPS origin (no trailing slash) used to enforce WebSocket origin checks in production.                                    |
| `REDIS_URL`                      | Optional Redis URL (`rediss://` if TLS is required). Enables pub/sub, rate limits, and leader lease.                              |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`  | Seeds the admin account on startup. Always replace development defaults before deploying.                                         |
| `DEMO_LOGIN_ENABLED`             | Set to `true` on evaluation deployments to enable one-click Demo Fan / Demo Admin sign-in. Defaults to `false`.                   |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional AI keys. Without keys, deterministic commentary, local moderation, SQL-grounded answers, and summaries continue working. |
| `SIMULATOR_ENABLED`              | Enables the automatic match simulation loop (`true` by default).                                                                  |
| `LOG_LEVEL`                      | Pino log level (defaults to `info`).                                                                                              |

- **Healthcheck:** `GET /api/health`
- **Telemetry:** `GET /api/metrics` (requires admin bearer token; exposes DB/Redis health, live WebSocket count, leader status, fan-out latency, and AI provider counters)

---

## Running Tests & Failover Harnesses

```sh
npm test
npm run build
```

To run the PostgreSQL REST and WebSocket contract tests, point `TEST_DATABASE_URL` at a dedicated test database (the suite resets match data repeatedly) and optionally point `TEST_REDIS_URL` at a separate Redis logical database (such as `/1`):

```powershell
docker compose exec -T postgres createdb -U krikbuzz krikbuzz_test
$env:TEST_DATABASE_URL = 'postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test'
npm test
```

With the Compose stack running (and any separate host-run Node server stopped), run the load and replica-failover harnesses against Nginx:

```powershell
$env:BASE_URL = 'http://localhost:8080'
npm run test:load
npm run test:replicas
```

- `test:load` pauses the demo using `.env` admin credentials, verifies ordered replay across 50 concurrent WebSocket clients, and prints request-to-client latency percentiles.
- `test:replicas` verifies single-leader cadence across both replicas, stops the active leader, confirms the surviving replica acquires the lease and keeps bowling, and brings the stopped replica back online.
