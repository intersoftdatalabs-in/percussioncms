# Pre-push local code review — issue #9364

Erlang static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, run on the rebased tip after the agy fix below, sanitized via `scripts/sanitize-erlang-review.py`):

## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:3306 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeRegistry` cognitive=24 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:314` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:323` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

`codex review` was attempted first (twice, including on the rebased tip) and is unavailable on this host right now (usage limit); per work.md step 6a the `agy` fallback in read-only plan mode was used. First agy pass on the rebased diff found one real in-diff `[BLOCK]`, fixed by the implementer before this report was finalized (scheduled-refresh failure path now guards mid-fetch `metadataUrl` repoints, `requireStoredUrlUnchanged` on `recordMetadataRefreshFailure`, with a behavioral regression test and the `trimToNull` comparison nit also fixed); the re-review then reported no actionable regressions.

First-pass agy findings (rebased diff):

Review of `git diff origin/main...HEAD` (`3b5fcfe963`, 18 files):

- **[BLOCK]** [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2055-L2070) — **Race condition on background refresh failure can overwrite an admin-updated `metadataUrl`.** `refreshSamlMetadataInBackground` guards the *success* path against an administrator repointing `metadataUrl` mid-fetch (`requireStoredUrlUnchanged = true` in `applyParsedMetadata`), but the *failure* path calls `recordMetadataRefreshFailure(key, target, attempt.sanitizedError(), "scheduled")` unconditionally. If the admin repoints `metadataUrl` from `old.xml` to `new.xml` while a scheduled fetch of `old.xml` is in flight and that fetch fails, `recordMetadataRefreshFailure` writes `old.xml` back over `new.xml` and records the stale URL's error. Pass a `requireStoredUrlUnchanged` guard (or skip recording when `existing.metadataUrl()` no longer matches `target`) for the `"scheduled"` trigger, and add a test covering the failure-side mid-fetch repoint.

- **[NON-BLOCKING]** [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2107-L2109) — `outcome.metadataUrl()` is trimmed (`stored.metadataUrl().trim()`), while `existing.metadataUrl()` is compared untrimmed. Save trims `metadataUrl`, so this only matters for hand-edited registry files; comparing against `StringUtils.trimToNull(existing.metadataUrl())` would be more consistent.

All other companion layers required by `AGENTS.md` (REST DTO/interface, `SsoAuditErrorCodes` + test, `CmsUi.tmx` + parity test, `WebUI` form/API/Vitest tests, Playwright spec, `product-docs/8.2/admin/authentication-mfa.md`, and Erlang review doc) are present and consistent.

Re-review after fix:

No actionable regressions.

### Review Summary
- **Scheduled failure guard ([SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L1954-L1991), [SsoIdpConfigAdaptor.java:2083](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2083))**: `recordMetadataRefreshFailure` now takes `requireStoredUrlUnchanged` (`true` on the scheduled path, `false` on the manual path at line 1852). Inside `synchronized (registryLock)`, it compares `metadataUrl` against `StringUtils.trimToNull(existing.metadataUrl())` so a stale-URL failure after a mid-fetch repoint (or clear) is neither persisted nor audited (`record = false` skips `auditSso`).
- **Success-path consistency ([SsoIdpConfigAdaptor.java:2125](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2125))**: `applyParsedMetadata` now uses the same `StringUtils.trimToNull(existing.metadataUrl())` normalization.
- **Test coverage ([SsoIdpConfigAdaptorTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java#L2047-L2081))**: `scheduledMetadataRefreshFailureDoesNotOverwriteUrlRepointedDuringFetch` verifies the method returns `false` and leaves the repointed `metadataUrl`, `idpCertificate`, `metadataLastRefreshedAt`, and `metadataLastRefreshError` intact.

No tests were run in this read-only review.
