# Architecture

SPED is a set of Markdown instructions for agents, plus a small CLI that installs and checks them. The CLI is plain ESM JavaScript: no build step and no dependencies.

## Three Layers

| Layer | Source | In the user's project | Cost |
| :--- | :--- | :--- | :--- |
| 1. Core rule | `core/rules/sped-core.md` | Rules folder of each target | Every session, so it has a strict size budget |
| 2. Base skills | `skills/` (6) | Skills folder of each target, always installed | Description always, body on demand |
| 3. Domain skills | `originals/`, `catalog/`, or any origin | Skills folder, only if the user adds them | Same as layer 2 |

The core rule holds what must be true in **every** task and routes to one base skill. A skill holds the **steps**. If a sentence matters only during one kind of task, it belongs in the skill.

## Repository Map

```text
bin/sped.mjs     Commands, options, and setup questions
src/             CLI modules (below)
core/rules/      The core rule, with placeholders filled at install time
skills/          Base skills
originals/       SPED Originals, shipped in the package
catalog/         sources.json (edited by hand) and catalog.json (generated)
templates/       SPEC, PROJECT, ARCHITECTURE, and MARKET templates
evals/           Tests of agent behavior, run with a real agent
tests/           Tests of the CLI
scripts/         Maintainer tools, not published
```

| Module | Responsibility |
| :--- | :--- |
| `config` | Constants, size budgets, targets, language policy |
| `detect` | What the project already has: tools, SPEC folder, prior frameworks |
| `installer` | `init`, `update`, `doctor`, `uninstall` |
| `managed-files` | Manifest, hashes, backups, and conflict detection |
| `instructions` | The SPED block in `AGENTS.md` and `CLAUDE.md` |
| `foundation` | `PROJECT.md`, `ARCHITECTURE.md`, `MARKET.md` |
| `catalog` | Skills on offer, stack detection, suggestions |
| `skill-source` | Reads skills from GitHub or a folder, with safety limits |
| `skills` | Installs, updates, and removes domain skills |
| `skill-commands`, `menu`, `tui` | Interactive screens |
| `validator`, `drift` | `check` and `drift` |

## Rules the Code Must Keep

1. **Never lose user content.** Every write goes through `managed-files` or `skills`, which compare hashes and back up before replacing.
2. **Never run or trust downloaded content.** No script runs during installation. Paths, links, sizes, and hashes are checked in `skill-source` before anything is written.
3. **Zero dependencies**, on Windows and Linux, with Node.js 20 and later.
4. **Every question has a non-interactive answer.** Without a terminal, the CLI never waits for input and never prints screen-clearing codes.
5. **Failures are visible**: a clear message and exit code 1.

## Code Conventions

- Each file starts with a two-line comment that says what it does.
- Exported functions carry `@summary`, `@pure`, `@side-effect`, and `@sensitive`.
- Files aim for about 600 lines; up to 800 is fine. Do not squeeze code to fit.
- `// Ref: SPEC-004 [BR-14]` links code to the rule it implements. Keep these comments when you move code. The SPECs are not in this repository yet: if you need the text of a rule, ask in an issue.
