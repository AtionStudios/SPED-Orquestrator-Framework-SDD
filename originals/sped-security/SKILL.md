---
name: sped-security
description: Deep application security review and threat modeling. Use for auth, access control, payments, uploads, secrets, multi-tenant data, or any change marked Critical, and when asked for a security audit.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Security Review

The core rule covers the basics. This skill is for a deliberate review. Work read-only: report findings first and fix only what the user approves. Never test against a system the user does not own or control.

## 1. Map the Risk
- List assets (credentials, personal data, money), entry points, trust boundaries, and roles.
- For each entry point, ask who can call it, with what input, on whose data.

## 2. Check, with Evidence
- **Access control**: every read and write checks ownership on the server. Take the user and tenant from the verified session, never from the request body. Try another user's ID on each endpoint.
- **Authentication**: slow password hash (Argon2id, scrypt, or bcrypt), session rotation at login, expiry, revocation, rate limits, and identical errors for unknown user and wrong password.
- **Tokens**: verify signature, algorithm, issuer, audience, and expiry.
- **Injection**: SQL, shell, template, path, header, and LLM prompt. Follow the input to the sink.
- **Server-side requests**: allowlist destinations and block internal addresses, also after redirects.
- **Browser**: output encoding, CSP, CSRF protection for cookie sessions, `HttpOnly`/`Secure`/`SameSite`, and narrow CORS.
- **Files**: size, real type, generated names, storage outside the web root, and archive path traversal.
- **Money and state**: idempotency, races (double spend), webhook signatures over the raw body, and values recomputed on the server.
- **Secrets**: search code, history, logs, and client bundles. A leaked secret must be **rotated**; deleting it is not enough.
- **Dependencies**: run the ecosystem's audit tool and check whether the vulnerable path is reachable.
- **Data**: collect the minimum, set retention, and keep personal data out of logs.

## 3. Report

| Severity | Finding | Evidence (`file:line`) | How it is exploited | Fix |
| :--- | :--- | :--- | :--- | :--- |

- Rank by impact and likelihood. Separate **confirmed** from **suspected**.
- State what you did not review. Never say that a system "is secure".
- Mask any secret you quote.

## 4. Fix
Turn each accepted finding into an `[NR-xx]` rule in the SPEC, with a test that fails before the fix. For a live exploit or an active leak, switch to `sped-emergency`.
