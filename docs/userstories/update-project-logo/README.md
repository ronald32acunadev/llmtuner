# Update Project Logo

Feature: `update-project-logo`
Status: Complete (US-01 Verified)
Execution Mode: All stories

Replace all existing LLM Tuner logo and icon assets (`electron/icon.png`, `electron/icon.ico`, `src/web/public/icon.png`, and `src/web/public/favicon.ico`) with the new logo provided by the user.

## Context & Scope

### Confirmed Facts

- Source image: `/home/pumba/.gemini/antigravity/brain/43284ca6-f797-4734-b805-7a5789113091/.user_uploaded/media_1797387470722_232f6856.webp` (`1024x1024`, RGB WebP).
- The repository currently stores four logo/icon files in two byte-identical pairs:
  - `electron/icon.png` and `src/web/public/icon.png`: `512x512`, 8-bit RGBA PNG.
  - `electron/icon.ico` and `src/web/public/favicon.ico`: multi-size Windows ICO containing 7 PNG-encoded sizes (`16x16`, `24x24`, `32x32`, `48x48`, `64x64`, `128x128`, `256x256`).
- All consumers already reference these exact four paths:
  - Desktop app window, dock, and Linux `.desktop` entry: `electron/main.js`, `electron/launch.js`.
  - Web UI favicon and `.brand-mark`: `src/web/public/index.html` (`icon.png`, plus browser fallback `favicon.ico`).
  - Documentation headers: `README.md` and `README.es.md` (`electron/icon.png`).
  - Packaging test: `test/package.test.js` asserts `electron/icon.png` and `electron/icon.ico` are included in `npm pack --dry-run`.
- In the uploaded `1024x1024` image, the rounded-square tile spans `(165, 165)` to `(859, 859)` (~67.8% of the canvas) surrounded by near-black padding (`rgb(3, 9, 14)`), whereas the current icon fills ~93.5% of the `512x512` canvas.
- Repository note: the working tree is currently on protected branch `main` with an unrelated uncommitted change in `package-lock.json` (must be handled per Backlog Branches rules before creating `feature/update-project-logo`).

### Assumptions

- **Framing and transparency**: Crop out the outer near-black padding around the rounded-square tile, apply a smooth anti-aliased transparent exterior matching the tile's rounded corners, and center the tile cleanly inside the `512x512` RGBA canvas so the icon renders crisply in OS docks/taskbars, small favicons (`16x16`/`32x32`), and both light and dark GitHub README themes. (If keeping opaque square corners or the original padding is preferred, revise before implementation.)

### Exclusions

- No edits to application source code (`src/`, `electron/*.js`), CSS, or README markdown links.
- No additional icon formats (e.g., `.icns`, `.svg`) not currently used by the repository.

---

## US-01: Replace Project Logo Assets Across Desktop, Web UI, and READMEs

- **Statement**: As a user or developer running LLM Tuner or browsing the repository, I want all desktop, web, favicon, and README logo assets updated to the new icon, so that the project displays the updated brand consistently across every surface without breaking packaging or legibility.
- **Dependencies**: None
- **Status**: Complete
- **Acceptance criteria**:
  - `US-01 / AC-01`: Given the uploaded `1024x1024` WebP logo, when `electron/icon.png` is generated, then it is a valid `512x512` 8-bit RGBA PNG showing the new rounded-square icon cleanly framed (outer black margin removed, transparent anti-aliased exterior outside the rounded square) with no clipping of the tile border or cyan emblem.
  - `US-01 / AC-02`: Given the generated `electron/icon.png`, when `src/web/public/icon.png` is updated, then it is byte-for-byte identical to `electron/icon.png` (matching SHA-256 digest).
  - `US-01 / AC-03`: Given the generated `512x512` RGBA master icon, when `electron/icon.ico` is generated, then it is a valid Windows ICO file containing all 7 sizes (`16x16`, `24x24`, `32x32`, `48x48`, `64x64`, `128x128`, `256x256`) with RGBA transparency preserved.
  - `US-01 / AC-04`: Given the generated `electron/icon.ico`, when `src/web/public/favicon.ico` is updated, then it is byte-for-byte identical to `electron/icon.ico` (matching SHA-256 digest).
  - `US-01 / AC-05`: Given all four updated icon assets, when `npm test` and `npm pack --dry-run` execute, then the full automated test suite passes (including `test/package.test.js`) and the packed artifact includes `electron/icon.png`, `electron/icon.ico`, `src/web/public/icon.png`, and `src/web/public/favicon.ico` with no excluded files leaked.
- **Verification method**: Reproducible Python/Pillow inspection of image format, dimensions, mode, corner transparency, and ICO size table; `sha256sum` parity check across both asset pairs; visual inspection of the rendered `512x512` PNG and downscaled sizes; and `npm test` + `npm pack --dry-run`. (Asset-only story — no executable application code is changed, so existing `test/package.test.js` and deterministic structural checks apply.)
- **Observed results**: Passed (all 5 acceptance criteria and visual inspection verified; `npm test` `542/542` passing; `npm pack --dry-run` verified all 4 icon paths).

---

## QA Traceability Matrix

| Story / criterion or change-related regression risk | Test file and test name, or reproducible manual procedure | Observed result and evidence |
| --- | --- | --- |
| `US-01 / AC-01` | Inspect `electron/icon.png` via `file` and Python/Pillow (`size == (512, 512)`, `mode == 'RGBA'`, corner pixels alpha `== 0`, center emblem opaque) plus visual inspection via `read_file` | Passed (`512x512` 8-bit RGBA PNG; corner alphas `[0, 0, 0, 0]`; center `(2, 223, 248, 255)`; clean anti-aliased rounded-rect crop with zero clipping or dark fringe) |
| `US-01 / AC-02` | Run `sha256sum electron/icon.png src/web/public/icon.png` and verify identical digests | Passed (both match `b03ebe1e83d8ab97f6e9e62468c5f3e74e7a7338f99026137512820754269818`) |
| `US-01 / AC-03` | Inspect `electron/icon.ico` via `file` and Python/Pillow (`ico.sizes() == {(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)}`) | Passed (valid Windows ICO with all 7 PNG-encoded RGBA sizes: 16, 24, 32, 48, 64, 128, 256) |
| `US-01 / AC-04` | Run `sha256sum electron/icon.ico src/web/public/favicon.ico` and verify identical digests | Passed (both match `927a05f6e0d9a77cd9d18d463396433b4e43263f87bda3ba60f4faad0632b6dc`) |
| `US-01 / AC-05` | Run `npm test` (including `test/package.test.js`) and `npm pack --dry-run` | Passed (`node --test test/*.test.js`: 542 passed, 0 failed, 0 skipped; `npm pack --dry-run`: 77 files with all 4 icon paths included and zero leaked files) |
| Regression: README & Web UI icon legibility / framing | Visually inspect generated `electron/icon.png` (and small `32x32` preview) to confirm clean framing and legible cyan icon without black box artifacts | Passed (rendered proof sheet across white, light gray, dark gray, and black backgrounds at 200px, 64px, 32px, and 16px shows crisp edges and clear legibility) |
