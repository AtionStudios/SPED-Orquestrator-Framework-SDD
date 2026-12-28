# Changelog

All notable changes to `@ationstudios/sped` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) with SemVer-compatible CalVer (`AA.WW.V` — 2-digit year, ISO week without leading zero, weekly release number).

## [Unreleased]

### Added
- Task routing in the core rule, and skills `sped-emergency` and `sped-test`. Refactoring and performance are part of `sped-cycle`; reverse engineering is part of `sped-spec`.
- `sped drift`, `--on-conflict`, SPED 4 migration, and detection of an existing SPEC folder.
- Project foundation docs: mandatory `PROJECT.md` and `ARCHITECTURE.md`, optional `MARKET.md` (`--market`), with tracking of unanswered sections.
- SPEC template: Current State, use cases, success metrics, UI/UX, state machine, rule-to-test mapping, UAT, and superseded-rule convention.
- Behavior evals (`evals/`), including routing cases that check which skill the agent loads.
- `sped` with no arguments sets up the project and then opens a menu, or goes straight to the menu when SPED is installed. `sped init` without options does the same, so it never repeats the setup by accident.
- Interactive screens start on a clean console, and results wait for Enter before the menu returns.
- `sped add`, `sped skills`, and `sped remove`: 61 official vendor skills pinned by commit and hash, plus any GitHub or local skill. Licenses are shown and must be accepted.
- SPED Originals: 12 optional domain skills, including a skill and rule creator and a guide to SPED.
- New README with the SPED logo, a CLI reference, a contributing guide, and internals docs in `docs/`.

### Changed
- One approval per change: the SPEC is written together with the chat plan, and the user's OK starts the implementation with no second confirmation.
- Follow-up requests go into the SPEC that already covers the feature. Bugs in code without a SPEC get a light one.
- File size is a guide, not a limit: about 600 lines, up to 800 is fine.
- Core rule now holds every always-on guardrail from SPED 4: senior engineer role, typed signatures, module boundaries, security, and test and bug integrity.
- `AGENTS.md` / `CLAUDE.md` block repeats the most critical guardrails.
- New `bilingual` language mode.
- The `agents` target creates `AGENTS.md` when missing, so Codex can find the core rule.
- Invalid commands, options, and values now fail with exit code 1.
- `sped check` rejects unfilled templates and duplicate `[NR-xx]` or SPEC IDs.

### Fixed
- Repeated `init --agents-md=backup-replace` overwrote the backup of the original file.
- `init` replaced existing files without a backup; `uninstall` deleted user edits and did not restore originals.
- Re-running `init` with fewer targets left orphaned files; `update` did not restore a missing template.
- `npm test` failed on Windows with Node 20.
- Portable archives shipped without the CLI needed to render the core rule.

## [26.52.1] - 2026-12-27

### Added
- Layer 1 Core Rule (`core/rules/sped-core.md`) with HITL lifecycle, Trivial/Standard/Critical ceremony scale, engineering laws, and configurable Language Policy (`english`, `hybrid`, `native`).
- Layer 2 Base Cycle Skills (`sped-cycle`, `sped-spec`, `sped-debug`, `sped-review`) compliant with the open Agent Skills specification.
- Lean append-only living SPEC template (`templates/SPEC.md`).
- Zero-dependency `sped` CLI (`init`, `update`, `doctor`, `check`, `uninstall`) supporting Universal (`.agents/`), Claude Code (`.claude/`), and Cursor (`.cursor/`), greenfield/brownfield detection, and safe migration backups.
- GitHub Actions CI (`ci.yml`) and tag-driven Release workflow (`release.yml`) with portable archives, SHA-256 checksums, and opt-in npm provenance publishing.
