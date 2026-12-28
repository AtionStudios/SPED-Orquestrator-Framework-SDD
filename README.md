<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.png">
  <img src="./assets/logo-light.png" alt="SPED" width="420">
</picture>

### Your AI agent plans, you approve, it builds.

A lean Spec-Driven Development framework for AI coding agents.<br>
One plan, one OK, one living SPEC. **Do more with fewer tokens.**

[![CI](https://github.com/AtionStudios/SPED-Orquestrator-Framework-SDD/actions/workflows/ci.yml/badge.svg)](https://github.com/AtionStudios/SPED-Orquestrator-Framework-SDD/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-20%2B-2450d3)](https://nodejs.org)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-2450d3)](./package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff8a70)](./LICENSE)

[Quick Start](#quick-start) · [How It Works](#how-it-works) · [Skills](#domain-skills) · [CLI Reference](./docs/cli.md) · [Contributing](./CONTRIBUTING.md)

</div>

---

## Quick Start

You need [Node.js 20+](https://nodejs.org).

**1. Install the `sped` command**, once per computer:

```bash
npm install -g github:AtionStudios/SPED-Orquestrator-Framework-SDD
```

**2. Run it in each project** where you want SPED:

```bash
cd my-project
sped
```

It asks a few questions, sets up that project, and opens the menu. Only the command is global: rules, skills, and SPECs stay inside each project.

> **Just trying it?** Skip step 1 and run `npx github:AtionStudios/SPED-Orquestrator-Framework-SDD` in the project. The result is the same, without installing the command.

**3. Talk to your agent** as usual:

> *"Fill in the project foundation docs with me."*
>
> *"Add a discount field to checkout."*

<div align="center">
<img src="./assets/menu.svg" alt="The sped menu: add skills, installed skills, update, check project, reconfigure, uninstall" width="680">
<br><br>
</div>

**Works with** Claude Code, Cursor, Codex, Antigravity, and other tools that read `AGENTS.md` or [Agent Skills](https://agentskills.io).

<details>
<summary><b>Other ways to install</b></summary>

**Only the skills, without the CLI or the core rule**
```bash
npx skills add AtionStudios/SPED-Orquestrator-Framework-SDD
```

**Offline**: download the `.zip` or `.tar.gz` from [Releases](https://github.com/AtionStudios/SPED-Orquestrator-Framework-SDD/releases), check it against `SHA256SUMS.txt`, extract it, and run this in your project:
```bash
node <extracted-folder>/bin/sped.mjs
```

</details>

---

## Why SPED?

| Without it | With SPED |
| :--- | :--- |
| The agent guesses a business rule and codes it | It stops and asks |
| You find out what changed after it changed | You approve a brief plan first, **once** |
| `plan.md`, `research.md`, `walkthrough.md` pile up | One living SPEC per feature, with the *why* behind each decision |
| Every session starts from zero | The SPEC says what is done and what comes next |
| Rules and skills fill the context | A short core rule; everything else loads only when needed |

## How It Works

```mermaid
flowchart LR
    A([Your request]) --> B[Discover<br>what exists]
    B --> C[Options<br>with trade-offs]
    C --> D[SPEC +<br>brief plan]
    D --> E{Your OK}
    E -->|approved| F[Tests<br>and code]
    F --> G([Verified<br>handover])
    E -->|adjust| D
```

Small edits skip the ceremony. For everything else, the core rule picks one skill:

| You ask for | Skill | Before it changes anything |
| :--- | :--- | :--- |
| Production is down | `sped-emergency` | Quick OK on one exact action, rollback first |
| A bug fix | `sped-debug` | Evidence and root cause; approval if non-trivial |
| A feature, refactor, or performance work | `sped-cycle` | One approval on the SPEC and its plan |
| Only tests | `sped-test` | Production code stays untouched |
| Only documents, or the rules hidden in old code | `sped-spec` | Read-only until you approve writing |
| A review | `sped-review` | Read-only |
| An answer | none | It answers and edits nothing |

### What Lands in Your Project

| | What it is | When the agent reads it |
| :--- | :--- | :--- |
| **Core rule** | Approval gates, engineering laws, security limits | Always |
| **Skills** | Step-by-step procedures | When the task calls for them |
| **`PROJECT.md`, `ARCHITECTURE.md`** | What you are building, and how. `MARKET.md` is optional, for commercial products | Only the sections a task needs |
| **SPECs** | Rules, contracts, decisions, and history of each feature | When working on that feature |

**Your files are safe.** SPED keeps any file it did not write or that you edited, unless you choose to replace it, and backs it up first. `sped uninstall` removes only what SPED installed.

---

## Domain Skills

Teach your agent your stack. Pick from the menu, or name what you want:

```bash
sped add sped-unity unity-cli
sped add https://github.com/owner/repo/tree/main/skills/some-skill
sped add ./my-skill
```

| Source | What you get |
| :--- | :--- |
| **SPED Originals** | 12 skills written by us: Unity, shaders, C#, Python, Postgres, infrastructure, web, security, product, a skill creator, and a guide to SPED |
| **Official catalog** | 61 skills published by their vendors: Unity, Anthropic, Microsoft, Google, Supabase, HashiCorp, Stripe. Pinned to a commit and checked by hash |
| **Your own** | Any GitHub repository or local folder. Pinned, but **not reviewed by SPED** |

You see the license, the scripts, and the context cost before installing. Licenses belong to each vendor, so read them first. Catalog skills we have not read in full yet are marked as such.

---

## Everyday Commands

| Command | What it does |
| :--- | :--- |
| `sped` | Sets up the project, or opens the menu if SPED is already there |
| `sped add` | Adds domain skills |
| `sped update` | Updates SPED in the project and keeps the files you edited. [Update the command first](./docs/cli.md#updating) |
| `sped check` | Validates SPECs and project documents, without using tokens |
| `sped drift` | Finds code that cites rules that no longer exist |

All commands and options, languages, CI use, and migration from SPED 4 are in the [CLI reference](./docs/cli.md).

## Contributing

Bug reports, skills, and fixes are welcome. Start with [CONTRIBUTING.md](./CONTRIBUTING.md); the [docs folder](./docs/README.md) explains how SPED works inside. To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © AtionStudios. Vendor skills keep their own licenses.
