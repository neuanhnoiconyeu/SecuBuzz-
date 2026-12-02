# Implementation Plan: Competition Release Readiness

## Overview

Verification-first release readiness for `feat/competition-deployment`. Tasks 1 to 9.5 are complete. Task 9.6 is owner-only. Resume rule: find the first unchecked task, read its notes, continue. Logs are in `tmp/release-readiness/`. Requirements: `requirements.md` (R1 to R7). Results: `docs/release-inventory.md`.

## Task Dependency Graph

```json
{ "waves": [ { "id": 0, "tasks": ["1", "2"] }, { "id": 1, "tasks": ["3.1", "3.2", "3.4"] }, { "id": 2, "tasks": ["3.3", "3.5"] }, { "id": 3, "tasks": ["3.6", "3.7"] }, { "id": 4, "tasks": ["4.1"] }, { "id": 5, "tasks": ["4.2"] }, { "id": 6, "tasks": ["4.3"] }, { "id": 7, "tasks": ["4.4"] }, { "id": 8, "tasks": ["5"] }, { "id": 9, "tasks": ["6", "7"] }, { "id": 10, "tasks": ["8"] }, { "id": 11, "tasks": ["9.1", "9.3"] }, { "id": 12, "tasks": ["9.2"] }, { "id": 13, "tasks": ["9.4", "9.5"] }, { "id": 14, "tasks": ["9.6"] } ] }
```

## Tasks
Resume rule: find the first unchecked task, read its notes, continue. Logs are in `tmp/release-readiness/`.

- [x] 1. Inspect and preserve (R1)
  - Branch `feat/competition-deployment`, HEAD `092b40d`, 171 staged, about 143 unstaged, 33 untracked source files. Index and HEAD unchanged by this work.
  - Checkpoint saved: `%TEMP%\secubuzz-rel01\00-takeover`.
  - No REL-01 master prompt text was supplied. Priorities from the takeover message were used.
- [x] 2. Config and secret hygiene (R2)
  - Config files agree with `docs/competition-deployment.md`. No real secrets found.
  - Tracked legacy `DATA/server/database/database.sqlite*`: documented, not a blocker, owner decision.
- [x] 3. Clean serial regression (R3)
  - [x] 3.1 Client type-check: pass
  - [x] 3.2 Client lint: pass
  - [x] 3.3 Client Jest: 178 suites, 1,802 tests pass
  - [x] 3.4 Server type-check: pass
  - [x] 3.5 Server test: 649 pass, 0 fail, 37 TODO
  - [x] 3.6 DATA test: 1,024 pass, 0 fail, 1 cancelled (P-01 hit its 240 s timeout under parallel load). P-01 alone passes in 156 s and the whole `groups-random` file passes in isolation
  - [x] 3.7 No product defect found, so no code fix was made (R5)
- [x] 4. Production Docker build and smoke (R4)
  - [x] 4.1 Image built once (`secubuzz-rel01-prod:local`)
  - [x] 4.2 Fresh volume: ledger 27, `/healthz` ok, frontend 200, integrity ok, 0 FK violations, foreign origins refused
  - [x] 4.3 Restart on same volume: ledger 27, integrity ok
  - [x] 4.4 Disposable container and volume removed. The image tag `secubuzz-rel01-prod:local` is kept for reuse
  - Incident: Docker Desktop stopped mid-run (host-level). Restarted it and ran `docker start` on the existing `secubuzz--*` containers. Original volumes untouched, stack healthy at `http://localhost:3001`. Containers have restart policy `no`, so a host reboot needs the same manual start.
- [x] 5. Deployment blockers (R5): none found in tasks 3 or 4
- [x] 6. Release inventory: `docs/release-inventory.md`
- [x] 7. Deployment checklist: `docs/final-deployment-checklist.md`
- [x] 8. Final report to owner. No commit or push performed

- [x] 9. REL-02 Cloudflare Tunnel preparation (R8, R9)
  - [x] 9.1 `compose.cloudflare.yaml`: app plus tunnel profile, file-secret token, loopback port, own volume. Capability dropping breaks the entrypoint's `gosu` step, so it is not used
  - [x] 9.2 `docker/cloudflare-prepare.ps1`: env file from approved `submission.env.example`, strict origin check. Gate settings stay out of the compose file because `DATA/tests/gate-records.test.js` allows them only in approved files
  - [x] 9.3 `docker/competition-backup.ps1` and `.cjs`: online backup, integrity check, repo-destination guard. Restore rehearsal passed
  - [x] 9.4 Docs: `docs/cloudflare-tunnel-deployment.md`, rewritten `docs/final-deployment-checklist.md`, banner in `docs/competition-deployment.md`, inventory section
  - [x] 9.5 Verified on disposable project `secubuzz-rel02-test` (removed). Image `secubuzz-competition:local` is a tag of the REL-01 image, no rebuild
  - [ ] 9.6 Owner actions: create tunnel, hostname, Access, WAF rule, token file, approve go-live, public smoke. Not done by agents

## Notes

- No commit, push, merge, provisioning or public deploy was performed.
- The authoritative volumes `secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20` were not modified.
- Owner decisions remain in `docs/final-deployment-checklist.md` section A.




## 10. CF-FINAL pre-activation

- [x] Review the release source, include migrations 0026 and 0027, and document exact commit and push commands in the release inventory.
- [x] Classify the legacy SQLite files using schema and aggregate counts only. Remove them from the proposed Git tree and preserve the local files and history.
- [x] Review the Cloudflare and Caddy trust path. Keep the shared source protections, test trusted HTTPS and spoofed headers, and document restricted access and quota behavior.
- [x] Map the full build/runtime settings, requirements and acceptance tests in the feature activation matrix.
- [x] Prepare credential-free provider configuration, isolated synthetic provisioning, registration closure and external acceptance instructions.
- [ ] Owner approval and eligibility: Cloudflare account and zone, eligible LiveKit Cloud project, hosted Group Messaging review and Gate_Record, and approved judge roster.
- [ ] Full-feature build and acceptance: select final public flags and LiveKit endpoint, build, rehearse locally, configure Access and WAF, obtain activation approval and verify the full judge path before distribution.

See the release inventory for the CF-FINAL recovery checkpoint and verification evidence.

## 11. Release commit and hosted feature gates

- [x] Verify the CF-FINAL index, retained local files, historical SQLite classification and live origin ancestry. Keep branch publication held while synthetic provenance is unverified.
- [x] Record the OP-10, SR004 and hosted Group Messaging evidence matrix. Retain the existing disabled switches.
- [x] Prepare the core and conditional LiveKit build flags. Test the scoped LiveKit HTTPS policy and the production room catalog/chat gate.
- [x] Document hosted Gemini off, the labeled offline fixture, and the existing restricted-roster rate-limit policy.
- [x] Owner approved the local release commit. The [hosted handoff](../../../docs/competition-hosted-release-handoff.md) records the release profiles, OP-10 package, SR004 plan and SQLite publication routes.
- [ ] Separately decide whether verified provenance permits the original branch push or requires a sanitized publication route.
- [ ] Owner names the independent reviewer and approves the hosted SR004 disposition and Gate_Record once review and final-candidate evidence are complete.
- [ ] Owner chooses the approved build profile and, if media is included, supplies an eligible LiveKit project through private local configuration. Build and validate the selected profile before separate connector approval.
