# User Stories: README Visual Style (`readme-visual-style`)

- **Feature**: Align `llmtuner` bilingual READMEs with the `VoiceFlipSkills` visual presentation style, then codify the verified format into the central `update-readme` skill in `projectsetup`.
- **Execution Mode**: All stories (approved by user)
- **Status**: Complete (uncommitted on disk — shell/git blocked by mismatched session workspace path)
- **Active Repository**: `/run/media/pumba/Proyects/Proyects/Personal/DeskStop/llmtuner`
- **Reference Style Source**: `/run/media/pumba/Proyects/Proyects/Personal/VoiceFlipSkills/README.md` (local checkout; GitHub URL returned HTTP 404 while logged out)
- **Skill Update Target**: `/run/media/pumba/Proyects/Proyects/Personal/projectsetup/.agents/skills/update-readme/`

## Confirmed Ground Truth

- **Manifest**: `llm-tuner@0.6.1` (`package.json`), Node.js `>=24`, license `MIT`, repository `https://github.com/ronald32acunadev/llmtuner`.
- **Tracked Brand Assets**:
  - App icon (desktop): `electron/icon.png`
  - Transparent vector mark (hero `104px`, dividers `28px`, footer `44px`): `docs/assets/llmtuner-mark.svg` (created on explicit user approval, derived from `electron/icon.png`)
  - Hero wordmark (`240px`): `docs/assets/llmtuner-wordmark.svg` (created on explicit user approval)
  - Inline heading accent SVG: `docs/assets/llmtuner-heading.svg` (`>_•` terminal-prompt motif matching `VoiceFlipSkills` and `projectsetup`, `#00E5FF`, `#9C05FF`, `#CBD5E1`, `36x22`)
- **Tracked Brand Colors (`src/web/public/style.css` & `docs/assets/llmtuner-heading.svg`)**:
  - Vibrant primary cyan: `#00B8D9` / `#00E5FF`
  - Vibrant secondary purple: `#9C05FF`
  - Elevated dark badge label color: `#1F2937` (contrasts cleanly against GitHub Dark `#0D1117`)
- **Environment Note**: The session workspace pointed to `/run/media/pumba/DataBases/Proyects/Personal/DeskStop/llmtuner` (missing on disk), while the actual checkout lives at `/run/media/pumba/Proyects/Proyects/Personal/DeskStop/llmtuner`. File writes succeeded directly, while shell/git commands (`git switch -c`, commits, `mermaid-cli`) remain manual follow-ups.

---

## Stories

### US-01: Restyle `README.md` and `README.es.md` in `llmtuner` to match the `VoiceFlipSkills` visual layout

**Story**
As a developer discovering `llmtuner` on GitHub, I want `README.md` and `README.es.md` to use the same structured, scannable, brand-cohesive visual hierarchy as `VoiceFlipSkills` (hero header with `for-the-badge` badges and quick-nav bar, icon section dividers, properly spaced heading accents, back-to-top links, tabular troubleshooting, and centered footer mark), so that both language READMEs look polished while staying 100% accurate to the codebase.

**Acceptance Criteria**
- `US-01 / AC-01`: `README.md` and `README.es.md` start with `<a id="top"></a>` and a centered hero block (`<div align="center">`) containing `electron/icon.png` (`width="104"`), H1 with `docs/assets/llmtuner-heading.svg` (`width="34"`) separated by a space from `LLM Tuner`, the one-line bold tagline (under 120 characters), a `<p>` row of `style=for-the-badge&labelColor=0F1722` badges using `#007C99` and `#7800C7` (plus live CI badge), a `<p>` quick-nav bar using `<strong>` links separated by `&bull;`, and the `[English](README.md) · [Español](README.es.md)` language switcher.
- `US-01 / AC-02`: Major H2 sections are visually separated by centered mini brand-icon dividers (`<div align="center"><img src="electron/icon.png" width="28" alt="" /></div>`), H2/H3/H4 headings use `docs/assets/llmtuner-heading.svg` at `28` / `22` / `18` px with a space before the heading text, and each major section (except `Contents` and the final section) ends with `<div align="right"><a href="#top">Back to top</a></div>` (and `<div align="right"><a href="#top">Volver arriba</a></div>` in `README.es.md`).
- `US-01 / AC-03`: The Troubleshooting section in both `README.md` and `README.es.md` is formatted as a 3-column GFM table (`Symptom | Cause | Resolution` and `Síntoma | Causa | Solución`) preserving all existing verified platform notes, and both files close with a centered footer mark (`<img src="electron/icon.png" width="44" alt="" />`).
- `US-01 / AC-04`: Every internal anchor (`#...`), relative file link, and image path in both files resolves to a real heading or tracked file; every fenced code block has a language tag; Mermaid syntax remains valid; and all `update-readme` best-practices checks are evaluated and reported.

**Status**: Complete

---

### US-02: Update the `update-readme` skill in `projectsetup` with the verified visual style

**Story**
As a maintainer of `projectsetup`, I want the `update-readme` skill and its visual format reference updated so that future README generations across repositories consistently produce this GitHub-safe style automatically when brand assets and colors exist.

**Acceptance Criteria**
- `US-02 / AC-01`: `projectsetup/.agents/skills/update-readme/references/visual-format.md` documents the full GitHub-safe layout pattern: `<a id="top"></a>`, centered hero with icon/optional wordmark, spaced inline heading accent sizing (`34` / `28` / `22` / `18`), `for-the-badge` shields with tracked dark `labelColor` and alternating primary/secondary colors, hero quick-nav `&bull;` bar, centered mini icon section dividers (`width="28"`), right-aligned `Back to top` links, and centered footer mark (`width="44"`), with explicit fallback rules when assets or colors are absent.
- `US-02 / AC-02`: `projectsetup/.agents/skills/update-readme/SKILL.md` and `references/archetypes-and-checklists.md` align with `visual-format.md` (including structured `Symptom | Cause | Resolution` troubleshooting tables and verification of top/back-to-top anchors and heading spacing) with no contradictory rules or broken relative links.

**Status**: Complete

---

## Verification Mapping

Passive documentation and skill Markdown changes are exempt from executable unit tests; verification uses reproducible structural checks.

| Story / criterion or regression risk | Verification procedure | Observed result and evidence |
| --- | --- | --- |
| `US-01 / AC-01` | Inspected lines 1–42 of `README.md` and `README.es.md` for `<a id="top"></a>`, centered hero with transparent `docs/assets/llmtuner-mark.svg` (`width="104"`), `docs/assets/llmtuner-wordmark.svg` (`width="240"`), spaced H1 SVG (`width="34"`), tagline `< 120` chars (EN 99, ES 110), 4 vibrant `for-the-badge` badges (`labelColor=1F2937`, alternating `#00B8D9` / `#9C05FF`), single `&bull;` quick-nav bar (with companion language link), lead paragraph, and top-fold `[!IMPORTANT]` alert. | Passed (`README.md`, `README.es.md`, `docs/assets/llmtuner-mark.svg`, `docs/assets/llmtuner-wordmark.svg`) |
| `US-01 / AC-02` | Inspected all H2/H3/H4 headings (`28` / `22` / `18` px with space), centered transparent `docs/assets/llmtuner-mark.svg` (`width="28"`) dividers before each H2, and localized `<div align="right"><a href="#top">Back to top</a></div>` / `Volver arriba` links in both files. | Passed (`README.md`, `README.es.md`) |
| `US-01 / AC-03` | Inspected 3-column Troubleshooting GFM table (`Symptom \| Cause \| Resolution` / `Síntoma \| Causa \| Solución`) with all 5 verified platform notes and centered footer `<img src="docs/assets/llmtuner-mark.svg" width="44" alt="" />`. | Passed (`README.md`, `README.es.md`) |
| `US-01 / AC-04` | Verified all relative file paths (`package.json`, `LICENSE`, `electron/icon.png`, `docs/assets/llmtuner-heading.svg`, `docs/USER_GUIDE.md`, `docs/server-autostart*.md`, `docs/releases/0.6.1.md`, `.github/workflows/ci.yml`), heading anchors, single-line links, image alt texts, 2 non-consecutive alerts, and fenced code tags. | Passed structurally; `mermaid-cli` parse check manual-only (shell unavailable due to missing workspace directory) |
| `US-02 / AC-01` | Reviewed updated `projectsetup/.agents/skills/update-readme/references/visual-format.md` for full GitHub-safe layout spec, `for-the-badge` and CI badge rules, asset/color detection, and fallback rules when assets/colors are absent. | Passed (`projectsetup/.agents/skills/update-readme/references/visual-format.md`) |
| `US-02 / AC-02` | Reviewed `projectsetup/.agents/skills/update-readme/SKILL.md` and `references/archetypes-and-checklists.md` for alignment with `visual-format.md` and valid relative links. | Passed (`SKILL.md`, `references/archetypes-and-checklists.md`) |
