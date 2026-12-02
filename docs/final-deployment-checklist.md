# SecuBuzz competition deployment checklist

Use the [Cloudflare runbook](cloudflare-tunnel-deployment.md) and [feature activation matrix](competition-feature-activation-matrix.md) before sharing the judge URL.

## Owner decisions and prerequisites

- [ ] Approve the local commit. For publication, establish synthetic provenance privately or authorize a sanitized export or separate clean-history release after reviewing the [SQLite assessment](release-inventory.md#legacy-sqlite).
- [ ] Confirm the eligible Cloudflare operator, authorized active domain, exact HTTPS hostname, Access seat capacity, named tunnel and judge roster.
- [ ] Confirm the hosted Group Management scope. Keep hosted Group Messaging off pending OP-10, SR004 and the hosted GROUP-MESSAGING Gate_Record.
- [ ] Approve an eligible LiveKit Cloud project and verify plan limits, server credentials, project URL and judge network access.
- [ ] Keep remote Gemini off in the build and runtime. Use the labeled offline test harness for any demonstration of prepared AI examples.
- [ ] Confirm the host can remain powered, awake and online for the judging window. Approve connector activation separately from Git publication.

## Prepare locally before any external traffic

- [ ] Generate the ignored runtime env with the exact HTTPS origin. Configure eligible providers only in the ignored file.
- [ ] Rebuild once with the approved flags and, for a media build, the exact approved LiveKit endpoint. Retain the baseline image under `secubuzz-rel01-prod:local`.
- [ ] Start only the competition app. Confirm loopback binding, health, the isolated SQLite and attachment paths and ledger 27.
- [ ] Provision synthetic accounts locally. Verify owner/test logins, provision the minimum roster using the shared attempt budgets, and keep real personal data and development credentials out of the competition environment.
- [ ] Back up the competition volume's database and attachments to a private destination and record the recovery location.
- [ ] Configure whole-host default-deny Access with an operator-only email first. Require connector validation of the Access JWT. Set the hostname-scoped WAF registration block and confirm there is no alternate ingress route.

## External acceptance after owner approval

- [ ] Start the named connector. Verify the assigned HTTPS hostname, valid certificate, hostname redirect behavior, and Access allow and deny with independent browser profiles.
- [ ] Check that the registration API and signup page are blocked for an allowed Access user, including equivalent accepted path variants. Check login and Socket.IO remain available to authorized accounts, assert Secure and HttpOnly cookie attributes, and validate foreign-origin and unauthenticated denials.
- [ ] Rehearse at the intended judge concurrency. Confirm direct E2EE, Group Management, authorized encrypted direct attachments and File Center after reload, outsider denial, and that hosted Group Messaging is unavailable.
- [ ] For approved media only, use two physical devices on separate networks to complete private audio/video calls and screen share. Create two rooms in one group and verify join, isolation, room chat and note playback, reconnect, TURN fallback and removed-member eviction. For the core build, verify room catalog, chat and media admission are unavailable.
- [ ] Verify remote AI is unavailable and generates no provider requests in the hosted profile.
- [ ] Check original branding, favicon, desktop and mobile Ambient UI, light/dark/system and reduced motion. Confirm test data survives a controlled competition app restart.
- [ ] Add the exact judge emails after owner verification, check a judge login and an unlisted identity, and share only the closed-registration URL with the approved roster. Distribute independent SecuBuzz credentials privately.
- [ ] Record results and limitations in the [feature matrix](competition-feature-activation-matrix.md). If a shared bucket blocks a check, honor `Retry-After`, stagger sessions and withhold URL distribution until the restricted workload passes.

For rollback, stop only `cloudflared` and preserve the application volume. Follow the [recovery procedure](cloudflare-tunnel-deployment.md) if the competition data needs restoration.
