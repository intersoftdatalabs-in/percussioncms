# Pre-push local code review -- issue #9706

## Erlang (mkd-code-review, machine-only)

LLM stage skipped (machine_only_mode, no Ollama per operator direction);
independent LLM review below via agy fallback after codex hit its usage limit.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 19 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

codex review: unavailable (usage limit) -- agy fallback used.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (2 commits, 20 files covering `PSX_SSO_ACCOUNT_LINK` / `PSX_SSO_ACCOUNT_LINK_IMPORT` schema in `cmsTableDef.xml`, [PSSsoAccountLinkDao.java](system/services/src/com/percussion/services/auth/impl/PSSsoAccountLinkDao.java), [SsoAccountLinkStoreResolver.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoAccountLinkStoreResolver.java), [SsoAccountLinkService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoAccountLinkService.java), [AuthReadinessAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java), product docs, and hermetic/unit tests).

### Summary of checks
- **Schema & column lengths**: `LINK_KEY`, `SUBJECT_HASH`, `IMPORT_KEY` (64-char SHA-256/key), `PROVIDER_ID` (64), `SUBJECT` (512), and `USER_NAME` (max 128 in regex, 255 in schema) match between `cmsTableDef.xml`, `schema.sql`, and DAO validation.
- **Concurrency & uniqueness**: `LINK_KEY` PK and `UX_SSO_LINK_PROV_SUBJ` unique index enforce one link per normalized `(providerId, subject)`; constraint-violation races are re-read and surfaced cleanly without logging raw subjects.
- **Security & privacy**: Constant-time subject verification (`IPSSsoStateStore.constantTimeEquals`) is preserved on read/link/unlink; readiness snapshots expose only mode/flag/count.
- **Portability & companions**: Legacy import uses portable `Path` / `Files` APIs; `persistence.xml`, `schema.sql`, `product-docs/8.2/admin/authentication-mfa.md`, and unit/hermetic tests are all updated in lockstep.

### `[NON-BLOCKING]`
- [PSSsoAccountLinkDao.java](system/services/src/com/percussion/services/auth/impl/PSSsoAccountLinkDao.java#L256-L261): When `count > 0L` and `valid.isEmpty()`, `importLegacyLinksIfNeeded` returns `false` without recording the marker (leaving readiness in `WARN` for pending import if no node has a non-empty legacy file). This appears intentional to match the resolver's retryable behavior.
