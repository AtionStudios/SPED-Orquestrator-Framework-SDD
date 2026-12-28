# SPEC-[ID]: [Feature or Domain Name]

> **Status**: Planned | In Progress | Implemented | Blocked
> **Created**: YYYY-MM-DD
> **Owner**: [Team / Role]
> **SSoT**: Single living specification. Code references it via `// Ref: SPEC-[ID] [BR-xx]`.

## Current State

> The only block that is rewritten. Keep it short enough to resume work in a new session.

- **Plan**: [Files, steps, and tests. `Awaiting approval`, or approved on YYYY-MM-DD.]
- **Done / Next**: [Last verified step] / [next step]
- **Open questions**: [Unresolved decisions, or None.]

---

## 1. Context & Goal (Why)

- **Problem**: [Concrete pain point or gap.]
- **Outcome**: [What becomes possible in 1–2 sentences.]
- **Success metrics**: [How will we know it worked? Measurable.]
- **Out of scope**: [What this does not do.]
- **Discovery / Integration Points**: [Existing modules, specs, or constraints touched.]

---

## 2. Behavior & Rules (What)

> Never delete a rule. Strike it and point to its replacement:
> `- ~~**[BR-01]**: old rule~~ → superseded by [BR-04] (YYYY-MM-DD)`

### Use Cases
**UC-01: [Title]** — Actor: [persona from PROJECT.md] · Pre-condition: [required state]
1. [Actor does X → system validates `[BR-01]` → responds Y]
- **E1 (rule violated)**: [What the user sees]
- **E2 (timeout / external failure)**: [Fallback or retry]

### Business Rules (`[BR-xx]`)
- **[BR-01]**: [Deterministic requirement.]
- **[BR-02]**: [Deterministic requirement.]

### Negative Constraints (`[NR-xx]`)
- **[NR-01]**: NEVER [forbidden behavior or invariant].

### UI/UX & Feedback
> Remove if there is no interface.

- **Screen and navigation**: [Entry point → action → result]
- **States and feedback**: [Loading, disabled, empty, error]
- **Exact messages**: success "[...]" / error "[...]"

---

## 3. Interface & Technical Contracts

- **Inputs / Outputs / Schemas**: [Concise contract or code block.]
- **State machine**: [`idle` → `processing` → `success` | `error`, with triggers. Remove if stateless.]
- **Side effects**: [Data persisted, events emitted.]
- **Security**: [Required permission; what is `@sensitive`.]
- **Dependencies**: [Internal modules / external services.]

---

## 4. Verification (Definition of Done)

| Rule | Test or UAT step |
| :--- | :--- |
| BR-01 | [test name] |

- [ ] Every active `[BR-xx]` and `[NR-xx]` is mapped above and passing.
- [ ] Engineering laws satisfied (2-line header, DTD tags, file size guide, surgical diff).
- [ ] UAT accepted by the user (or not applicable: [reason]).
- [ ] Living History updated.

---

## 5. Living History (Append-Only)
<!-- sped:living-history -->

> Never erase past entries. Types: `ADDED`, `MODIFIED`, `REMOVED`, `BUGFIX`, `POST-MORTEM`, `DECISION`.

| Date | Type | Summary (and contract impact) | Why / Why Not / Trade-off |
| :--- | :--- | :--- | :--- |
| YYYY-MM-DD | `DECISION` | [Initial design choice] | Why: [...] / Why not [alt]: [...] |
