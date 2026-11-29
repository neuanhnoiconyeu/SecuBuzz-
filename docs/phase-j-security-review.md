# Phase J — Security Review

Date: 2026-11-27
Scope: merged implementation, authoritative v19 runtime, isolated gated-feature harnesses
Status: **IMPLEMENTATION REVIEW COMPLETE; INDEPENDENT SECURITY APPROVAL STILL REQUIRED WHERE NOTED**

This is an implementation-team review, not OP-10 or an independent cryptographer approval.

## Controls verified

- Authentication: CSRF bootstrap, Origin/transport checks, session identity revalidation, cookie and
  password-reset digests; no raw tokens in logs.
- Direct E2EE: device registration/certification, signed directory/epochs, HPKE key wraps, AES-GCM
  content, signature verification, device revocation and historical-key behavior. Browser E2EE
  40/40 PASS.
- Group E2EE: X25519/HPKE wraps, Ed25519 device certification and message signatures, membership
  revisions, device-set digests, nonce reservation, realtime proofs, membership/removal authorization.
  Isolated browser 43/43 PASS.
- Attachments: encrypted before upload, conversation/message association, authorization rechecks,
  metadata minimization, size/quota/type/path protections, orphan/retention logic. Submission 43/43
  PASS.
- Realtime: authenticated Socket.IO scopes, session and membership revocation, delivery/receipt and
  replay handling.
- AI: same-origin API, explicit per-request consent bound to exact text/task/disclosure, CSRF/session,
  privacy rejection of Messenger context, quotas/concurrency/breaker/response bounds, no plaintext
  logging. Mocked provider tests only.
- LiveKit: short-lived scoped tokens, session/CSRF/Origin checks, direct-call and catalog-room
  authorization before/after token minting, no caller-selected identity/room authority, no media E2EE
  claim.
- Password reset: digest-only tokens, generic responses, expiry/single use/concurrency, session
  revocation, CSRF/Origin, no E2EE key recovery.
- Docker/data: fresh v19 volumes, v16/legacy preserved, migrations/ledger not edited, integrity/FK
  checks, no `down -v`, no owner browser storage changes.

## Findings/open items

1. **OP-10 group E2EE independent review not complete.** This is a release gate, not a self-approved
   finding.
2. **MVP-SR-004 key schedule:** current group epoch key use is unchanged; no unapproved HKDF change
   was made. Owner decision required before any protocol change.
3. **Media E2EE absent.** LiveKit calls are transport-encrypted to the SFU; do not claim E2EE.
4. **Canonical DB6 retention/deletion policy** is off; owner policy and storage review required before
   activation.
5. **AI data disclosure/budget** requires owner/provider terms and a live smoke; mocked tests are not
   live acceptance.
6. **Password-recovery email** requires verified Resend sender/domain and authorized real-email smoke.
7. **Production HTTPS browser acceptance** is blocked by the trusted-certificate prerequisite (D7).
8. **No manual screen-reader acceptance** was performed; automated UI/responsive tests are not a
   substitute.
9. **Feature gates remain off** in the authoritative runtime; no activation evidence is claimed.

## Security conclusion

No new critical security regression was found in the independently actionable Phase J work. The
remaining items are approval/activation prerequisites, not silently accepted risks. Do not enable the
authoritative group, AI, media or canonical attachment gates until the owner decisions and, where
required, independent review are complete.
