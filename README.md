# Krikbuzz Live

**Live Demo** · [krikbuzz-live.up.railway.app](https://krikbuzz-live.up.railway.app)

## Quick Evaluation Guide

1. Open the live demo and select **Sign in**. Choose **Demo Fan** to try over predictions, the Match and All-Time leaderboards, fan chat, and Ask the Match.
2. Confirm sign-out, then open **Sign in** and choose **Demo Admin** to try the simulator controls and see the live **System Telemetry** panel.

The one-click demo buttons are gated server-side by `DEMO_LOGIN_ENABLED`. The flag defaults to `false`, and the frontend contains zero hardcoded demo credentials.

## Stack and deployment

- React, Vite, and Tailwind CSS power the responsive PWA. Node.js and Express serve the built app, REST API, and raw WebSockets from one origin.
- PostgreSQL stores scores, events, picks, and all-time totals. Redis coordinates simulator leader election and pub/sub. Each replica uses the PostgreSQL event log for ordered WebSocket fanout and reconnect replay, with PostgreSQL coordination available during Redis outages.
- Gemini provides live AI responses, Groq is the fallback provider, and deterministic commentary and grounded answers keep the match centre usable when providers are unavailable.
- The multi-stage Docker build compiles the frontend, prunes development dependencies, and runs the runtime container as a non-root user. Docker Compose can run two API replicas behind Nginx.

## Latest verification

- `npm test` passed all 49 tests, including the PostgreSQL REST and WebSocket contracts. `npm run build` passed.
- The local WebSocket replay load test passed with 50 concurrent clients, 200 live deliveries received, and three ordered replay deliveries per client. End-to-end p95 was 32.7 ms on a single local API instance.
- Headless Chromium at 1280px and 375px verified registration, login, demo login, and sign-out confirmations with zero console or network errors.

## Run with Docker Compose

Requires Docker with Compose. Copy the environment template, then start both API replicas behind Nginx.

```sh
cp .env.example .env
docker compose up -d --build
```

In PowerShell, use `Copy-Item .env.example .env`. Open [http://localhost:8080](http://localhost:8080). The template seeds `admin@krikbuzz.local` with `local-admin-change-me` for local development. Sign up from the browser for a fan account. The admin account exposes controls to bowl a ball, pause, resume, and reset the match.

Set `POSTGRES_PORT`, `REDIS_PORT`, or `HTTP_PORT` in `.env` if a host port is in use. For a host-run Node process, also update the matching `DATABASE_URL` or `REDIS_URL` port. All Compose services communicate on the container network.

## Run with Node

Requires Node 22.12 or later and a PostgreSQL database. The commands below run only the stores through Compose and start one Node service on port 3000.

```sh
docker compose up -d --wait postgres redis
npm ci
npm run build
npm start
```

For frontend work, keep the Node service running and use `npm run dev` in another terminal. Vite proxies `/api` and `/ws` to port 3000. Set `KRIKBUZZ_BACKEND` to use another development origin.

The service runs numbered migrations on startup. On an existing match, simulator start/stop state is persisted in PostgreSQL. `SIMULATOR_ENABLED=false` disables the automatic loop on the process while retaining admin simulation requests.

## Configuration and deployment

Build the supplied Dockerfile and deploy one Node container or multiple replicas pointing to the same PostgreSQL and Redis instances. The container serves the SPA, REST, and WebSocket upgrades on `PORT` (default `3000`). Terminate TLS at the platform proxy, forward upgrade headers, and set `PUBLIC_ORIGIN` to the public HTTPS origin. The Express configuration trusts one proxy hop.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL connection URL. Use a direct or session-mode connection for PostgreSQL notifications. |
| `JWT_SECRET` | Required signing secret of at least 32 characters. All replicas must share it. |
| `REDIS_URL` | Optional Redis URL. Use `rediss://` if the provider requires TLS. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Provision the admin account on startup. Replace the development credentials before deploying. |
| `DEMO_LOGIN_ENABLED` | Set to `true` to allow public one-click sign-in to the seeded demo fan and configured admin on a demo deployment. Defaults to `false`. |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional AI keys. With no keys, commentary, local moderation, SQL-grounded answers, and innings summaries still work. |
| `LOG_LEVEL` | Pino log level. Defaults to `info`. |

Use `GET /api/health` for liveness. An admin bearer token is required for `GET /api/metrics`, which includes database and Redis health, live socket count, simulator leadership, observed fan-out latency, and AI counters.

## Verification

```sh
npm test
npm run build
```

To include API and WebSocket contract tests, create a separate test database and set `TEST_DATABASE_URL`. The tests reset the demo repeatedly, so point them at a test database. Optional `TEST_REDIS_URL` should point to a dedicated Redis database, for example Redis logical database 1 on the local instance.

```powershell
docker compose exec -T postgres createdb -U krikbuzz krikbuzz_test
$env:TEST_DATABASE_URL = 'postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test'
npm test
```

With the Compose stack up and any separate host-run API stopped, run the load and failover harnesses against the Compose origin.

```powershell
$env:BASE_URL = 'http://localhost:8080'
npm run test:load
npm run test:replicas
```

The load harness uses the admin credentials in `.env` to pause the demo, validate ordered replay for 50 concurrent clients, and report request-to-client latency. The failover harness verifies one simulator cadence, kills the current leader, watches the surviving replica acquire the lease and bowl, then brings the stopped replica back.

See [SPEC.md](SPEC.md) for the API and WebSocket contract and [ARCHITECTURE.md](ARCHITECTURE.md) for data flow and failure handling.
