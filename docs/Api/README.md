# LLM Tuner HTTP & SSE API Reference

Complete integration guide and contract reference for the LLM Tuner API (`v0.6.1`, served by `src/web/server.js`). Use this documentation to integrate external applications, dashboards, or CLIs against a local or remote LLM Tuner server.

## Contents

| Document | Purpose |
| --- | --- |
| [README.md](./README.md) | Quick start, authentication, transport rules, endpoint index, and integration flows |
| [endpoints.md](./endpoints.md) | Full request/response contracts, validation rules, and examples for all 25 endpoints |
| [schemas-and-events.md](./schemas-and-events.md) | Shared JSON schemas, SSE event types, confirmation gate protocol, and error catalog |
| [openapi.yaml](./openapi.yaml) | Machine-readable OpenAPI 3.0.3 contract for type generation and API tooling |

---

## Quick Start

### 1. Base URL

- **Default local server:** `http://127.0.0.1:7860`
- **Port override:** `PORT` environment variable or `startServer({ port, host, token, serverMode })`
- **Reference client:** `TunerApiClient` in `src/core/client.js` implements the standard HTTP + SSE consumption pattern.

### 2. Authentication

Authentication is controlled by the server startup mode (`verifyToken` in `src/web/server.js`):

| Server Mode | Caller Origin | Required Header | Unauthorized Response |
| --- | --- | --- | --- |
| Local default (`token: null`, `serverMode: false`) | Loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`) | None (Bearer header ignored if sent) | — |
| Local default (`token: null`, `serverMode: false`) | Non-loopback | Always rejected (`401`) | `401 errors.unauthorized` |
| Protected (`--token` or `serverMode: true`) | Any (loopback or remote) | `Authorization: Bearer <token>` | `401 errors.unauthorized` |

> **Transport security note:** Plain HTTP does not encrypt Bearer tokens in transit. Use HTTPS or a trusted private tunnel when exposing `--server` across networks.

### 3. CORS & Content Negotiation

- **Request / response format:** UTF-8 JSON (`Content-Type: application/json; charset=utf-8`), except `GET /api/jobs/:jobId/events` which streams `text/event-stream`.
- **CORS headers on responses:** `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Authorization, Content-Type`.
- **Preflight (`OPTIONS`):** Returns `204 No Content` with `Access-Control-Max-Age: 86400`.

### 4. Local-Only Restrictions & Remote Proxying

When the local LLM Tuner instance has an active remote server configured in settings (`activeServerId !== 'local'`), it transparently proxies selected endpoints to that remote host (forwarding `Authorization: Bearer <remoteToken>` and mapping upstream network errors to `502 web.serverConnectionFailed`).

Operations that mutate host binaries, model files, or service paths are strictly **local-only** and return `403 errors.forbiddenRemote` when called remotely or while an active remote target is selected:

- `POST /api/install` *(blocked for remote callers)*
- `POST /api/models/download` *(blocked for remote callers, active remote targets, or foreign `Origin` headers)*
- `DELETE /api/engines/:engineId/models` *(blocked for remote callers or active remote targets)*
- `POST /api/engines/:engineId/storage` *(blocked for remote callers or active remote targets)*

### 5. Concurrency (`busy` Lock)

Only one load/benchmark/unload/delete mutation can run at a time. While `busy` is `true` (visible in `GET /api/state`), `POST /api/load`, `POST /api/engines/:engineId/load`, `POST /api/engines/:engineId/unload`, and `DELETE /api/engines/:engineId/models` fail fast with HTTP `400` (`code: "errors.loadInProgress"`).

### 6. Standard Error Envelope

All error responses return JSON:

```json
{
  "error": "Unknown engine: vllm",
  "code": "errors.unknownEngine",
  "params": {
    "engine": "vllm"
  }
}
```

- `400`: Domain error (`TunerError`) with machine-readable `code` and optional `params` (translatable via `GET /api/i18n/:lang`).
- `401`: Missing or invalid Bearer token (`errors.unauthorized`).
- `403`: Remote restriction or forbidden `Origin` header (`errors.forbiddenRemote` or `"Forbidden origin"`).
- `404`: Job ID or locale not found.
- `409`: Confirmation ID is stale, expired, or no confirmation gate is active (`errors.confirmationStale`).
- `500`: Unexpected server error (`{ "error": "..." }`).
- `502`: Active remote server unreachable (`web.serverConnectionFailed`).

---

## Endpoint Index (25 Endpoints)

### System, Settings & i18n

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/state` | Local / Remote | Yes | Detect hardware, engines, recommendation, and `busy` flag |
| `GET` | `/api/settings` | Local / Remote | No | Read persisted settings and supported locales/themes/profiles |
| `POST` | `/api/settings` | Local / Remote | No | Update settings (`lang`, `theme`, `profile`, `servers`, `activeServerId`) |
| `GET` | `/api/update` | Local / Remote | No | Check npm registry (24h cached) for a newer release |
| `GET` | `/api/i18n/:lang` | Local / Remote | No | Fetch full translation dictionary for `en` or `es` |

### Models, Planning & Tuning

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/models` | Local / Remote | Yes | List models installed in an engine (`?engine=ollama\|lmstudio`) |
| `POST` | `/api/models/download` | **Local-only** | No | Start async model download job (`{ jobId }`) |
| `POST` | `/api/plan` | Local / Remote | Yes | Estimate tuning candidates, max context, and profile previews |
| `GET` | `/api/presets` | Local / Remote | Yes | List saved tuning presets (optional `engine` and `model` filters) |
| `POST` | `/api/load` | Local / Remote | Yes | Start async tune/benchmark/apply/load job (`{ jobId }`) |
| `POST` | `/api/chat` | Local / Remote | Yes | Send non-streaming chat completion to a loaded model |

### Engine Management

`:engineId` must be `ollama` or `lmstudio`.

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/engines/:engineId/status` | Local / Remote | Yes | Engine installation, running state, version, URL, and paths |
| `GET` | `/api/engines/:engineId/ps` | Local / Remote | Yes | List models currently loaded in engine memory |
| `GET` | `/api/engines/:engineId/models` | Local / Remote | Yes | List installed models annotated with `hasPreset` |
| `DELETE` | `/api/engines/:engineId/models` | **Local-only** | No | Delete a downloaded model from disk |
| `POST` | `/api/engines/:engineId/load` | Local / Remote | Yes | Quick-load a model using its saved preset (or unoptimized fallback) |
| `POST` | `/api/engines/:engineId/unload` | Local / Remote | Yes | Unload a running model from engine memory |
| `GET` | `/api/engines/:engineId/storage` | Local / Remote | No | Get models directory path and `canEdit` flag |
| `POST` | `/api/engines/:engineId/storage` | **Local-only** | No | Change models storage directory (supports Linux sudo elevation) |

### Engine Installation

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/install-plans` | Local / Remote | No | List official OS/arch install plans for an engine |
| `POST` | `/api/install` | **Local-only** | No | Execute an install plan (`{ jobId }` or `{ manualCommand }`) |

### Jobs & Streaming (SSE)

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/jobs/:jobId/events` | Local / Remote | Yes* | Stream live job progress events as Server-Sent Events |
| `POST` | `/api/jobs/:jobId/confirm` | Local / Remote | Yes* | Approve or reject a pending `confirm: true` load gate |

*\*Proxied to the remote server that created the job (`jobTargets` mapping).*

### MCP Integration

| Method | Path | Scope | Proxied | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/mcp/agents` | Local / Remote | No | Detect supported AI coding agents and their MCP configs |
| `POST` | `/api/mcp/install` | Local / Remote | No | Upsert an Ollama or LM Studio MCP server entry into agent configs |

---

## Common Integration Flows

### Flow A: Discover, Plan, Tune/Load, and Chat

1. Call `GET /api/state` to inspect hardware, installed engines, `recommended`, and confirm `busy === false`.
2. Call `GET /api/engines/:engineId/models` to list installed models and see which already have presets (`hasPreset`).
3. *(Optional)* Call `POST /api/plan` with `{ engine, model, ctx }` to preview candidates, max full-offload context per KV type, and profile recommendations without touching VRAM.
4. Call `POST /api/load` with `{ engine, model, ctx, profile, confirm }` to start a job and receive `{ jobId }`.
5. Subscribe immediately to `GET /api/jobs/:jobId/events` (`Accept: text/event-stream`):
   - Handle `telemetry`, `status`, `candidate-start`, `candidate-done`, `preset-hit`, etc.
   - If `confirm: true` was passed and a `confirmation-required` event arrives, inspect `preview` and call `POST /api/jobs/:jobId/confirm` with `{ confirmationId, accepted }` before `expiresAt`.
   - Stop when `{ type: "finished", ok, outcome, result }` arrives.
6. Once `outcome === "loaded"`, call `POST /api/chat` with `{ engine, model, messages }` (or talk directly to the engine API URL from `GET /api/engines/:engineId/status`).

### Flow B: Fast Switch Without Re-Benchmarking

1. Check `GET /api/engines/:engineId/ps` to see what is currently loaded.
2. Call `POST /api/engines/:engineId/load` with `{ model }` to quick-load using the first matching preset (or unoptimized fallback if none exists).
3. Call `POST /api/engines/:engineId/unload` with `{ model }` when done to free VRAM.

---

## Related Artifacts

- **Postman Collection:** `LLM Tuner API` in workspace `My Workspace` (same 6-folder layout, collection variables, Bearer auth, and `jobId` capture scripts).
- **Server Autostart & Remote Setup:** See [../server-autostart.md](../server-autostart.md).
