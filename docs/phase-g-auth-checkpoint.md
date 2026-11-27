# Phase G — Status

| Task | Status |
| --- | --- |
| G1 password minimum 8 | VERIFIED (client 17/17 policy tests; backend auth 57/57) |
| G2 forgot/reset pages | VERIFIED (3/3 page tests; type-check/lint/build) |
| G3 reset backend | VERIFIED (4/4 reset integration) |
| G4 migration 0016 | VERIFIED (migration/repository 136/136; fresh + upgrade + restart) |
| G5 email adapter | IMPLEMENTED; external delivery BLOCKED (no credentials; capture mailer in tests) |
| G6 session/E2EE safety | VERIFIED (reset revokes sessions via schema trigger; E2EE keys untouched) |
| G7 verification | VERIFIED (client 1399/1399; DATA auth+AI+migrations 194/194) |

## Evidence

- `client/tmp/phaseG-auth-data.log`, `phaseG-reset2.log`, `phaseG-combined.log`, `phaseG-client3.log`,
  `phaseG-migrations.log`.
- Migration `0016-password-reset.sql`; durable token digests, single-use, 15-minute default expiry.
- Password policy: `DATA/server/auth/validation.js` (`MIN_PASSWORD_LENGTH=8`), `client/src/auth/authModel.ts`.

## Blockers / notes

- Real email delivery needs owner-provided `RESEND_API_KEY`, verified sender/domain and approval; no real
  email was sent. Automated verification uses a capture mailer.
- Forgot/reset are not part of the submission browser E2E script; their HTTP workflow, pages and tests
  are verified separately.
- Public gates unchanged; nothing committed or deployed.
