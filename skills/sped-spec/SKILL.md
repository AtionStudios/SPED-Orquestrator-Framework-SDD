---
name: sped-spec
description: Write or update a living append-only SPEC, fill in the project foundation docs, or reverse engineer undocumented rules from existing code. Use when the request is only about documentation, or when another SPED skill reaches its SPEC step.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Living Specification

One feature or domain = **one** living file (`SPEC-[ID]-[slug].md`). Never spawn separate `plan.md`, `notes.md`, `research.md`, or `walkthrough.md` files.

## Rules

1. **Single Source of Truth**: Keep business rules (`[BR-xx]`), negative constraints (`[NR-xx]`), contracts, DoD, and evolution history in the same file.
2. **Append-Only Memory**: Never silently delete or overwrite approved rules or past decisions. To replace a rule, add a new ID and strike the old one in place: `- ~~**[BR-01]**: old rule~~ → superseded by [BR-04] (YYYY-MM-DD)`. Struck rules are history, not requirements; never reuse an ID. Record changes at the bottom under `## Living History` with an ISO date (`YYYY-MM-DD`) and tag:
   - `ADDED` — new rule or capability
   - `MODIFIED` — rule adjustment (reference the superseded `[BR-xx]`)
   - `REMOVED` — deprecated/removed behavior with reason
   - `BUGFIX` — root cause + fix summary + date
   - `POST-MORTEM` — incident summary, impact, root cause, prevention
   - `DECISION` — *Why* chosen and *Why NOT* the rejected alternative
3. **Mandatory Closure**: Every completed non-trivial task MUST append an entry before handover, even if the user did not ask.
4. **Current State Is the Exception**: `Status` and the **Current State** block are rewritten as work advances (approved plan, last verified step, next step, open questions). They let a new session resume without the chat.
5. **Traceability**: Production code implementing a rule MUST include `// Ref: SPEC-[ID] [BR-xx]`.

## Where a Request Goes
Search the specs directory by feature, module, and `Ref:` comments in the code first.

| Situation | Do |
| :--- | :--- |
| A SPEC already covers it | Add to **that** SPEC: new or superseded rules in place, plus a dated history entry. Never open a second one |
| New feature, no SPEC | Full SPEC from `SPEC-TEMPLATE.md` |
| Bug or small change, no SPEC | **Light SPEC**, below |
| Trivial edit, same behavior | No SPEC |

**Light SPEC**: name it after the feature or module (`SPEC-004-checkout.md`), never after the bug, so later requests land in it. Include only:
- Title, `**Status**`, date, and a short **Current State**
- The rules this change proves, as `[BR-xx]` / `[NR-xx]`, each with its test. Do not document the rest of the module
- **Living History** with the `BUGFIX` or `MODIFIED` entry: symptom, root cause, fix, prevention

Grow it to the full template when a real feature arrives.

## Project Foundation Docs
`PROJECT.md` (business and global rules) and `ARCHITECTURE.md` (how it is built) are mandatory. `MARKET.md` (how it is presented and sold) exists only if the user turned it on. Fill them with the user:

1. **Existing project**: draft what the code, manifests, and docs prove, citing the source, and ask the user to confirm. **New project**: interview.
2. Go in order: PROJECT → ARCHITECTURE → MARKET, if present. Ask 3–5 related questions at a time and skip what is already answered.
3. Never invent business facts: metrics, prices, legal duties, personas, deadlines. Unknown stays marked.
4. Delete a section's `<!-- sped:todo -->` line only after the user confirms the answer. If it does not apply, write `N/A — reason`. Never delete a section.
5. The user may stop at any time; open sections stay marked and are asked when a task depends on them.
6. Put each fact in one place. Replace outdated statements and log the change in the document's append-only table.

## Recovering Rules From Code (Reverse Engineering)
Read-only until the user approves writing.

1. Agree on the scope, then follow entry points → domain logic → storage or output. Existing docs are claims to check against the code.
2. Report in chat: the answer first, a Mermaid diagram if 3+ parts interact, each rule found with `file:line`, risks, and what the code cannot tell you. Mark each statement *verified* or *inferred*.
3. Offer to write the SPEC. After the OK, tag each rule `Recovered from code — confirm`: existing behavior may itself be a bug.

## Authoring Checklist
- Global rules are referenced from `PROJECT.md`, not copied.
- Unique `[BR-xx]` and `[NR-xx]` IDs (no duplicates).
- Concrete, testable acceptance criteria in DoD.
- Each active rule mapped to a test or UAT step.
- Open questions listed in **Current State** until resolved by the user.
- Status set to `Implemented` only after verification passes.
- Run `sped check` if the CLI is available.
- Keep prose concise; cut boilerplate and obvious advice.

