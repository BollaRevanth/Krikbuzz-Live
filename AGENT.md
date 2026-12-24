# AGENT.md — Engineering Rules for Codex

1. **Follow `SPEC.md` strictly.** Never change required endpoint paths, HTTP status codes, JSON keys, or WebSocket message shapes.
2. **Pure JavaScript (ESM) only.** Every `package.json` uses `"type": "module"`. Never add TypeScript files (`.ts`/`.tsx`).
3. **Clean Modular Architecture:** Keep cricket rules pure in `server/src/domain/`, write simulator and prediction state within the match row transaction in `server/src/services/`, keep HTTP routes thin in `server/src/routes/`, and validate inputs with Zod.
4. **Express 5 Compatibility:** Never use `app.get('*', ...)`. Use `app.get('/{*splat}', ...)` for SPA fallback.
5. **Zero Unhandled Crashes:** Postgres listeners, Redis, and LLM calls must NEVER crash the server if offline or rate-limited; always catch errors, log structured warnings via `pino`, and fall back cleanly.
6. **Security First:** Never trust client-provided `role`. Always hash passwords with `bcryptjs` (cost >= 10). Always use parameterized SQL (`$1, $2`). Never commit `.env` or secrets.
7. **Always Verify Before Finishing:** Run `npm test` and `npm run build` before shipping changes, and ensure every test passes. Integration and load commands are documented in `README.md`.
8. **Scoped Changes Only:** Only implement the exact changes requested in the current prompt.
