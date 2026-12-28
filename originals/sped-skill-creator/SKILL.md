---
name: sped-skill-creator
description: Create or improve agent skills and always-on rules that fit the SPED workflow. Use when the user wants a new skill, a new rule, to turn a repeated instruction into one, or to fix one that is ignored or loads at the wrong time.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Skill & Rule Creator

Write as little as possible. Every rule and every skill description costs context in every session.

## 1. Choose the Right Place

| The instruction is... | Put it in |
| :--- | :--- |
| True for this project (stack, naming, limits, tone) | PROJECT, ARCHITECTURE, or MARKET document |
| Behavior of one feature | Its SPEC, as `[BR-xx]` or `[NR-xx]` |
| Short, and needed in **every** task | **Rule** |
| A procedure or knowledge needed **sometimes** | **Skill** |
| Something a linter, type, test, or hook can enforce | That tool, not text |

Stop here if an existing file already covers it: improve that file. Never edit the `sped-*` files that SPED installs; `sped update` manages them.

## 2. Collect Evidence
Ask for, or find, 2–3 real requests that should trigger it, one similar request that should **not**, and what the agent does wrong today. With no observed failure, say that it may not be needed.

## 3. Plan (HITL)
Show the type, name, description, outline, target folders, and context cost. Then `AWAITING APPROVAL`.

## 4. Write a Skill
Create `<name>/SKILL.md`; the folder and `name` must match (lowercase, digits, hyphens). The `sped-` prefix is reserved.

```markdown
---
name: release-notes
description: Write release notes from merged changes. Use when preparing a release or a changelog entry. Not for commit messages.
---
```

- **Description**: what it does, then when to use it, in words the user would type. Add "Not for..." when it overlaps with another skill. Aim for under 300 characters.
- **Body**: only what the model would get wrong without it. Numbered steps, decisions, exact commands, and a check at the end. Aim for under 150 lines.
- Give the reason for a rule that looks odd. Remove generic advice and role-play.
- Move long material to `references/` and say when to read each file. Add a script only for work that must be exact, and read every line of it.
- It adds domain knowledge to the SPED flow. It must not skip approval gates, SPECs, or verification, nor write plan files.

## 5. Write a Rule
Keep it to a few imperative lines, each one testable ("Ask before X", not "Be careful with X").

| Agent | File | Always-on header |
| :--- | :--- | :--- |
| Universal | `.agents/rules/<name>.md` | `trigger: always_on` |
| Claude Code | `.claude/rules/<name>.md` | none; use `paths:` to limit it to file patterns |
| Cursor | `.cursor/rules/<name>.mdc` | `alwaysApply: true`; or `globs:` to limit it |

Check for conflicts with `sped-core.md`. If one exists, ask the user which wins.

## 6. Install
Read `targets` in `.sped/manifest.json`. Create a rule in each target. For a skill, write it once in a source folder and run `sped add ./path/to/<name>`, which copies it to every target.

## 7. Test
1. In a **new session**, try the real requests and the one that should not trigger it.
2. Compare with the behavior without it. If nothing improves, delete it.
3. If it does not load, fix the **description**. If it loads and is ignored, cut the text or move the key step up.
4. Record the reason for it in the related SPEC or project document.
