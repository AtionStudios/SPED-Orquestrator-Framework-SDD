# CLI Reference

Run commands in the project folder, or pass `--cwd=<dir>`. `sped help` prints a summary.

## Commands

| Command | Description |
| :--- | :--- |
| `sped` | Sets up the project and opens the menu. If SPED is already installed, goes straight to the menu. |
| `sped init` | Same as `sped` in a terminal. With [options](#setup-options), sets up or reconfigures the project. |
| `sped add [id or origin]` | Adds domain skills from the catalog, a GitHub repository or URL, or a local folder. |
| `sped skills [--json]` | Lists added skills with origin, license, and review level. |
| `sped remove <id>` | Removes an added skill. |
| `sped update [--force]` | Brings the project's SPED files to the version of the CLI you are running, and offers skill updates. Files you edited are kept; `--force` replaces them after a backup. |
| `sped doctor [--json]` | Checks the installation: missing files, edited files, and version. |
| `sped check [--json]` | Validates SPECs and project documents: required sections, unique IDs, unfilled templates. |
| `sped drift [--src=<dir>]` | Finds code that cites missing or superseded rules, and implemented rules that no code cites. |
| `sped uninstall` | Removes only what SPED installed, backs up files you edited, and restores a replaced `AGENTS.md` or `CLAUDE.md`. |

A failed command exits with code 1.

### Updating

`sped update` uses the files of the CLI that runs it. If you installed the command globally, update the command first:

```bash
npm install -g github:AtionStudios/SPED-Orquestrator-Framework-SDD
sped update
```

## Setup Options

| Option | Values |
| :--- | :--- |
| `--yes` | Accepts the defaults without asking. Required for the options below, except `--market` |
| `--targets` | `agents`, `claude`, `cursor`, separated by commas |
| `--specs-dir` | Folder for SPECs. Default: `Docs`, or the folder where SPECs already exist |
| `--lang-mode` | `english`, `hybrid`, `bilingual`, or `native` |
| `--lang` | Your language, such as `PT-BR` |
| `--market` | Adds `MARKET.md`. `--market=false` turns it off |
| `--agents-md` | `keep`, `append`, or `backup-replace` an existing `AGENTS.md` or `CLAUDE.md` |
| `--on-conflict` | `keep` or `backup` files that SPED did not write |
| `--migrate` | Archives files of prior frameworks, including SPED 4 |

```bash
sped init --yes --targets=agents,claude --lang-mode=hybrid --lang=PT-BR
```

### Targets

| Target | Installs in | Read by |
| :--- | :--- | :--- |
| `agents` | `.agents/`, and `AGENTS.md` if missing | Codex, Antigravity, Agent Skills tools |
| `claude` | `.claude/` | Claude Code |
| `cursor` | `.cursor/` | Cursor |

`AGENTS.md` gets a short pointer to the core rule, because Codex reads its instructions there. Pass `--agents-md=keep` to skip it.

### Languages

| Mode | Chat | SPECs and documents | Code |
| :--- | :--- | :--- | :--- |
| `english` (default) | English | English | English |
| `hybrid` | Yours | English | English |
| `bilingual` | Yours | Yours | English |
| `native` | Yours | Yours | Yours |

## Project Documents

| Document | Answers |
| :--- | :--- |
| `PROJECT.md` | What the product is and is not: vision, glossary, contexts, states, personas, KPIs, compliance, privacy, security |
| `ARCHITECTURE.md` | How it is built: stack, architecture, conventions, tests, performance, telemetry, debt, ADRs |
| `MARKET.md` (optional) | How it is presented and sold: positioning, tone, customer profile, objections, pricing, content |

Unanswered sections stay marked, so the agent asks instead of guessing, and `sped check` counts them. Documents you already have are reused and never overwritten, including the SPED 4 names `CORE.md`, `ENGINEERING.md`, and `PRODUCT.md`.

## Adding Skills

- Nothing is preselected, and no skill script runs during installation.
- Every skill description enters the context of each session, so add only what you use.
- Unity's skills are offered only in Unity projects, as their license requires.
- Without a terminal, pass `--accept-licenses`, and `--skill=<name>` when an origin has several skills.

## File Safety

- `.sped/manifest.json` records every file SPED wrote, with its hash. Commit it, so your team shares the same setup.
- A file that SPED did not write, or that you edited, is kept by default. When you choose to replace it, a copy goes to `.sped-backup/` first.

## Migrating from SPED 4

`sped init --yes --migrate`, or a yes in the setup, archives the old orchestrator, workflows, commands, and `CLAUDE.md` in `.sped-backup/` and keeps your SPEC folder.

- Personas and stacks stay where they are and are listed in a new `PROJECT.md`. If you already have one, the CLI says which to add.
- If your `CLAUDE.md` had rules of the project, move them to `PROJECT.md` or `ARCHITECTURE.md`.
