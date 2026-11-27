# Submission MVP release policy (owner review)

Status: **proposed for owner confirmation**. This is a functional-MVP release policy, not
canonical DB-5/DB-6 acceptance. No Gate_Record is fabricated and no acceptance task is
marked complete.

## Gates and runtime configuration

| Gate | Submission value | Basis |
| --- | --- | --- |
| `GROUPS_API_ENABLED` | **true** | Project Owner approved `GR-GROUP-MANAGEMENT-2026-11-23`. Set `GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23` in production. Required settings: `GROUP_MAX_MEMBERS=50`, `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20`, `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10`. |
| `GROUP_MESSAGING_ENABLED` | **false** | OD-19 is implemented and verified in isolated configuration, but public activation is blocked pending the independent OP-10 review, resolution of findings and the `GROUP-MESSAGING` Gate_Record. **Owner decision required to enable.** |
| `ATTACHMENTS_API_ENABLED` | **false** | Main's encrypted attachment implementation is the active MVP path (direct conversations). The canonical DB-6B attachment API remains disabled; no gate record is claimed. |
| Calls / LiveKit | **off** | Optional; no LiveKit credentials or media infrastructure required for core messaging. |
| AI | **off** | Optional unmounted Node module; no Python service exists and none is required. |
| Canonical DB-5/DB-6 acceptance | **deferred** | Task 8.54, C1–C5/G1–G9, Windows canonical evidence, F01 and Node 26 remain deferred. |

## Security guarantees preserved

- Same-origin cookie sessions with HttpOnly, Secure, `SameSite=Lax` cookies; CSRF proof on
  every mutation; explicit Origin allowlist; stored-session authentication.
- Direct messages remain E2EE v2 with recipient device-key verification; no plaintext
  fallback, fabricated verification or authorization bypass is introduced.
- Attachments use the existing encrypted attachment path (client-side encryption, sealed
  batch, message binding, authenticated download); private storage is not public.
- Group management uses the canonical membership authorization, invitation revalidation,
  rate limits and audit. Removing/leaving a member revokes management access.
- `AUTH_ALLOW_HTTP_LOCAL` remains false in production; the only trusted proxy peer is the
  in-container Caddy at `127.0.0.1`.

## Deferred validation and remaining risks

- No full canonical C1–C5/G1–G9 or Windows canonical run.
- F01 (A04 download flake) is not re-investigated; the single canonical HTTP run passed.
- A real-browser two-user E2E passed against an isolated HTTPS-equivalent local stack:
  auth, direct E2EE messaging, realtime delivery, encrypted attachments, File Center,
  group management, outsider denial and restart persistence. The production image was
  separately built and smoke-tested (health/login/secure cookies). Public-host deployment
  was not performed.
- The centralized File Center is implemented for authorized direct-conversation files and
  for group files under isolated group-messaging configuration.
- Sent-file deletion for all recipients is not implemented; see
  `docs/file-lifecycle-policy.md`. Unsend, pending discard and local hide are supported.
- The group encryption implementation and reviewer package are
  `docs/od19-group-encryption-proposal.md` and `docs/od19-review-package.md`; the independent
  OP-10 review and `GROUP-MESSAGING` Gate_Record are not approved.
- SQLite and in-process realtime state require a single instance/replica.
- Per-source rate limits collapse to the loopback proxy peer; per-user limits still apply.
- Group messaging remains disabled in production configuration; the frontend states this
  explicitly. Direct realtime is unchanged. Group chat uses authorized Socket.IO rooms with a
  bounded REST fallback.

## Release restrictions

- Deploy one replica with a persistent `/data` volume.
- Do not expose the backend port or `/data` publicly.
- Do not enable `GROUP_MESSAGING_ENABLED`, canonical attachments, calls or AI without a
  separate owner decision and the required review/gate record.
- Do not represent this release as canonical DB-5/DB-6 acceptance or production-hardened
  beyond the stated controls.

## Owner actions

1. Confirm the submission release policy above (group management on, group messaging off).
2. OD-19 is implemented and verified in isolated configuration. To activate group messaging,
   name the independent security reviewer (OP-10), complete the review in
   `docs/od19-review-package.md`, resolve or accept findings, approve the `GROUP-MESSAGING`
   Gate_Record, and authorize activation separately. Keep `GROUP_MESSAGING_ENABLED=false`
   until then.
3. Approve the commit/PR and cloud resource creation separately. This batch does not
   commit, push, merge or deploy.
