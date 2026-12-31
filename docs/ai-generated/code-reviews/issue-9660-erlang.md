# Erlang pre-push review — #9660 SCIM deactivated-user registry visibility & admin reactivation

Scope: branch `fix/issue-9660-scim-deactivated-users` vs `origin/main` (parent #8977).
Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
(sanitized via `scripts/sanitize-erlang-review.py`). No suppressions, no `.mkd-code-review.toml`/CodeQL config changes.

```markdown
## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 23 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/admin-scim-provisioning.spec.js:84 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 84)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
```

## LLM review

### Codex review (rounds 1–2; round 3 quota-limited → agy fallback)

- **Round 1 — [P1] fixed in `b966efa0cc`:** `ScimAdminAdaptor` and `ScimProvisioningAdaptor`
  each built their own `ScimDeactivationStore`, so the instance-local `registryLock` allowed
  concurrent read-modify-write updates on the same `scim-deactivated-users.json` to overwrite each
  other (losing a deactivation entry). Fixed with a static per-normalized-path monitor map shared
  by all store instances (mirroring `ScimConfigStore`) plus a two-store concurrency test in
  `ScimDeactivationStoreTest`.
- **Round 2 — [P2] fixed in `0620cc7fe4`:** clearing deactivation flipped `active=false` to
  `active=true` without refreshing `meta.lastModified`, so incremental `meta.lastModified gt ...`
  SCIM sync clients would miss the reactivation. `clearDeactivatedUser` now best-effort touches
  the user's SCIM metadata timestamp (preserving `externalId` / Enterprise User values) and a unit
  test asserts the refreshed timestamp and preserved `externalId`.
- **Round 3:** `codex review` hit its usage limit; fell back to `agy --mode plan --model
  gemini-helium-low`.

### LLM review (agy / gemini-helium-low)

```
**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (4 commits, 25 files, #9660) against repo `AGENTS.md`:

- **REST & adaptor completeness:** `IScimAdminAdaptor`, `ScimAdminResource`, DTOs (`ScimDeactivatedUserList`, `ScimDeactivatedUserSummary`), `TestScimAdminAdaptor` stub, `ScimAdminAdaptor`, and `ScimDeactivationStore` are all aligned and covered by unit tests.
- **Security & audit:** Both `GET /scim/admin/deactivated-users` and `DELETE /scim/admin/deactivated-users/{userName}` enforce `requireAdmin()`, expose only normalized user names, and emit `SCIM-3007` (`DEACTIVATED_USER_CLEARED`) on clear. Clearing does not revert the deprovisioning `SESSION_VERSION` bump.
- **Concurrency & metadata:** `ScimDeactivationStore` shares a lock per normalized absolute file path across store instances, and `ScimAdminAdaptor.clearDeactivatedUser` refreshes `meta.lastModified` best-effort so incremental SCIM sync clients observe reactivation.
- **WebUI, i18n, QA, and docs:** Client path encoding (`encodeURIComponent`), `403` mapping to `ScimForbiddenError`, in-app confirmation flow in `ScimProvisioningSection.tsx`, Vitest + Playwright coverage (with `finally` cleanup logging), `CmsUi.tmx` parity, and `product-docs/8.2/admin/authentication-mfa.md` updates are all in place. No `[BLOCK]` or `[NON-BLOCKING]` findings in the diff.
```
