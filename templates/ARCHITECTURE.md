# ARCHITECTURE — Engineering, Code & Quality

> **Purpose**: How the system is built and why: stack, architecture, conventions, testing, performance, and operations. This is the stable macro view; feature contracts belong in SPECs. SPED's Engineering Laws always apply and are not repeated here.
>
> **How to fill**: Bracketed text is an example, never a fact. When a section is answered, delete its `sped:todo` line. If it does not apply, write `N/A — reason` and delete the line. Do not delete sections.

## 1. Stack & Infrastructure
<!-- sped:todo -->
| Layer | Technology | Version / standard | Why this one |
| :--- | :--- | :--- | :--- |
| Frontend / client | [e.g. Next.js, Unity] | [Version] | [Reason] |
| Backend | [e.g. FastAPI] | [Version] | [Reason] |
| Database | [e.g. PostgreSQL] | [Version] | [Reason] |
| Infrastructure / cloud | [e.g. AWS] | [Region] | [Cost, latency, scale] |
| Auth / security | [e.g. Supabase Auth] | [Standard] | [Reason] |

**Commands**: install `[...]` · run `[...]` · test `[...]` · build `[...]` · lint `[...]`

## 2. Architecture
<!-- sped:todo -->
- **Style**: [e.g. modular monolith, microservices, clean architecture]
- **Diagram**: [Replace with the real system]

```mermaid
graph TD
    UI[UI] --> API[API]
    API --> Domain[Domain]
    Domain --> Infra[Infrastructure]
```

**Main data flow**
1. **Input**: [How data enters: HTTP, queue, UI event]
2. **Processing**: [Where business logic lives]
3. **Persistence**: [How data is stored or transformed: ORM, raw queries, cache]

## 3. Folder Structure & Conventions
<!-- sped:todo -->
> If a generated code map exists, link it here instead of listing files by hand.

```text
[root/]
├── [src/modules/<feature>/]   # [Isolated feature modules]
├── [src/shared/]              # [Reusable code]
└── [tests/]                   # [Integration tests]
```

- **Files**: [e.g. kebab-case.ts, PascalCase.tsx for components]
- **Variables, functions, components**: [e.g. camelCase, PascalCase]
- **Assets (games / frontend)**: [e.g. `PFB_` prefab, `TEX_` / `SPR_` image, `SFX_` / `MUS_` audio]

## 4. Development Model
<!-- sped:todo -->
- **Main branch / feature branches**: [e.g. `main` / `feat/SPEC-102-user-profile`]
- **Commits**: [e.g. Conventional Commits]
- **Review and merge policy**: [Who approves? Which checks are required?]
- **Environments and deploy / rollback**: [How does a change reach production, and how is it reverted?]
- **Project code principles**: [Only what differs from or adds to SPED's Engineering Laws]
- **Error handling**: [How are I/O and async failures handled and logged?]

## 5. Testing & QA Strategy
<!-- sped:todo -->
- **Frameworks**: [Unit, integration, E2E tools]
- **Pyramid**: [e.g. 70% unit, 20% integration, 10% E2E on critical paths]
- **Writing pattern**: [e.g. Arrange, Act, Assert]
- **Critical journeys (smoke test)**: [e.g. login, save, checkout]
- **Coverage required to merge**: [e.g. every `[BR-xx]`]

## 6. Performance Budgets & Technical Prohibitions
<!-- sped:todo -->
- **Response time / frame rate**: [e.g. 200 ms per simple request, 60 FPS on device X]
- **Bundle / build / memory size**: [e.g. 300 KB per page]
- **Database**: [e.g. no N+1; log queries slower than 100 ms]
- **NEVER**: [e.g. silence linter, compiler, or type warnings; hardcode secrets]

## 7. Observability & Telemetry
<!-- sped:todo -->
- **Required log fields**: [e.g. `request_id`, `user_id`, `module`, `latency`]
- **System metrics**: [e.g. error rate, throughput, p95/p99 latency, crash-free sessions]
- **Alert triggers**: [e.g. API errors above 5% for 5 minutes; CPU above 80% for 3 minutes]
- **Where to look during an incident**: [Dashboards, log location]

## 8. Global System Events
<!-- sped:todo -->
| Event | Emitted when | Consumers |
| :--- | :--- | :--- |
| [e.g. `PAYMENT_CONFIRMED`] | [Gateway confirms payment] | [Billing, email] |

## 9. Technical Debt
<!-- sped:todo -->
| ID | Debt | Impact | Mitigation plan |
| :--- | :--- | :--- | :--- |
| [DT-01] | [Description] | [High / Medium / Low] | [Plan] |

## 10. Architecture Decisions (ADR)
> Append-only. Decisions local to one feature belong in its SPEC.

| Date | Decision | Why / Why not the alternative | Consequences / trade-offs |
| :--- | :--- | :--- | :--- |
