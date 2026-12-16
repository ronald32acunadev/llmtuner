# Shared Schemas, SSE Protocol & Error Catalog

This document defines the shared data structures returned across endpoints, the Server-Sent Events (SSE) job protocol, and all machine-readable error codes emitted by LLM Tuner (`v0.6.1`).

---

## 1. Shared Data Contracts

### Enums & Constants

| Type | Allowed Values | Default |
| --- | --- | --- |
| `EngineId` | `"ollama"`, `"lmstudio"` | — |
| `Profile` | `"speed"`, `"balanced"`, `"quality"` | `"balanced"` |
| `Theme` | `"system"`, `"light"`, `"dark"` | `"system"` |
| `Locale` | `"en"`, `"es"` | `"en"` |
| `KvType` | `"f16"`, `"q8_0"`, `"q4_0"` *(engine-dependent)* | — |
| `LoadOutcome` | `"preview"`, `"declined"`, `"manual"`, `"loaded"`, `"failed"` | — |
| `AgentId` | `"claude-desktop"`, `"claude-code"`, `"opencode"`, `"antigravity"`, `"vscode"`, `"chatgpt"` | — |

### `HardwareInfo` vs `SanitizedHardwareInfo`

Returned under `hw` by `GET /api/state`. In remote or `--server` mode (`isRemote || serverMode`), `sanitizeHardware()` strips host-identifying fields and returns `SanitizedHardwareInfo`:

```ts
interface GpuInfo {
  vendor: string;
  backend: string;
  index: number;
  name: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  bandwidthGBps?: number | null;
  displayAttached?: boolean;
  unifiedMemory?: boolean;
  // Local mode only (omitted in sanitized remote responses):
  pcieGen?: number | null;
  pcieWidth?: number | null;
}

interface SanitizedHardwareInfo {
  os: {
    platform: string; // e.g. "linux" | "darwin" | "win32"
    arch: string;     // e.g. "x64" | "arm64"
  };
  cpu: {
    physicalCores: number;
    threads: number;
    avx2?: boolean;
  };
  gpus: GpuInfo[];
  ram: {
    totalBytes: number;
    availableBytes: number;
  };
  ramBandwidthGBps?: number | null;
}
```

### `ServerEntry` & `Settings`

```ts
interface ServerEntry {
  id: string;           // "local" is always present and protected
  name: string;
  url: string;          // trailing slashes stripped
  token: string | null;
}

interface SettingsResponse {
  lang: "en" | "es";
  theme: "system" | "light" | "dark";
  profile: "speed" | "balanced" | "quality" | null;
  servers: ServerEntry[];
  activeServerId: string;
  locales: ["en", "es"];
  themes: ["system", "light", "dark"];
  profiles: ["speed", "balanced", "quality"];
}
```

### `ModelSummary`

```ts
interface ModelSummary {
  key: string;             // Identifier to pass in API requests
  name: string;            // Display name
  sizeBytes?: number;
  arch?: string;
  quant?: string;
  maxContext?: number | null;
  moe?: boolean;           // Present for LM Studio GGUF models
  hasPreset?: boolean;     // Added by GET /api/engines/:engineId/models
}
```

### `SlimCandidate`

Produced by `slim(candidate)` in `src/core/tuner.js` (used in `POST /api/plan`, `POST /api/load` SSE events, and `finished.result`):

```ts
interface SlimCandidate {
  id: string;
  ctx: number;
  kvType: string;               // e.g. "f16" | "q8_0" | "q4_0"
  gpuLayers: number;
  totalLayers: number;
  fullOffload: boolean;
  cpuMoeLayers?: number;
  gpuOrder?: number[];
  threads?: number;
  flashAttn?: boolean;
  kvBytes?: number;
  layersPerGpu?: number[];
}
```

### `ProfilePlan`

Returned under `profiles` in `POST /api/plan` (`null` if variant inspection fails):

```ts
interface ProfileVariantSummary {
  key: string;
  quant: string | null;
  sizeBytes: number;
  selected: boolean;
  bitsPerWeight: number | null;
}

interface ProfilePick {
  variant: string;
  quant: string | null;
  reasonCode: string;       // i18n key: profile.variant.*
  fallback: boolean;
  kvTypes: string[];
  loads: string;
  recommendSwitch: boolean;
}

interface VariantHint {
  quant: string;            // e.g. "Q8_0", "Q6_K", "Q5_K_M"
  bitsPerWeight: number;
  estimatedBytes: number;
}

interface ProfilePlan {
  variants: ProfileVariantSummary[];
  variantSelect: boolean;
  recommended: {
    profile: "speed" | "balanced" | "quality";
    reasonCode: string;     // i18n key: profile.recommend.*
  };
  profiles: Record<"speed" | "balanced" | "quality", ProfilePick>;
  hints: VariantHint[];
  vramBusy: boolean;        // true when any GPU has > 20% VRAM used
}
```

### `PresetSummary`

Returned in `GET /api/presets`:

```ts
interface PresetSummary {
  file: string;
  engine: "ollama" | "lmstudio";
  model: string;
  ctx: number;
  profile: "speed" | "balanced" | "quality";
  variant: string | null;
  createdAt: string;        // ISO-8601 timestamp
  fingerprint: string;      // 16-char hardware SHA-256 prefix
  kvType: string;
  fullOffload: boolean;
  shortTps?: number;
  deepTps?: number;
}
```

### `ErrorResponse`

```ts
interface ErrorResponse {
  error: string;                      // English human-readable message
  code?: string;                      // i18n error key (present on TunerError & gateway errors)
  params?: Record<string, unknown>;   // Template interpolation params for `code`
}
```

---

## 2. Asynchronous Jobs & SSE Protocol

Three endpoints create asynchronous jobs and return `{ "jobId": "<uuid>" }`:

- `POST /api/load`
- `POST /api/models/download`
- `POST /api/install` *(returns `{ "manualCommand": "..." }` instead if `needsSudo` on non-Windows)*

### Stream Framing

Connect to `GET /api/jobs/:jobId/events` with `Accept: text/event-stream`.

- Response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`.
- Every event is emitted as a single SSE data frame containing JSON:

```text
data: {"type":"status","code":"status.loading","progress":{"pct":95,"phase":"load"},"at":1765846800000}

```

- **Replay guarantee:** All events emitted before the client connects are immediately replayed in order. If the job already finished before connection, all recorded events (including `finished`) are sent and the stream closes cleanly.
- **Disconnect side effect:** If all SSE listeners disconnect while a job is still running and awaiting confirmation, the server automatically cancels the pending confirmation gate with `reason: "disconnected"`.

### SSE Event Types

| `type` | Emitted By | Key Fields | Meaning |
| --- | --- | --- | --- |
| `status` | `/api/load` | `code`, `params?`, `progress?`, `at` | Translatable phase status (`status.*` i18n keys) |
| `telemetry` | `/api/load` | `cpu: { percent }`, `ram`, `gpus[]`, `at` | Live CPU/RAM/GPU telemetry sampled every 500 ms |
| `variant-picked` | `/api/load` | `profile`, `variant`, `reasonCode`, `loads`, `recommendSwitch`, `at` | Selected model quantization/variant for non-balanced profiles |
| `profile-fallback` | `/api/load` | `profile`, `reasonCode`, `variant`, `at` | Quality profile fell back to balanced selection |
| `preset-hit` | `/api/load` | `preset`, `file`, `progress`, `at` | Matching hardware/model/context preset found (skips benchmark) |
| `plan` | `/api/load` | `candidates: SlimCandidate[]`, `maxContext`, `progress`, `at` | Candidate list selected for benchmarking |
| `candidate-start` | `/api/load` | `index`, `total`, `candidate`, `progress`, `at` | Started benchmarking candidate `index` |
| `bench-progress` | `/api/load` | `index?`, `phase`, `...`, `progress`, `at` | Incremental benchmark/load progress |
| `candidate-done` | `/api/load` | `index`, `candidate`, `bench`, `progress`, `at` | Completed benchmarking candidate `index` |
| `done` | `/api/load` | `best: { candidate, bench } \| null`, `progress`, `at` | Benchmark suite finished and winner chosen |
| `preset-saved` | `/api/load` | `file`, `preset`, `progress`, `at` | Winning preset written to disk |
| `confirmation-required` | `/api/load` (`confirm: true`) | `confirmationId`, `preview`, `expiresAt` | Server paused before applying changes; awaiting `POST /api/jobs/:jobId/confirm` |
| `confirmation-resolved` | `/api/load` (`confirm: true`) | `confirmationId`, `accepted`, `reason` | Gate settled (`reason`: `"answered"`, `"expired"`, `"disconnected"`, `"superseded"`, `"finished"`) |
| `applied` | `/api/load` | `result`, `progress`, `at` | Engine config applied (may include `pendingCommands` if manual elevation is required) |
| `loaded` | `/api/load` | `bench`, `progress`, `at` | Model loaded and warm-checked |
| `log` | `/api/install`, `/api/models/download` | `line` | Single stdout/stderr output line from installer or model pull CLI |
| `finished` | All async jobs | `ok`, `outcome?`, `result?`, `manual?`, `error?`, `code?`, `params?` | Terminal event — stream closes immediately after |

### `finished` Event Outcomes for `POST /api/load`

| `outcome` | `ok` | Meaning |
| --- | --- | --- |
| `"preview"` | `true` | `dryRun: true` completed; `result.preview` contains proposed changes |
| `"declined"` | `true` | User rejected or timed out confirmation (`result.applied === false`) |
| `"manual"` | `false` | Engine apply requires manual commands (`result.applied.pendingCommands`) |
| `"loaded"` | `true` | Configuration applied and model loaded successfully (`result.loaded.ok === true`) |
| `"failed"` | `false` | Load or benchmark failed (check `error`/`code` or `result.loaded`) |

### Interactive Confirmation Protocol (`confirm: true`)

1. Start load with `{ ..., "confirm": true, "dryRun": false }`.
2. Listen on `GET /api/jobs/:jobId/events` for `type === "confirmation-required"`.
3. Present `event.preview` to the user. The gate expires after **120,000 ms** (`event.expiresAt`, Unix epoch ms).
4. Call `POST /api/jobs/:jobId/confirm` with `{ "confirmationId": event.confirmationId, "accepted": true | false }`.
   - `200 { "ok": true }`: Confirmation accepted/rejected and job resumes.
   - `409 { "error": "stale confirmation", "code": "errors.confirmationStale" }`: Gate already expired, cancelled, or ID mismatched.
   - `404 { "error": "job not found" }`: Unknown `jobId`.

### Minimal Consumer Example (JavaScript / Fetch)

```js
const headers = token ? { Authorization: `Bearer ${token}` } : {};

// 1. Start job
const start = await fetch(`${baseUrl}/api/load`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ engine: 'ollama', model: 'llama3.2:3b', ctx: 8192, profile: 'balanced' }),
});
const { jobId } = await start.json();

// 2. Consume SSE stream
const res = await fetch(`${baseUrl}/api/jobs/${jobId}/events`, { headers });
const reader = res.body.getReader();
const decoder = new TextDecoder();
let buffer = '';

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const lines = buffer.split('\n');
  buffer = lines.pop();

  for (const line of lines) {
    if (!line.startsWith('data: ')) continue;
    const event = JSON.parse(line.slice(6));
    if (event.type === 'confirmation-required') {
      await fetch(`${baseUrl}/api/jobs/${jobId}/confirm`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmationId: event.confirmationId, accepted: true }),
      });
    }
    if (event.type === 'finished') {
      console.log('Done:', event.outcome, event.result);
    }
  }
}
```

---

## 3. Error Code Catalog

| Code | Typical HTTP Status | Cause |
| --- | --- | --- |
| `errors.unauthorized` | `401` | Missing or invalid Bearer token, or non-loopback caller without token mode |
| `errors.forbiddenRemote` | `403` | Local-only endpoint called remotely or while a remote target server is active |
| `errors.confirmationStale` | `409` | Confirmation ID does not match active gate or gate already expired/settled |
| `web.serverConnectionFailed` | `502` | Active remote server could not be reached during proxying |
| `errors.loadInProgress` | `400` | Another load/unload/delete mutation is currently running (`busy === true`) |
| `errors.unknownEngine` | `400` | Engine ID is not `ollama` or `lmstudio` |
| `errors.unknownLocale` | `400` | Invalid `lang` in `POST /api/settings` (or empty settings patch) |
| `errors.unknownTheme` | `400` | Invalid `theme` in `POST /api/settings` |
| `errors.unknownProfile` | `400` | Invalid `profile` (`speed`, `balanced`, `quality`) |
| `errors.unknownInstallPlan` | `400` | `planId` does not match any install plan for the given engine/OS |
| `errors.invalidCandidateCount` | `400` | `candidates` in `POST /api/load` is not a positive safe integer |
| `errors.invalidLoadOption` | `400` | Non-boolean `dryRun`, `confirm`, or `accepted` |
| `errors.invalidModelName` | `400` | Model name fails `/^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/` or exceeds 256 chars |
| `errors.missingModelName` | `400` | Missing `model` field in engine load/unload/delete request |
| `errors.missingStoragePath` | `400` | Missing or blank `path` in `POST /api/engines/:engineId/storage` |
| `errors.invalidStoragePath` | `400` | Target storage path is not a valid/accessible directory |
| `errors.invalidSudoPassword` | `400` | Incorrect sudo password supplied for Linux Ollama storage update |
| `errors.invalidChatRequest` | `400` | Missing `engine`, `model`, or empty/non-array `messages` |
| `errors.missingParameter` | `400` | Missing required fields (`engineId`, `customName`) in `POST /api/mcp/install` |
| `errors.installNotFinished` | `400` | Engine binary not detected when attempting model download |
| `errors.modelDownloadFailed` | SSE `finished` | Model download CLI exited with non-zero status |
| `errors.noConfigWorked` | SSE `finished` | All benchmarked candidates failed at the requested context |
| `errors.ggufNotFound` | `400` / SSE | Could not locate GGUF file on disk for the requested model |
| `errors.lmstudioOpen` | SSE `finished` | LM Studio GUI is open and blocks config modification |
| `errors.ollamaUnknownModel` | `400` / SSE | Ollama does not recognize the requested model key |
| `errors.ollamaAuthorizationRequired` | SSE `finished` | Elevated authorization required to modify Ollama service |
| `errors.ollamaAuthorizationCancelled` | SSE `finished` | User cancelled elevation prompt |
| `errors.ollamaAuthorizationFailed` | SSE `finished` | Privileged Ollama service configuration failed |
| `bench.lmsUnavailable` | `400` | `lms` CLI binary not available on host |
