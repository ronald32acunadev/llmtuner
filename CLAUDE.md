# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# LLM Tuner

Node.js app (Windows/macOS/Linux) that loads a local LLM in LM Studio or Ollama with the fastest configuration for a given context. It detects the hardware, reads the GGUF, estimates memory, benchmarks the best candidates and saves the winner as a preset so it never measures twice. Two interfaces share one core: the CLI and the desktop app (Electron showing the web UI). The same web server can also run as a token-protected daemon on a remote GPU host.

End-user docs: `docs/USER_GUIDE.md`, `docs/server-autostart.md` (+ `.es.md`). Feature backlogs live in `docs/userstories/<feature>/README.md`; release notes in `docs/releases/`.

## Commands

Node >= 24 (tested on Node 24 and 26 LTS), ESM (`"type": "module"`). No build step, no linter, no web framework (vanilla JS UI).

```bash
npm start                    # CLI wizard (src/cli/index.js)
npm run desktop              # Electron (electron/launch.js -> main.js)
npm test                     # node --test test/*.test.js

node --test test/core.test.js                             # one test file
node --test --test-name-pattern="<regex>" test/*.test.js  # one test by name

node src/cli/index.js --engine lmstudio --model <key> --ctx 16384 --yes   # non-interactive
# other flags: --profile <speed|balanced|quality>, --force, --dry-run, --candidates N, --json, --presets, --lang <en|es>, --server <id|name>
node src/cli/index.js serve [--host 0.0.0.0] [--port 7860] [--token <t>]  # daemon mode
```

Distributed via npm only (`llm-tuner`, bins `llm-tuner` and `llm-tuner-desktop`). A push to the `release` branch publishes (`.github/workflows/release.yml`). CI runs `npm ci && npm test` on Node 24 and 26 LTS for pushes and PRs to `main`.

## Project rules

- No LLM decides the configuration: everything is deterministic (hardware + GGUF metadata + formulas + real measurements).
- User flow: engine -> model -> context -> profile (`speed` | `balanced` | `quality`, default `balanced`) -> **Load**. Preset hit: apply and load. Miss: measure, save preset, apply, load. Re-measure only when context, profile, hardware or model file changes (for `speed`/`quality`, also when the set of downloaded variants changes).
- A profile governs only lossy choices (weight quant variant, KV cache type). Lossless choices (layer split, GPU order, threads) apply to every profile. The app never downloads a variant on its own; the only download path is an explicit user request for a named model (`model-download.js`: `ollama pull` / `lms get`, name validated).
- Code, identifiers and base strings are English. Every user-facing string goes through `src/i18n` and must exist in both `en` and `es`. `src/core` emits codes (`code`, `reasonCode`, `labelCode`, `errorCode`, `noteCode`, `TunerError(code, params)`), never translated text.
- `src/core` depends on no interface; CLI and web UI only consume `Tuner` and its events (locally or via the HTTP API).
- Never write LM Studio's `hardware-config.json` while LM Studio is open (the per-model config is fine). Always write a backup (`*.bak-llm-tuner-*`) before modifying engine config files.
- LM Studio internal files are not a public API; the integration is verified against LM Studio 0.4.25.

## Architecture

- **Orchestrator** `src/core/tuner.js`: `Tuner.load(key, ctx, { profile })` is the Load button: `findPreset` -> hit: `apply` + `load`; miss: `run()` (unload models, re-detect free VRAM, `planCandidates`, benchmark top N, `pickBest(results, profile)`) -> `savePreset` -> `apply` -> `load`. `speed`/`quality` wrap this with variant steps (list downloaded variants, free VRAM, `pickVariant`). `Tuner.profilePlan(key, ctx)` is the no-measure preview. Progress is emitted as `progress` events with a `type` (`status`, `plan`, `candidate-start`, `bench-progress`, `candidate-done`, `preset-hit`, `preset-saved`, `applied`, `loaded`, `done`, `variant-picked`, `profile-fallback`).
- **Profiles** `src/core/profiles.js`: allowed KV types, `pickVariant`, recommended profile, `pickBest` (`balanced` = deep-context gen t/s x KV quality; `speed` = raw t/s; `quality` = full GPU offload with `f16`/`q8_0`, else falls back to `balanced` and emits `profile-fallback`).
- **Engines** (`src/core/engines/lmstudio.js`, `ollama.js`) share one interface: `id, name, capabilities, detect, listModels, modelMeta, prepare, benchmark, apply, load, chat`, all taking `ctx = { detection, hw }`, registered in `ENGINES` in `tuner.js`. `capabilities.kvTypes` / `cpuMoe` restrict what the estimator plans; `capabilities.variantSelect` says whether a specific variant can be loaded (Ollama by tag: yes; LM Studio: no, so the pick is only reported as `recommendSwitch`).
  - LM Studio benchmarks by launching LM Studio's own `llama-server` (`llama-server.js`) with identical params, then writes the per-model config and `hardware-config.json`.
  - Ollama: KV type and Flash Attention are server-wide, so each candidate runs on a private `ollama serve` on another port; applying creates a `<model>-tuned-<ctx>` Modelfile and sets server env vars (systemd / `setx` / `launchctl`, see `ollama-service.js`, `src/platform/ollama-authorize.js`).
- **Estimation pipeline**: `hardware.js` (GPU order: PCIe bandwidth -> no monitor -> free VRAM) -> `gguf.js` (own parser, per-tensor sizes) -> `estimator.js` (per-layer memory, KV cache incl. SWA, multi-GPU split, `--n-cpu-moe` for MoE, t/s prediction) -> `benchmark.js` (seeded synthetic prompt so every run measures the same input). Formulas are calibrated against real measurements encoded as regressions in `test/core.test.js`: don't change estimator math without updating those tests.
- **Presets** `presets.js`: keyed by engine + model + ctx + profile, validated against a hardware fingerprint and model file size; non-`balanced` presets also store the variant list. A preset without `profile` is `balanced`. Stored in `configDir()` (`util.js`) next to `settings.json` (`settings.js`: language, theme, last profile, `servers`, `activeServerId`).
- **Web server** `src/web/server.js`: plain `http` with a route table (`'METHOD /path': handler`); long jobs stream via SSE at `/api/jobs/:id/events`. Electron `main.js` starts this server on a random port and opens a `BrowserWindow`.
- **Remote servers**: `serve` (`src/cli/commands/serve.js`) runs the same server in server mode and persists `{ host, port, token }` to `configDir()/server.json`. In server mode or for non-loopback clients every request needs `Authorization: Bearer <token>` (timing-safe compare), `/api/state` hardware data is sanitized, and privileged routes (e.g. `POST /api/install`) return 403 remotely. Clients use `TunerApiClient` (`src/core/client.js`; `fromSettings` picks the active `settings.servers` entry), which also consumes SSE. Presets stay server-side.
- **MCP** `src/core/mcp/`: registers the loaded engine as an MCP server in coding agents' configs (`registry.js` `SUPPORTED_AGENTS` with path + format; `buildMcpPayload` builds the `npx` entry; `adapters/` upsert JSON or TOML). Exposed via the CLI `mcp` command and the web UI.
- **Platform** `src/platform/`: OS side effects behind injectable factories: `server-autostart.js` (XDG entry / LaunchAgent / Startup shortcut), `shared-server.js` (share on LAN with a token), `ollama-authorize.js`. Electron `server-controls.js` exposes these to the renderer only for trusted senders.
- `installer.js` returns official install plans per engine/OS; every plan is shown before running, nothing installs silently. `updater.js` checks npm for a newer `llm-tuner` (cached 24 h); `telemetry.js` samples local RAM/CPU/GPU for display only.
- **CLI**: `src/cli/index.js` parses flags, `router.js` + `nav.js` drive menus, `commands/` has one module per menu entry. Commands take dependencies (`engines`, `detectHw`, prompts) as injectable defaults, which is how the `cli-*` tests drive them.
- **i18n**: `src/i18n/{en,es}.js` catalogs + `t(locale, key, params)`; `src/i18n/core.js` maps core codes to keys. `test/i18n.test.js` fails if `en`/`es` keys or params diverge or if `src/` references a missing key.

## Testing notes

- Tests touching config set `LLM_TUNER_CONFIG_DIR` to a temp dir before importing, so they never write to the real `~/.config/llm-tuner`. Do the same.
- Engine HTTP calls are mocked by pointing `OLLAMA_HOST` / `LM_STUDIO_HOST` at a local mock server (see `test/server.test.js`).

## Gotchas

- Electron 44 has no install script: `npm install` leaves `node_modules/electron/dist` without the binary; the first `npm run desktop` downloads it. If that fails, extract `~/.cache/electron/*/electron-*.zip` into `node_modules/electron/dist` and create `node_modules/electron/path.txt` containing `electron`.
- Electron 44 bundles Node.js 24: shared code loaded by `electron/main.js` (`src/core/`, `src/web/server.js`, `src/platform/`, `electron/`) must remain compatible with Node 24 (avoid Node 26-only runtime APIs) until Electron is upgraded to a release bundling Node 26.
- `electron/launch.js` disables the Chromium sandbox only when `chrome-sandbox` lacks root setuid.
