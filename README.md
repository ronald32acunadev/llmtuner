<a id="top"></a>

<div align="center">

<img src="docs/assets/llmtuner-mark.svg" alt="LLM Tuner icon" width="104" />

<br />

<img src="docs/assets/llmtuner-wordmark.svg" alt="LLM Tuner wordmark" width="240" />

# <img src="docs/assets/llmtuner-heading.svg" alt="" width="34" /> LLM Tuner

**Detect your hardware and find the fastest configuration to run local LLMs with LM Studio or Ollama.**

<p>
<a href="package.json"><img src="https://img.shields.io/badge/node-%3E%3D24-00B8D9?style=for-the-badge&labelColor=1F2937" alt="Node.js >=24" /></a>
<a href="package.json"><img src="https://img.shields.io/badge/version-0.6.1-9C05FF?style=for-the-badge&labelColor=1F2937" alt="Version 0.6.1" /></a>
<a href="#key-features"><img src="https://img.shields.io/badge/engines-LM%20Studio%20%C2%B7%20Ollama-00B8D9?style=for-the-badge&labelColor=1F2937" alt="LM Studio and Ollama" /></a>
<a href="#installation"><img src="https://img.shields.io/badge/macOS%20%C2%B7%20Linux%20%C2%B7%20Windows-9C05FF?style=for-the-badge&labelColor=1F2937" alt="macOS Linux Windows" /></a>
</p>

<p>
<a href="#installation"><strong>Quick Start</strong></a> &bull;
<a href="#usage"><strong>Usage</strong></a> &bull;
<a href="#architecture-and-storage-paths"><strong>Architecture</strong></a> &bull;
<a href="#development-and-testing"><strong>Testing</strong></a> &bull;
<a href="#documentation-support-and-contributing"><strong>Support</strong></a> &bull;
<a href="README.es.md"><strong>Español</strong></a>
</p>

</div>

LLM Tuner (`llm-tuner`, repository `llmtuner`) detects your CPU, RAM, and GPUs, inspects local GGUF model metadata, benchmarks candidate configurations against your real hardware, and applies the fastest setup for the context size and quality profile you need. Instead of manually guessing GPU layer offload, KV cache quantization, thread counts, or multi-GPU ordering for every model, it measures real throughput once and saves reusable presets per hardware fingerprint.

> [!IMPORTANT]
> Tuning runs real inference benchmarks and can unload currently loaded models, adjust engine configuration, and restart engine services. Use `--dry-run` to measure and preview changes without saving a preset or applying the final configuration.

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Contents

- [Key Features](#key-features)
- [How It Works](#how-it-works)
- [Installation](#installation)
- [Usage](#usage)
- [Architecture and Storage Paths](#architecture-and-storage-paths)
- [Development and Testing](#development-and-testing)
- [Troubleshooting and Platform Notes](#troubleshooting-and-platform-notes)
- [Documentation, Support, and Contributing](#documentation-support-and-contributing)
- [License](#license)

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Key Features

- **Hardware-aware tuning**: Detects CPU cores, system RAM, and single or multi-GPU VRAM/PCIe topology via `systeminformation` and plans feasible layer offload, MoE CPU expert placement, KV cache types, and thread counts.
- **LM Studio and Ollama support**: Works with both engines, recommends the best fit for your hardware, manages active models (`/ps`, `/unload`), configures engine storage paths (`/engines`), and guides local engine installation or first-model downloads when needed.
- **Load profiles**: Optimize for `speed`, `balanced` (default), or `quality`, automatically weighting throughput, KV cache precision, and downloaded quantization variants.
- **Reusable hardware-fingerprinted presets**: Saves winning measurements per engine, model, context length, profile, and hardware fingerprint so subsequent loads skip re-benchmarking unless hardware, model files, or variants change.
- **CLI, Desktop, and Web interfaces**: Use the interactive terminal wizard (`llm-tuner`), the Electron desktop app (`llm-tuner-desktop`), or the local web dashboard (`node src/web/server.js --open`).
- **Remote GPU sharing**: Share a GPU machine over HTTP with bearer-token authentication (`/serve`), manage saved computers in `/settings`, and configure login autostart on Windows, macOS, and Linux.
- **One-step MCP setup for AI coding agents**: Configure LM Studio or Ollama as an MCP server for Claude Desktop, Claude Code, OpenCode, Antigravity, VS Code, and ChatGPT / Codex (`/mcp`).
- **Bilingual interface**: Full English and Spanish UI (`--lang en|es`) with `system`, `light`, and `dark` themes.

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> How It Works

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#00B8D9", "primaryTextColor": "#ffffff", "primaryBorderColor": "#00B8D9", "lineColor": "#9C05FF"}}}%%
flowchart LR
  A["Detect Hardware"] --> B["Read Model Metadata"]
  B --> C{"Valid Preset?"}
  C -- "Yes" --> F["Apply Config & Load"]
  C -- "No" --> D["Plan & Benchmark Candidates"]
  D --> E["Pick Winner & Save Preset"]
  E --> F
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Load Profiles

Lossless choices (GPU ordering, layer placement, CPU threads) apply across all profiles. Profiles govern lossy tradeoffs (weight variant selection and KV cache quantization):

| Profile | Optimization Goal | Variant Selection | KV Cache Rule |
| :--- | :--- | :--- | :--- |
| `speed` | Maximum tokens per second | Lightest downloaded variant | All engine-supported KV types |
| `balanced` | Throughput weighted by KV quality (default) | Currently selected variant | All engine-supported KV types |
| `quality` | Highest fidelity that fits fully on GPU | Heaviest downloaded variant fitting 100% on GPU | Precise KV types only (`f16`, `q8_0`); falls back to `balanced` if none fit |

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Installation

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Requirements

- **Node.js 24 or newer** (`engines.node: ">=24"`, tested in CI on Node 24 and 26 LTS)
- **LM Studio** or **Ollama** installed on the computer that runs inference (LLM Tuner can also guide local installation if neither is present)
- A working **Electron** runtime for the desktop app (downloaded automatically on first `llm-tuner-desktop` launch when needed)

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Install Globally (Recommended)

```bash
npm install -g llm-tuner
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Run Without Installing

```bash
npx llm-tuner
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Run From Source

```bash
git clone https://github.com/ronald32acunadev/llmtuner.git
cd llmtuner
npm ci
npm start
```

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Usage

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Interactive CLI

Run `llm-tuner` in a terminal to open the interactive command menu, or invoke any command directly using `/command` or positional `command` syntax:

```bash
llm-tuner
```

| Command | Alias | Purpose |
| :--- | :--- | :--- |
| `/load` | `load` | Detect hardware, tune or reuse a preset, apply configuration, and load a model |
| `/ps` | `ps` | View models currently loaded in VRAM, quantization, and expiration TTL |
| `/unload [model]` | `unload [model]` | Eject a loaded model from memory to free VRAM |
| `/engines` | `engines` | Inspect engine status/storage paths, list downloaded models, or change model storage directory |
| `/chat` | `chat` | Test a loaded model interactively or send a single scripted prompt |
| `/mcp` | `mcp` | Configure LM Studio or Ollama as an MCP server for local AI coding agents |
| `/presets` | `presets`, `--presets` | List saved tuning presets on the active computer |
| `/serve` | `serve`, `--serve` | Share this computer over the network as an authenticated LLM Tuner server |
| `/settings` | `settings`, `--settings` | Configure language, theme, login autostart, saved computers, and view local server credentials |
| `/help` | `help`, `--help`, `-h` | Display CLI help |
| `--version` | `-v` | Print installed version |
| `/exit` | `exit` | Exit the interactive menu |

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Desktop App and Local Web UI

Launch the Electron desktop dashboard (which includes native local server autostart and token reveal/copy controls):

```bash
llm-tuner-desktop
```

From a cloned source checkout:

```bash
npm run desktop
```

To open the browser dashboard directly from source (defaults to `http://127.0.0.1:7860`, override with `PORT`):

```bash
node src/web/server.js --open
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Non-Interactive and Scripted Examples

Tune and load a model in CI or scripts with JSON output:

```bash
llm-tuner /load --engine ollama --model qwen2.5-coder:14b --ctx 16384 --profile balanced --yes --json
```

Preview measurements without saving a preset or applying changes:

```bash
llm-tuner /load --engine lmstudio --model qwen/qwen2.5-coder-14b --ctx 8192 --candidates 4 --dry-run
```

Check active VRAM usage or unload a model:

```bash
llm-tuner /ps --json
llm-tuner /unload qwen2.5-coder:14b --engine ollama
```

Send a one-shot test prompt or inspect saved presets:

```bash
llm-tuner /chat --engine ollama --model qwen2.5-coder:14b --prompt "Explain KV cache quantization briefly."
llm-tuner /presets --engine ollama
```

Share a GPU machine and target it from another computer:

```bash
# On the GPU host
llm-tuner /serve --host 0.0.0.0 --port 7860

# On a client with that server saved in /settings
llm-tuner /load --server "Lab PC" --engine ollama --model qwen2.5-coder:14b --ctx 8192 --yes
```

Configure MCP bridges for local AI coding agents (agent selection remains interactive):

```bash
llm-tuner /mcp --engine lmstudio --name lmstudio-local --host http://127.0.0.1:1234/v1
```

Change the Ollama model storage directory:

```bash
llm-tuner /engines --engine ollama --path /mnt/models/ollama
```

<details>
<summary>CLI Options &amp; Environment Variables Reference</summary>

#### <img src="docs/assets/llmtuner-heading.svg" alt="" width="18" /> CLI Flags

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--engine <lmstudio\|ollama>` | Target engine (`/load`, `/ps`, `/unload`, `/engines`, `/chat`, `/mcp`, `/presets`) | Interactive prompt (`ollama` for `/engines --path`) |
| `--model <key>` | Model key (LM Studio) or model name (Ollama) | Interactive prompt |
| `--ctx <tokens>` | Context window size in tokens (e.g., `8192`, `16384`) | Interactive prompt |
| `--profile <speed\|balanced\|quality>` | Optimization profile for `/load` | `balanced` |
| `--candidates <n>` | Positive whole number of candidate configurations to benchmark | `3` |
| `--force` | Measure again even when a valid preset exists | `false` |
| `--yes` | Skip final apply confirmation | `false` |
| `--dry-run` | Benchmark and show proposed changes without applying or saving a preset | `false` |
| `--json` | Emit machine-readable JSON output (`/load`, `/ps`, `/engines`, `/chat`) | `false` |
| `--prompt <text>` | Send one message and exit (`/chat`) | Interactive chat loop |
| `--path <dir>` | Set model storage directory (`/engines`) | — |
| `--name <name>` | Custom MCP server entry name (`/mcp`) | Selected engine ID |
| `--host <addr\|url>` | Bind address for `/serve`, or engine base URL for `/mcp` | `0.0.0.0` (`/serve`) |
| `--port <number>` | Listen port for `/serve` | `7860` |
| `--token <token>` | Explicit bearer authentication token for `/serve` | Saved token or random 32-byte hex |
| `--apiKey <key>` | Engine API key for `/mcp` (LM Studio) | `sk-lm-local` |
| `--server <id-or-name>` | Select an already saved computer persistently | `local` |
| `--lang <en\|es>` | Persist interface language | `en` |
| `--theme <system\|light\|dark>` | Persist interface theme | `system` |
| `-h`, `--help` | Show CLI help | — |
| `-v`, `--version` | Print installed version | — |

#### <img src="docs/assets/llmtuner-heading.svg" alt="" width="18" /> Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `LLM_TUNER_CONFIG_DIR` | Overrides the configuration and presets directory | OS config path |
| `PORT` | Port used by `node src/web/server.js` | `7860` |
| `OLLAMA_HOST` | Custom Ollama API URL | `http://127.0.0.1:11434` |
| `OLLAMA_MODELS` | Explicit Ollama models storage path | Ollama default |
| `LM_STUDIO_HOST` | Custom LM Studio API URL | `http://127.0.0.1:1234` |

</details>

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Architecture and Storage Paths

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Repository Layout

```text
.
├── electron/             # Desktop launcher, main window, preload IPC, and icons
├── src/
│   ├── cli/              # CLI entrypoint, argument router, and slash commands
│   │   └── commands/     # load, ps, unload, engines, chat, mcp, presets, serve, settings, help
│   ├── core/             # Hardware detection, GGUF parser, estimator, tuner, presets, MCP
│   │   ├── engines/      # LM Studio and Ollama adapters + Ollama systemd service manager
│   │   └── mcp/          # Agent registry and JSON/TOML configuration adapters
│   ├── i18n/             # English and Spanish message catalogs
│   ├── platform/         # OS-specific Ollama authorization, server autostart, shared server
│   └── web/              # HTTP/SSE API server and dashboard assets (src/web/public/)
├── docs/                 # User guide, server autostart docs, brand assets, and release notes
├── scripts/              # Helper scripts for local LLM testing and Ollama configuration
└── test/                 # Automated test suite using node:test
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="22" /> Configuration and Preset Storage

LLM Tuner stores user settings (`settings.json`), shared-server settings (`server.json`), tuning presets (`presets/`), and update-check cache (`update-check.json`) in a per-user directory (overridable via `LLM_TUNER_CONFIG_DIR`):

| Operating System | Default Path |
| :--- | :--- |
| Linux | `$XDG_CONFIG_HOME/llm-tuner` or `~/.config/llm-tuner` |
| macOS | `~/Library/Application Support/llm-tuner` |
| Windows | `%APPDATA%\llm-tuner` |

> [!WARNING]
> `settings.json` and `server.json` store server authentication tokens. The built-in `/serve` listener uses plain HTTP without TLS—do not expose it directly to the public internet, and avoid pasting tokens into logs or issue reports.

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Development and Testing

LLM Tuner uses plain ES modules on Node.js 24+ (tested in [GitHub Actions CI](.github/workflows/ci.yml) on Node 24 and 26 LTS) with no build step. Tests use `node:test` and `node:assert/strict` with fake engines and hardware fixtures so the suite runs without a GPU or model server.

```bash
# Install exact lockfile dependencies
npm ci

# Run the full test suite (matches CI)
npm test

# Run a single test file
node --test test/tuner.test.js

# Launch CLI or Desktop from source
npm start
npm run desktop

# Preview files shipped in the npm package
npm pack --dry-run
```

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Troubleshooting and Platform Notes

| Symptom | Cause | Resolution |
| :--- | :--- | :--- |
| Electron sandbox error on Linux (`chrome-sandbox` permissions) | `chrome-sandbox` is not root-owned mode `4755` (common on NTFS/exFAT mounts or non-root npm installs). | `electron/launch.js` automatically sets `ELECTRON_DISABLE_SANDBOX=1` for its local-only window and registers `~/.local/share/applications/llm-tuner.desktop`. |
| Ollama environment or storage changes require elevation | Updating Ollama environment variables or model paths requires administrator authorization (`sudo` / polkit on Linux) or an Ollama service restart. | Confirm the elevation prompt in interactive mode; in `--json` or non-interactive mode, run the printed manual command (LLM Tuner never prompts for a password there). |
| LM Studio hardware or multi-GPU settings cannot be applied | LM Studio keeps its hardware configuration open while running. | Close LM Studio before applying multi-GPU or hardware settings; LLM Tuner backs up modified LM Studio config files automatically. |
| `HTTP 401` or unreachable remote server | Client targets `0.0.0.0`, firewall blocks the port, `/serve` is not running, or the bearer token mismatches. | Verify the host machine's real LAN IP, firewall rules, active `/serve` process, and saved bearer token in `/settings`. |
| MCP server entry points to local config when using a remote server | Selecting a remote LLM Tuner server prefills its hostname in `/mcp`, but agent configs are always local. | Confirm the remote host's engine port (`1234` for LM Studio, `11434` for Ollama) is reachable from your local AI coding agents. |

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> Documentation, Support, and Contributing

- **Full user guide**: [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- **Automatic server startup**: [docs/server-autostart.md](docs/server-autostart.md)
- **Latest release notes**: [docs/releases/0.6.1.md](docs/releases/0.6.1.md)
- **Bug reports & help**: Open an issue on [GitHub Issues](https://github.com/ronald32acunadev/llmtuner/issues)
- **Maintainer & contributions**: Maintained by Ronald Daniel Acuña Arias (`@ronald32acunadev`). Pull requests against `main` are welcome—use Conventional Commits (e.g., `fix(web): preserve dashboard inputs while polling`), add tests demonstrating behavior changes, and verify `npm test` passes.

<div align="right"><a href="#top">Back to top</a></div>

<div align="center"><img src="docs/assets/llmtuner-mark.svg" width="28" alt="" /></div>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="28" /> License

MIT © Ronald Daniel Acuña Arias. See [LICENSE](LICENSE) for details.

<div align="center">

<img src="docs/assets/llmtuner-mark.svg" width="44" alt="" />

</div>
