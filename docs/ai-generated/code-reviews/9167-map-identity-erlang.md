# Erlang review: #9167 `SsoSamlLoginService.mapIdentity` decomposition

**Status: cli-unavailable, manual review**
**Date:** 2026-12-30
**Scope:** Uncommitted changes on branch `refactor/9167-map-identity` vs `origin/main` (`bfe2797a0b`)
**Issue row:** #9167 — `mapIdentity` cognitive complexity = 22
**Memory patterns hit:** none triggered (pure internal refactor; PATTERNS.md hard-gate scan below)

## Tooling disclosure

- `mkd-code-review`: **not on PATH** on this host (verified via `Get-Command`) — manual review path used, per the Erlang failure-mode clause and prior manual precedents in this directory.
- Canonical XDG persona install (`~/.agents/skills/erlang/ERLANG.md`, `PATTERNS.md`) is not present on this host; review followed the in-worktree stubs (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`, `.../skills/erlang-review/SKILL.md`) and the in-worktree `patterns.md` institutional memory.
- LLM review (§4a): `codex` and `agy` are **both absent from PATH** (verified) — recorded as unavailable; not a block when the manual/static gate is clean.
- Reviewer ran **no builds or tests** (implementer's focused `SsoSamlLoginServiceTest` run is in flight; re-running was explicitly out of scope for this review).

## Scope

| Path | Change |
|---|---|
| `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java` | `mapIdentity` (formerly one method, origin/main lines 1378–1470) decomposed into `loadRoleSets` + private `record RoleSets` (lines 1379–1389), `syncExistingUserRoles` (1398–1432), `provisionNewUser` (1439–1474); `mapIdentity` itself now lines 1476–1509. 104 insertions / 70 deletions, single file. `git diff --check` clean. |

## Recommendation

**approve (LGTM, manual path)** — conditional on the implementer's in-flight focused `SsoSamlLoginServiceTest` run passing before commit (result not observed by this reviewer).

## Gate

- Bugs (in-diff): **none found**
- Missing behavioral tests: no — behavior-claimed-identical refactor with no new logic; the existing behavioral suite (`SsoSamlLoginServiceTest`: JIT-denied/provisioned, authoritative revoke/keep-local/keep-admin, authoritative-roleless-denied cases, fake directory setters) is the regression net and is being run by the implementer.
- Non-portable path/file I/O: none (no I/O or path code touched).
- **May commit/push: yes, once the implementer's focused test run is green.**

## Equivalence audit (old inline body vs new helpers)

Each claimed invariant was checked against the `origin/main` body:

1. **Role loading (`loadRoleSets`, lines 1382–1389).** Same `RuntimeException → PSSsoSamlException(CONFIG_ERROR, "CMS role directory lookup failed", e)` wrap, same message and cause. Argument evaluation in `new RoleSets(nullSafe(directory.allRoles()), nullSafe(directory.rolesForUser(userName)))` is left-to-right, so `allRoles()` still precedes `rolesForUser(userName)` and the second call is skipped if the first (or its `nullSafe`) throws — identical to the old sequential statements. The plain record constructor (1379) cannot throw. `nullSafe` (1681–1683) still defensive-copies, so the record components alias exactly what the old locals held.
2. **Mapping position.** `canonicalRoles(...)` remains in `mapIdentity` between loading and branching (lines 1486–1487), unwrapped, as before.
3. **Existing-user sync (`syncExistingUserRoles`, 1398–1432).** The `SsoRoleSync.syncRoles(effectiveMode(cfg), existingRoles, mappedRoles, mappableRoleKeys(cfg.getClaimRoleMappings(), allRoles))` argument expression (1405–1410) is verbatim, including evaluation order. Authoritative-empty guardrail (1411–1421) is unchanged and still precedes any persistence: same `log.warn`, same 2-arg `NO_ROLES` throw, directory untouched. `setUserRoles` failure still wraps as `CONFIG_ERROR "Failed to update CMS roles for SAML user"` (1423–1428), and `auditRoleSync` still runs only after a successful write, only when the set differs (1422, 1429), outside the inner try as before. RuntimeExceptions from `syncRoles`/`effectiveMode`/`isAuthoritative`/`sameRoleSet` were unwrapped before and remain unwrapped (no new outer catch).
4. **JIT guards (`provisionNewUser`, 1442–1450).** JIT-disabled (`PROVISIONING_DENIED`) and empty-mapped-roles (`NO_ROLES`) checks remain **before** the try, throwing the same checked `PSSsoSamlException` (extends `Exception`, `system/services/.../PSSsoSamlException.java:24`) — never intercepted by the `RuntimeException` catches, exactly as before.
5. **JIT provisioning try scope (1451–1472) — the `firstAttribute` question.** The outer try still covers, in order: `directory.setUserRoles` (1452), `firstAttribute(EMAIL_ATTRIBUTES)` (1453), `EMAIL.matcher(...)` (1454), `setUserEmail` (1456), `firstAttribute(DISPLAY_NAME_ATTRIBUTES)` (1461), `setUserDisplayName` (1464). The best-effort inner catches wrap **only** the two setter calls (1455–1459, 1463–1467, same `log.debug` lines); `firstAttribute` declares no checked exceptions (1644–1656), so any failure from it (or from the matcher) is a `RuntimeException` that reaches the outer catch and wraps as `CONFIG_ERROR "Failed to provision CMS roles for SAML user"` with the original cause — identical to the old inline `else` block. Email/display-name failures remain logged-and-skipped, role-write failure remains fatal.
6. **`auditJitProvisioned` ordering (1473 vs 1494–1495).** Old order: provisioning try/catch → `finalRoles = mappedRoles` → `auditJitProvisioned(cfg, userName, mappedRoles, "saml")` → tail checks. New order: provisioning try/catch → `auditJitProvisioned(...)` inside `provisionNewUser` → caller assigns `finalRoles = mappedRoles` at 1495. The only reordering is relative to a caller-local assignment that the audit cannot observe (it receives `mappedRoles` directly in both versions; same list reference). Observable ordering versus external calls is unchanged: audit still precedes the empty-`finalRoles` check (1497–1499, unreachable on the JIT path in both versions since the guard at 1447 already threw), `maybeAutoLink` (1506), and result construction (1507–1508). Even under an `Error` from the audit helper, both versions exit `mapIdentity` without reaching the tail. (In practice the helpers swallow `RuntimeException` internally — `auditRoleSync` 1530–1532, `auditJitProvisioned` 1549–1551 — unchanged.)
7. **Tail (1497–1509).** Empty-`finalRoles` `NO_ROLES` throw, `maybeAutoLink(cfg, linkSubject, userName)`, and `PSSsoSamlLoginResult` construction are untouched.
8. **Visibility / state.** `RoleSets` is a `private` nested record (implicitly static; accessors effectively class-private, 1379); all three helpers are `private` instance methods (1382, 1398, 1439) matching the original `private mapIdentity` (1476). No API surface change, no new fields or shared mutable state — helpers use only parameters plus the existing instance `directory`/`log`, so thread-safety characteristics are unchanged.

No semantic drift found in exception types/messages/causes, guardrail placement, catch scoping, audit placement, or `finalRoles` assignment.

## PATTERNS.md hard-gate scan

- No path/file I/O, separators, or platform assumptions touched.
- No secrets; no new swallow-without-log (the two pre-existing logged inner catches are moved verbatim).
- No rule/instruction files changed; no new source files (copyright gate N/A).
- Change-class completeness: single private-method decomposition; no new bean, endpoint, screen, or adaptor surface — no companions (Playwright, product-docs, test stubs) apply to a behavior-identical internal refactor.
- Cognitive-complexity reduction is **structurally evident** (branching extracted from the `else` nesting into callees; `mapIdentity` now has two branch points plus the tail empty-check) but **not machine-verified** — `mkd-code-review` is absent on this host, so the #9167 row's ≤threshold closure should be confirmed by the analyzer/CI when available. Non-blocking process note, not a code finding.

## Issues

_(none blocking)_

Non-blocking notes for the implementer/host:

1. Commit is gated on the in-flight `SsoSamlLoginServiceTest` result (not observed by reviewer).
2. Re-run `mkd-code-review` for the #9167 cognitive-complexity row when the CLI is available; manual count suggests the row clears, but this review does not machine-prove it.

## Verification evidence (reviewer)

- `git status` / `git diff origin/main` in the worktree: single modified file, diff read in full against the `origin/main` body (`git show`).
- `git diff --check`: clean.
- `Get-Command mkd-code-review|codex|agy`: all absent (recorded above).
- No builds/tests run by reviewer, per task instruction.
