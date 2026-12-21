# Repository Guidelines

LLM Tuner benchmarks local model configurations for Ollama and LM Studio. Use Node.js 24 or newer (CI tests Node 24 and 26 LTS), and run commands from the repository root.

## Build, Test, and Run

- `npm ci` installs the dependencies pinned in `package-lock.json`.
- `npm start` launches the CLI; `npm run desktop` launches the Electron dashboard.
- `npm test` runs the full suite, matching the test command used in CI.
- `npm pack --dry-run` previews the files that would ship in the npm package without publishing. There is no separate build script.

## Project Structure

- `src/core/` owns hardware detection, tuning, benchmarking, and presets. Engine adapters live in `src/core/engines/`.
- `src/cli/commands/` contains CLI commands. `src/web/server.js` serves the API and dashboard; browser code and assets live in `src/web/public/`.
- `electron/` contains desktop integration and icons; `src/platform/` handles platform-specific operations. Update both catalogs in `src/i18n/` when adding translated messages.
- `test/` contains automated tests, `docs/` contains user and release documentation, and `scripts/` contains helper scripts.

## Coding Style and Tests

Match the surrounding JavaScript: two-space indentation, single quotes, semicolons, and camelCase for functions and variables. Use ES modules with explicit `.js` extensions for relative imports. Name new modules with lowercase, hyphen-separated filenames when needed. The package defines no lint or format script.

Name test files `<area>.test.js` and use `node:test` with `node:assert/strict`. Run one area with `node --test test/tuner.test.js`. Prefer fake engines and hardware fixtures so regression tests do not depend on a GPU or a running model server. CI does not enforce a numeric coverage threshold; add a test that demonstrates any behavior you change.

## Commits and Pull Requests

Use Conventional Commits, with a scope when helpful (for example, `fix(web): preserve dashboard inputs while polling`). Open pull requests against `main` for normal changes. Explain the behavior change and how you verified it, link the relevant issue if there is one, and include screenshots for visible dashboard changes.
