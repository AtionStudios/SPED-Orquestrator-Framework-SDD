# PROJECT — Business, Domain & Global Constraints

> **Purpose**: The project's constitution: what the product is, what it is not, its vocabulary, and the rules that apply everywhere. Keep it stable and high-level. Technical detail belongs in `ARCHITECTURE.md`, market detail in `MARKET.md` (optional), feature detail in SPECs.
>
> **How to fill**: Bracketed text is an example, never a fact. When a section is answered, delete its `sped:todo` line. If it does not apply, write `N/A — reason` and delete the line. Do not delete sections.

## 1. Product Vision
<!-- sped:todo -->
- **Problem and audience (one plain sentence)**: [What problem does this solve, and for whom?]
- **Unique value**: [What sets it apart from the alternatives?]
- **Non-negotiable principles**: [e.g. Sensitive data never leaves the client]

## 2. Domain Glossary
<!-- sped:todo -->
> Use these terms exactly in code, logs, database, files, and UI.

| Term | Definition | Forbidden synonyms |
| :--- | :--- | :--- |
| [Term] | [Meaning in this domain] | [What not to call it] |

## 3. Bounded Contexts
<!-- sped:todo -->
> Logic must not leak from one context into another.

### [Context, e.g. Billing]
- **Responsible for**: [e.g. subscriptions, payments, invoices]
- **NOT responsible for**: [e.g. authentication, analytics]

## 4. Global State Machines
<!-- sped:todo -->
### [Entity, e.g. Subscription]
- **Valid states**: [`trial` | `active` | `overdue` | `canceled`]
- **Allowed transitions**: [`trial` → `active` (payment confirmed)]

## 5. User Personas
<!-- sped:todo -->
### [Name]
- **Role / technical level**: [e.g. Finance manager / low]
- **Biggest pain**: [What hurts today?]
- **Goal with the product**: [What do they want to achieve?]
- **In their words**: ["Sentence that sums up the frustration or desire"]

## 6. AI Specialists & Domain Packs
<!-- sped:todo -->
> Extra expertise the agent may load for this project. Load a file only when the task needs it.

| Specialist / pack | Load when (responsibility) | Tone or focus | File |
| :--- | :--- | :--- | :--- |
{{AI_SPECIALISTS}}

## 7. Business Goals & KPIs
<!-- sped:todo -->
| Goal | Success metric | Deadline |
| :--- | :--- | :--- |
| [e.g. Launch beta] | [e.g. 50 active users] | [Date] |

## 8. Product Boundaries (What We Are NOT)
<!-- sped:todo -->
- **We are not**: [e.g. a BI tool]
- **We do not support**: [e.g. offline use, legacy browsers]
- **We do not collect**: [e.g. biometric data]

## 9. Compliance & Applicable Law
<!-- sped:todo -->
| Regulation | Applies? | Notes |
| :--- | :--- | :--- |
| LGPD (Brazil) | [Yes / No] | [Consent, transparency, data-subject rights] |
| GDPR (Europe) | [Yes / No] | [Portability, erasure, data transfer] |
| Consumer law (e.g. CDC) | [Yes / No] | [Cancellation, billing transparency] |
| [Other: age rating, platform policy, sector rule] | [Yes / No] | [Purpose] |

## 10. Privacy & Data Protection
<!-- sped:todo -->
**Personal data collected.** Anything not listed is forbidden by default.

| Data | Purpose | Retention |
| :--- | :--- | :--- |
| [e.g. Email] | [Login] | [While the account is active] |

**Critical prohibitions**
- NEVER collect or expose: [e.g. national ID, religion, biometrics]
- NEVER log in plain text: [e.g. passwords, tokens, secrets, personal data]
- NEVER copy production data to staging or development without: [e.g. anonymization]

## 11. Cross-Cutting Security Rules
<!-- sped:todo -->
- **[SEC-01] Authentication**: [e.g. JWT, 1h expiration]
- **[SEC-02] Authorization**: [e.g. row-level security on every table]
- **[SEC-03] Encryption at rest**: [e.g. AES-256 for sensitive data]
- **[SEC-04] Transport**: [e.g. TLS 1.3 on every connection]

## 12. Global Technical Invariants
<!-- sped:todo -->
> Engineering rules that reflect business decisions and hold in every module.

- **[BUS-01] Persistence**: [e.g. soft delete only, never physical `DELETE`]
- **[BUS-02] Time**: [e.g. store and process timestamps in UTC]
- **[BUS-03] Money**: [e.g. `Decimal` with 4 places, never `Float`]
- **[BUS-04] Language**: [e.g. user messages in PT-BR, system logs in English]

## 13. Audit & Traceability
<!-- sped:todo -->
- **Audited changes**: [Which tables or actions, and which fields: user, old value, new value, timestamp]
- **Terms and policy versions**: [Must users accept again when they change?]

## 14. AI Guardrails (AI Features in the Product)
<!-- sped:todo -->
- **Human in the loop**: [e.g. AI may suggest refunds, never approve them]
- **Hallucination**: [e.g. never promise a deadline or discount that is not configured]
- **Bias**: [e.g. never rank people by demographic data]

## 15. Evolution & Risk Review
> Append-only.

| Date | Type (`DECISION` / `RISK`) | What changed or was identified | Reason or mitigation |
| :--- | :--- | :--- | :--- |
