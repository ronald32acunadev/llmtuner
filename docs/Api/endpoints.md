# LLM Tuner API Endpoints

Detailed HTTP contracts for all **25 endpoints** exposed by `src/web/server.js` (`v0.6.1`).
Shared types, SSE event frames, and error codes are defined in [schemas-and-events.md](./schemas-and-events.md).

---

## 1. System, Settings & i18n

### `GET /api/state`

Detects host hardware, discovers Ollama and LM Studio installations, recommends an engine, and reports the global `busy` lock.

- **Scope:** Local / Remote *(proxied to active remote server if configured)*
- **Hardware sanitization:** In remote/server mode, `hw` is stripped down to `SanitizedHardwareInfo` (no hostnames or PCIe topology).

**Response `200 OK`**

```json
{
  "hw": {
    "os": { "platform": "linux", "arch": "x64" },
    "cpu": { "physicalCores": 8, "threads": 16, "avx2": true },
    "gpus": [
      {
        "vendor": "nvidia",
        "backend": "cuda",
        "index": 0,
        "name": "NVIDIA GeForce RTX 4070",
        "totalBytes": 12878610432,
        "usedBytes": 524288000,
        "freeBytes": 12354322432,
        "bandwidthGBps": 504,
        "displayAttached": true,
        "unifiedMemory": false
      }
    ],
    "ram": { "totalBytes": 34359738368, "availableBytes": 21474836480 },
    "ramBandwidthGBps": 51.2
  },
  "engines": [
    {
      "id": "lmstudio",
      "name": "LM Studio",
      "detection": { "installed": false }
    },
    {
      "id": "ollama",
      "name": "Ollama",
      "detection": {
        "installed": true,
        "serverRunning": true,
        "version": "0.6.2",
        "apiUrl": "http://127.0.0.1:11434",
        "bin": "/usr/local/bin/ollama"
      }
    }
  ],
  "recommended": "ollama",
  "reasonCode": "engine.reason.onlyInstalled",
  "reasonParams": { "name": "Ollama" },
  "busy": false
}
```

---

### `GET /api/settings`

Returns persisted user settings plus supported enum lists.

- **Scope:** Local / Remote *(not proxied)*

**Response `200 OK`**

```json
{
  "lang": "en",
  "theme": "system",
  "profile": "balanced",
  "servers": [
    {
      "id": "local",
      "name": "Local Machine",
      "url": "http://127.0.0.1:7860",
      "token": null
    }
  ],
  "activeServerId": "local",
  "locales": ["en", "es"],
  "themes": ["system", "light", "dark"],
  "profiles": ["speed", "balanced", "quality"]
}
```

---

### `POST /api/settings`

Merges a partial settings patch into persisted settings. At least one recognized field is required.

- **Scope:** Local / Remote *(not proxied)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Valid Values / Notes |
| --- | --- | --- | --- |
| `lang` | `string` | Optional* | `"en"`, `"es"` |
| `theme` | `string` | Optional* | `"system"`, `"light"`, `"dark"` |
| `profile` | `string` | Optional* | `"speed"`, `"balanced"`, `"quality"` |
| `servers` | `ServerEntry[]` | Optional* | Normalized; `"local"` entry is always preserved |
| `activeServerId` | `string` | Optional* | Falls back to `"local"` if not in `servers` |

*\*At least one of these 5 fields must be present; an empty body returns `400 errors.unknownLocale`.*

```json
{
  "lang": "en",
  "theme": "dark",
  "profile": "balanced"
}
```

**Response `200 OK`** — Same shape as `GET /api/settings`.

**Errors**

- `400 errors.unknownLocale` — Empty patch or invalid `lang`
- `400 errors.unknownTheme` — Invalid `theme`
- `400 errors.unknownProfile` — Invalid `profile`

---

### `GET /api/update`

Checks the npm registry (`https://registry.npmjs.org/llm-tuner/latest`) for a newer release, cached for 24 hours. Never throws on network failure.

- **Scope:** Local / Remote *(not proxied)*

**Response `200 OK`**

```json
{
  "updateAvailable": false,
  "currentVersion": "0.6.1",
  "latestVersion": "0.6.1",
  "cached": true
}
```

---

### `GET /api/i18n/:lang`

Returns the complete UI and error translation table for a locale, with English filling any missing keys.

- **Scope:** Local / Remote *(not proxied)*
- **Path Parameters:** `lang` (`"en"` | `"es"`)

**Response `200 OK`**

```json
{
  "lang": "en",
  "messages": {
    "errors.unknownEngine": "Unknown engine: {engine}",
    "status.loading": "Loading the model…"
  }
}
```

**Errors**

- `404` `{ "error": "not found" }` — Unsupported locale.

---

## 2. Models, Planning & Tuning

### `GET /api/models`

Lists installed LLM models for an engine, sorted by size ascending then name.

- **Scope:** Local / Remote *(proxied)*
- **Query Parameters:**

| Parameter | Type | Required | Values |
| --- | --- | --- | --- |
| `engine` | `string` | Yes | `"ollama"` \| `"lmstudio"` |

**Response `200 OK`**

```json
{
  "models": [
    {
      "key": "llama3.2:3b",
      "name": "llama3.2:3b",
      "sizeBytes": 2019393189,
      "arch": "llama",
      "quant": "Q4_K_M",
      "maxContext": null
    }
  ]
}
```

**Errors**

- `400 errors.unknownEngine` — Missing or invalid `engine`.

---

### `POST /api/models/download`

Starts an asynchronous CLI download job (`ollama pull <name>` or `lms get <name> -y`).

- **Scope:** **Local-only** *(returns `403 errors.forbiddenRemote` if called remotely or while an active remote server is selected; returns `403 "Forbidden origin"` if `Origin` header does not match `http://127.0.0.1:<port>`)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| `engine` | `string` | Yes | `"ollama"` \| `"lmstudio"` |
| `name` | `string` | Yes | Matches `/^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/`, max 256 chars |

```json
{
  "engine": "ollama",
  "name": "llama3.2:3b"
}
```

**Response `200 OK`**

```json
{
  "jobId": "6f23c1b0-7b1f-4e11-a214-2b4f2f8233a1"
}
```

Stream download output via `GET /api/jobs/:jobId/events` (`log` and terminal `finished` events).

**Errors**

- `400 errors.invalidModelName` — Invalid model name format
- `400 errors.unknownEngine` — Invalid engine
- `400 errors.installNotFinished` — Engine binary not found
- `403 errors.forbiddenRemote` — Remote caller or active remote server
- `403` `{ "error": "Forbidden origin" }` — Cross-origin browser request

---

### `POST /api/plan`

Estimates optimal tuning candidates, maximum full-offload context per KV cache type, model metadata, and per-profile variant previews without unloading models or running benchmarks.

- **Scope:** Local / Remote *(proxied)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `engine` | `string` | Yes | — | `"ollama"` \| `"lmstudio"` |
| `model` | `string` | Yes | — | Model key from `GET /api/models` |
| `ctx` | `number` | No | `8192` | Target context window in tokens |

```json
{
  "engine": "ollama",
  "model": "llama3.2:3b",
  "ctx": 8192
}
```

**Response `200 OK`**

```json
{
  "meta": {
    "arch": "llama",
    "fileBytes": 2019393189,
    "layers": 28,
    "bitsPerWeight": 4.85,
    "maxContext": 131072
  },
  "maxContext": {
    "f16": 65536,
    "q8_0": 131072,
    "q4_0": 131072
  },
  "candidates": [
    {
      "id": "full-gpu-q8_0",
      "ctx": 8192,
      "kvType": "q8_0",
      "gpuLayers": 28,
      "totalLayers": 28,
      "fullOffload": true,
      "kvBytes": 268435456,
      "layersPerGpu": [28]
    }
  ],
  "profiles": {
    "variants": [
      {
        "key": "llama3.2:3b",
        "quant": "Q4_K_M",
        "sizeBytes": 2019393189,
        "selected": true,
        "bitsPerWeight": 4.85
      }
    ],
    "variantSelect": true,
    "recommended": {
      "profile": "quality",
      "reasonCode": "profile.recommend.qualityFits"
    },
    "profiles": {
      "speed": { "variant": "llama3.2:3b", "quant": "Q4_K_M", "reasonCode": "profile.variant.lightest", "fallback": false, "kvTypes": ["f16", "q8_0", "q4_0"], "loads": "llama3.2:3b", "recommendSwitch": false },
      "balanced": { "variant": "llama3.2:3b", "quant": "Q4_K_M", "reasonCode": "profile.variant.selected", "fallback": false, "kvTypes": ["f16", "q8_0", "q4_0"], "loads": "llama3.2:3b", "recommendSwitch": false },
      "quality": { "variant": "llama3.2:3b", "quant": "Q4_K_M", "reasonCode": "profile.variant.heaviestFit", "fallback": false, "kvTypes": ["f16", "q8_0"], "loads": "llama3.2:3b", "recommendSwitch": false }
    },
    "hints": [],
    "vramBusy": false
  }
}
```

> `profiles` may be `null` if variant inspection fails; `meta`, `maxContext`, and `candidates` are still returned.

---

### `GET /api/presets`

Lists saved hardware-fingerprinted tuning presets, sorted by `ctx` then `profile`.

- **Scope:** Local / Remote *(proxied)*
- **Query Parameters:**

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `engine` | `string` | No | Filter by engine (`"ollama"` \| `"lmstudio"`) |
| `model` | `string` | No | Filter by exact `modelKey` |

**Response `200 OK`**

```json
{
  "presets": [
    {
      "file": "/home/user/.config/llm-tuner/presets/ollama__llama3.2_3b__8192.json",
      "engine": "ollama",
      "model": "llama3.2:3b",
      "ctx": 8192,
      "profile": "balanced",
      "variant": null,
      "createdAt": "2026-12-15T18:00:00.000Z",
      "fingerprint": "a1b2c3d4e5f60708",
      "kvType": "q8_0",
      "fullOffload": true,
      "shortTps": 112.4,
      "deepTps": 98.7
    }
  ]
}
```

---

### `POST /api/load`

Starts an asynchronous tune/preset/apply/load job and locks the server (`busy = true`) until completion.

- **Scope:** Local / Remote *(proxied; freezes `jobId` -> remote server mapping for SSE and confirmation calls)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `engine` | `string` | Yes | — | `"ollama"` \| `"lmstudio"` |
| `model` | `string` | Yes | — | Model key |
| `ctx` | `number` | Yes | — | Target context length |
| `force` | `boolean` | No | `false` | Ignore existing preset and force fresh benchmarking |
| `candidates` | `integer` | No | `3` | Positive safe integer: max candidates to benchmark |
| `profile` | `string` | No | `"balanced"` | `"speed"` \| `"balanced"` \| `"quality"` |
| `dryRun` | `boolean` | No | `false` | Compute/benchmark and return `preview` without applying |
| `confirm` | `boolean` | No | `false` | Pause before apply and emit `confirmation-required` on SSE (ignored when `dryRun: true`) |

```json
{
  "engine": "ollama",
  "model": "llama3.2:3b",
  "ctx": 8192,
  "force": false,
  "candidates": 3,
  "profile": "balanced",
  "dryRun": false,
  "confirm": false
}
```

**Response `200 OK`**

```json
{
  "jobId": "c1a9f02a-43e1-49d0-94c6-f598916bb004"
}
```

Consume live progress and final `result` via `GET /api/jobs/:jobId/events`.

**Errors**

- `400 errors.loadInProgress` — Another load/unload/delete operation is active
- `400 errors.unknownEngine` — Invalid `engine`
- `400 errors.unknownProfile` — Invalid `profile`
- `400 errors.invalidCandidateCount` — `candidates` is not a positive safe integer
- `400 errors.invalidLoadOption` — Non-boolean `dryRun` or `confirm`

---

### `POST /api/chat`

Sends a non-streaming chat completion request through the specified engine (`stream: false`, 120s timeout).

- **Scope:** Local / Remote *(proxied)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `engine` | `string` | Yes | `"ollama"` \| `"lmstudio"` |
| `model` | `string` | Yes | Loaded model name/identifier |
| `messages` | `Array<{ role: string, content: string }>` | Yes | Non-empty chat history array |

```json
{
  "engine": "ollama",
  "model": "llama3.2:3b",
  "messages": [
    { "role": "user", "content": "Hello! Reply with a short greeting." }
  ]
}
```

**Response `200 OK`**

```json
{
  "message": {
    "role": "assistant",
    "content": "Hello! How can I help you today?"
  }
}
```

**Errors**

- `400 errors.invalidChatRequest` — Missing `engine`, `model`, or empty/non-array `messages`
- `400 errors.unknownEngine` — Unknown engine ID
- `500` — Engine chat endpoint error or timeout

---

## 3. Engine Management

For all routes below, `:engineId` must be `"ollama"` or `"lmstudio"` (otherwise `400 errors.unknownEngine`).

### `GET /api/engines/:engineId/status`

Returns engine installation and runtime status.

- **Scope:** Local / Remote *(proxied)*

**Response `200 OK`**

```json
{
  "engine": "ollama",
  "name": "Ollama",
  "installed": true,
  "running": true,
  "version": "0.6.2",
  "apiUrl": "http://127.0.0.1:11434",
  "modelsDir": "/usr/share/ollama/.ollama/models",
  "systemd": true,
  "bin": "/usr/local/bin/ollama"
}
```

---

### `GET /api/engines/:engineId/ps`

Lists models currently loaded in memory on the engine.

- **Scope:** Local / Remote *(proxied)*

**Response `200 OK`**

```json
{
  "engine": "ollama",
  "models": [
    {
      "name": "llama3.2:3b",
      "model": "llama3.2:3b",
      "sizeBytes": 2415919104,
      "sizeVram": 2415919104,
      "digest": "a80c4f17acd5...",
      "quant": "Q4_K_M",
      "expiresAt": "2026-12-15T20:30:00Z",
      "details": {}
    }
  ]
}
```

> LM Studio entries omit `digest`/`details` and include `arch` and `loadedContextLength`.

---

### `GET /api/engines/:engineId/models`

Lists installed models for the engine, annotating each model with whether a tuning preset exists.

- **Scope:** Local / Remote *(proxied)*

**Response `200 OK`**

```json
{
  "engine": "ollama",
  "models": [
    {
      "key": "llama3.2:3b",
      "name": "llama3.2:3b",
      "sizeBytes": 2019393189,
      "arch": "llama",
      "quant": "Q4_K_M",
      "maxContext": null,
      "hasPreset": true
    }
  ]
}
```

---

### `DELETE /api/engines/:engineId/models`

Deletes a downloaded model from disk.

- **Scope:** **Local-only** *(returns `403 errors.forbiddenRemote` if remote or active remote server)*
- **Concurrency:** Fails with `400 errors.loadInProgress` if `busy === true`.
- **Headers:** `Content-Type: application/json`

**Request Body**

```json
{
  "model": "llama3.2:3b"
}
```

**Response `200 OK`**

```json
{
  "ok": true,
  "deleted": "llama3.2:3b"
}
```

*(If LM Studio cannot find the model file, returns `200 { "ok": false, "error": "Model file not found" }`.)*

**Errors**

- `400 errors.missingModelName` — Missing `model`
- `400 errors.loadInProgress` — Server busy
- `403 errors.forbiddenRemote` — Remote caller or active remote server

---

### `POST /api/engines/:engineId/load`

Quick-loads a model synchronously using its first matching saved preset (or unoptimized defaults if no preset exists). Locks `busy` for the duration of the call.

- **Scope:** Local / Remote *(proxied)*
- **Headers:** `Content-Type: application/json`

**Request Body**

```json
{
  "model": "llama3.2:3b"
}
```

**Response `200 OK`**

```json
{
  "ok": true,
  "unoptimized": false,
  "presetUsed": true,
  "loaded": {
    "ok": true,
    "model": "llama3.2:3b-tuned-8k"
  }
}
```

**Errors**

- `400 errors.missingModelName` — Missing `model`
- `400 errors.loadInProgress` — Server busy
- `400 bench.lmsUnavailable` — LM Studio CLI not available

---

### `POST /api/engines/:engineId/unload`

Unloads a currently running model from engine memory.

- **Scope:** Local / Remote *(proxied)*
- **Concurrency:** Fails with `400 errors.loadInProgress` if `busy === true`.
- **Headers:** `Content-Type: application/json`

**Request Body**

```json
{
  "model": "llama3.2:3b"
}
```

**Response `200 OK`**

```json
{
  "ok": true,
  "unloaded": "llama3.2:3b"
}
```

---

### `GET /api/engines/:engineId/storage`

Returns the engine's configured models directory and whether storage editing is permitted.

- **Scope:** Local / Remote *(not proxied)*

**Response `200 OK`**

```json
{
  "engine": "ollama",
  "modelsDir": "/usr/share/ollama/.ollama/models",
  "canEdit": true
}
```

> `canEdit` is `false` whenever `isRemote` or an active remote server is selected.

---

### `POST /api/engines/:engineId/storage`

Updates the engine's models storage directory.

- **Scope:** **Local-only** *(returns `403 errors.forbiddenRemote` if remote or active remote server)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Absolute or relative path (resolved with `path.resolve()`) |
| `password` | `string` | No | Linux sudo password for Ollama systemd drop-in elevation |

```json
{
  "path": "/mnt/models/ollama",
  "password": ""
}
```

**Response `200 OK` (Succeeded)**

```json
{
  "ok": true,
  "path": "/mnt/models/ollama",
  "requiresRestart": true,
  "restarted": false,
  "warning": null
}
```

**Response `200 OK` (Elevation Required — Linux Ollama without `password`)**

```json
{
  "ok": false,
  "requiresPassword": true,
  "manualCommand": "sudo mkdir -p /etc/systemd/system/ollama.service.d && ...",
  "path": "/mnt/models/ollama",
  "requiresRestart": true,
  "warning": null
}
```

> On Linux, paths under `/home/` include `"warning": "cli.storagePermissionWarning"` (i18n key) because the `ollama` service user may lack directory traversal permissions.

**Errors**

- `400 errors.missingStoragePath` — Missing or empty `path`
- `400 errors.invalidStoragePath` — Target exists and is not a directory, or cannot be created
- `400 errors.invalidSudoPassword` — Incorrect `password` provided
- `403 errors.forbiddenRemote` — Remote caller or active remote server

---

## 4. Engine Installation

### `GET /api/install-plans`

Returns official installation routes supported on the host OS and CPU architecture.

- **Scope:** Local / Remote *(not proxied)*
- **Query Parameters:** `engine` (`"ollama"` | `"lmstudio"`)

**Response `200 OK`**

```json
{
  "plans": [
    {
      "id": "script",
      "labelCode": "install.ollamaScript",
      "shell": "curl -fsSL https://ollama.com/install.sh | sh",
      "needsSudo": true
    }
  ]
}
```

> Plan IDs vary by OS: Linux (`script`, `llmster`, `download`), macOS (`brew`, `dmg`, `llmster`, `download`), Windows (`winget`, `ps1`, `download`).

---

### `POST /api/install`

Runs a selected installation plan.

- **Scope:** **Local-only** *(returns `403 errors.forbiddenRemote` for remote callers)*
- **Headers:** `Content-Type: application/json`

**Request Body**

```json
{
  "engine": "ollama",
  "planId": "script"
}
```

**Response `200 OK` (Async Job Started)**

```json
{
  "jobId": "b8b4a13c-1d90-4a91-a211-8fa2f0e131c4"
}
```

**Response `200 OK` (Manual Sudo Command Required on Non-Windows)**

```json
{
  "manualCommand": "curl -fsSL https://ollama.com/install.sh | sh"
}
```

**Errors**

- `400 errors.unknownInstallPlan` — `planId` not found for `engine` on this OS
- `403 errors.forbiddenRemote` — Remote caller

---

## 5. Jobs & Streaming (SSE)

### `GET /api/jobs/:jobId/events`

Streams live job events using Server-Sent Events (`text/event-stream`). Replays past events on connect and terminates immediately after emitting `{ "type": "finished", ... }`.

- **Scope:** Local / Remote *(automatically proxied to the remote server that owns `jobId`)*
- **Headers:** `Accept: text/event-stream`

**Response `200 OK`** (`Content-Type: text/event-stream`)

```text
data: {"type":"status","code":"status.engine","params":{"name":"Ollama"},"progress":{"pct":5,"phase":"plan"},"at":1765846800000}

data: {"type":"finished","ok":true,"outcome":"loaded","result":{"source":"preset","profile":"balanced","variant":"llama3.2:3b"}}

```

See [schemas-and-events.md](./schemas-and-events.md#2-asynchronous-jobs--sse-protocol) for the full event table.

**Errors**

- `404` `{ "error": "job not found" }` — Unknown `jobId`
- `502 web.serverConnectionFailed` — Remote server unreachable while proxying SSE

---

### `POST /api/jobs/:jobId/confirm`

Resolves an active confirmation gate emitted by `POST /api/load` when started with `confirm: true`.

- **Scope:** Local / Remote *(proxied to the remote server that owns `jobId`)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `confirmationId` | `string` | Yes | UUID received in `confirmation-required` SSE event |
| `accepted` | `boolean` | Yes | `true` to apply and load, `false` to decline |

```json
{
  "confirmationId": "4c92a55e-7f02-406d-a0d1-4a2b713cb512",
  "accepted": true
}
```

**Response `200 OK`**

```json
{
  "ok": true
}
```

**Errors**

- `400 errors.invalidLoadOption` — `accepted` is not a boolean
- `404` `{ "error": "job not found" }` — Unknown `jobId`
- `409 errors.confirmationStale` — Gate expired (120s), already settled, or `confirmationId` mismatch

---

## 6. MCP Integration

### `GET /api/mcp/agents`

Detects supported AI coding agents on the host, their config file paths, and currently configured MCP server names.

- **Scope:** Local / Remote *(not proxied)*

**Response `200 OK`**

```json
{
  "agents": [
    {
      "id": "claude-code",
      "name": "Claude Code",
      "format": "json",
      "configPath": "/home/user/.claude.json",
      "detected": true,
      "configuredServers": ["llm-tuner-ollama"]
    },
    {
      "id": "vscode",
      "name": "VS Code",
      "format": "json",
      "configPath": "/home/user/.config/Code/User/mcp.json",
      "detected": true,
      "configuredServers": []
    }
  ]
}
```

Supported agent IDs: `claude-desktop`, `claude-code`, `opencode`, `antigravity`, `vscode`, `chatgpt`.

---

### `POST /api/mcp/install`

Installs or upserts an MCP server entry for `ollama` (`ollama-mcp-server@latest`) or `lmstudio` (`@mzxrai/mcp-openai@latest`) across the specified agents.

- **Scope:** Local / Remote *(not proxied)*
- **Headers:** `Content-Type: application/json`

**Request Body**

| Field | Type | Required | Default / Notes |
| --- | --- | --- | --- |
| `engineId` | `string` | Yes | `"ollama"` \| `"lmstudio"` |
| `customName` | `string` | Yes | MCP server key written into each agent config |
| `agentIds` | `string[]` | No | `[]` — Target agent IDs from `GET /api/mcp/agents` |
| `host` | `string` | No | Defaults to `http://127.0.0.1:11434` (`ollama`) or `http://127.0.0.1:1234/v1` (`lmstudio`) |
| `apiKey` | `string` | No | Used for `lmstudio` (`OPENAI_API_KEY`, defaults to `"sk-lm-local"`) |

```json
{
  "engineId": "ollama",
  "customName": "llm-tuner-ollama",
  "agentIds": ["claude-code", "vscode"],
  "host": "http://127.0.0.1:11434",
  "apiKey": ""
}
```

**Response `200 OK`**

```json
{
  "success": true,
  "updated": ["claude-code", "vscode"],
  "errors": []
}
```

> Partial failures return `200 OK` with `"success": false`, listing succeeded IDs in `updated` and `{ "agentId": "...", "error": "..." }` entries in `errors`.

**Errors**

- `400 errors.missingParameter` — Missing `engineId` or `customName`
- `500` — Unsupported `engineId`
