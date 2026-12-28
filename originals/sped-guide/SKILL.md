---
name: sped-guide
description: Explains SPED itself. Use when the user asks what SPED is, how it works, which command or phrase to use, why the agent stopped to ask, or how to configure, update, or troubleshoot it.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Guide

Answer the question asked, briefly, in the user's language. Do not recite this file. For the state of this project, read `.sped/manifest.json` or run `sped doctor` instead of assuming. If the answer is not here or in the installed files, say so.

## What It Is
SPED (Spec-Driven Development) is a thin orchestrator for AI coding agents. It routes each request to the right procedure, stops for human approval before changes, and keeps decisions in living SPECs so the next session does not start from zero. It is a set of text files plus a small CLI, not a model or a service.

## The Four Levels

| Level | What it holds | When it loads |
| :--- | :--- | :--- |
| **Core rule** (`sped-core.md`) | Routing, gates, engineering laws, security | Always |
| **Process skills** | How to debug, optimize, build, review | When the task needs one |
| **Project documents** | PROJECT, ARCHITECTURE, SPECs, and optionally MARKET | Relevant sections only |
| **Domain skills** | Unity, Postgres, security... | When the topic appears |

## What to Say

| You want | Just say | Skill |
| :--- | :--- | :--- |
| New feature or change | "Add X" | `sped-cycle` |
| Fix a bug | "X fails with this error" + log | `sped-debug` |
| Speed or refactor | "X is slow", "refactor X" | `sped-cycle` |
| Understand code | "How does X work?" | none, it just answers |
| Recover undocumented rules | "Reverse engineer X" | `sped-spec` |
| Production is down | "Production is down" | `sped-emergency` |
| Tests, review, SPEC | "Test / review / document X" | `sped-test`, `sped-review`, `sped-spec` |

No special command is needed. Naming the skill also works.

## A Normal Cycle
It reads what exists → options with trade-offs → you choose → SPEC written, with its `BRIEF PLAN` summary in chat → **you approve once** → tests and code, without asking again → verified handover with a test guide. A trivial one-file edit skips the ceremony. An emergency has a single gate: you OK the exact action first.

## Common Questions
- **Why did it stop?** It reached a gate: plan approval, unclear requirement, database, `.env`/infrastructure, dependency, or 3 failed attempts. Answer and it continues.
- **Why ask instead of deciding?** Guessing a business rule is the most expensive mistake it can make.
- **Where is the plan file?** There is none. The plan lives in chat, and the SPEC keeps the full version in **Current State**. Rejecting a plan leaves no code changes, only the SPEC to adjust.
- **I want to change something already done. New SPEC?** No. It is added to the same SPEC, with a dated history entry. A bug in code that has no SPEC gets a light one, named after the module.
- **How do I resume work?** Open a new session and name the SPEC. Its Current State says what is done and what is next.
- **Is 600 lines per file a hard limit?** No. About 600 is the aim, up to 800 is fine, and more is not recommended.
- **What are `[BR-01]` and `[NR-01]`?** A business rule, and something that must never happen. Code and tests cite them.
- **Must I fill in the project documents?** PROJECT and ARCHITECTURE must exist. MARKET is optional, for public or commercial products; turn it on with `sped init --market`. Open sections are marked `sped:todo`; ask "fill in the project foundation docs with me".
- **Can I edit the rules?** Yes. `sped update` keeps your edited files and tells you. Prefer the project documents, which SPED never overwrites.
- **Agent ignores SPED?** Run `sped doctor`, check that the target for your tool is installed, and start a new session.

## CLI

| Command | Purpose |
| :--- | :--- |
| `sped` | Set up and open the menu, or go straight to the menu if already installed |
| `sped add [id or source]` | Add skills from the catalog, a GitHub URL, or a folder |
| `sped skills` | List installed skills with origin and license |
| `sped remove <id>` | Remove a skill |
| `sped update` | Update SPED, and offer skill updates |
| `sped doctor` / `check` / `drift` | Check the installation, the SPECs, and links between code and SPECs |
| `sped uninstall` | Remove what SPED installed; your documents stay |

Skills from other vendors keep their own license. Those added by URL were not reviewed by SPED.
