# Node.js 24/26 Support and Core Performance Improvements

Feature: `node26-and-core-performance`
Status: Complete (US-01 through US-05 Verified)
Execution Mode: All stories

Add official CI coverage and documentation for Node.js 24 and 26 LTS while keeping `engines.node` at `>=24`, optimize pure-Node.js hot paths in `src/core/` and `src/web/server.js`, and strengthen automated pure-Node test coverage (fuzz/malformed-GGUF safety, estimator property invariants, OpenAPI contract checks, and HTTP/SSE load & retention checks) with zero additional runtime dependencies or external languages.

## Context & Scope

### Confirmed Facts

- Runtime and packaging (`package.json`): pure ESM (`"type": "module"`), zero build step, `"engines": { "node": ">=24" }`, three runtime dependencies (`@inquirer/prompts`, `electron`, `systeminformation`).
- Electron 44 (`electron: ^44.5.1`, lockfile `44.12.2`) embeds Node.js 24, so shared code loaded by `electron/main.js` (`src/core/`, `src/web/server.js`, `src/platform/`) must remain compatible with Node.js 24 until Electron upgrades to a release bundling Node.js 26.
- CI currently tests only Node 24 in `.github/workflows/ci.yml` (`node-version: 24`); `.github/workflows/release.yml` runs on Node 24.
- Verified performance and stability bottlenecks in the current codebase:
  - `src/core/gguf.js`: `Reader` awaits every individual value read and loops element-by-element (`await this.value()`) when skipping large arrays (e.g., 150k–250k tokenizer vocab entries), decoding skipped strings to UTF-8 and lacking upper-bound validation against file size.
  - `src/core/hardware.js`: `detectHardware()` invokes `si.graphics()` unconditionally even when `nvidiaGpus()`, `amdGpus()`, or `appleGpu()` already detects a GPU.
  - `src/core/util.js`: `which()` scans every `PATH` directory on disk on every call, including every 500 ms telemetry/VRAM sampling tick.
  - `src/core/tuner.js`: `detectEngines()`, `Tuner.create()`, and `Tuner.variants()` perform independent I/O sequentially; `Tuner.load()` for non-`balanced` profiles calls `freeVram()` twice back-to-back (once before `profileTarget()` and again inside `run()` -> `plan(..., { unload: true })`); `modelMetaFromFile()` has no in-memory cache.
  - `src/core/telemetry.js` & `src/core/benchmark.js`: `startTelemetrySampler(500)` and `startVramSampler(500)` run concurrently during `Tuner.load()` and each independently spawns `nvidia-smi` every 500 ms.
  - `src/core/llama-server.js`: `/health` readiness polling uses a flat 500 ms sleep per attempt.
  - `src/web/server.js`: `jobs` and `jobTargets` `Map` instances never evict completed jobs, allowing unbounded memory growth in long-running `serve` daemons.
- Local environment: Node `v26.15.1` is installed under `~/.nvm/versions/node/v26.15.1`; `node_modules/` is not currently installed in the working tree.
- Git branch note: the repository is currently on clean branch `feature/update-project-logo` (2 commits ahead of `main`, pushed to `origin/feature/update-project-logo`).

### Assumptions

- Keeping `engines.node` at `">=24"` while testing `[24, 26]` in CI is the desired compatibility contract until Electron bundles Node 26.
- Zero new runtime dependencies and zero external languages (no Rust/Python added to the npm package or test runner); all new tests run via the existing `npm test` (`node --test test/*.test.js`).
- Public APIs, CLI flags, HTTP/SSE response contracts, and estimator calibration math (`test/core.test.js` regressions) remain backward-compatible.

### Exclusions

- Raising `package.json#engines.node` to `>=26` or upgrading Electron to v46+.
- Adding Rust (`napi-rs`/WASM), Python, or third-party load-testing/E2E frameworks (k6, Locust, Playwright) as project dependencies.
- Modifying estimator math formulas or historical release notes (`docs/releases/`).

---

## US-01: Verify and Document Official Support for Node.js 24 and 26 LTS

- **Statement**: As a contributor or user installing `llm-tuner` on Node.js 24 or 26 LTS, I want CI and project documentation to verify and state support for both LTS lines without breaking Electron 44 compatibility, so that upgrades to Node 26 are continuously tested and safe.
- **Dependencies**: None
- **Status**: Complete
- **Acceptance criteria**:
  - `US-01 / AC-01`: Given `.github/workflows/ci.yml`, when a push or pull request targets `main`, then the `test` job defines a strategy matrix covering Node.js `24` and `26` (`fail-fast: false`), running `npm ci` and `npm test` on each version.
  - `US-01 / AC-02`: Given `package.json` and `package-lock.json`, when inspecting `engines.node`, then the minimum remains `">=24"` so Node 24 LTS and Electron 44 remain supported.
  - `US-01 / AC-03`: Given `README.md`, `README.es.md`, `AGENTS.md`, `CLAUDE.md`, and `docs/USER_GUIDE.md`, when reading Node.js version and CI notes, then all five documents accurately reflect Node.js `>=24` with CI verification on Node 24 and 26 LTS, and `CLAUDE.md` explicitly records that shared code must remain Node 24-compatible while Electron 44 bundles Node 24.
  - `US-01 / AC-04`: Given a dependency-installed workspace running on local Node `26.15.1`, when executing `npm ci`, `node --trace-deprecation --test test/*.test.js`, and `npm pack --dry-run`, then all tests pass with 0 failures, no deprecation warnings originating from `src/` or `electron/`, and a clean npm package file list.
- **Verification method**: Config/docs-only story (no application source edits). Structural inspection of `.github/workflows/ci.yml`, `package.json`, `package-lock.json`, and all 5 docs; full local execution of `npm ci`, `node --trace-deprecation --test test/*.test.js`, and `npm pack --dry-run` on Node `26.15.1`.
- **Observed results**: Passed (`.github/workflows/ci.yml` matrix `[24, 26]` with `fail-fast: false`; `package.json` & `package-lock.json` kept at `>=24`; all 5 docs updated; `npm ci` + `node --trace-deprecation --test test/*.test.js` on Node `26.15.1`: 542 passed, 0 failed, 0 deprecation warnings; `npm pack --dry-run`: 77 files clean).

---

## US-02: Optimize GGUF Header Parsing, Add Metadata Caching, and Harden Malformed-File Handling

- **Statement**: As a user loading or inspecting GGUF models with large vocabularies or multiple variants, I want GGUF metadata parsing to skip unneeded arrays without per-element Promise/UTF-8 overhead, cache unchanged file metadata, and reject corrupt headers safely, so that model inspection is significantly faster and immune to malformed-file hangs.
- **Dependencies**: None
- **Status**: Complete
- **Acceptance criteria**:
  - `US-02 / AC-01`: Given a valid GGUF file containing scalar metadata, kept small arrays (`<= 4096`), and large skipped arrays (`> 4096`, both fixed-width numeric types and `STRING` arrays such as tokenizer vocab, including arrays crossing the 4 MiB buffer boundary), when `readGguf(file)` and `summarizeGguf()` run, then the returned metadata and tensor summaries match the exact existing contract (`version`, `kv`, `tensors`, `fileBytes`, `vocab`, `layerBytes`, `bitsPerWeight`, etc.).
  - `US-02 / AC-02`: Given a GGUF file containing a large skipped fixed-width array or skipped string array (e.g., 200,000 entries), when `readGguf(file)` parses it, then fixed-width arrays advance the reader position by `n * elementSize` directly without per-element value decoding and skipped strings advance past UTF-8 bytes without allocating decoded JS strings.
  - `US-02 / AC-03`: Given a malformed or truncated GGUF file whose declared string length, array count, `nKv`, `nTensors`, or `nDims` exceeds remaining file bytes or safe bounds, when `readGguf(file)` runs, then it rejects promptly with an `Error` instead of allocating unbounded memory or spinning in an excessive loop.
  - `US-02 / AC-04`: Given repeated calls to `modelMetaFromFile(file)` for the same path, when file `size` and `mtimeMs` are unchanged, then the cached summary is returned without re-reading the file; when file `size` or `mtimeMs` changes (or cache is cleared), the file is re-parsed and updated metadata is returned.
- **Verification method**: Committed automated unit tests in `test/gguf.test.js` plus existing `test/core.test.js` GGUF tests, executed via `node --test test/gguf.test.js test/core.test.js` and full `npm test`.
- **Observed results**: Passed (RED observed on missing `clearGgufMetaCache`; GREEN verified with `node --test test/gguf.test.js test/core.test.js` 14/14 passing and full `npm test` 546/546 passing on Node `26.15.1`).

---

## US-03: Speed Up Hardware Detection, Parallel Engine Discovery, and `Tuner.load()` Flow

- **Statement**: As a user starting the CLI, desktop dashboard, or loading a model with `speed`/`quality` profiles, I want hardware/engine detection and variant loading to avoid redundant OS probes and run independent I/O in parallel, so that startup and tuning flows respond faster without changing recommendations or presets.
- **Dependencies**: US-02 (benefits from cached `modelMetaFromFile`)
- **Status**: Complete
- **Acceptance criteria**:
  - `US-03 / AC-01`: Given a machine where `nvidiaGpus()`, `amdGpus()`, or `appleGpu()` returns at least one GPU, when `detectHardware()` runs, then `si.graphics()` is NOT invoked; when all three return empty, `si.graphics()` IS invoked as the fallback and returns the generic GPU list.
  - `US-03 / AC-02`: Given repeated calls to `which(name, extra)` with an unchanged `PATH`, when a binary was found, then subsequent lookups return the cached path without re-scanning `PATH`; when `PATH` changes or cache is cleared, `which()` re-evaluates against the filesystem.
  - `US-03 / AC-03`: Given `detectEngines(hw)`, `Tuner.create(engineId)`, and `Tuner.variants(key)`, when multiple engines or variants are queried, then independent async operations execute concurrently via `Promise.all` while preserving deterministic output order and existing error handling.
  - `US-03 / AC-04`: Given `Tuner.load(key, ctx, { profile: 'speed' | 'quality' })` on a preset miss, when `load()` frees VRAM before `profileTarget()` and then invokes `run()`, then `engine.prepare()` and `detectHardware()` are called once for that transition rather than duplicated back-to-back inside `run()`.
- **Verification method**: Committed automated tests in `test/performance-core.test.js` (and regression run of `test/tuner.test.js`, `test/engines.test.js`, `test/core.test.js`, and full `npm test`) using injected fakes to count `si.graphics()`, `fs.access`, `prepare()`, and `detectHardware()` invocations and verify concurrency/ordering.
- **Observed results**: Passed (RED observed on missing `clearWhichCache`; GREEN verified with `test/performance-core.test.js`, `test/tuner.test.js`, `test/engines.test.js`, `test/core.test.js` 59/59 passing and full `npm test` 550/550 passing in 4.4s on Node `26.15.1`).

---

## US-04: Deduplicate Concurrent GPU Polling and Use Progressive `llama-server` Health Backoff

- **Statement**: As a user running a tune/load job on an NVIDIA host, I want telemetry and benchmark VRAM sampling to share GPU queries and `llama-server` readiness polling to detect ready servers sooner, so that background `nvidia-smi` overhead drops and candidate load wait time decreases.
- **Dependencies**: US-03 (uses cached `which()` lookup)
- **Status**: Complete
- **Acceptance criteria**:
  - `US-04 / AC-01`: Given concurrent `startTelemetrySampler` and `startVramSampler` (or overlapping `nvidiaGpus()` calls within a short coalescing window), when both poll simultaneously, then in-flight and fresh-window GPU queries are coalesced into a single `nvidia-smi` invocation rather than running duplicate subprocesses back-to-back.
  - `US-04 / AC-02`: Given `runLlamaServerBenchmark` waiting for `http://127.0.0.1:<port>/health`, when the server starts up, then readiness polling uses progressive backoff starting below 500 ms (e.g., `50 → 100 → 250 → 500 ms` capped at `500 ms`) while preserving the overall timeout budget, OOM detection, and benchmark output shape.
  - `US-04 / AC-03`: Given existing telemetry and benchmark consumers, when `startTelemetrySampler`, `startVramSampler`, and `runLlamaServerBenchmark` stop or finish, then no leaked timers or dangling processes remain and all existing assertions in `test/telemetry.test.js` and `test/tuner.test.js` pass.
- **Verification method**: Committed automated tests in `test/telemetry.test.js` and `test/llama-server-poll.test.js` using injectable query/sleep hooks and a local mock HTTP server to verify coalesced GPU polling call counts and progressive backoff intervals, plus full `npm test`.
- **Observed results**: Passed (RED observed on missing `clearNvidiaGpuCache` and `healthPollDelay`; GREEN verified with `test/telemetry.test.js` + `test/llama-server-poll.test.js` 9/9 passing and full `npm test` 555/555 passing on Node `26.15.1`).

---

## US-05: Bound Server Job Retention and Add Pure-Node Contract, Property, and Load Tests

- **Statement**: As a developer or operator running `llm-tuner serve` long-term and evolving the API/estimator, I want finished job records evicted safely and automated pure-Node tests covering HTTP/SSE concurrency, estimator mathematical invariants, and OpenAPI contract compliance, so that regressions and memory leaks are caught automatically in CI.
- **Dependencies**: US-01
- **Status**: Complete
- **Acceptance criteria**:
  - `US-05 / AC-01`: Given `src/web/server.js` completing many jobs over time, when completed job count exceeds the retention cap (e.g., 100 finished jobs), then the oldest completed entries are evicted from `jobs` and `jobTargets` while any in-progress (`!job.done`) job is never evicted and recent finished jobs remain queryable via `/api/jobs/:id/events`.
  - `US-05 / AC-02`: Given `test/server-stability.test.js`, when running concurrent HTTP requests and concurrent SSE clients with abrupt disconnects against `startServer()`, then all valid requests succeed without unhandled errors, disconnected SSE listeners are removed from `job.listeners`, and finished job retention stays bounded.
  - `US-05 / AC-03`: Given `test/estimator-properties.test.js`, when running seeded deterministic property-based cases across randomized single/multi-GPU, dense/MoE, SWA, and KV quant configurations, then `kvTotalBytes`, `placeLayers`, `planCandidates`, and `pickVariant` always uphold mathematical invariants (finite non-negative memory, no `NaN`, `sum(layersPerGpu) <= nLayers`, and `quality` never selects a non-full-offload candidate without explicit fallback).
  - `US-05 / AC-04`: Given `test/openapi-contract.test.js`, when validating live `startServer()` routes and key JSON responses against `docs/Api/openapi.yaml`, then every documented endpoint path/method resolves as expected (no accidental 404/method drift) and core response payloads (`GET /api/state`, `GET /api/settings`, `GET /api/i18n/en`, `GET /api/presets`, `GET /api/update`) contain all required schema fields defined in `docs/Api/openapi.yaml`.
- **Verification method**: Committed automated tests in `test/server-stability.test.js`, `test/estimator-properties.test.js`, and `test/openapi-contract.test.js`, executed via `npm test` on Node 24/26 with zero added dependencies.
- **Observed results**: Passed (RED observed on missing `jobStore` export in `test/server-stability.test.js`; GREEN verified with 8/8 focused tests in 290ms, full `node --trace-deprecation --test test/*.test.js` 563/563 passing with 0 deprecation warnings on Node `26.15.1`, and `npm pack --dry-run` 77 files clean).

---

## QA Traceability Matrix

| Story / criterion or change-related regression risk | Test file and test name, or reproducible manual procedure | Observed result and evidence |
| --- | --- | --- |
| `US-01 / AC-01` | Inspect `.github/workflows/ci.yml` for `strategy.matrix.node-version: [24, 26]` and `fail-fast: false` | Passed (`node-version: [24, 26]`, `fail-fast: false` configured in `.github/workflows/ci.yml`) |
| `US-01 / AC-02` | Inspect `package.json` and `package-lock.json` `engines.node === ">=24"` | Passed (both keep `"node": ">=24"`) |
| `US-01 / AC-03` | Inspect `README.md`, `README.es.md`, `AGENTS.md`, `CLAUDE.md`, `docs/USER_GUIDE.md` for synchronized Node 24/26 CI & Electron 44 runtime note | Passed (all 5 files updated; `CLAUDE.md` documents Electron 44 embedded Node 24 constraint) |
| `US-01 / AC-04` | Run `npm ci`, `node --trace-deprecation --test test/*.test.js`, and `npm pack --dry-run` on Node `26.15.1` | Passed (`npm ci`: 0 vulnerabilities; Node `v26.15.1`: 542 passed, 0 failed, 0 skipped, 0 deprecation warnings; `npm pack --dry-run`: 77 files clean) |
| `US-02 / AC-01` | `test/gguf.test.js`: valid GGUF parsing with scalar KV, small arrays, and >4 MiB boundary-crossing skipped arrays + `test/core.test.js` existing GGUF tests | Passed (`test/gguf.test.js` AC-01 & `test/core.test.js`: 14/14 passed) |
| `US-02 / AC-02` | `test/gguf.test.js`: fast skip of large numeric & string arrays (e.g., 200k entries) preserving exact post-array KV & tensor positions | Passed (`test/gguf.test.js` AC-02: 200k float32 + 50k string skipped in 14ms) |
| `US-02 / AC-03` | `test/gguf.test.js`: malformed/truncated headers and oversized array/string/tensor counts reject promptly without OOM | Passed (`test/gguf.test.js` AC-03: all 8 malformed cases rejected in 2.7ms) |
| `US-02 / AC-04` | `test/gguf.test.js`: `modelMetaFromFile` caches by `(path, size, mtimeMs)` and invalidates on file modification | Passed (`test/gguf.test.js` AC-04: cache hit, mtime/size invalidation & clear verified; full `npm test` 546/546 passed) |
| `US-03 / AC-01` | `test/performance-core.test.js`: `detectHardware` skips `si.graphics()` when NVIDIA/AMD/Apple GPU exists and calls it as fallback when none do | Passed (`test/performance-core.test.js` AC-01) |
| `US-03 / AC-02` | `test/performance-core.test.js`: `which()` caches hits per `PATH` and invalidates when `PATH` changes | Passed (`test/performance-core.test.js` AC-02) |
| `US-03 / AC-03` | `test/performance-core.test.js`: `detectEngines`, `Tuner.create`, and `Tuner.variants` run concurrently while preserving deterministic order | Passed (`test/performance-core.test.js` AC-03) |
| `US-03 / AC-04` | `test/performance-core.test.js`: `Tuner.load` with `speed`/`quality` calls `prepare()` / `detectHardware()` once (no back-to-back double `freeVram`) | Passed (`test/performance-core.test.js` AC-04) |
| Regression: `Tuner` events & presets | `test/tuner.test.js`, `test/presets.test.js`, `test/profiles.test.js` via `npm test` | Passed (full `npm test`: 550/550 passed in 4.4s) |
| `US-04 / AC-01` | `test/telemetry.test.js`: concurrent GPU polling coalesces in-flight / short-window `nvidiaGpus()` calls | Passed (`test/telemetry.test.js` AC-01: 3 concurrent + fresh-window + dual-sampler coalesced to 1 query) |
| `US-04 / AC-02` | `test/llama-server-poll.test.js`: progressive health backoff intervals (`50 -> 100 -> 250 -> 500 ms`), fast ready detection, and OOM handling | Passed (`test/llama-server-poll.test.js` AC-02: `[50, 100]` backoff + OOM detection verified) |
| `US-04 / AC-03` | `test/telemetry.test.js` & `test/llama-server-poll.test.js`: clean timer/process teardown and existing suite pass | Passed (9/9 focused + full `npm test` 555/555 passed) |
| `US-05 / AC-01` | `test/server-stability.test.js`: completed jobs beyond retention cap are evicted from `jobs`/`jobTargets` while active jobs are never evicted | Passed (`test/server-stability.test.js` AC-01: 125 completed + 3 active -> 100 finished kept, 3 active preserved, 25 oldest evicted) |
| `US-05 / AC-02` | `test/server-stability.test.js`: concurrent HTTP + SSE load test and abrupt client disconnect listener cleanup | Passed (`test/server-stability.test.js` AC-02: 40 concurrent HTTP 200s + 12 SSE clients with 6 abrupt aborts cleaned up cleanly) |
| `US-05 / AC-03` | `test/estimator-properties.test.js`: seeded property-based invariants for `kvTotalBytes`, `placeLayers`, `planCandidates`, and `pickVariant` | Passed (`test/estimator-properties.test.js` AC-03: 4/4 invariant suites passing across 450 seeded scenarios) |
| `US-05 / AC-04` | `test/openapi-contract.test.js`: `docs/Api/openapi.yaml` route & required response field verification against live `startServer()` | Passed (`test/openapi-contract.test.js` AC-04: all 25 documented operations verified + live JSON required schemas validated) |
| Regression: existing server auth, CORS, proxy, and packaging | `test/server.test.js`, `test/server-auth.test.js`, `test/active-server-proxy.test.js`, `test/package.test.js`, and `npm pack --dry-run` | Passed (full `npm test`: 563/563 passed, 0 deprecation warnings; `npm pack --dry-run`: 77 files, 501.0 kB) |
