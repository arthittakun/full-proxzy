# full-proxzy

TypeScript rewrite scaffold for the Codex proxy.

## Run

```bash
npm install
npm run dev
```

## Docker Compose

```bash
cp .env.example .env
# Fill CLIENT_KEYS and API_KEYS with different random values before starting.
docker compose up -d --build
```

Open the dashboard:

```text
http://localhost:3456
```

The web dashboard uses `CLIENT_KEYS`. OpenAI-compatible requests under `/v1` use `API_KEYS`.

Useful commands:

```bash
docker compose logs -f full-proxzy
docker compose down
```

Compose mounts local runtime folders into the container:

| Host path | Container path | Purpose |
| --- | --- | --- |
| `./auth` | `/app/auth` | ChatGPT auth JSON files |
| `./data` | `/app/data` | settings, usage log, and cache data |

To use a different host port, set `CODEX_PROXY_PORT` in `.env`, for example:

```env
CODEX_PROXY_PORT=3457
```

By default Compose binds to `127.0.0.1` so the dashboard is only exposed on this machine.

## Layout

```text
src/
  app.ts                 Express app composition
  server.ts              Process entrypoint
  config/                Runtime env and model defaults
  middleware/            API-key auth and error handling
  routes/                HTTP route boundaries
  services/              Auth pool, token refresh, WS proxy, usage log
  types/                 Shared request/upstream types
  utils/                 Small reusable helpers
```

Keep proxy transport code in services and keep route handlers thin.
