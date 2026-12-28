---
name: sped-cycle
description: Run the SPED human-in-the-loop cycle for any change to production code that is not a bug: features, behavior changes, refactoring, performance, and technical debt. Discovery, options, SPEC with a brief chat plan, one approval, implementation with tests, verified handover.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Development Cycle

Use this skill for **Standard** and **Critical** tasks. Skip for trivial 1-file edits.

## Resuming
If a related SPEC is `In Progress`, read its **Current State** and check it against the code before continuing. Do not ask again for what is already approved there.

## Procedure

### 1. Discover
1. Confirm ceremony level (`Standard` vs `Critical`).
2. Read the relevant sections of `PROJECT.md` and `ARCHITECTURE.md`, related SPECs, and the source involved.
3. Tell the user in a few lines **what exists today**: what can be reused, what depends on it, and what is unknown. If something that matters is ambiguous, ask now (Zero Ground-Truth Assumption).

### 2. Options
Output a compact `OPTIONS` block based on what you found: 2–3 viable approaches with pros, cons, and risk, and one clear recommendation. Wait for the choice.

Skip this step when the user already chose or only one approach makes sense. Say which one and why, and continue.

### 3. SPEC + Brief Plan (Single Approval)
In the same turn as the choice, do both:
1. **SPEC on disk**: if a SPEC already covers this feature, add to it; otherwise create `SPEC-[ID]-[slug].md` (`sped-spec` says when a light one is enough). Record rules, contracts, and test mapping. Set status `Planned` and put the plan in **Current State**. Edit nothing else.
2. **`BRIEF PLAN` in chat**: a summary of that SPEC, with a link to it. Never a separate `implementation_plan.md`:
   - Files to create or modify
   - `[BR-xx]` and `[NR-xx]` covered, and tests to run
   - **Not stated by the user**: every assumption (write `None` if none)
   - Risk (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`), dependents affected, and what must not change
   - Any Hard Stop it includes (dependency, schema, `.env`), so that the same OK covers it
   - End with: `AWAITING APPROVAL`

If the user asks for changes, update the SPEC and the plan. If they reject it, mark the SPEC entry `REMOVED` with the reason.

### 4. Implement on the OK
**The OK on the plan is the order to implement.** Start in that same turn. Do not present the plan again, ask for a second confirmation, or pause between steps.
1. Set the SPEC to `In Progress` with the approval date, and update **Current State** after each verified step.
2. Implement in strict order: contracts/interfaces → automated tests for `[BR-xx]`/`[NR-xx]` (`sped-test`) → minimal production code.
3. Follow the core rule's Engineering Laws and Security Guardrails. Use a Mermaid diagram when a data flow or relation is hard to follow in text.
4. Run the test suite/build locally and iterate until 100% green.

Stop before the end only if the scope must change, a business rule is in doubt, a Hard Stop not in the plan appears, or 3 attempts at the same problem failed.

### 5. Handover & Living SPEC Closure
- Report concise outcome + real command output from this turn.
- Give a short UAT guide (pre-condition, action, expected result, failure sign).
- Update the foundation documents if the change made any statement there outdated.
- Append what changed, why, and any dated fixes/decisions to the SPEC's Living History section — even if the user did not remind you.

## Same-Behavior Changes (Refactor, Performance, Debt)
Follow the cycle with these differences:
- **Baseline first**: for performance, measure the real hot path and record command, input, and number; no measurement, no optimization. For structure, name the concrete problem (size, duplication, coupling, dead code). If there is none, say so.
- **Before approval, only measure**: run the existing tests and read the code. Create or edit no file except the SPEC; tests wait too.
- **Pin behavior**: if the target has no coverage, characterization tests are step 1 of the approved plan, before touching production code.
- **Plan**: list what must not change (public contracts, output, side effects, `[BR-xx]`) and the expected gain. Offer options only when there is a real choice.
- **Execute** in small steps, each one revertible, with tests after each. Revert a step that brings no measurable gain.
- Before deleting code that looks unused, search for dynamic use (reflection, config, serialized assets, external consumers). If unsure, ask.
- **Close** with before/after from the same measurement.

If the request also adds or changes behavior, plan it as separate steps: refactor first with tests green, then the new behavior with its own `[BR-xx]`.

## Multiple Features in One Request
1. One SPEC per feature; do not mix scopes.
2. Agree on the order first (default: highest business risk first).
3. Write the SPECs and present one `BRIEF PLAN` with a section per feature for a single approval.
4. Implement one at a time and run the full suite before starting the next.

## Incomplete If
- Behavior changed without a SPEC entry, or an active rule has no test or UAT step.
- Tests are failing, skipped, or were not run after the last edit.
- Engineering Laws or Security Guardrails are violated in touched code.

## Anti-Rationalization
- *"It's straightforward, I can skip options/approval"* → Only allowed for `Trivial` tasks.
- *"I'll update the SPEC later"* → Never. Updating the SPEC is part of Done.

