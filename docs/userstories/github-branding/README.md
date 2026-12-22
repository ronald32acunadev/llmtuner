# GitHub Branding, Icon, and Palette Alignment

Feature: `github-branding`
Status: Approved (In Progress)
Execution Mode: All stories
Target Repository: `ronald32acunadev/llmtuner`

Update LLM Tuner's icon assets with the newly supplied minimalist icon, configure GitHub repository About metadata and Social Preview, style only the headings of `README.md` and `README.es.md` with the icon's palette, and align `llmtuner`'s CLI command invocation colors with that same palette (replacing dark/black text accents with off-white/light gray for readability).

## Context & Scope

### Confirmed Facts

- Supplied icon source: `/home/pumba/.gemini/antigravity/brain/325e3b13-ddd9-4fa8-9cb4-189c9480198c/.user_uploaded/media_1797968042271_72f31a49.jpg` (`1024x1024`, RGB JPEG, rounded squircle on pure white `#FFFFFF` outer margin).
- Sampled icon palette:
  - Electric Cyan (primary arc and upper two bars): `#00E0FA` (light-theme accessible equivalent: `#007C99`)
  - Electric Purple (lower bar accent): `#9C05FF` (light-theme accessible equivalent: `#7800C7`)
  - Silver / Off-White (calibration tick, replacing black text): `#DEE2EB` (supporting light gray: `#8B9BB0` / `#D1D5DB`)
  - Deep Slate canvas (squircle tile / Social Preview background only, never forced as text): `#0B121C` to `#233245`
- Existing icon consumers in the repository:
  - Desktop app & Linux `.desktop` entry: `electron/icon.png` (`512x512` RGBA PNG) and `electron/icon.ico` (7 RGBA sizes: `16`–`256`).
  - Web UI header & favicon: `src/web/public/icon.png` (byte-identical to `electron/icon.png`) and `src/web/public/favicon.ico` (byte-identical to `electron/icon.ico`).
  - Documentation headers: `README.md` and `README.es.md` (`<img src="electron/icon.png" ... width="120">`).
  - Packaging guard: `test/package.test.js` requires `electron/icon.png` and `electron/icon.ico` in `npm pack --dry-run` and forbids `docs/` files from leaking into the npm tarball.
- Current GitHub About metadata for `ronald32acunadev/llmtuner`:
  - `description`: empty (`""`)
  - `repositoryTopics`: none (`null`)
  - `homepageUrl`: empty (`""`)
  - `openGraphImageUrl`: default GitHub auto-generated card (no custom Social Preview).
  - `gh` CLI is authenticated as `ronald32acunadev` with `repo` scope.
- `llmtuner` does not define AI agent skills; it exposes CLI slash commands (`/load`, `/ps`, `/unload`, `/engines`, `/chat`, `/mcp`, `/presets`, `/serve`, `/settings`, `/help`, `/exit`) via `src/cli/router.js`, `src/cli/commands/help.js`, and `src/cli/colors.js`.
- Current branch: `feature/node26-and-core-performance` (clean working tree, non-protected). Upon approval, work will branch to `feature/github-branding` and commit this backlog first per Backlog Branches rules.

### Assumptions & Scope Clarifications

- **CLI command colors (`US-04`)**: Because `llmtuner` has CLI slash commands instead of agent skills, `US-04` maps "where skills are called" to `llmtuner`'s CLI slash-command invocation surfaces (interactive menu and `/help` + `src/cli/colors.js`). If you prefer to skip `US-04` and restrict color updates strictly to README headings, request a revision before approval.
- **GitHub Social Preview upload**: GitHub's REST/GraphQL APIs do not provide a public endpoint to upload repository Social Preview images. `US-01` generates and validates `docs/assets/social-preview.jpg` (`1280x640`, `< 1 MB`) and will upload it via browser settings if an authenticated GitHub browser session is available; otherwise the upload step will be reported clearly with the exact ready-to-upload file path.

### Exclusions

- No changes to `ronald32acunadev/projectsetup` or the global `pumba-*` skills (already branded separately).
- No edits to GitHub account avatar, repository name, homepage URL (preserved as-is), or pull request merge/push of unrelated branches.
- No changes to non-heading prose, tables, code examples, badges, or Mermaid diagrams in `README.md` and `README.es.md`.
- No edits to `src/web/public/style.css` (already aligned with the cyan/purple/off-white palette).

---

## Stories

### US-01 — Replace project icon assets and create GitHub Social Preview

- **Status**: Pending
- **Statement**: As a user or GitHub visitor, I want the new minimalist icon applied across Desktop, Web UI, READMEs, and the GitHub Social Preview so that `llmtuner` presents a consistent, sharp brand everywhere it appears.
- **Dependencies**: Supplied `1024x1024` icon (`media_1797968042271_72f31a49.jpg`); authenticated GitHub browser session for the Social Preview upload step.
- **Acceptance Criteria**:
  - `US-01 / AC-01`: Given the supplied `1024x1024` JPEG, when `electron/icon.png` is generated, then it is a valid `512x512` 8-bit RGBA PNG with the outer white margin cleanly removed, anti-aliased transparent corners outside the rounded squircle, and zero clipping of the rim or cyan/purple emblem.
  - `US-01 / AC-02`: Given the generated `electron/icon.png`, when `src/web/public/icon.png` is updated, then both files have identical SHA-256 digests.
  - `US-01 / AC-03`: Given the `512x512` RGBA master icon, when `electron/icon.ico` and `src/web/public/favicon.ico` are generated, then both are byte-identical valid Windows ICO files containing all 7 RGBA sizes (`16`, `24`, `32`, `48`, `64`, `128`, `256`).
  - `US-01 / AC-04`: When `docs/assets/social-preview.jpg` is generated, then it is a `1280x640` JPEG under 1 MB showing the full squircle icon centered without cropping on a matching `#0B121C` dark slate background, and `npm test` + `npm pack --dry-run` pass with zero `docs/` leakage.
  - `US-01 / AC-05`: When uploading `docs/assets/social-preview.jpg` to GitHub repository settings (`ronald32acunadev/llmtuner`), either the saved Social Preview is verified on reload or any GitHub auth/upload restriction is explicitly reported without marking this criterion passed.
- **Verification Method**: Reproducible Python/Pillow inspection of PNG/ICO/JPEG dimensions, transparency, sizes, and file byte size; `sha256sum` parity checks; visual inspection via `read_file`; `npm test` and `npm pack --dry-run`; GitHub Social Preview reload check (or explicit blocked/manual note). Asset-only story (no executable code changes).

### US-02 — Update GitHub repository description and topics

- **Status**: Pending
- **Statement**: As a GitHub visitor discovering `llmtuner`, I want accurate repository About metadata (description and topics) so that I immediately understand its purpose and find it by relevant keywords.
- **Dependencies**: Authenticated `gh` CLI with write access to `ronald32acunadev/llmtuner`. Independent of `US-01`.
- **Acceptance Criteria**:
  - `US-02 / AC-01`: When `gh repo edit ronald32acunadev/llmtuner` applies the English description (`Hardware-aware local LLM tuner & benchmarker for LM Studio and Ollama — optimizes GPU layers, KV cache, presets, remote GPUs, and MCP.`), then `gh repo view` returns that exact description.
  - `US-02 / AC-02`: When the 12 project topics (`llm`, `local-llm`, `lm-studio`, `ollama`, `gguf`, `llama-cpp`, `benchmark`, `gpu`, `vram`, `cli`, `electron`, `mcp`) are applied, then `gh repo view` returns all 12 topics and `homepageUrl` remains unchanged.
- **Verification Method**: Compare `gh repo view ronald32acunadev/llmtuner --json description,homepageUrl,repositoryTopics` output before and after. Metadata-only story (no executable code changes).

### US-03 — Highlight README titles only with the icon palette (`README.md` and `README.es.md`)

- **Status**: Pending
- **Statement**: As a reader of `README.md` or `README.es.md` on GitHub, I want only the document title and section headings accented with the new icon's cyan, purple, and silver-white palette so that the documentation feels cohesive without sacrificing readability in light or dark mode.
- **Dependencies**: `US-01` (new icon in place). Independent of `US-02` and `US-04`.
- **Acceptance Criteria**:
  - `US-03 / AC-01`: A tracked GitHub-safe SVG accent (`docs/assets/llmtuner-heading.svg`) uses only the verified icon palette (cyan `#00E0FA`, purple `#9C05FF`, silver-white `#DEE2EB`) with no black fills/strokes and clean legibility on both light and dark GitHub backgrounds.
  - `US-03 / AC-02`: Only heading lines (`#`, `##`, `###`) in `README.md` and `README.es.md` include the inline heading accent (`<img src="docs/assets/llmtuner-heading.svg" alt="" width="...">`), preserving all heading levels, Contents anchor targets, and centered header layout.
  - `US-03 / AC-03`: Every non-heading line in `README.md` and `README.es.md` (prose, tables, command examples, badges, Mermaid diagrams, alerts) remains byte-identical to baseline; `npm test` and `npm pack --dry-run` still pass with no `docs/` files packed.
- **Verification Method**: Structural diff check verifying only heading lines changed and removing the inline `<img>` restores original bytes; link/anchor verification across both READMEs; visual check of `docs/assets/llmtuner-heading.svg` on light and dark backgrounds; `npm test`. Docs/asset-only story (no executable code changes).

### US-04 — Align CLI command invocation colors with the icon palette (`src/cli/`)

- **Status**: Pending
- **Statement**: As a CLI user running `llm-tuner`, I want slash command names and command headers styled with the new icon's cyan, purple, and off-white/light-gray palette (instead of black) so that the interactive menu and `/help` feel visually cohesive with the icon in both dark and light themes.
- **Dependencies**: None. Independent of `US-01`–`US-03`. Under `/pumba-hosted-only`, tests are written by the planner and `src/cli/` implementation edits are delegated to the lightest available hosted model at high reasoning effort.
- **Acceptance Criteria**:
  - `US-04 / AC-01`: `getColors(theme)` in `src/cli/colors.js` exposes the icon-aligned palette: primary cyan (`#00E0FA` dark / `#007C99` light), secondary purple (`#9C05FF` dark / `#7800C7` light), and crisp off-white/light gray emphasis (`text`/`white`: `#DEE2EB` dark / `#475569` light, `dim`: `#8B9BB0` dark / `#64748B` light), without forcing black text.
  - `US-04 / AC-02`: Interactive menu choices in `src/cli/router.js` and slash-command lines in `src/cli/commands/help.js` highlight `/command` tokens and headings using `getColors(theme)` when color output is enabled, while preserving exact command names, descriptions, and navigation behavior.
  - `US-04 / AC-03`: Non-color / structured paths (`--json`, `--version`, `NO_COLOR=1`) emit zero unexpected ANSI escape codes, and existing CLI tests plus new unit tests for `US-04` pass under `npm test`.
- **Verification Method**: Committed unit tests in `test/cli-colors.test.js` (RED observed before implementation, GREEN after) verifying `getColors('dark')`, `getColors('light')`, `/help` command styling, `NO_COLOR` handling, and full `npm test` regression suite.

---

## QA Traceability Matrix

| Story / criterion or change-related regression risk | Test file and test name, or reproducible manual procedure | Observed result and evidence |
| --- | --- | --- |
| `US-01 / AC-01` | Python/Pillow inspection of `electron/icon.png` (`512x512`, `RGBA`, corner alphas `0`) + visual inspection via `read_file` | Pending |
| `US-01 / AC-02` | `sha256sum electron/icon.png src/web/public/icon.png` | Pending |
| `US-01 / AC-03` | Python/Pillow ICO size check (`{16,24,32,48,64,128,256}`) + `sha256sum electron/icon.ico src/web/public/favicon.ico` | Pending |
| `US-01 / AC-04` | Python/Pillow inspection of `docs/assets/social-preview.jpg` (`1280x640`, `< 1 MB`) + `npm test` + `npm pack --dry-run` | Pending |
| `US-01 / AC-05` | Upload to GitHub Settings → Social preview and reload check (or explicit block report) | Pending |
| `US-02 / AC-01–02` | `gh repo view ronald32acunadev/llmtuner --json description,homepageUrl,repositoryTopics` before/after | Pending |
| `US-03 / AC-01` | Inspect `docs/assets/llmtuner-heading.svg` hex values + rendered light/dark visual check | Pending |
| `US-03 / AC-02–03` | Automated structural script comparing headings, anchors, and non-heading byte equality in `README.md` & `README.es.md` + `npm test` | Pending |
| `US-04 / AC-01–03` | `node --test test/cli-colors.test.js` (RED then GREEN) + `npm test` | Pending |
| Regression: npm package leakage & existing CLI/web tests | `npm test` (including `test/package.test.js` and `test/cli-*.test.js`) | Pending |
