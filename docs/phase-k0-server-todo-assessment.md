# Phase K0 — Server TODO Assessment

Date: 2026-11-27
Scope: `server/test/integration/a1-acceptance-foundation.test.ts`
Current server result: **662 tests, 625 pass, 37 TODO, 0 fail**.

## Finding

The 37 TODO cases are all generated `test.todo` placeholders for the deferred A1 format-2
rollback-protection acceptance catalog. They are not production code TODO markers, not silently
skipped implementation, and not failures. The catalog also has a passing traceability test that
requires exactly 37 planned cases. No TODO marker was removed or converted into a false pass.

There are no production `TODO` markers in `server/src` relevant to release; the searched matches were
third-party `node_modules` comments.

## Release impact

All 37 cases are **deferred A1 format-2 work** (see `docs/a1-format2-implementation-readiness.md` and
`docs/a1-rollback-protection-design.md`). They are **not blockers for the restricted submission v19
runtime** because format-2 is not implemented or claimed. They become blockers only if the owner
activates/claims A1 format-2 rollback protection or requires those acceptance contracts.

| ID | Scenario | Release classification |
| --- | --- | --- |
| A01 | Existing `rebind-edit` probe | Deferred format-2; not restricted-MVP blocker |
| A02 | Existing `rebind-unsend` probe | Deferred format-2; not restricted-MVP blocker |
| A03 | Existing deletion-only probe against a v1 fixture | Deferred format-2; not restricted-MVP blocker |
| A04 | Same wire ID in different conversations/accounts | Deferred format-2; not restricted-MVP blocker |
| A05 | Same `L`, different valid original fingerprint/sender | Deferred format-2; not restricted-MVP blocker |
| A06 | DTO conversation/wire ID changed without re-encryption | Deferred format-2; not restricted-MVP blocker |
| A07 | One alias mapped to another `L`, or alias changed at known `L` | Deferred format-2; not restricted-MVP blocker |
| A08 | Two legacy aliases associate with one `L` | Deferred format-2; not restricted-MVP blocker |
| A09 | Lower/equal/higher valid revisions; dropped prefix | Deferred format-2; not restricted-MVP blocker |
| A10 | Same-revision fork or valid nonextending chain | Deferred format-2; not restricted-MVP blocker |
| A11 | Tampered proof/ciphertext/owner/metadata | Deferred format-2; not restricted-MVP blocker |
| A12 | Concurrent tabs read old/new revisions in either order | Deferred format-2; not restricted-MVP blocker |
| A13 | Edit/Delete and Delete/old-read races | Deferred format-2; not restricted-MVP blocker |
| A14 | Stale crypto preparation while another tab commits | Deferred format-2; not restricted-MVP blocker |
| A15 | New-format unseen deletion, then original under another alias | Deferred format-2; not restricted-MVP blocker |
| A16 | Own Unsend success, recipient event, offline recovery, lost response | Deferred format-2; not restricted-MVP blocker |
| A17 | Failed Unsend or quota failure after server confirmation | Deferred format-2; not restricted-MVP blocker |
| M01 | Fresh origin and v1 account with zero legacy heads | Deferred format-2 migration; not restricted-MVP blocker |
| M02 | Nonempty root/head migration evidence under another alias | Deferred format-2 migration; not restricted-MVP blocker |
| M03 | Empty tombstone plus fresh server map/new signature | Deferred format-2 migration; not restricted-MVP blocker |
| M04 | Missing proofs/key trust, limited history search, withheld evidence | Deferred format-2 migration; not restricted-MVP blocker |
| M05 | Partial valid associations while one anonymous record remains | Deferred format-2 migration; not restricted-MVP blocker |
| M06 | Approved recovery receipt wrong account/scope/cutoff or incomplete | Deferred format-2 migration; not restricted-MVP blocker |
| M07 | Crash/abort during upgrade, inventory, association or final release | Deferred format-2 migration; not restricted-MVP blocker |
| M08 | Two migration tabs and live verification | Deferred format-2 concurrency; not restricted-MVP blocker |
| M09 | Old tab/worker blocks upgrade; version-1 reopen after upgrade | Deferred format-2 migration; not restricted-MVP blocker |
| M10 | Old cached code retains memory/API access | Deferred format-2 migration; not restricted-MVP blocker |
| S01 | Corrupt/missing record/store/manifest/generation, quota, denied IDB | Deferred format-2 storage; not restricted-MVP blocker |
| S02 | Missing all local security history / old browser backup | Deferred format-2 storage; not restricted-MVP blocker |
| C01 | Existing two A2 probes and `--a2-only` | Deferred format-2 cross-tab; not restricted-MVP blocker |
| C02 | Pin cache, unpin/removal, sidebar and reply fallback after cross-tab change | Deferred format-2 cross-tab; not restricted-MVP blocker |
| C03 | Forged/lost cross-tab hint, suspended tab and resume | Deferred format-2 cross-tab; not restricted-MVP blocker |
| F01 | Reply/Forward, multiline edits, reactions, local hiding | Deferred format-2 feature coverage; not restricted-MVP blocker |
| F02 | Attachments/voice, cached media and terminal Unsend | Deferred format-2 feature coverage; not restricted-MVP blocker |
| R01 | Reload/logout/login, offline/reconnect and uncertain requests | Deferred format-2 broad regression; not restricted-MVP blocker |
| R02 | Full frontend/backend/DATA, TS/lint and protocol boundaries | Deferred format-2 broad regression; not restricted-MVP blocker |
| R03 | Existing default Docker on port 3001 | Deferred format-2 broad regression; not restricted-MVP blocker |

## Owner decision

- Keep A1 format-2 deferred for the restricted submission.
- If format-2 is requested later, authorize its design/implementation and add the 37 acceptance cases
  as real tests; do not remove the TODO catalog beforehand.
- Current restricted MVP remains GO with these TODOs known and bounded.
