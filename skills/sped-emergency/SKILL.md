---
name: sped-emergency
description: Restore service during a production outage, active data loss, or live security exploit — fast triage, rollback first, one quick OK before acting, smoke test, and post-mortem. Not for ordinary bugs.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Emergency Protocol

Use **only** when production is down, data is being lost or corrupted, or an exploit is active. Anything else goes to `sped-debug`.

This replaces the normal options/plan lifecycle. Speed comes from asking less, never from acting without the user's OK.

## Procedure

### 1. Isolate (read-only)
Ask only what you cannot find yourself, in one message:
- What changed last (deploy, config, migration)?
- What is the current error (log, stack trace)?

Work with the best available evidence. State what is still a guess.

### 2. Quick OK Gate
Prefer rollback. Patch forward only if rollback is impossible, unsafe (for example, after a schema migration), or slower.

Output exactly one short block, then stop:

```
EMERGENCY ACTION
- Do: [exact command or edit, and target]
- Why: [evidence, 1 line]
- Risk: [what could get worse]
- Undo: [how to reverse it]
AWAITING OK
```

The OK covers only the listed action. A different or additional action needs a new block. If the action can destroy data, say so in `Risk` and name the backup.

### 3. Act
- Apply only the approved action. No refactoring or cleanup.
- Run the narrowest check that covers the failure.

### 4. Smoke Test
Check the critical paths that apply: health check, auth, persistence, billing. Report real output. If service is not restored, return to step 1 instead of stacking patches.

### 5. Post-Mortem (after service is restored)
Append a dated `POST-MORTEM` to the relevant SPEC: impact, timeline, root cause, mitigation, prevention.
If the mitigation is temporary, propose the permanent fix and its regression test through `sped-debug`.
