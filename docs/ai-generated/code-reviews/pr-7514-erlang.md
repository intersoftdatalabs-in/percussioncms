# Erlang review — PR #7514 (Fixes #7510, Cycle Verify lead)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode).
Corroborated by independent re-run from the PR-head checkout
(`mkd-code-review analyze --pack percussion --gate advisory --git-base origin/main
--machine-only`, `PipelinesAdaptor.java` + `PipelinesAdaptorTest.java`):
0 findings. The PR-embedded Codex [P2] (HTTP-backed QUERY promotion) was
already fixed in-diff before PR open; verified below.

## Scope

- Base: origin/main
- Head: PR #7514 (`fix/issue-7510-updater-query-promotion`)
- Files: 5 (1 production Java + 1 test + product-docs + review/proof)
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

LGTM (review-only; own-model PR — no approve, no merge per hard ban).

## Gate

- Blocking bugs: 0
- May commit/push: n/a (review only)

## Issues

_No machine issues. Manual review notes (all non-blocking):_

1. **Promotion ordering (verified, not a bug).** In
   `findOrCreateUpdateResource`, the HTTP-backend fail-closed check runs
   *before* the QUERY→UPDATE promotion and *after* the absent-resource
   creation. Consequences checked: (a) a missing resource can never be
   HTTP-backed, so create-then-check is safe; (b) an existing HTTP-backed
   QUERY resource throws 400 with zero mutation (the new test asserts the
   kind stays `QUERY` and `save` is never called); (c) BINARY/CONTENT_EDITOR
   still fall through to the existing 400 guards unchanged.
2. **Diff-surgery check (verified, not a bug).** The transaction-mode tests
   were restructured by splitting the old QUERY-fixture test into
   `rejectsNonUpdateKind` (BINARY-only) + `promotesQueryResourceToUpdate`
   (reusing the QUERY fixture) + `rejectsHttpBackedQueryResourceToUpdate`.
   Reconstructed the patched file mechanically: exactly one method per
   name, correct bodies, no duplicates. No coverage lost — the original
   only exercised QUERY for transaction-mode; BINARY rejection is new
   coverage, CONTENT_EDITOR was never covered there (guard is
   kind-agnostic, covered for the updater path).
3. **Preexisting HTTP-backed UPDATE (out of scope, not filed).** An
   already-UPDATE HTTP-backed resource still passes the kind guards as
   before; no new path creates one (promotion is QUERY-only, HTTP-backed
   QUERY now refuses). Preexisting behavior, unchanged by this slice.

## Change-class closure

- Production: `findOrCreateUpdateResource` promotion + `hasHttpBackendTank`
   carve-out + guard doc updates (both `putUpdater` and `putTransactionMode`
   paths).
- Tests: 4 new behavioral tests (updater promote, updater HTTP-refuse,
   txn-mode promote, txn-mode HTTP-refuse) + narrowed non-update rejection
   tests; all assert 400 status, no-save, and persisted-kind via captor.
- Docs: `developer-pipelines.md` updated for both endpoints.
- CI: CodeQL SUCCESS (java-kotlin), product-docs smoke SUCCESS,
  signed-commits SUCCESS (both platforms). No red checks.

## Evidence cross-check (scratch/work-7510.json)

`close_verdict: fixes`, `status: pr_opened`. Claimed C1 (4539 sitemanage
tests) and Tier-F C5 (updater-keys 2/2 + persist 1/1) are consistent with
the diff (adaptor + adaptor tests + docs only); no cross-module wiring
changed, so no Spring-context companion gap. Test fakes use the exact
production IR types (`PipelineIrDocument`, `BackendTankStageIr` with
`ADAPTER_HTTP`).

## Residuals

Machine reports 0 findings on all touched files; no preexisting bug or
complexity rows qualify. Nothing filed.
