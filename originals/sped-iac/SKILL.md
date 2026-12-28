---
name: sped-iac
description: Infrastructure as code with Terraform, Kubernetes, Docker, Ansible, or CI pipelines. Use when writing or reviewing infrastructure definitions, containers, or deployment workflows.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Infrastructure as Code

Infrastructure changes are a SPED **Hard Stop**. You may write code and produce a plan. Never run `apply`, `destroy`, `delete`, or a playbook against a real environment without the user's explicit OK on that exact plan.

## All Tools
- Pin versions: providers, modules, base images, and CI actions. Never `latest`.
- Keep secrets in a secret manager. Terraform state stores values in plain text even when marked `sensitive`, so treat state as a secret.
- Applying twice must change nothing the second time.
- Tag or label every resource with owner, environment, and project.

## Terraform
- Use remote state with locking and encryption, one state per environment. Commit `.terraform.lock.hcl`.
- Prefer `for_each` to `count` for collections: removing one item from a `count` list shifts and recreates the others.
- Refactor with `moved` and `import` blocks. Never edit state by hand.
- Add `prevent_destroy` to databases and buckets that hold data.
- In the plan, call out every **destroy** and **replace** explicitly.

## Kubernetes & Docker
- Set CPU and memory requests and a memory limit. Run as non-root with a read-only root filesystem where possible.
- Readiness decides traffic; liveness restarts the container. Do not check external dependencies in a liveness probe, or an outage there restarts everything.
- Use multi-stage builds, a `.dockerignore`, and dependency layers before source. Never pass secrets as `ARG` or `ENV`.

## Ansible & CI
- Prefer modules to `shell`. If you must use it, set `creates` or `changed_when`. Encrypt secrets with `ansible-vault`.
- In CI, grant the minimum token permissions, prefer OIDC to long-lived keys, and pin third-party actions to a commit SHA.

## Verify
- Terraform: `fmt -check`, `validate`, then `plan -out`.
- Kubernetes: `kubectl diff` or `--dry-run=server`.
- Ansible: `--check --diff`.
- Report what will change, the blast radius, and how to roll back.
