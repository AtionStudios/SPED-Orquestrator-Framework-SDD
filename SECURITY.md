# Security Policy

## Reporting a Vulnerability

If you discover a security issue in `@ationstudios/sped` (such as path traversal in the CLI, unsafe file overwrite, or release pipeline exposure), please report it privately via GitHub Security Advisories on `AtionStudios/SPED-Orquestrator-Framework-SDD` instead of opening a public issue.

## Design Guarantees

- Zero external runtime dependencies in the `sped` CLI.
- No telemetry and no credential access. The CLI uses the network only for skills: to download the ones you add, and to look for updates to those that came from GitHub. It never runs their scripts.
- Releases are built exclusively by GitHub Actions with SHA-256 checksums and npm provenance when enabled.

