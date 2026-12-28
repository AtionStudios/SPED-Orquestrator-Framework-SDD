---
name: sped-review
description: Verify work before claiming completion, run critical reviews against the SPEC, or report drift between SPECs and code. Optionally uses a fresh-context adversarial subagent when supported.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Critical Review & Verification

## Iron Law
No completion, pass, or "fixed" claim is valid without **fresh verification output** executed in the current turn.

## Standard Self-Audit (Every Task)
Check before handover:
1. **Evidence**: Did the build/test/check command actually run and exit 0 after the final edit?
2. **SPEC Compliance**: Does the diff satisfy every targeted `[BR-xx]` and violate zero `[NR-xx]`?
3. **Laws & Guardrails**: the diff follows the core rule's Engineering Laws (including types and clean boundaries) and Security Guardrails.
4. **Living SPEC Updated**: Was the change/bugfix/decision appended to `SPEC-[ID].md`?

## Adversarial Review (Critical Tasks)
When the task is classified as **Critical** (or when requested by the user):
- **If the host supports fresh-context subagents**: spawn a read-only reviewer subagent with **no prior chat history**, passing only the `SPEC-[ID].md`, `git diff`, and verification output.
- **If single-session only**: perform an explicit adversarial pass checking for:
  - Weakened or tautological tests / fake mocks
  - Scope creep or unapproved side-effects
  - Missing edge cases or broken negative constraints (`[NR-xx]`)
  - Leftover scratch files or unlogged SPEC changes

## Drift Report (On Request)
Compare SPECs with the current code. Read-only.
1. Run `sped drift` if the CLI is available. It finds broken references; it cannot judge meaning.
2. For each active rule in scope, locate the code that enforces it.
3. Report differences only, each with evidence on both sides (`SPEC:line` and `file:line`, or the searches that found nothing):
   - `MISSING`: the SPEC requires it, the code does not have it
   - `INTENTIONAL`: the code differs and a commit or history entry explains why
   - `UNEXPLAINED`: the code differs and nothing explains why
4. Recommend *fix code*, *update SPEC*, or *ask the user*. Do not assume which side is right.

## Verdict Format
Report concisely:
- `VERDICT`: `VERIFIED` | `VERIFIED WITH CAVEATS` | `BLOCKED`
- `EVIDENCE`: exact command(s) + pass/fail summary
- `FINDINGS`: only reproducible, concrete issues (no fluff or sycophancy)

