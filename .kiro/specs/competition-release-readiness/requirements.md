# Requirements Document

## Introduction

Feature: competition release readiness.

Scope: take the existing `feat/competition-deployment` tree (HEAD `092b40d`, large staged, unstaged and untracked set) to a verified, deployable state. Continuation of a mature project. Do not regenerate completed specs. Do not reopen messaging performance, branding, AI consent or Voice Rooms milestones.

Authority: scoped full-stack and DATA changes are allowed to fix genuine release blockers. Destructive migrations, security bypasses, database resets and unrelated refactors are not.

## Glossary

- **Authoritative stack**: the local Docker Compose development runtime (project secubuzz-, port 3001) and its volumes. It is preserved, not deployed.
- **Competition runtime**: the production image run through compose.cloudflare.yaml on its own volume.
- **Checkpoint**: saved HEAD, index patch, worktree patch and untracked copies under %TEMP%\secubuzz-rel01\.

## Requirements

- **R1 Preservation.** Staged and unstaged work, untracked files, the localhost stack, the original Docker volumes (`secubuzz-afterlife-sqlite-v20`, `secubuzz-afterlife-private-storage-v20`) and provider credentials are unchanged by this work. A recoverable checkpoint exists before any edit.
- **R2 Config and secret hygiene.** Release env example, Dockerfile, entrypoint, Caddyfile, `.dockerignore` and `railway.toml` agree with `docs/competition-deployment.md`. No real secret appears in the index, worktree or untracked files. Hosted defaults keep optional integrations (Gemini, LiveKit, Resend, group messaging, attachments API, legacy voice rooms) off.
- **R3 Clean regression.** Client type-check, lint and Jest, server type-check and test, and DATA test each pass in one serial run on the current tree, with original assertions preserved. Prior one-off failures need a clean full-run confirmation.
- **R4 Production Docker.** The root production image builds. A disposable container with a fresh volume starts through the production entrypoint, applies all migrations (ledger reaches 27), passes `/healthz`, serves the frontend, and passes SQLite integrity and foreign-key checks. A restart on the same volume keeps the data and the ledger.
- **R5 Blocker resolution.** Any genuine blocker found in R2 to R4 gets a minimal fix and a targeted test, then the affected suite reruns.
- **R6 Release inventory.** A single document lists branch, HEAD, staged, unstaged and untracked groups, migrations 17 to 27, new routes and flags, evidence paths, and known limitations.
- **R7 Deployment checklist.** An ordered owner checklist covers Railway setup, variables, registration lock, judge accounts, smoke checks, rollback and the owner-only actions this work does not perform.

- **R8 Cloudflare Tunnel target (REL-02).** The owner chose a self-hosted Cloudflare Tunnel. The repo has a compose definition, an env generator, a backup and restore path, and a runbook. The tunnel is a separate opt-in profile, tunnel tokens are file secrets outside Git, and no gate setting is added outside the approved files.
- **R9 Local verification without activation.** Everything that can be checked without a Cloudflare account is verified on disposable resources. Items needing the account are listed as unverified.

## Out of scope

Commit, push, merge, external provisioning, billing, public deploy. Messaging latency optimization (documented limitation: sender feedback and recipient row exceed targets, ACK medians under 200 ms). Physical-device media acceptance.
