# GitHub Branding, Icon, and Palette Alignment

Feature: `github-branding`
Status: In Progress (`US-02`, `US-03`, `US-04` Complete; `US-01` AC-01–AC-04 Complete, AC-05 Blocked on GitHub web login)
Execution Mode: All stories
Target Repository: `ronald32acunadev/llmtuner`
Branch: `feature/github-branding` (stacked on `feature/node26-and-core-performance`)

Update LLM Tuner's icon assets with the newly supplied minimalist icon, configure GitHub repository About metadata and Social Preview, style only the headings of `README.md` and `README.es.md` with the icon's palette, and align `llmtuner`'s CLI command invocation colors with that same palette (replacing dark/black text accents with off-white/light gray for readability).

## Context & Scope

### Confirmed Facts

- Supplied icon source: `/home/pumba/.gemini/antigravity/brain/325e3b13-ddd9-4fa8-9cb4-189c9480198c/.user_uploaded/media_1797968042271_72f31a49.jpg` (`1024x1024`, RGB JPEG, rounded squircle on pure white `#FFFFFF` outer margin).
- Sampled icon palette:
  - Electric Cyan (primary arc and upper two bars): `#00E0FA` (light-theme accessible equivalent: `#007C99`)
  - Electric Purple (lower bar accent): `#9C05FF` (light-theme accessible equivalent: `#7800C7`)
  - Silver / Off-White (calibration tick, replacing black text): `#DEE2EB` (light-theme slate gray: `#475569`; muted gray: `#8B9BB0` dark / `#64748B` light)
  - Deep Slate canvas (squircle tile / Social Preview background only, never forced as text): `#0B121C` to `#233245`
- Implementer delegation (`/pumba-hosted-only`):
  - Planner/reviewer and test author (`test/cli-colors.test.js`): selected session model.
  - Source implementer (`src/cli/colors.js`, `src/cli/commands/help.js`, `src/cli/router.js`): delegated to `hosted-cli-implementer` with `Model: "flash_lite"` (lightest hosted model alias offered by `invoke_subagent`; explicit reasoning-effort setting cannot be set or verified on the `flash_lite` alias). One review correction pass was sent and verified before acceptance.

### Exclusions

- No changes to `ronald32acunadev/projectsetup` or the global `pumba-*` skills (already branded separately).
- No edits to GitHub account avatar, repository name, or `homepageUrl`.
- No changes to non-heading prose, tables, code examples, badges, or Mermaid diagrams in `README.md` and `README.es.md`.
- No edits to `src/web/public/style.css` (already aligned with the cyan/purple/off-white palette).

---

## Stories

### US-01 — Replace project icon assets and create GitHub Social Preview

- **Status**: Blocked on `AC-05` (`AC-01`–`AC-04` Complete; commit `b91220c`)
- **Statement**: As a user or GitHub visitor, I want the new minimalist icon applied across Desktop, Web UI, READMEs, and the GitHub Social Preview so that `llmtuner` presents a consistent, sharp brand everywhere it appears.
- **Dependencies**: Supplied `1024x1024` icon; authenticated GitHub browser session for the Social Preview upload step.
- **Acceptance Criteria**:
  - `US-01 / AC-01`: `electron/icon.png` is a valid `512x512` 8-bit RGBA PNG with outer white margin removed, anti-aliased transparent corners outside the rounded squircle, and zero clipping.
  - `US-01 / AC-02`: `src/web/public/icon.png` has an identical SHA-256 digest to `electron/icon.png`.
  - `US-01 / AC-03`: `electron/icon.ico` and `src/web/public/favicon.ico` are byte-identical valid Windows ICO files containing all 7 RGBA sizes (`16`, `24`, `32`, `48`, `64`, `128`, `256`).
  - `US-01 / AC-04`: `docs/assets/social-preview.jpg` is a `1280x640` JPEG under 1 MB showing the full squircle icon centered without cropping on `#0B121C`, and `npm test` + `npm pack --dry-run` pass with zero `docs/` leakage.
  - `US-01 / AC-05`: Upload `docs/assets/social-preview.jpg` to GitHub repository settings (`ronald32acunadev/llmtuner`) and verify on reload, or explicitly report any GitHub auth/upload restriction.

### US-02 — Update GitHub repository description and topics

- **Status**: Complete
- **Statement**: As a GitHub visitor discovering `llmtuner`, I want accurate repository About metadata (description and topics) so that I immediately understand its purpose and find it by relevant keywords.
- **Dependencies**: Authenticated `gh` CLI with write access to `ronald32acunadev/llmtuner`.
- **Acceptance Criteria**:
  - `US-02 / AC-01`: GitHub description updated to `Hardware-aware local LLM tuner & benchmarker for LM Studio and Ollama — optimizes GPU layers, KV cache, presets, remote GPUs, and MCP.` and verified via `gh repo view`.
  - `US-02 / AC-02`: All 12 topics (`llm`, `local-llm`, `lm-studio`, `ollama`, `gguf`, `llama-cpp`, `benchmark`, `gpu`, `vram`, `cli`, `electron`, `mcp`) applied and verified while preserving `homepageUrl`.

### US-03 — Highlight README titles only with the icon palette (`README.md` and `README.es.md`)

- **Status**: Complete (commit `0dbbcf8`)
- **Statement**: As a reader of `README.md` or `README.es.md` on GitHub, I want only the document title and section headings accented with the new icon's cyan, purple, and silver-white palette so that the documentation feels cohesive without sacrificing readability in light or dark mode.
- **Dependencies**: `US-01` icon palette.
- **Acceptance Criteria**:
  - `US-03 / AC-01`: `docs/assets/llmtuner-heading.svg` uses only `#00E0FA`, `#9C05FF`, and `#DEE2EB` with no black fills/strokes.
  - `US-03 / AC-02`: Only heading lines (`#`, `##`, `###`) in `README.md` and `README.es.md` include `<img src="docs/assets/llmtuner-heading.svg" alt="" width="...">`, preserving heading levels, Contents anchors, and centered header layout.
  - `US-03 / AC-03`: Every non-heading line in both READMEs remains byte-identical to baseline; `npm test` and `npm pack --dry-run` pass with no `docs/` files packed.

### US-04 — Align CLI command invocation colors with the icon palette (`src/cli/`)

- **Status**: Complete (commit `cfe1e83`)
- **Statement**: As a CLI user running `llm-tuner`, I want slash command names and command headers styled with the new icon's cyan, purple, and off-white/light-gray palette (instead of black) so that the interactive menu and `/help` feel visually cohesive with the icon in both dark and light themes.
- **Dependencies**: None. Implemented via `hosted-cli-implementer` (`flash_lite`) with planner-authored tests in `test/cli-colors.test.js`.
- **Acceptance Criteria**:
  - `US-04 / AC-01`: `getColors(theme, options)` in `src/cli/colors.js` exposes icon-aligned dark/light RGB colors (`cyan`, `purple`, `text`, `white`, `dim`) without pure black text.
  - `US-04 / AC-02`: `formatMenuChoices` in `src/cli/router.js` and `helpCommand` in `src/cli/commands/help.js` highlight slash commands and headers using `getColors(theme)` while preserving exact command text and descriptions.
  - `US-04 / AC-03`: `noColor: true` and `NO_COLOR=1` emit zero ANSI escapes across `getColors`, `helpCommand`, `--help`, and `--version`, and full `npm test` passes.

---

## QA Traceability Matrix

| Story / criterion or change-related regression risk | Test file and test name, or reproducible manual procedure | Observed result and evidence |
| --- | --- | --- |
| `US-01 / AC-01` | Python/Pillow inspection of `electron/icon.png` + visual inspection via `read_file` | Passed: `(512, 512)` RGBA PNG, corner alphas `[0, 0, 0, 0]`, center `(3, 222, 247, 255)`, crisp rounded squircle with zero white fringe or clipping |
| `US-01 / AC-02` | `sha256sum electron/icon.png src/web/public/icon.png` | Passed: both match `426d849699b1475fe26a19442e59204477275611498e4e4afa08f2bacb08c7d6` |
| `US-01 / AC-03` | Python/Pillow ICO sizes + `sha256sum electron/icon.ico src/web/public/favicon.ico` | Passed: sizes `[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)]`; both match `21a4460650dd292420b8296d3235fa46d8e6d5bf652fa451fe69cc0a98b05efa` |
| `US-01 / AC-04` | Python/Pillow inspection of `docs/assets/social-preview.jpg` + `read_file` + `node --test test/package.test.js` + `npm pack --dry-run` | Passed: `(1280, 640)` RGB JPEG, `32,847` bytes (< 1 MB), centered full icon on `#0B121C`; `test/package.test.js` 4/4 passed; 77 packed files with zero `docs/` leakage |
| `US-01 / AC-05` | Navigate to `https://github.com/ronald32acunadev/llmtuner/settings` via browser subagent to upload `social-preview.jpg` | Blocked: browser session is not signed into GitHub (Settings returned 404). Ready-to-upload file is committed at `docs/assets/social-preview.jpg`; requires signing into GitHub in the browser or uploading manually under Settings → Social preview |
| `US-02 / AC-01–02` | `gh repo view ronald32acunadev/llmtuner --json description,homepageUrl,repositoryTopics` | Passed: description matches verbatim, all 12 topics saved (`benchmark`, `cli`, `electron`, `gguf`, `gpu`, `llama-cpp`, `llm`, `lm-studio`, `local-llm`, `mcp`, `ollama`, `vram`), `homepageUrl` preserved (`""`) |
| `US-03 / AC-01` | Inspect `docs/assets/llmtuner-heading.svg` hex colors | Passed: exact palette `['#00E0FA', '#9C05FF', '#DEE2EB']`, zero `#000000` |
| `US-03 / AC-02–03` | Automated Python structural check on `README.md` & `README.es.md` + `node --test test/package.test.js` | Passed: 23 headings accented in each file, 9/9 Contents anchors valid in each file, removing inline `<img>` restores exact baseline bytes, `test/package.test.js` 4/4 passed |
| `US-04 / AC-01–03` | `node --test test/cli-colors.test.js` (RED observed before edit, GREEN after) | Passed: 5/5 tests pass (`dark` icon RGBs, `light` contrast RGBs, `noColor`/`NO_COLOR`, `formatMenuChoices`, `helpCommand` + CLI `--help`/`--version` under `NO_COLOR=1`) |
| Regression: full suite & packaging | `npm test` and `npm pack --dry-run` | Passed: 568/568 tests pass (0 failed, 0 skipped); `npm pack --dry-run` succeeds (77 files, zero `docs/` leakage) |
