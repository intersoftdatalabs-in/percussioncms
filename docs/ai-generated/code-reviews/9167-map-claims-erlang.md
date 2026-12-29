# Erlang pre-commit review - #9167 SsoOidcLoginService.mapClaims decomposition

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) - no [BLOCK] findings**, conditional on the implementer's in-flight focused `SsoOidcLoginServiceTest` run finishing green (this reviewer did not rerun it, per spawn instruction; if that run fails, this verdict is void and the diff must be re-reviewed).

## Scope

- Worktree/branch: `refactor/9167-map-claims`, base `origin/main`; change is uncommitted.
- Diff reviewed: only `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java` (+107/-74, single hunk `@@ -1563,94 +1563,127 @@`).
- Persona: in-repo pointer stub (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`, skill stub likewise) read; the canonical XDG persona install and `mkd-code-review` are not present on this host (`mkd-code-review`, `codex`, `agy` all confirmed not on PATH), so per the Erlang failure-mode rule this is a manual review against `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md` and the strict gate: block only on real in-diff bugs, missing behavioral tests, or non-portable path/file I/O. No Ollama/`--require-llm` used. No CLI stdout existed, so nothing to pipe through `scripts/sanitize-erlang-review.py`; no raw CLI output, home paths, or provider identifiers in this report.
- Independent LLM review (`codex` primary / `agy` fallback): unavailable on this host (neither binary on PATH; no login attempted, no auth files read). Recorded, not blocking a pre-commit verdict when the manual gate is clean, per precedent `9167-validate-integer-erlang.md`.
- Builds/tests: **not rerun by this reviewer** (spawn instruction; implementer's focused run in flight). Build evidence is the implementer's to attach at commit/PR time.

## What changed

`mapClaims` (cognitive 25) decomposed without claimed behavior change:

- `RoleSets` private record - `SsoOidcLoginService.java:1567`
- `loadRoleSets(userName)` - `:1570-1577`
- `syncExistingUserRoles(cfg, userName, allRoles, existingRoles, mappedRoles)` - `:1586-1620`
- `provisionNewUser(cfg, userName, claims, mappedRoles)` - `:1627-1666`
- Slimmed `mapClaims` - `:1668-1701` (subject/linked/linking/userName/emailVerified resolution, role load, canonical mapping, branch, untouched tail)

## Independent parity verification (reviewer-run against `origin/main`, not taken on trust)

### Exception wrapping boundaries - all preserved

`PSSsoLoginException` is a **checked** exception (`system/services/src/com/percussion/services/auth/sso/PSSsoLoginException.java:24`, cause-preserving 3-arg ctor `:60`), so `catch (RuntimeException)` blocks can never re-wrap a helper's typed throw as `CONFIG_ERROR`. Verified per boundary:

1. **Role load** (`:1570-1577` vs origin `:1576-1582`): argument evaluation is left-to-right, so `directory.allRoles()` failure still skips `rolesForUser`, and `RuntimeException -> CONFIG_ERROR "CMS role directory lookup failed"` with cause is unchanged (message, code, cause all identical).
2. **Existing-user sync** (`:1593-1619` vs origin `:1589-1614`): `SsoRoleSync.syncRoles(...)` / `mappableRoleKeys(...)` call is verbatim and still **unwrapped** (a Runtime from `syncRoles`/`sameRoleSet` propagates raw, as before). The authoritative-empty guardrail (`log.warn` `:1603-1605`, then `NO_ROLES "Authoritative SSO role sync would leave this account without any CMS role"` `:1606-1608`) sits before/outside the `setUserRoles` try (`:1611-1616`), so it is never re-wrapped; nothing is persisted before the throw. `setUserRoles` failure still wraps as `CONFIG_ERROR "Failed to update CMS roles for SSO user"` with cause.
3. **JIT provisioning** (`:1627-1666` vs origin `:1616-1653`): `PROVISIONING_DENIED` / `NO_ROLES` checks remain before the try (`:1630-1638`). The outer try (`:1639-1664`) still contains `setUserRoles` (`:1640`), `SsoOidcClaimResolution.resolveEmail(...)` (`:1644`), and `usableDisplayName(claimAsString(claims, "name"))` (`:1653`); a `RuntimeException` from any of them still wraps as `CONFIG_ERROR "Failed to provision CMS roles for SSO user"` with cause, and still skips the JIT audit. This answers the requested focus directly:
   - `resolveEmail` (`SsoOidcClaimResolution.java:136-142`) is null-safe in practice (`claimAsString` null-guards the map at `:149-155`; `isEmailVerified` null-guards at `:145-147`), and `claims.getClaims()` at `:1644` is evaluated inside the outer try exactly as origin `:1630-1631`.
   - Local `claimAsString(JWTClaimsSet, ...)` (`SsoOidcLoginService.java:1861-1864`) and `usableDisplayName` (`:1871-1874`) are likewise inside the outer try and outside the inner best-effort catches - identical placement to origin.
   - The inner best-effort catches still wrap only `setUserEmail` (`:1646-1650`) and `setUserDisplayName` (`:1654-1660`), debug-logged and skipped. Email/display-name *computation* was never best-effort; it still is not.
4. **Untouched tail** (`:1688-1700` vs origin `:1655-1667`): empty-`finalRoles` `NO_ROLES`, auto-link gate `linkedUserName == null && (emailVerified || linkingUser != null)`, `maybeAutoLink`, `sid` extraction, and result construction are verbatim. The JIT empty-mapped case still throws inside `provisionNewUser` before the tail check, as before.

### Audit ordering - preserved

- `auditRoleSync` (`:1617`) still runs only after a successful `setUserRoles`, only when `!sameRoleSet(existingRoles, finalRoles)`, outside the try - identical to origin `:1613`. The audit helpers themselves swallow `RuntimeException` (`:1722`, `:1741`), so audit can never fail a completed sign-in, unchanged.
- `auditJitProvisioned` (`:1665`) still runs only after the provisioning try/catch succeeds. Origin assigned `finalRoles = mappedRoles` before auditing; in the new code the assignment (`:1686`) happens after the helper returns. That assignment is unobservable, and the audit helper cannot throw, so ordering relative to every observable effect is identical.

### Visibility / aliasing - no new surface

- `RoleSets` is a `private` nested record (implicitly `static`/`final`); all three helpers are `private` instance methods (correctly non-static: they use `directory`/`log`). No API, Spring, or serialization surface change; no new imports needed.
- `nullSafe` (`:1903-1905`) still copies into a fresh `ArrayList`/`List.of()`, so the record holds exactly the objects the former locals held - no new aliasing.

### Cognitive complexity

Structurally resolved: `mapClaims` is now a short sequence plus one branch, an empty-check, and the auto-link conjunction; each helper has a single shallow nesting level. No remaining deep nesting on this path was found by manual inspection. A formal metric recount was not possible (`cli-unavailable`); the implementer/CI recount at claim time is the evidence item, not a code defect found here.

## Hard-gate scans

- **Behavioral tests:** no new test required for a pure refactor, and the existing `SsoOidcLoginServiceTest` behaviorally covers every moved branch (through `completeLogin...`, not source-grep): JIT provisioning (`:590`), pre-provisioned user gaining mapped roles (`:758`), JIT audit event (`:773`), role-sync audit (`:795`), existing user without mapped roles (`:815`), display-name store/blank-skip (`:830`, `:844`), authoritative revoke keeping local/Admin roles (`:857`, `:881`), authoritative-empty denied without persisting (`:901`), unknown user without JIT (`:1770`), JIT without mapped roles (`:1781`). **Reviewer did not rerun** - verdict conditional on the in-flight run (see header).
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Change-class closure:** private internal refactor only - no beans, REST/sitemanage surface, WebUI, config keys, packaging, or product-docs companions required (pure-refactor exemption). No rule/instruction files touched. No suppressions added. No secrets; no new logging of claims/tokens (guardrail `log.warn` carries only `userName`, as before).
- **Copyright:** no new source files in the diff; existing file header untouched. PASS.

## Findings

### [BLOCK] - none

### Note 1 (non-blocking, preexisting preserved quirk - not an in-diff regression)

`SsoOidcLoginService.java:1640-1664` - `directory.setUserRoles` persists **before** `resolveEmail`/`claimAsString` computation; a `RuntimeException` from the latter denies sign-in with `CONFIG_ERROR` after roles are already written, and no JIT audit is emitted. This posture is byte-identical to origin `:1625-1653`, so it does not block this behavior-identical refactor. Future hardening (compute email/display-name before the role write, or move computation into the inner best-effort catches) would change behavior and is out of scope here.

### Note 2 (non-blocking, evidence)

Formal cognitive-complexity recount unavailable in manual mode (CLI absent). Recommend the implementer record the recount (or CI metric) with the commit/PR evidence alongside the focused test result.

## Residuals

None. Manual mode produced no machine finding rows to batch; no preexisting-row residual issues filed for this diff.

**Worktree:** kept - `C:\INTERSOFT\percussioncms\.kilo\worktrees\9167-map-claims` is the implementer's live worktree (branch `refactor/9167-map-claims`, test run in flight); removal is the implementer's/host's step at commit/merge time, not this reviewer's.
