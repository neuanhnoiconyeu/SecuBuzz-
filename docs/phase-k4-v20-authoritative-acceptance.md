# Phase K4 - V20 Authoritative Acceptance

Status: **PASS - 48/48 AUTHORITATIVE SYNTHETIC CHECKS; GROUP MANAGEMENT ON; GROUP MESSAGING OFF; REMOTE AI OFF**

Date: 2026-11-28
Origin: `http://localhost:3001`
Compose project: `secubuzz-`
Authoritative volumes: `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>`
Evidence:
`<LOCAL_PATH>`
Secondary copy:
`<LOCAL_PATH>`

## 1. Test data and boundaries

- Synthetic accounts used by the final suite: `k4alice_ea19a3fa`, `k4bob_ea19a3fa`,
  `k4charlie_ea19a3fa`. An additional synthetic `k4alice_8a88b10b` was created during an aborted
  registration attempt and left in place (no test cleanup). No owner account, owner message, owner
  attachment or owner cryptographic identity was modified by the K4 scripts.
- Browser profiles were isolated per run. The final run reused already-enrolled synthetic browser
  profiles so it did not create additional devices merely to rerun the suite.
- No test cleanup deleted accounts, messages, files, groups or quota records.
- No real AI/Gemini/LiveKit/Resend request or credential was used.

Concurrent non-test owner activity was observed after cutover: account `chuongle2` was created at
`2026-11-28T07:47:35Z`, exchanged three direct messages with `chuongle`, and a group conversation
was created at 08:01. The K4 scripts did not read, modify or delete those records. Because v20 has
accepted non-test user writes, the automatic v19 rollback window is closed; recovery must preserve
v20 data and requires owner approval.

## 2. Runtime checks

| Check | Result |
| --- | --- |
| Backend/frontend containers healthy | PASS |
| Backend internal health `200 {"status":"ok"}` | PASS |
| Frontend `/login` HTTP 200 | PASS |
| Migration ledger 1-20 | PASS |
| `integrity_check = ok`, `foreign_key_check = []` | PASS |
| Restart and force-recreate keep stable snapshot and ledger 1-20 | PASS |
| Authoritative mounts are the v20 volume pair | PASS |
| v19/v16/legacy volumes preserved and v19 file manifest unchanged | PASS |

## 3. Authentication, session and E2EE

| Check | Result |
| --- | --- |
| Login page 200 and unauthenticated same-origin API 401 | PASS |
| Synthetic login, session restore, logout and re-login | PASS |
| Local HTTP cookie: HttpOnly, SameSite=Lax, not Secure | PASS |
| Unapproved Origin denied (403) and missing CSRF denied (403) | PASS |
| Non-extractable device enrollment for both direct peers | PASS |
| Direct encrypted message delivered, decrypted and persisted | PASS |
| Logout/login preserves the same device identity (no key regeneration) | PASS |
| Direct message and device identity persist across backend restart | PASS |
| No synthetic plaintext in HTTP request bodies or WebSocket frames | PASS |
| No browser runtime exceptions | PASS |

## 4. Group Management

| Check | Result |
| --- | --- |
| Group creation through the UI | PASS |
| Invitation created; invitee accepts | PASS |
| Owner sees accepted member; member sees group | PASS |
| Nonmember group detail and member list denied (404) | PASS |
| Group rename through the UI | PASS |
| Member leaves; owner sees membership removal | PASS |
| Removed member loses group membership authorization | PASS |
| Group messaging disabled notice visible to owner and member | PASS |
| No group message composer or `Send encrypted` control while disabled | PASS |
| Group key endpoint fails closed with `503` while Group Messaging is off | PASS |

The `503` on the group-keys path is the existing Group Messaging feature gate, not a membership
bypass; membership was separately proven by the 404 detail/member-list denials.

## 5. Encrypted File Sharing

| Check | Result |
| --- | --- |
| Synthetic attachment sent through the encrypted path | PASS |
| Recipient downloads exact bytes (SHA-256 match) | PASS |
| Authorized File Center metadata available | PASS |
| File Center downloads exact bytes | PASS |
| Unauthorized outsider download denied (404) | PASS |
| Attachment persists across backend restart | PASS |
| Pre-cutover attachment ciphertext files preserved hash-for-hash | PASS |

## 6. AI boundary

| Check | Result |
| --- | --- |
| `POST /api/ai/consent` returns `503 AI_DISABLED` | PASS |
| `POST /api/ai/requests` returns `503 AI_DISABLED` | PASS |
| AI Hub loads in local unavailable mode | PASS |
| No external/provider network transmission from the browser | PASS |
| No `GEMINI_API_KEY` in the runtime environment | PASS |
| Durable TPM/RPM/RPD tests pass against isolated test data | PASS (see section 8) |

`AI_REMOTE_ENABLED=false` and `NEXT_PUBLIC_AI_REMOTE_READY=false` remained in force throughout.
No prompt, response, credential or provider call was transmitted.

## 7. Failures, reruns and transient observations

All browser-acceptance retries were against synthetic data only. No owner data was modified.

1. First attempt: `page.goto('/login')` timed out during a cold Next development compile. Added
   longer navigation/default timeouts and reran.
2. Second attempt: synthetic registration returned `429 RATE_LIMITED` because the register source
   bucket allows 5 attempts per hour. Reran using already-authorized synthetic accounts instead of
   creating more.
3. Third attempt: one device enrollment hit a transient "service could not be reached" state during
   concurrent browser startup. The next run enrolled normally, and the final run reused enrolled
   profiles.
4. Fourth attempt: the nonmember group-keys check observed the expected Group Messaging `503` gate
   before membership. Acceptance was narrowed to the correct membership detail/member-list denials.
5. Fifth attempt: a UI button label used the account display name (`K4Bob`), not the short name.
   Corrected the locator.
6. Sixth attempt: the footer sign-out control's accessible name is `Sign out` (lowercase "o").
   Corrected the locator.
7. Final run: 48/48 PASS.

During the controlled backend restart inside the final run, four in-flight requests observed
transient `500` responses from the frontend proxy while the backend was restarting. The script
waited for backend health, completed the compose `up --wait`, reloaded, and all persistence checks
passed. These were restart transients, not acceptance failures; separate restart/recreate idempotence
checks also passed.

Intentional negative responses recorded during the final run include `401` unauthenticated checks,
`403` missing-CSRF/unapproved-Origin, `404` unauthorized group/file access, `409` already-accepted
friendship, and `503` for Group Messaging/AI gates.

## 8. Targeted regression and reused evidence

Source unchanged by the cutover; only `compose.yaml` volume mapping and documentation changed. The
HEAD remains `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`.

Worktree fingerprint at acceptance time (HEAD + `git status --porcelain` + migration 0020 +
`compose.yaml`):

```text
fingerprint: [snapshot digest withheld]
status SHA-256: [snapshot digest withheld]
migration 0020 SHA-256: [snapshot digest withheld]
compose.yaml SHA-256: [snapshot digest withheld]
```

New targeted runs in this cutover:

| Suite | Result |
| --- | --- |
| DATA AI/migration/schema/gate/auth/group slice | **256/256 PASS** |
| Server AI/token suites (`test/ai/*.test.ts`) | **141/141 PASS** |
| Client AI/auth/E2EE/group/attachment slice | **206/206 PASS** |
| Server TypeScript | exit 0 |
| Client TypeScript | exit 0 |

Reused full-regression evidence from the unchanged K4 implementation (documented in
`docs/phase-k4-final-technical-acceptance.md` and `docs/phase-k4-tpm-implementation-report.md`):

- client 150 suites / 1,612 tests;
- server 666 tests, 629 pass, 37 TODO, 0 fail;
- DATA 74 test files across light/attachments/group batches;
- baseline checksum 11/11; gate/schema 44/44;
- isolated v20 Docker migration/restart validation.

Because the application source did not change for cutover, the full regression was not needlessly
repeated merely for the volume mapping change.

## 9. Decision

- Authoritative local runtime v20: **ACCEPTED**.
- Migration ledger 1-20: **ACCEPTED**.
- Group Management on with 50/20/10: **ACCEPTED**.
- Group Messaging off: **ACCEPTED**.
- File sharing main path: **ACCEPTED**.
- AI mock/TPM technical path: **ACCEPTED with remote AI off**.
- Live Gemini: **NO-GO**.
- Production token counter: **PENDING**.
- K5: **READY** for the next authorized task.
