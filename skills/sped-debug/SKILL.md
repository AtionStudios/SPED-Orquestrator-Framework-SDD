---
name: sped-debug
description: Evidence-first root-cause debugging workflow that forbids blind patching, verifies fixes with regression tests, and logs dated bugfixes or post-mortems into the living SPEC.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Evidence-First Debugging

Never guess or patch symptoms blindly. If production is down, use `sped-emergency` instead.

## Procedure

### 1. Gather Concrete Evidence
If the report is ambiguous, establish these four points, asking only for what you cannot find:
1. **Expected vs. actual** behavior
2. **Trigger**: action, route, or input
3. **Evidence**: log, stack trace, screenshot, or failing test
4. **Target**: module or symbol, if known

If evidence is missing, STOP and ask the user or run a read-only diagnostic command first.

### 2. Check for a Known Regression
Search the SPECs' Living History for this failure or module. If it was fixed before, treat it as a regression: cite the entry and find out why the existing test did not catch it.

### 3. Isolate Root Cause
- Check recent changes (`git log`, `git diff`) around the failure.
- Test one hypothesis at a time.
- Trace the execution path to the exact failing assumption or state transition.
- State the root cause in 2–3 sentences before proposing a fix.
- If multiple fix strategies exist (e.g., hotfix vs structural fix), present concise `OPTIONS` and wait for the choice.

### 4. Brief Plan & Approval (Non-Trivial Fixes)
- For multi-file or behavior-changing fixes, record the planned fix in the SPEC, show a `BRIEF PLAN` in chat as its summary, and end with `AWAITING APPROVAL`.
- The OK is the order to fix: start at once and do not ask again.

### 5. Regression Test & Surgical Fix
1. Write a failing test that reproduces the bug.
2. Apply the minimal surgical fix (`// Ref: SPEC-[ID] [BR-xx]` or `BUGFIX YYYY-MM-DD`).
3. Re-run the failing test and surrounding suite until 100% green.
4. Never mask symptoms (empty catch, arbitrary null, suppressed log).

**Three-Strike Rule**: after 3 failed fixes, STOP. Do not try a fourth. Revert the failed attempts, report what each one ruled out, and discuss whether the design itself is wrong.

### 6. Mandatory Living SPEC Entry
Append a dated `BUGFIX` (or `POST-MORTEM` for production/high-impact incidents) to the SPEC that covers this behavior. If there is none, create a **Light SPEC** for the module (`sped-spec`), not a full one:
- Date (`YYYY-MM-DD`)
- Symptom & Root Cause
- Fix Applied & Prevention / Regression Test
- *Why* this fix (and *Why NOT* alternatives, if relevant)

